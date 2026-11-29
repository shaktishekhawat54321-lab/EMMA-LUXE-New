/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  BHUMI TRACK — Escalation & notification engine
 * ═══════════════════════════════════════════════════════════════════════════
 *  Runs on a schedule. For every live file it answers three questions:
 *
 *    1. Is the current stage past its allowed days?          → stage_overdue
 *    2. Has the file been sitting at an office with no        → no_update
 *       update for longer than the no-update threshold?
 *    3. Has the whole file gone quiet?                        → file_idle
 *
 *  Plus structural checks — a mandatory stage left open while the file moved
 *  on, a stage explicitly blocked, and staff who recorded nothing all day.
 *
 *  The first nudge goes to the staff member. If it is still open after
 *  `sla.escalate_to_admin_days`, it escalates to the Admin's phone.
 * ═══════════════════════════════════════════════════════════════════════════
 */

var SEVERITY_RANK = { info: 0, success: 0, warn: 1, high: 2, critical: 3 };

/* ───────────────────────────── Raising ───────────────────────────────── */

/**
 * Create or refresh an alert.
 *
 * Deduplicated on `fingerprint`, which is deliberately STABLE for a given
 * problem — one row per stuck stage, not one per day it stays stuck. A
 * problem that is still live after `sla.repeat_hours`, or that has grown
 * more severe, flips the same row back to `new` so it is pushed again and
 * its repeat count goes up. The owner sees one item per problem, which is
 * what makes the list worth reading.
 */
function raiseAlert_(a) {
  try {
    var fp = str_(a.fingerprint) || [str_(a.kind), str_(a.file_id), str_(a.stage_uid),
                                      str_(a.target_staff) || str_(a.target_role)].join(':');
    var repeatHours = num_(setting_('sla.repeat_hours', 24), 24);
    var ts = now_();

    var existing = findOne_('Alerts', function (x) {
      return str_(x.fingerprint) === fp
          && ['new', 'sent', 'read'].indexOf(str_(x.status)) >= 0;
    });

    if (existing) {
      var snooze = parseDate_(existing.snooze_until);
      if (snooze && snooze > ts) return null;              // user asked for quiet
      var lastSent = parseDate_(existing.sent_at) || parseDate_(existing.ts);
      var hoursSince = lastSent ? (ts - lastSent) / 3600000 : 999;
      var severityRose = SEVERITY_RANK[str_(a.severity)] > SEVERITY_RANK[str_(existing.severity)];

      if (hoursSince < repeatHours && !severityRose) return null;

      update_('Alerts', 'alert_id', existing.alert_id, {
        ts: iso_(ts),
        severity: str_(a.severity) || str_(existing.severity),
        title: str_(a.title) || str_(existing.title),
        body: str_(a.body) || str_(existing.body),
        age_days: num_(a.age_days, num_(existing.age_days)),
        status: 'new',
        repeat_count: int_(existing.repeat_count) + 1
      });
      return str_(existing.alert_id);
    }

    var id = uid_('alr');
    insert_('Alerts', {
      alert_id: id,
      ts: iso_(ts),
      kind: str_(a.kind),
      severity: str_(a.severity) || 'warn',
      file_id: str_(a.file_id),
      file_ref: str_(a.file_ref),
      stage_uid: str_(a.stage_uid),
      title: str_(a.title),
      body: str_(a.body),
      target_role: str_(a.target_role),
      target_staff: str_(a.target_staff).toUpperCase(),
      status: 'new',
      fingerprint: fp,
      age_days: num_(a.age_days, 0),
      snooze_until: '',
      repeat_count: 0,
      deeplink: str_(a.deeplink) || (a.file_id ? '#/file/' + str_(a.file_id) : '#/alerts')
    });
    return id;
  } catch (e) {
    logErr_('raiseAlert', e);
    return null;
  }
}

