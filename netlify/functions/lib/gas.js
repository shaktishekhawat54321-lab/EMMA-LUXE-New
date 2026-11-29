'use strict';
/**
 * Thin client for the Google Apps Script web app that owns the Sheet.
 * The Apps Script URL and the shared secret live only in Netlify's
 * environment — they are never sent to the browser.
 */

const DEFAULT_TIMEOUT = 25000;

function config() {
  return {
    url: process.env.GAS_URL || '',
    secret: process.env.API_SHARED_SECRET || '',
    vapidPublic: process.env.VAPID_PUBLIC_KEY || '',
    vapidPrivate: process.env.VAPID_PRIVATE_KEY || '',
    vapidSubject: process.env.VAPID_SUBJECT || 'mailto:admin@example.com',
    cronSecret: process.env.CRON_SECRET || ''
  };
}

function missingConfig() {
  const c = config();
  const missing = [];
  if (!c.url) missing.push('GAS_URL');
  if (!c.secret) missing.push('API_SHARED_SECRET');
  return missing;
}

/**
 * Call the Apps Script backend.
 * Apps Script answers a POST with a 302 to script.googleusercontent.com;
 * fetch follows it and retrieves the stored response, which is expected.
 */
async function call(action, payload = {}, token = '', timeoutMs = DEFAULT_TIMEOUT) {
  const c = config();
  if (!c.url) {
    return { ok: false, error: { code: 'NOT_CONFIGURED', message: 'GAS_URL is not set on this site.' } };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(c.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, payload, token, key: c.secret }),
      redirect: 'follow',
      signal: controller.signal
    });

    const text = await res.text();

    if (!res.ok) {
      return {
        ok: false,
        error: {
          code: 'BACKEND_' + res.status,
          message: res.status === 401 || res.status === 403
            ? 'The Google Apps Script deployment is not public. Redeploy it with access set to "Anyone".'
            : `The backend returned HTTP ${res.status}.`,
          detail: text.slice(0, 400)
        }
      };
    }

    try {
      return JSON.parse(text);
    } catch (_) {
      // Apps Script serves an HTML error page when the deployment is wrong.
      const looksLikeLogin = /accounts\.google\.com|Sign in|authorization/i.test(text);
      return {
        ok: false,
        error: {
          code: looksLikeLogin ? 'GAS_NOT_PUBLIC' : 'BAD_RESPONSE',
          message: looksLikeLogin
            ? 'Google is asking for a sign-in. Redeploy the Apps Script web app with "Who has access: Anyone".'
            : 'The backend returned something that was not JSON.',
          detail: text.slice(0, 400)
        }
      };
    }
  } catch (e) {
    return {
      ok: false,
      error: {
        code: e.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK',
        message: e.name === 'AbortError'
          ? 'The backend took too long to answer.'
          : 'Could not reach the backend: ' + e.message
      }
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { call, config, missingConfig };
