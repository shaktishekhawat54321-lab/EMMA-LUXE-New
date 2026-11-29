'use strict';
/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  Zero-dependency Web Push
 * ═══════════════════════════════════════════════════════════════════════════
 *  Implements:
 *    RFC 8291 — Message Encryption for Web Push (aes128gcm)
 *    RFC 8188 — Encrypted Content-Encoding for HTTP
 *    RFC 8292 — VAPID (Voluntary Application Server Identification), ES256
 *
 *  Written against Node's built-in crypto so there is nothing to install and
 *  nothing that can break on a dependency bump. Node 18+ (global fetch).
 * ═══════════════════════════════════════════════════════════════════════════
 */

const crypto = require('crypto');

/* ───────────────────────────── base64url ──────────────────────────────── */

const b64u = {
  encode(buf) {
    return Buffer.from(buf).toString('base64')
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  decode(str) {
    const s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    return Buffer.from(s + '='.repeat((4 - (s.length % 4)) % 4), 'base64');
  }
};

/* ───────────────────────────── HKDF pieces ───────────────────────────── */

function hmac(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

/** HKDF with a single-block expand, which is all Web Push ever needs. */
function hkdf(salt, ikm, info, length) {
  const prk = hmac(salt, ikm);
  const okm = hmac(prk, Buffer.concat([info, Buffer.from([0x01])]));
  return okm.subarray(0, length);
}

/* ───────────────────────────── VAPID ─────────────────────────────────── */

/** Generate a fresh VAPID key pair (used by tools/generate-vapid.js). */
function generateVAPIDKeys() {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    publicKey: b64u.encode(ecdh.getPublicKey()),
    privateKey: b64u.encode(ecdh.getPrivateKey())
  };
}

/** Build a signing key object from the raw base64url VAPID key pair. */
function vapidPrivateKeyObject(publicKeyB64, privateKeyB64) {
  const pub = b64u.decode(publicKeyB64);
  if (pub.length !== 65 || pub[0] !== 0x04) {
    throw new Error('VAPID public key must be a 65-byte uncompressed P-256 point.');
  }
  const d = b64u.decode(privateKeyB64);
  if (d.length !== 32) throw new Error('VAPID private key must be 32 bytes.');

  return crypto.createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      x: b64u.encode(pub.subarray(1, 33)),
      y: b64u.encode(pub.subarray(33, 65)),
      d: b64u.encode(d)
    },
    format: 'jwk'
  });
}

/**
 * Signed VAPID JWT for one push-service origin.
 * `expiresInSeconds` must not exceed 24 hours per RFC 8292.
 */
function vapidHeaders(endpoint, subject, publicKey, privateKey, expiresInSeconds = 12 * 3600) {
  const audience = new URL(endpoint).origin;
  const header = { typ: 'JWT', alg: 'ES256' };
  const payload = {
    aud: audience,
    exp: Math.floor(Date.now() / 1000) + Math.min(expiresInSeconds, 23 * 3600),
    sub: subject
  };

  const signingInput =
    b64u.encode(Buffer.from(JSON.stringify(header))) + '.' +
    b64u.encode(Buffer.from(JSON.stringify(payload)));

  // ieee-p1363 gives the raw r||s form JWS requires (not DER).
  const signature = crypto.sign('sha256', Buffer.from(signingInput), {
    key: vapidPrivateKeyObject(publicKey, privateKey),
    dsaEncoding: 'ieee-p1363'
  });

  const jwt = signingInput + '.' + b64u.encode(signature);
  return { Authorization: `vapid t=${jwt}, k=${publicKey}` };
}

/* ───────────────────────── Payload encryption ────────────────────────── */

/**
 * Encrypt a payload for one subscription using aes128gcm.
 * Returns the complete request body (header block + ciphertext).
 */