function resolveAlertsForStage_(stageUid, actorId) {
  var open = filter_('Alerts', function (a) {
    return str_(a.stage_uid) === String(stageUid)
        && ['new', 'sent', 'read'].indexOf(str_(a.status)) >= 0
        && ['nudge', 'file_completed'].indexOf(str_(a.kind)) === -1;
  });
  open.forEach(function (a) {
    update_('Alerts', 'alert_id', a.alert_id, {
      status: 'resolved', resolved_at: iso_(now_()), resolved_by: str_(actorId) || 'auto'
    });
  });
  return open.length;
}

/* ───────────────────────────── The scan ──────────────────────────────── */

/**
 * Main escalation pass. Safe to run every 15 minutes.
 * Returns a summary of what it found.
 */
function scanEscalations_() {
  var s = settings_();
  var ts = now_();
  var summary = { scanned: 0, overdue: 0, noUpdate: 0, idle: 0, blocked: 0, gaps: 0, raised: 0 };

  var notifyStaff = truthy_(s['alerts.notify_staff']);
  var escalateDays = num_(s['sla.escalate_to_admin_days'], 1);
  var offices = officeMap_();

  var files = filter_('Files', function (f) { return str_(f.status) === 'active'; });

  files.forEach(function (f) {
    try {
      summary.scanned++;
      var fileId = str_(f.file_id);
      var stages = filter_('FileStages', function (st) { return str_(st.file_id) === fileId; })
                     .sort(function (a, b) { return int_(a.seq) - int_(b.seq); });
      if (!stages.length) return;

      var current = null;
      for (var i = 0; i < stages.length; i++) {
        if (STAGE_CLOSED.indexOf(str_(stages[i].status)) === -1) { current = stages[i]; break; }
      }
      if (!current) return;

      var risk = assessRisk_(f, current, s);
      var officeNm = offices[str_(current.office_id)] ? str_(offices[str_(current.office_id)].name)
                                                      : str_(current.office_id);
      var assignee = str_(f.assigned_to).toUpperCase();
      var ref = str_(f.ref_no);
      var link = '#/file/' + fileId;

      var escLevel = int_(current.escalation_level, 0);
      var escalatedAny = false;

      /**
       * Decide who hears about a problem.
       *
       * `overBy` is how far PAST its own threshold this particular problem
       * has run — not the stage's due date. That distinction matters: a file
       * can sit silent at the DC Office for a week while the stage's 10-day
       * SLA is still comfortably in the future. Measuring against the due
       * date would keep the Admin in the dark exactly when they need telling.
       *
       * With `sla.escalate_to_admin_days` at 0 (the default) the Admin is
       * alerted at the same moment as the staff member.
       */
      function target(overBy) {
        var escalate = !notifyStaff
                    || num_(overBy, 0) >= escalateDays
                    || risk.level === 'critical';
        if (escalate) escalatedAny = true;
        return escalate ? { target_role: 'admin', target_staff: assignee }
                        : { target_staff: assignee };
      }

      /* ── 1. No update at an office (the DC-office case) ──────────────── */
      if (str_(current.status) === 'submitted') {
        var isGovt = offices[str_(current.office_id)] && str_(offices[str_(current.office_id)].kind) === 'govt';
        var limit = isGovt ? num_(s['sla.stale_days_govt'], 3) : num_(s['sla.stale_days'], 2);
        var sinceSubmit = elapsedDays_(parseDate_(current.submitted_at) || parseDate_(current.started_at) || ts, ts, s);
        var sinceTouch = risk.staleDays;
        var quietFor = Math.min(sinceSubmit, sinceTouch);

        if (quietFor >= limit) {
          summary.noUpdate++;
          var t1 = target(quietFor - limit);
          raiseAlert_({
            kind: 'no_update',
            severity: quietFor >= limit * 2 ? 'critical' : 'high',
            file_id: fileId, file_ref: ref, stage_uid: str_(current.stage_uid),
            title: ref + ' — no update from ' + officeNm,
            body: 'Lodged ' + pluralDays_(sinceSubmit) + ' ago at ' + officeNm +
                  (str_(current.ack_no) ? ' (Ack ' + str_(current.ack_no) + ')' : '') +
                  '. Stage: ' + str_(current.stage_name) + '. No status update for ' +
                  pluralDays_(quietFor) + '. Assigned to ' + assignee + '.',
            target_role: t1.target_role, target_staff: t1.target_staff,
            age_days: quietFor,
            fingerprint: 'no_update:' + str_(current.stage_uid),
            deeplink: link
          });
          summary.raised++;
        }
      }

      /* ── 2. Stage overdue against its SLA ────────────────────────────── */
      if (risk.level === 'overdue' || risk.level === 'critical') {
        summary.overdue++;
        var t2 = target(risk.overdueBy);
        raiseAlert_({
          kind: risk.level === 'critical' ? 'stage_critical' : 'stage_overdue',
          severity: risk.level === 'critical' ? 'critical' : 'high',
          file_id: fileId, file_ref: ref, stage_uid: str_(current.stage_uid),
          title: ref + ' — "' + str_(current.stage_name) + '" is ' +
                 pluralDays_(risk.overdueBy) + ' overdue',
          body: 'At ' + officeNm + ' since ' +
                (parseDate_(current.started_at) ? Utilities.formatDate(parseDate_(current.started_at), APP.TZ, 'd MMM') : '—') +
                '. Allowed ' + pluralDays_(risk.sla) + ', taken ' + pluralDays_(risk.elapsed) + '. ' +
                str_(f.title) + ' · ' + assignee + '.',
          target_role: t2.target_role, target_staff: t2.target_staff,
          age_days: risk.overdueBy,
          fingerprint: 'overdue:' + str_(current.stage_uid),
          deeplink: link
        });
        summary.raised++;
      }

      /* ── 3. Stage explicitly blocked by staff ────────────────────────── */
      if (str_(current.status) === 'blocked') {
        summary.blocked++;
        raiseAlert_({
          kind: 'stage_blocked', severity: 'high',
          file_id: fileId, file_ref: ref, stage_uid: str_(current.stage_uid),
          title: ref + ' — blocked at ' + officeNm,
          body: str_(current.stage_name) + ' — ' + (str_(current.remarks) || 'no reason given') +
                '. Raised by ' + assignee + '.',
          target_role: 'admin', target_staff: assignee,
          age_days: risk.elapsed,
          fingerprint: 'blocked:' + str_(current.stage_uid),
          deeplink: link
        });
        summary.raised++;
      }

      /* ── 4. Whole file gone quiet ────────────────────────────────────── */
      var idleLimit = num_(s['sla.idle_file_days'], 5);
      if (risk.staleDays >= idleLimit && str_(current.status) !== 'submitted') {
        summary.idle++;
        raiseAlert_({
          kind: 'file_idle', severity: 'warn',
          file_id: fileId, file_ref: ref, stage_uid: str_(current.stage_uid),
          title: ref + ' — nothing recorded for ' + pluralDays_(risk.staleDays),
          body: 'Still on "' + str_(current.stage_name) + '" at ' + officeNm +
                '. ' + assignee + ' has not updated this file since ' +
                (parseDate_(f.last_activity_at) ? Utilities.formatDate(parseDate_(f.last_activity_at), APP.TZ, 'd MMM') : 'it was opened') + '.',
          target_role: 'admin', target_staff: assignee,
          age_days: risk.staleDays,
          fingerprint: 'idle:' + fileId,
          deeplink: link
        });
        summary.raised++;
      }

      /* ── 5. Structural gap: a mandatory earlier stage left open ──────── */
      var gap = null;
      for (var j = 0; j < stages.length; j++) {
        var st = stages[j];
        if (int_(st.seq) >= int_(current.seq)) break;
        if (truthy_(st.mandatory) && STAGE_CLOSED.indexOf(str_(st.status)) === -1) { gap = st; break; }
      }
      if (gap) {
        summary.gaps++;
        raiseAlert_({
          kind: 'sequence_gap', severity: 'high',
          file_id: fileId, file_ref: ref, stage_uid: str_(gap.stage_uid),
          title: ref + ' — a required step was left behind',
          body: 'Stage ' + int_(gap.seq) + ' "' + str_(gap.stage_name) + '" (' +
                (offices[str_(gap.office_id)] ? str_(offices[str_(gap.office_id)].name) : str_(gap.office_id)) +
                ') is still open, but the file has moved on to stage ' + int_(current.seq) +
                ' "' + str_(current.stage_name) + '". ' + assignee + '.',
          target_role: 'admin', target_staff: assignee,
          age_days: risk.elapsed,
          fingerprint: 'gap:' + str_(gap.stage_uid),
          deeplink: link
        });
        summary.raised++;
      }

      /* ── Record escalation level on the stage ────────────────────────── */
      var newLevel = risk.level === 'critical' ? 3
                   : escalatedAny ? 2
                   : (risk.level === 'ok' ? 0 : 1);
      if (newLevel !== escLevel) {
        update_('FileStages', 'stage_uid', str_(current.stage_uid), { escalation_level: newLevel });
      }

    } catch (e) { logErr_('scanEscalations/file', e); }
  });

  // Target-date overruns on the file as a whole.
  files.forEach(function (f) {
    var target = parseDate_(f.target_date);
    if (!target || target >= ts) return;
    var over = elapsedDays_(target, ts, s);
    raiseAlert_({
      kind: 'target_missed', severity: over > 14 ? 'critical' : 'high',
      file_id: str_(f.file_id), file_ref: str_(f.ref_no),
      title: str_(f.ref_no) + ' — past its promised date by ' + pluralDays_(over),
      body: str_(f.title) + ' was due ' + Utilities.formatDate(target, APP.TZ, 'd MMM yyyy') +
            '. Currently at ' + officeName_(f.current_office) + ' · ' + str_(f.current_stage) + '.',
      target_role: 'admin', target_staff: str_(f.assigned_to),
      age_days: over,
      fingerprint: 'target:' + str_(f.file_id),
      deeplink: '#/file/' + str_(f.file_id)
    });
  });

  scheduledDigests_(s, ts);
  return summary;
}

