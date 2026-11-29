/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  BHUMI TRACK — Authentication & authorisation
 * ═══════════════════════════════════════════════════════════════════════════
 *  Staff sign in with a Staff ID + numeric PIN. PINs are never stored — only
 *  a salted, stretched SHA-256 hash. Sessions are opaque tokens held in the
 *  Sessions tab and can be revoked by the Admin at any time.
 * ═══════════════════════════════════════════════════════════════════════════
 */

var ROLES = { admin: 3, manager: 2, staff: 1 };

function roleRank_(role) { return ROLES[String(role || 'staff').toLowerCase()] || 1; }

function requireRole_(ctx, minRole) {
  if (!ctx || !ctx.user) throw authError_('UNAUTHENTICATED', 'Please sign in again.');
  if (roleRank_(ctx.user.role) < roleRank_(minRole)) {
    throw authError_('FORBIDDEN', 'Your account does not have permission for this action.');
  }
  return true;
}

function authError_(code, msg) {
  var e = new Error(msg);
  e.code = code;
  return e;
}

/* ───────────────────────────── Login ──────────────────────────────────── */

function authLogin_(p) {
  var staffId = str_(p.staffId).trim().toUpperCase();
  var pin = str_(p.pin).trim();
  if (!staffId || !pin) return fail_('BAD_INPUT', 'Staff ID and PIN are both required.');

  var staff = findOne_('Staff', function (s) {
    return str_(s.staff_id).trim().toUpperCase() === staffId;
  });

  // Uniform message — never reveal whether the ID exists.
  var GENERIC = 'Staff ID or PIN is incorrect.';
  if (!staff) { Utilities.sleep(300); return fail_('BAD_CREDENTIALS', GENERIC); }

  if (str_(staff.status).toLowerCase() === 'inactive') {
    return fail_('ACCOUNT_DISABLED', 'This account has been deactivated. Contact your Admin.');
  }

  var lockedUntil = parseDate_(staff.locked_until);
  if (lockedUntil && lockedUntil > now_()) {
    var mins = Math.ceil(daysBetween_(now_(), lockedUntil) * 1440);
    return fail_('LOCKED', 'Too many wrong PINs. Try again in ' + mins + ' minute' + (mins === 1 ? '' : 's') + '.');
  }

  var maxAttempts = int_(setting_('security.max_pin_attempts', APP.MAX_PIN_ATTEMPTS), APP.MAX_PIN_ATTEMPTS);
  var expected = str_(staff.pin_hash);
  var salt = str_(staff.pin_salt);
  var given = hashPin_(pin, salt);

  if (!constantTimeEquals_(expected, given)) {
    var attempts = int_(staff.failed_attempts, 0) + 1;
    var patch = { failed_attempts: attempts };
    if (attempts >= maxAttempts) {
      var lockMins = int_(setting_('security.lockout_minutes', APP.LOCKOUT_MINUTES), APP.LOCKOUT_MINUTES);
      patch.locked_until = iso_(new Date(now_().getTime() + lockMins * 60000));
      patch.failed_attempts = 0;
      update_('Staff', 'staff_id', staff.staff_id, patch);
      return fail_('LOCKED', 'Too many wrong PINs. Account locked for ' + lockMins + ' minutes.');
    }
    update_('Staff', 'staff_id', staff.staff_id, patch);
    Utilities.sleep(300);
    return fail_('BAD_CREDENTIALS', GENERIC + ' ' + (maxAttempts - attempts) + ' attempt(s) left.');
  }

  // Success
  if (truthy_(setting_('security.single_device', false))) {
    revokeSessionsFor_(staff.staff_id);
  }

  var days = int_(setting_('security.session_days', APP.SESSION_DAYS), APP.SESSION_DAYS);
  var token = randomToken_(44);
  insert_('Sessions', {
    token: token,
    staff_id: staff.staff_id,
    issued_at: iso_(now_()),
    expires_at: iso_(addDays_(now_(), days)),
    device: str_(p.device).substring(0, 80),
    user_agent: str_(p.userAgent).substring(0, 200),
    revoked: '',
    last_used: iso_(now_())
  });

  update_('Staff', 'staff_id', staff.staff_id, {
    failed_attempts: 0, locked_until: '',
    last_login: iso_(now_()), last_seen: iso_(now_())
  });

  logActivity_({
    actor_id: staff.staff_id, actor_name: staff.name,
    action: 'sign_in', note: str_(p.device), channel: 'auth'
  });

  pruneSessions_();

  return ok_({
    token: token,
    expiresAt: iso_(addDays_(now_(), days)),
    user: publicUser_(staff),
    mustChangePin: truthy_(staff.must_change_pin)
  });
}