function encryptPayload(payload, p256dhB64, authB64, recordSize = 4096) {
  const uaPublic = b64u.decode(p256dhB64);
  const authSecret = b64u.decode(authB64);

  if (uaPublic.length !== 65 || uaPublic[0] !== 0x04) {
    throw new Error('Subscription p256dh key is not a valid P-256 point.');
  }
  if (authSecret.length !== 16) {
    throw new Error('Subscription auth secret must be 16 bytes.');
  }

  // Ephemeral server key pair for this single message.
  const localKeys = crypto.createECDH('prime256v1');
  localKeys.generateKeys();
  const asPublic = localKeys.getPublicKey();
  const sharedSecret = localKeys.computeSecret(uaPublic);

  // IKM = HKDF(auth_secret, ecdh_secret, "WebPush: info\0" || ua_public || as_public)
  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0', 'utf8'),
    uaPublic,
    asPublic
  ]);
  const ikm = hkdf(authSecret, sharedSecret, keyInfo, 32);

  const salt = crypto.randomBytes(16);
  const cek = hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16);
  const nonce = hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12);

  const plaintext = Buffer.from(payload, 'utf8');
  // 0x02 marks the final (and only) record.
  const padded = Buffer.concat([plaintext, Buffer.from([0x02])]);

  const rs = Math.max(recordSize, padded.length + 16);
  if (rs > 4096 && padded.length + 16 > 4096) {
    throw new Error('Push payload too large — keep it under ~4000 bytes.');
  }

  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ciphertext = Buffer.concat([cipher.update(padded), cipher.final(), cipher.getAuthTag()]);

  // header = salt(16) | rs(4, big endian) | idlen(1) | keyid(as_public)
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(rs, 16);
  header.writeUInt8(asPublic.length, 20);

  return Buffer.concat([header, asPublic, ciphertext]);
}

/* ───────────────────────────── Send ──────────────────────────────────── */

/**
 * Deliver one notification.
 * @returns {Promise<{ok:boolean, status:number, expired:boolean, error?:string}>}
 */
async function sendNotification(subscription, payload, options = {}) {
  const {
    vapidPublicKey,
    vapidPrivateKey,
    vapidSubject = 'mailto:admin@example.com',
    ttl = 86400,
    urgency = 'normal',
    topic = null,
    timeoutMs = 10000
  } = options;

  if (!subscription || !subscription.endpoint) {
    return { ok: false, status: 0, expired: false, error: 'Missing endpoint' };
  }
  if (!vapidPublicKey || !vapidPrivateKey) {
    return { ok: false, status: 0, expired: false, error: 'VAPID keys not configured' };
  }

  let body = null;
  const headers = {
    TTL: String(ttl),
    Urgency: urgency
  };

  try {
    Object.assign(headers, vapidHeaders(
      subscription.endpoint, vapidSubject, vapidPublicKey, vapidPrivateKey
    ));
  } catch (e) {
    return { ok: false, status: 0, expired: false, error: 'VAPID: ' + e.message };
  }

  if (payload) {
    const keys = subscription.keys || {};
    if (!keys.p256dh || !keys.auth) {
      return { ok: false, status: 0, expired: false, error: 'Subscription is missing encryption keys' };
    }
    try {
      body = encryptPayload(
        typeof payload === 'string' ? payload : JSON.stringify(payload),
        keys.p256dh, keys.auth
      );
    } catch (e) {
      return { ok: false, status: 0, expired: false, error: 'Encrypt: ' + e.message };
    }
    headers['Content-Encoding'] = 'aes128gcm';
    headers['Content-Type'] = 'application/octet-stream';
    headers['Content-Length'] = String(body.length);
  }

  if (topic) headers.Topic = String(topic).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(subscription.endpoint, {
      method: 'POST',
      headers,
      body,
      signal: controller.signal
    });

    // 404 / 410 mean the browser threw the subscription away — stop using it.
    const expired = res.status === 404 || res.status === 410;
    let detail = '';
    if (!res.ok) {
      try { detail = (await res.text()).slice(0, 300); } catch (_) {}
    }
    return {
      ok: res.status >= 200 && res.status < 300,
      status: res.status,
      expired,
      error: res.ok ? undefined : `HTTP ${res.status} ${detail}`
    };
  } catch (e) {
    return {
      ok: false,
      status: 0,
      expired: false,
      error: e.name === 'AbortError' ? 'Push service timed out' : e.message
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  b64u,
  hkdf,
  generateVAPIDKeys,
  vapidHeaders,
  encryptPayload,
  sendNotification
};