/* ───────────────────── Daily brief & end-of-day check ────────────────── */

function scheduledDigests_(s, ts) {
  var hour = hourIn_(ts);
  var today = ymd_(ts);

  // Morning brief for the Admin
  if (truthy_(s['alerts.daily_brief']) && hour === int_(s['alerts.daily_brief_hour'], 9)) {
    var st = dashboardStats_();
    var lines = [];
    if (st.overdue) lines.push(st.overdue + ' overdue');
    if (st.noUpdate) lines.push(st.noUpdate + ' with no update');
    if (st.dueToday) lines.push(st.dueToday + ' due today');
    if (!lines.length) lines.push('nothing overdue');
    raiseAlert_({
      kind: 'daily_brief', severity: 'info',
      title: 'Morning brief — ' + st.active + ' live files',
      body: lines.join(' · ') + '. ' + st.atGovt + ' sitting at government offices.',
      target_role: 'admin',
      fingerprint: 'brief:' + today,
      deeplink: '#/attention'
    });
  }

  // End-of-day: who recorded nothing at all today?
  if (truthy_(s['alerts.eod_check']) && hour === int_(s['alerts.eod_hour'], 18)) {
    var staff = filter_('Staff', function (x) {
      return str_(x.status).toLowerCase() !== 'inactive'
          && str_(x.role).toLowerCase() === 'staff';
    });
    var acts = filter_('Activity', function (a) {
      var d = parseDate_(a.ts);
      return d && ymd_(d) === today;
    });
    var touched = {};
    acts.forEach(function (a) { touched[str_(a.actor_id).toUpperCase()] = true; });

    var silent = [];
    staff.forEach(function (x) {
      var id = str_(x.staff_id).toUpperCase();
      var load = filter_('Files', function (f) {
        return str_(f.status) === 'active' && str_(f.assigned_to).toUpperCase() === id;
      }).length;
      if (load > 0 && !touched[id]) silent.push(str_(x.name) + ' (' + id + ', ' + load + ' files)');
    });

    if (silent.length) {
      raiseAlert_({
        kind: 'eod_no_update', severity: 'warn',
        title: silent.length + ' staff recorded no update today',
        body: silent.join('; ') + '.',
        target_role: 'admin',
        fingerprint: 'eod:' + today,
        deeplink: '#/team'
      });
    }
  }
}