function publicUser_(s) {
  return {
    staffId: str_(s.staff_id),
    name: str_(s.name),
    role: str_(s.role || 'staff').toLowerCase(),
    designation: str_(s.designation),
    phone: str_(s.phone),
    email: str_(s.email),
    colour: str_(s.colour) || '#6366f1',
    circles: str_(s.circles),
    notifyPush: truthy_(s.notify_push),
    dailyTarget: int_(s.daily_target, 0),
    lastLogin: iso_(parseDate_(s.last_login))
  };
}

/* ───────────────────────────── Session ────────────────────────────────── */

function resolveSession_(token) {
  if (!token) return null;
  var sess = findBy_('Sessions', 'token', token);
  if (!sess) return null;
  if (truthy_(sess.revoked)) return null;
  var exp = parseDate_(sess.expires_at);
  if (!exp || exp < now_()) return null;

  var staff = findBy_('Staff', 'staff_id', sess.staff_id);
  if (!staff || str_(staff.status).toLowerCase() === 'inactive') return null;

  return { session: sess, user: publicUser_(staff), raw: staff };
}

/** Light-touch last-seen update — only once per 10 minutes to save writes. */
function touchSession_(ctx) {
  try {
    var last = parseDate_(ctx.session.last_used);
    if (last && (now_() - last) < 600000) return;
    update_('Sessions', 'token', ctx.session.token, { last_used: iso_(now_()) });
    update_('Staff', 'staff_id', ctx.user.staffId, { last_seen: iso_(now_()) });
  } catch (e) { logErr_('touchSession', e); }
}

function authLogout_(ctx) {
  if (ctx && ctx.session) {
    update_('Sessions', 'token', ctx.session.token, { revoked: 'true' });
  }
  return ok_({ signedOut: true });
}

function revokeSessionsFor_(staffId) {
  var rows = filter_('Sessions', function (s) {
    return String(s.staff_id) === String(staffId) && !truthy_(s.revoked);
  });
  rows.forEach(function (s) { update_('Sessions', 'token', s.token, { revoked: 'true' }); });
  return rows.length;
}

function pruneSessions_() {
  try {
    var cutoff = addDays_(now_(), -2);
    removeWhere_('Sessions', function (s) {
      var exp = parseDate_(s.expires_at);
      return (!exp || exp < cutoff);
    });
  } catch (e) { logErr_('pruneSessions', e); }
}

/* ───────────────────────────── PIN management ─────────────────────────── */

function validatePin_(pin) {
  pin = str_(pin).trim();
  if (!/^\d+$/.test(pin)) return 'PIN must contain digits only.';
  if (pin.length < APP.PIN_MIN_LEN) return 'PIN must be at least ' + APP.PIN_MIN_LEN + ' digits.';
  if (pin.length > APP.PIN_MAX_LEN) return 'PIN must be at most ' + APP.PIN_MAX_LEN + ' digits.';
  if (/^(\d)\1+$/.test(pin)) return 'PIN cannot be the same digit repeated.';
  if ('0123456789'.indexOf(pin) >= 0 || '9876543210'.indexOf(pin) >= 0) {
    return 'PIN cannot be a run of consecutive digits.';
  }
  return null;
}

function authChangePin_(ctx, p) {
  requireRole_(ctx, 'staff');
  var staff = findBy_('Staff', 'staff_id', ctx.user.staffId);
  if (!staff) return fail_('NOT_FOUND', 'Account not found.');

  var current = str_(p.currentPin).trim();
  var next = str_(p.newPin).trim();

  if (!truthy_(staff.must_change_pin)) {
    if (!constantTimeEquals_(str_(staff.pin_hash), hashPin_(current, str_(staff.pin_salt)))) {
      return fail_('BAD_CREDENTIALS', 'Current PIN is incorrect.');
    }
  }
  var err = validatePin_(next);
  if (err) return fail_('BAD_INPUT', err);
  if (constantTimeEquals_(str_(staff.pin_hash), hashPin_(next, str_(staff.pin_salt)))) {
    return fail_('BAD_INPUT', 'New PIN must be different from the current one.');
  }

  var salt = randomToken_(16);
  update_('Staff', 'staff_id', staff.staff_id, {
    pin_salt: salt, pin_hash: hashPin_(next, salt), must_change_pin: ''
  });
  logActivity_({
    actor_id: ctx.user.staffId, actor_name: ctx.user.name,
    action: 'pin_changed', channel: 'auth'
  });
  return ok_({ changed: true });
}