/* ───────────────────────────── Nudge ─────────────────────────────────── */

function nudgeStaff_(ctx, p) {
  requireRole_(ctx, 'manager');
  var fileId = str_(p.fileId);
  var f = findBy_('Files', 'file_id', fileId);
  if (!f) return fail_('NOT_FOUND', 'File not found.');

  var to = str_(p.staffId || f.assigned_to).toUpperCase();
  if (!to) return fail_('BAD_INPUT', 'No staff member to nudge.');

  var message = str_(p.message).trim() ||
    'Please update the status of this file — it is at ' + officeName_(f.current_office) + '.';

  raiseAlert_({
    kind: 'nudge', severity: 'high',
    file_id: fileId, file_ref: str_(f.ref_no),
    title: ctx.user.name + ' is asking about ' + str_(f.ref_no),
    body: message + ' · ' + str_(f.current_stage),
    target_staff: to,
    fingerprint: 'nudge:' + fileId + ':' + to + ':' + Date.now(),
    deeplink: '#/file/' + fileId
  });

  var stage = findOne_('FileStages', function (st) {
    return str_(st.file_id) === fileId && STAGE_CLOSED.indexOf(str_(st.status)) === -1;
  });
  if (stage) {
    update_('FileStages', 'stage_uid', stage.stage_uid, {
      last_nudge_at: iso_(now_()), nudge_count: int_(stage.nudge_count) + 1
    });
  }

  logActivity_({
    file_id: fileId, actor_id: ctx.user.staffId, actor_name: ctx.user.name,
    action: 'nudge_sent', to_val: to, note: message
  });

  return ok_({ sent: true, to: to });
}

/* ───────────────────────────── Alert reads ───────────────────────────── */

function alertDto_(a) {
  return {
    alertId: str_(a.alert_id),
    ts: iso_(parseDate_(a.ts)),
    kind: str_(a.kind),
    severity: str_(a.severity),
    fileId: str_(a.file_id),
    fileRef: str_(a.file_ref),
    stageUid: str_(a.stage_uid),
    title: str_(a.title),
    body: str_(a.body),
    targetRole: str_(a.target_role),
    targetStaff: str_(a.target_staff),
    status: str_(a.status),
    ageDays: num_(a.age_days),
    snoozeUntil: iso_(parseDate_(a.snooze_until)),
    sentAt: iso_(parseDate_(a.sent_at)),
    readAt: iso_(parseDate_(a.read_at)),
    repeatCount: int_(a.repeat_count),
    deeplink: str_(a.deeplink)
  };
}

function alertsFor_(user) {
  var isAdmin = roleRank_(user.role) >= ROLES.manager;
  var me = str_(user.staffId).toUpperCase();
  return filter_('Alerts', function (a) {
    if (str_(a.target_staff).toUpperCase() === me) return true;
    if (isAdmin && str_(a.target_role) === 'admin') return true;
    return false;
  });
}

function alertsList_(ctx, p) {
  requireRole_(ctx, 'staff');
  p = p || {};
  var ts = now_();
  var rows = alertsFor_(ctx.user).filter(function (a) {
    if (p.status) return str_(a.status) === str_(p.status);
    if (p.includeResolved) return true;
    if (['resolved', 'dismissed'].indexOf(str_(a.status)) >= 0) return false;
    var sn = parseDate_(a.snooze_until);
    if (sn && sn > ts) return false;
    return true;
  });
  rows.sort(function (a, b) {
    var sa = SEVERITY_RANK[str_(a.severity)] || 0, sb = SEVERITY_RANK[str_(b.severity)] || 0;
    if (sa !== sb) return sb - sa;
    return str_(b.ts).localeCompare(str_(a.ts));
  });
  var limit = int_(p.limit, 200);
  var unread = rows.filter(function (a) { return ['new', 'sent'].indexOf(str_(a.status)) >= 0; }).length;
  return ok_({ alerts: rows.slice(0, limit).map(alertDto_), unread: unread, total: rows.length });
}