/* ───────────────────────────── Staff admin ────────────────────────────── */

var STAFF_COLOURS = ['#6366f1', '#0ea5e9', '#14b8a6', '#22c55e', '#f59e0b',
                     '#f97316', '#ef4444', '#ec4899', '#8b5cf6', '#64748b'];

function staffList_(ctx) {
  requireRole_(ctx, 'staff');
  var isAdmin = roleRank_(ctx.user.role) >= ROLES.manager;
  var rows = readTable_('Staff');
  return ok_(rows.map(function (s) {
    var u = publicUser_(s);
    if (isAdmin) {
      u.status = str_(s.status) || 'active';
      u.createdAt = iso_(parseDate_(s.created_at));
      u.lastSeen = iso_(parseDate_(s.last_seen));
      u.lockedUntil = iso_(parseDate_(s.locked_until));
      u.mustChangePin = truthy_(s.must_change_pin);
      u.notes = str_(s.notes);
    }
    return u;
  }));
}

function staffCreate_(ctx, p) {
  requireRole_(ctx, 'admin');
  var staffId = str_(p.staffId).trim().toUpperCase();
  var name = str_(p.name).trim();
  if (!staffId) return fail_('BAD_INPUT', 'Staff ID is required.');
  if (!/^[A-Z0-9_-]{2,20}$/.test(staffId)) {
    return fail_('BAD_INPUT', 'Staff ID may use letters, numbers, - and _ only (2–20 characters).');
  }
  if (!name) return fail_('BAD_INPUT', 'Name is required.');
  if (findOne_('Staff', function (s) { return str_(s.staff_id).toUpperCase() === staffId; })) {
    return fail_('DUPLICATE', 'That Staff ID is already in use.');
  }

  var pin = str_(p.pin).trim() || String(Math.floor(1000 + Math.random() * 9000));
  var err = validatePin_(pin);
  if (err) return fail_('BAD_INPUT', err);

  var salt = randomToken_(16);
  var count = readTable_('Staff').length;

  insert_('Staff', {
    staff_id: staffId,
    name: name,
    role: ['admin', 'manager', 'staff'].indexOf(str_(p.role).toLowerCase()) >= 0
            ? str_(p.role).toLowerCase() : 'staff',
    designation: str_(p.designation),
    phone: str_(p.phone),
    email: str_(p.email),
    pin_hash: hashPin_(pin, salt),
    pin_salt: salt,
    // A PIN the Admin typed is temporary by default — the staff member
    // must replace it with one only they know at first sign-in.
    must_change_pin: (p.mustChangePin === false) ? '' : 'true',
    status: 'active',
    colour: str_(p.colour) || STAFF_COLOURS[count % STAFF_COLOURS.length],
    circles: str_(p.circles),
    daily_target: int_(p.dailyTarget, 0),
    notify_push: 'true',
    failed_attempts: 0,
    created_at: iso_(now_()),
    created_by: ctx.user.staffId,
    notes: str_(p.notes)
  });

  logActivity_({
    actor_id: ctx.user.staffId, actor_name: ctx.user.name,
    action: 'staff_added', to_val: staffId + ' · ' + name, channel: 'admin'
  });

  return ok_({ staffId: staffId, pin: pin });
}