function alertAction_(ctx, p) {
  requireRole_(ctx, 'staff');
  var ids = p.alertIds || (p.alertId ? [p.alertId] : []);
  if (!ids.length) return fail_('BAD_INPUT', 'No alert selected.');
  var action = str_(p.action);
  var ts = now_();
  var n = 0;

  ids.forEach(function (id) {
    var a = findBy_('Alerts', 'alert_id', id);
    if (!a) return;
    var mine = str_(a.target_staff).toUpperCase() === ctx.user.staffId.toUpperCase()
            || (roleRank_(ctx.user.role) >= ROLES.manager && str_(a.target_role) === 'admin');
    if (!mine) return;

    if (action === 'read') {
      update_('Alerts', 'alert_id', id, { status: 'read', read_at: iso_(ts) });
    } else if (action === 'resolve' || action === 'dismiss') {
      update_('Alerts', 'alert_id', id, {
        status: action === 'resolve' ? 'resolved' : 'dismissed',
        resolved_at: iso_(ts), resolved_by: ctx.user.staffId
      });
    } else if (action === 'snooze') {
      var hours = num_(p.hours, 24);
      update_('Alerts', 'alert_id', id, {
        status: 'read', snooze_until: iso_(new Date(ts.getTime() + hours * 3600000))
      });
    }
    n++;
  });
  return ok_({ updated: n });
}

/* ───────────────────── Push delivery queue (for Netlify) ─────────────── */

/**
 * Returns alerts that still need to be pushed, together with the device
 * subscriptions they should go to. Called by the Netlify scheduled function,
 * which does the actual Web Push encryption and delivery.
 */
function pendingPushes_(p) {
  var s = settings_();
  if (!truthy_(s['alerts.push_enabled'])) return ok_({ messages: [], reason: 'push_disabled' });

  var ts = now_();
  var hour = hourIn_(ts);
  var qs = int_(s['alerts.quiet_start'], 22), qe = int_(s['alerts.quiet_end'], 7);
  var inQuiet = qs === qe ? false : (qs < qe ? (hour >= qs && hour < qe) : (hour >= qs || hour < qe));

  var subs = filter_('PushSubs', function (x) { return truthy_(x.active); });
  var byStaff = {};
  subs.forEach(function (x) {
    var k = str_(x.staff_id).toUpperCase();
    (byStaff[k] = byStaff[k] || []).push(x);
  });

  var staff = readTable_('Staff');
  var adminIds = staff.filter(function (x) {
    return roleRank_(x.role) >= ROLES.manager && str_(x.status).toLowerCase() !== 'inactive';
  }).map(function (x) { return str_(x.staff_id).toUpperCase(); });

  var notifyOff = {};
  staff.forEach(function (x) {
    if (!truthy_(x.notify_push)) notifyOff[str_(x.staff_id).toUpperCase()] = true;
  });

  var pending = filter_('Alerts', function (a) { return str_(a.status) === 'new'; });
  var messages = [];
  var handled = [];

  pending.forEach(function (a) {
    var sev = str_(a.severity);
    // Quiet hours hold everything back except genuine emergencies.
    if (inQuiet && SEVERITY_RANK[sev] < 3) return;

    var sn = parseDate_(a.snooze_until);
    if (sn && sn > ts) return;

    var recipients = {};
    if (str_(a.target_staff)) recipients[str_(a.target_staff).toUpperCase()] = true;
    if (str_(a.target_role) === 'admin') adminIds.forEach(function (id) { recipients[id] = true; });

    var devices = [];
    Object.keys(recipients).forEach(function (id) {
      if (notifyOff[id]) return;
      (byStaff[id] || []).forEach(function (sub) {
        devices.push({
          subId: str_(sub.sub_id),
          endpoint: str_(sub.endpoint),
          p256dh: str_(sub.p256dh),
          auth: str_(sub.auth)
        });
      });
    });

    handled.push(str_(a.alert_id));
    if (!devices.length) return;

    messages.push({
      alertId: str_(a.alert_id),
      severity: sev,
      kind: str_(a.kind),
      title: str_(a.title),
      body: str_(a.body),
      tag: str_(a.fingerprint),
      url: str_(a.deeplink),
      fileRef: str_(a.file_ref),
      requireInteraction: SEVERITY_RANK[sev] >= 2,
      devices: devices
    });
  });

  return ok_({
    messages: messages,
    markIds: handled,
    inQuiet: inQuiet,
    serverTime: iso_(ts)
  });
}

/** Called back by the Netlify function once delivery has been attempted. */
function markPushed_(p) {
  var ok = p.delivered || [];
  var gone = p.expired || [];
  var ts = iso_(now_());

  ok.forEach(function (id) {
    var a = findBy_('Alerts', 'alert_id', id);
    if (a && str_(a.status) === 'new') update_('Alerts', 'alert_id', id, { status: 'sent', sent_at: ts });
  });
  (p.markIds || []).forEach(function (id) {
    var a = findBy_('Alerts', 'alert_id', id);
    if (a && str_(a.status) === 'new') update_('Alerts', 'alert_id', id, { status: 'sent', sent_at: ts });
  });
  gone.forEach(function (subId) {
    update_('PushSubs', 'sub_id', subId, { active: '', fail_count: 99 });
  });
  (p.okSubs || []).forEach(function (subId) {
    update_('PushSubs', 'sub_id', subId, { last_ok: ts, fail_count: 0 });
  });

  return ok_({ marked: ok.length, expired: gone.length });
}

/* ───────────────────────── Push subscriptions ────────────────────────── */

function pushSubscribe_(ctx, p) {
  requireRole_(ctx, 'staff');
  var endpoint = str_(p.endpoint);
  if (!endpoint) return fail_('BAD_INPUT', 'Missing push endpoint.');

  var existing = findOne_('PushSubs', function (x) { return str_(x.endpoint) === endpoint; });
  if (existing) {
    update_('PushSubs', 'sub_id', existing.sub_id, {
      staff_id: ctx.user.staffId, p256dh: str_(p.p256dh), auth: str_(p.auth),
      active: 'true', fail_count: 0, device: str_(p.device).substring(0, 80),
      user_agent: str_(p.userAgent).substring(0, 200)
    });
    return ok_({ subId: str_(existing.sub_id), renewed: true });
  }

  var id = uid_('sub');
  insert_('PushSubs', {
    sub_id: id, staff_id: ctx.user.staffId, endpoint: endpoint,
    p256dh: str_(p.p256dh), auth: str_(p.auth),
    device: str_(p.device).substring(0, 80),
    user_agent: str_(p.userAgent).substring(0, 200),
    created_at: iso_(now_()), fail_count: 0, active: 'true'
  });
  update_('Staff', 'staff_id', ctx.user.staffId, { notify_push: 'true' });
  return ok_({ subId: id, renewed: false });
}

function pushUnsubscribe_(ctx, p) {
  requireRole_(ctx, 'staff');
  var endpoint = str_(p.endpoint);
  var sub = findOne_('PushSubs', function (x) { return str_(x.endpoint) === endpoint; });
  if (sub) update_('PushSubs', 'sub_id', sub.sub_id, { active: '' });
  return ok_({ removed: !!sub });
}

/** Fire a one-off test notification to the caller's own devices. */
function pushTest_(ctx, p) {
  requireRole_(ctx, 'staff');
  raiseAlert_({
    kind: 'test', severity: 'high',
    title: 'Bhumi Track test alert',
    body: 'Push notifications are working on this device. You will be alerted here when a file stalls.',
    target_staff: ctx.user.staffId,
    fingerprint: 'test:' + ctx.user.staffId + ':' + Date.now(),
    deeplink: '#/alerts'
  });
  return ok_({ queued: true });
}