function staffUpdate_(ctx, p) {
  requireRole_(ctx, 'admin');
  var staffId = str_(p.staffId).trim().toUpperCase();
  var staff = findBy_('Staff', 'staff_id', staffId);
  if (!staff) return fail_('NOT_FOUND', 'Staff member not found.');

  var patch = {};
  ['name', 'designation', 'phone', 'email', 'colour', 'circles', 'notes'].forEach(function (k) {
    if (p[k] !== undefined) patch[k] = str_(p[k]);
  });
  if (p.role !== undefined && ['admin', 'manager', 'staff'].indexOf(str_(p.role).toLowerCase()) >= 0) {
    // Guard: never remove the last admin.
    if (str_(staff.role).toLowerCase() === 'admin' && str_(p.role).toLowerCase() !== 'admin') {
      var admins = filter_('Staff', function (s) {
        return str_(s.role).toLowerCase() === 'admin' && str_(s.status).toLowerCase() !== 'inactive';
      });
      if (admins.length <= 1) return fail_('LAST_ADMIN', 'You cannot remove the only Admin account.');
    }
    patch.role = str_(p.role).toLowerCase();
  }
  if (p.dailyTarget !== undefined) patch.daily_target = int_(p.dailyTarget, 0);
  if (p.notifyPush !== undefined) patch.notify_push = truthy_(p.notifyPush) ? 'true' : '';
  if (p.status !== undefined) {
    var st = str_(p.status).toLowerCase() === 'inactive' ? 'inactive' : 'active';
    if (st === 'inactive' && str_(staff.role).toLowerCase() === 'admin') {
      var actives = filter_('Staff', function (s) {
        return str_(s.role).toLowerCase() === 'admin' && str_(s.status).toLowerCase() !== 'inactive';
      });
      if (actives.length <= 1) return fail_('LAST_ADMIN', 'You cannot deactivate the only Admin account.');
    }
    patch.status = st;
    if (st === 'inactive') revokeSessionsFor_(staffId);
  }
  if (p.unlock) { patch.locked_until = ''; patch.failed_attempts = 0; }

  update_('Staff', 'staff_id', staffId, patch);
  logActivity_({
    actor_id: ctx.user.staffId, actor_name: ctx.user.name,
    action: 'staff_updated', to_val: staffId, channel: 'admin'
  });
  return ok_({ updated: true });
}

function staffResetPin_(ctx, p) {
  requireRole_(ctx, 'admin');
  var staffId = str_(p.staffId).trim().toUpperCase();
  var staff = findBy_('Staff', 'staff_id', staffId);
  if (!staff) return fail_('NOT_FOUND', 'Staff member not found.');

  var pin = str_(p.pin).trim() || String(Math.floor(1000 + Math.random() * 9000));
  var err = validatePin_(pin);
  if (err) return fail_('BAD_INPUT', err);

  var salt = randomToken_(16);
  update_('Staff', 'staff_id', staffId, {
    pin_salt: salt, pin_hash: hashPin_(pin, salt),
    must_change_pin: 'true', failed_attempts: 0, locked_until: ''
  });
  revokeSessionsFor_(staffId);
  logActivity_({
    actor_id: ctx.user.staffId, actor_name: ctx.user.name,
    action: 'pin_reset', to_val: staffId, channel: 'admin'
  });
  return ok_({ pin: pin });
}

function staffSessions_(ctx, p) {
  requireRole_(ctx, 'admin');
  var rows = filter_('Sessions', function (s) {
    return !truthy_(s.revoked) && parseDate_(s.expires_at) > now_();
  });
  return ok_(rows.map(function (s) {
    return {
      staffId: str_(s.staff_id), device: str_(s.device),
      issuedAt: iso_(parseDate_(s.issued_at)),
      lastUsed: iso_(parseDate_(s.last_used)),
      token: str_(s.token).substring(0, 8) + '…'
    };
  }));
}

function staffRevokeSessions_(ctx, p) {
  requireRole_(ctx, 'admin');
  var n = revokeSessionsFor_(str_(p.staffId).trim().toUpperCase());
  return ok_({ revoked: n });
}

/* ───────────────────────────── Profile ────────────────────────────────── */

function profileUpdate_(ctx, p) {
  requireRole_(ctx, 'staff');
  var patch = {};
  if (p.phone !== undefined) patch.phone = str_(p.phone);
  if (p.email !== undefined) patch.email = str_(p.email);
  if (p.notifyPush !== undefined) patch.notify_push = truthy_(p.notifyPush) ? 'true' : '';
  if (p.colour !== undefined) patch.colour = str_(p.colour);
  update_('Staff', 'staff_id', ctx.user.staffId, patch);
  var fresh = findBy_('Staff', 'staff_id', ctx.user.staffId);
  return ok_(publicUser_(fresh));
}
