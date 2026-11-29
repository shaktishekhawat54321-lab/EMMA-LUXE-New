/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  BHUMI TRACK — HTTP API
 * ═══════════════════════════════════════════════════════════════════════════
 *  One entry point. Every call carries the shared secret (proving it came
 *  from our Netlify function and not from a browser poking at the URL) and,
 *  for everything except login, a session token.
 * ═══════════════════════════════════════════════════════════════════════════
 */

function doGet(e) {
  // A plain browser visit should reveal nothing at all.
  var action = e && e.parameter ? str_(e.parameter.action) : '';
  if (action === 'ping') return jsonOut_(ok_({ app: APP.NAME, version: APP.VERSION, ts: iso_(now_()) }));
  return jsonOut_(fail_('METHOD', 'This endpoint accepts POST requests only.'));
}

function doPost(e) {
  var body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return jsonOut_(fail_('BAD_JSON', 'Malformed request.'));
  }
  return jsonOut_(handle_(body));
}

function handle_(body) {
  var action = str_(body.action);
  var p = body.payload || {};

  try {
    // ── Shared-secret gate ────────────────────────────────────────────────
    var expected = PropertiesService.getScriptProperties().getProperty(APP.SHARED_SECRET_PROP);
    if (expected) {
      if (!constantTimeEquals_(str_(body.key), expected)) {
        return fail_('FORBIDDEN', 'Request rejected.');
      }
    }

    if (action === 'health') {
      return ok_({
        app: APP.NAME, version: APP.VERSION, ts: iso_(now_()),
        installed: !!PropertiesService.getScriptProperties().getProperty(APP.SHEET_ID_PROP),
        staffCount: readTable_('Staff').length
      });
    }

    // ── Machine-to-machine actions (Netlify scheduled function) ──────────
    if (action === 'cron.scan') {
      var summary = withLock_(function () {
        recomputeAll_();
        return scanEscalations_();
      });
      return ok_(summary);
    }
    if (action === 'cron.pending') return pendingPushes_(p);
    if (action === 'cron.marked')  return markPushed_(p);

    // ── Unauthenticated ──────────────────────────────────────────────────
    if (action === 'auth.login') return authLogin_(p);

    // ── Everything else needs a session ──────────────────────────────────
    var ctx = resolveSession_(str_(body.token));
    if (!ctx) return fail_('UNAUTHENTICATED', 'Your session has expired. Please sign in again.');
    touchSession_(ctx);

    switch (action) {
      /* auth + profile */
      case 'auth.me':          return ok_({ user: ctx.user, settings: publicSettings_(settings_()) });
      case 'auth.logout':      return authLogout_(ctx);
      case 'auth.changePin':   return authChangePin_(ctx, p);
      case 'profile.update':   return profileUpdate_(ctx, p);

      /* catalogue */
      case 'catalogue':        return catalogue_(ctx);
      case 'stageTemplates':   return stageTemplates_(ctx, p);

      /* files */
      case 'files.list':       return fileList_(ctx, p);
      case 'files.get':        return fileGet_(ctx, p);
      case 'files.create':     return fileCreate_(ctx, p);
      case 'files.update':     return fileUpdate_(ctx, p);
      case 'files.delete':     return fileDelete_(ctx, p);

      /* stages */
      case 'stages.update':    return stageUpdate_(ctx, p);
      case 'stages.add':       return stageAdd_(ctx, p);
      case 'stages.remove':    return stageRemove_(ctx, p);

      /* collaboration */
      case 'comments.add':     return commentAdd_(ctx, p);
      case 'nudge':            return nudgeStaff_(ctx, p);

      /* alerts */
      case 'alerts.list':      return alertsList_(ctx, p);
      case 'alerts.action':    return alertAction_(ctx, p);

      /* push */
      case 'push.subscribe':   return pushSubscribe_(ctx, p);
      case 'push.unsubscribe': return pushUnsubscribe_(ctx, p);
      case 'push.test':        return pushTest_(ctx, p);

      /* clients */
      case 'clients.list':     return clientsList_(ctx, p);
      case 'clients.save':     return clientSave_(ctx, p);
      case 'clients.delete':   return clientDelete_(ctx, p);

      /* staff administration */
      case 'staff.list':       return staffList_(ctx);
      case 'staff.create':     return staffCreate_(ctx, p);
      case 'staff.update':     return staffUpdate_(ctx, p);
      case 'staff.resetPin':   return staffResetPin_(ctx, p);
      case 'staff.sessions':   return staffSessions_(ctx, p);
      case 'staff.revoke':     return staffRevokeSessions_(ctx, p);

      /* dashboards & reports */
      case 'dashboard':        return dashboard_(ctx, p);
      case 'reports':          return reports_(ctx, p);
      case 'export.csv':       return exportCsv_(ctx, p);
      case 'search':           return search_(ctx, p);

      /* settings & workflow authoring */
      case 'settings.all':     return settingsAll_(ctx);
      case 'settings.save':    return settingsSave_(ctx, p);
      case 'workTypes.save':   return workTypeSave_(ctx, p);
      case 'workTypes.delete': return workTypeDelete_(ctx, p);
      case 'templates.save':   return templatesSave_(ctx, p);
      case 'offices.save':     return officeSave_(ctx, p);
      case 'offices.delete':   return officeDelete_(ctx, p);
      case 'holidays.save':    return holidaysSave_(ctx, p);
      case 'activity.list':    return activityList_(ctx, p);

      default:
        return fail_('UNKNOWN_ACTION', 'Unknown action: ' + action);
    }
  } catch (err) {
    logErr_('handle:' + action, err);
    var code = err && err.code ? err.code : 'SERVER_ERROR';
    return fail_(code, (err && err.message) || 'Something went wrong on the server.');
  }
}

/* ═══════════════════════════ CLIENTS ═══════════════════════════════════ */

function clientDto_(c) {
  return {
    clientId: str_(c.client_id), name: str_(c.name), partyRole: str_(c.party_role),
    phone: str_(c.phone), altPhone: str_(c.alt_phone), email: str_(c.email),
    address: str_(c.address), village: str_(c.village), mouza: str_(c.mouza),
    circle: str_(c.circle), district: str_(c.district),
    idType: str_(c.id_type), idNumber: str_(c.id_number), notes: str_(c.notes),
    createdAt: iso_(parseDate_(c.created_at))
  };
}

function clientsList_(ctx, p) {
  requireRole_(ctx, 'staff');
  var q = str_(p && p.q).toLowerCase().trim();
  var rows = readTable_('Clients');
  var files = readTable_('Files');
  var counts = {};
  files.forEach(function (f) {
    var id = str_(f.client_id);
    if (!id) return;
    counts[id] = counts[id] || { total: 0, active: 0 };
    counts[id].total++;
    if (str_(f.status) === 'active') counts[id].active++;
  });
  var out = rows.filter(function (c) {
    if (!q) return true;
    return [c.name, c.phone, c.village, c.mouza, c.id_number].join(' ').toLowerCase().indexOf(q) >= 0;
  }).map(function (c) {
    var d = clientDto_(c);
    d.fileCount = counts[d.clientId] ? counts[d.clientId].total : 0;
    d.activeCount = counts[d.clientId] ? counts[d.clientId].active : 0;
    return d;
  }).sort(function (a, b) { return a.name.localeCompare(b.name); });
  return ok_({ clients: out });
}

function clientSave_(ctx, p) {
  requireRole_(ctx, 'staff');
  var name = str_(p.name).trim();
  if (!name) return fail_('BAD_INPUT', 'Client name is required.');

  var fields = {
    name: name, party_role: str_(p.partyRole), phone: str_(p.phone),
    alt_phone: str_(p.altPhone), email: str_(p.email), address: str_(p.address),
    village: str_(p.village), mouza: str_(p.mouza), circle: str_(p.circle),
    district: str_(p.district), id_type: str_(p.idType), id_number: str_(p.idNumber),
    notes: str_(p.notes)
  };

  if (p.clientId) {
    if (!findBy_('Clients', 'client_id', str_(p.clientId))) return fail_('NOT_FOUND', 'Client not found.');
    update_('Clients', 'client_id', str_(p.clientId), fields);
    return ok_({ clientId: str_(p.clientId), updated: true });
  }
  var id = uid_('cli');
  fields.client_id = id;
  fields.created_at = iso_(now_());
  fields.created_by = ctx.user.staffId;
  insert_('Clients', fields);
  return ok_({ clientId: id, created: true });
}

function clientDelete_(ctx, p) {
  requireRole_(ctx, 'manager');
  var id = str_(p.clientId);
  var inUse = filter_('Files', function (f) { return str_(f.client_id) === id; }).length;
  if (inUse) return fail_('IN_USE', 'This client has ' + inUse + ' file(s). Remove or reassign them first.');
  return ok_({ deleted: remove_('Clients', 'client_id', id) });
}

/* ═══════════════════════════ SETTINGS ══════════════════════════════════ */

function settingsAll_(ctx) {
  requireRole_(ctx, 'staff');
  var isAdmin = roleRank_(ctx.user.role) >= ROLES.admin;
  var rows = readTable_('Settings')
    .filter(function (r) { return str_(r.group) !== '_hidden'; })
    .map(function (r) {
      var value = str_(r.value);
      if (str_(r.type) === 'secret' && !isAdmin) value = value ? '••••••••' : '';
      return {
        key: str_(r.key), value: value, type: str_(r.type) || 'text',
        group: str_(r.group), label: str_(r.label) || str_(r.key),
        help: str_(r.help),
        options: str_(r.options) ? str_(r.options).split('|') : [],
        sort: int_(r.sort)
      };
    });

  var groups = {};
  rows.forEach(function (r) { (groups[r.group] = groups[r.group] || []).push(r); });

  return ok_({
    groups: groups,
    canEdit: isAdmin,
    workTypes: readTable_('WorkTypes').sort(function (a, b) { return int_(a.sort) - int_(b.sort); })
                 .map(function (t) {
                   return { typeId: str_(t.type_id), name: str_(t.name), short: str_(t.short),
                            category: str_(t.category), description: str_(t.description),
                            icon: str_(t.icon), colour: str_(t.colour),
                            slaDays: int_(t.default_sla_days), fee: num_(t.default_fee),
                            active: truthy_(t.active), sort: int_(t.sort) };
                 }),
    offices: readTable_('Offices').sort(function (a, b) { return int_(a.sort) - int_(b.sort); })
               .map(function (o) {
                 return { officeId: str_(o.office_id), name: str_(o.name), short: str_(o.short),
                          kind: str_(o.kind), address: str_(o.address),
                          contact: str_(o.contact_person), phone: str_(o.phone),
                          typicalDays: int_(o.typical_days), colour: str_(o.colour),
                          icon: str_(o.icon), active: truthy_(o.active), sort: int_(o.sort) };
               }),
    templates: readTable_('StageTemplates')
                 .sort(function (a, b) { return str_(a.type_id).localeCompare(str_(b.type_id)) || int_(a.seq) - int_(b.seq); })
                 .map(templateDto_),
    holidays: readTable_('Holidays').map(function (h) {
      return { date: str_(h.date).substring(0, 10), name: str_(h.name), kind: str_(h.kind) };
    })
  });
}

function settingsSave_(ctx, p) {
  requireRole_(ctx, 'admin');
  var changes = p.changes || {};
  var n = 0;
  Object.keys(changes).forEach(function (k) {
    var v = changes[k];
    if (typeof v === 'boolean') v = v ? 'true' : 'false';
    var existing = findBy_('Settings', 'key', k);
    if (existing && str_(existing.type) === 'secret' && str_(v) === '••••••••') return;
    saveSetting_(k, str_(v), ctx.user.staffId);
    n++;
  });
  _settingsCache = null;
  logActivity_({
    actor_id: ctx.user.staffId, actor_name: ctx.user.name,
    action: 'settings_changed', to_val: Object.keys(changes).join(', ').substring(0, 280),
    channel: 'admin'
  });
  return ok_({ saved: n });
}

/* ════════════════════ WORK TYPES & STAGE TEMPLATES ═════════════════════ */

function workTypeSave_(ctx, p) {
  requireRole_(ctx, 'admin');
  var name = str_(p.name).trim();
  if (!name) return fail_('BAD_INPUT', 'Work type name is required.');

  var typeId = str_(p.typeId).trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  var fields = {
    name: name, short: str_(p.short) || name.substring(0, 14),
    category: str_(p.category) || 'General', description: str_(p.description),
    icon: str_(p.icon) || 'file-text', colour: str_(p.colour) || '#6366f1',
    default_sla_days: int_(p.slaDays, 30), default_fee: num_(p.fee, 0),
    active: (p.active === undefined || truthy_(p.active)) ? 'true' : '',
    sort: int_(p.sort, 99)
  };

  if (typeId && findBy_('WorkTypes', 'type_id', typeId)) {
    update_('WorkTypes', 'type_id', typeId, fields);
    logActivity_({ actor_id: ctx.user.staffId, actor_name: ctx.user.name,
                   action: 'worktype_updated', to_val: typeId, channel: 'admin' });
    return ok_({ typeId: typeId, updated: true });
  }

  var newId = typeId || slug_(name).toUpperCase().replace(/-/g, '_').substring(0, 24);
  if (findBy_('WorkTypes', 'type_id', newId)) newId = newId + '_' + Math.floor(Math.random() * 900 + 100);
  fields.type_id = newId;
  insert_('WorkTypes', fields);

  // Seed a minimal, sensible stage set so the type is immediately usable.
  if (p.seedStages !== false) {
    var seed = [
      ['Document intake & verification', 'OFFICE', 2, 1, 0, 1, ''],
      ['Application prepared', 'OFFICE', 2, 1, 0, 1, ''],
      ['Submitted to office', 'CIRCLE', 1, 1, 1, 1, 'Record the acknowledgement number'],
      ['Office processing', 'CIRCLE', 10, 1, 0, 1, ''],
      ['Outcome collected', 'CIRCLE', 3, 1, 0, 1, ''],
      ['Handover to client', 'ARCHIVE', 1, 1, 0, 0, '']
    ];
    insertMany_('StageTemplates', seed.map(function (r, i) {
      return {
        template_id: uid_('tpl'), type_id: newId, seq: i + 1, stage_name: r[0],
        office_id: r[1], sla_days: r[2], warn_days: Math.max(1, Math.round(r[2] * 0.7)),
        mandatory: r[3] ? 'true' : '', requires_ack: r[4] ? 'true' : '',
        requires_remark: '', blocks_next: r[5] ? 'true' : '', hint: r[6], active: 'true'
      };
    }));
  }

  logActivity_({ actor_id: ctx.user.staffId, actor_name: ctx.user.name,
                 action: 'worktype_created', to_val: newId + ' · ' + name, channel: 'admin' });
  return ok_({ typeId: newId, created: true });
}

function workTypeDelete_(ctx, p) {
  requireRole_(ctx, 'admin');
  var typeId = str_(p.typeId);
  var inUse = filter_('Files', function (f) { return str_(f.type_id) === typeId; }).length;
  if (inUse) {
    update_('WorkTypes', 'type_id', typeId, { active: '' });
    return ok_({ deactivated: true, inUse: inUse,
                 message: 'This work type is used by ' + inUse + ' file(s), so it has been hidden rather than deleted.' });
  }
  removeWhere_('StageTemplates', function (t) { return str_(t.type_id) === typeId; });
  remove_('WorkTypes', 'type_id', typeId);
  return ok_({ deleted: true });
}

/** Replace the complete stage template set for one work type. */
function templatesSave_(ctx, p) {
  requireRole_(ctx, 'admin');
  var typeId = str_(p.typeId);
  if (!findBy_('WorkTypes', 'type_id', typeId)) return fail_('NOT_FOUND', 'Work type not found.');
  var stages = p.stages || [];
  if (!stages.length) return fail_('BAD_INPUT', 'A work type needs at least one stage.');

  return withLock_(function () {
    removeWhere_('StageTemplates', function (t) { return str_(t.type_id) === typeId; });
    insertMany_('StageTemplates', stages.map(function (st, i) {
      var sla = int_(st.slaDays, 2);
      return {
        template_id: str_(st.templateId) || uid_('tpl'),
        type_id: typeId,
        seq: i + 1,
        stage_name: str_(st.stageName).trim() || ('Stage ' + (i + 1)),
        office_id: str_(st.officeId) || 'OFFICE',
        sla_days: sla,
        warn_days: int_(st.warnDays, Math.max(1, Math.round(sla * 0.7))),
        mandatory: truthy_(st.mandatory) ? 'true' : '',
        requires_ack: truthy_(st.requiresAck) ? 'true' : '',
        requires_remark: truthy_(st.requiresRemark) ? 'true' : '',
        blocks_next: truthy_(st.blocksNext) ? 'true' : '',
        hint: str_(st.hint),
        active: (st.active === undefined || truthy_(st.active)) ? 'true' : ''
      };
    }));
    logActivity_({ actor_id: ctx.user.staffId, actor_name: ctx.user.name,
                   action: 'workflow_edited', to_val: typeId,
                   note: stages.length + ' stages', channel: 'admin' });
    return ok_({ saved: stages.length });
  });
}

/* ═══════════════════════════ OFFICES ═══════════════════════════════════ */

function officeSave_(ctx, p) {
  requireRole_(ctx, 'admin');
  var name = str_(p.name).trim();
  if (!name) return fail_('BAD_INPUT', 'Office name is required.');
  var fields = {
    name: name, short: str_(p.short) || name.substring(0, 10),
    kind: ['internal', 'party', 'govt', 'external'].indexOf(str_(p.kind)) >= 0 ? str_(p.kind) : 'external',
    address: str_(p.address), contact_person: str_(p.contact), phone: str_(p.phone),
    typical_days: int_(p.typicalDays, 5), colour: str_(p.colour) || '#64748b',
    icon: str_(p.icon) || 'building',
    active: (p.active === undefined || truthy_(p.active)) ? 'true' : '',
    sort: int_(p.sort, 50), notes: str_(p.notes)
  };
  var id = str_(p.officeId).trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  if (id && findBy_('Offices', 'office_id', id)) {
    update_('Offices', 'office_id', id, fields);
    return ok_({ officeId: id, updated: true });
  }
  var newId = id || slug_(name).toUpperCase().replace(/-/g, '_').substring(0, 20);
  if (findBy_('Offices', 'office_id', newId)) newId += '_' + Math.floor(Math.random() * 900 + 100);
  fields.office_id = newId;
  insert_('Offices', fields);
  return ok_({ officeId: newId, created: true });
}

function officeDelete_(ctx, p) {
  requireRole_(ctx, 'admin');
  var id = str_(p.officeId);
  var inUse = filter_('StageTemplates', function (t) { return str_(t.office_id) === id; }).length
            + filter_('FileStages', function (t) { return str_(t.office_id) === id; }).length;
  if (inUse) {
    update_('Offices', 'office_id', id, { active: '' });
    return ok_({ deactivated: true, inUse: inUse });
  }
  return ok_({ deleted: remove_('Offices', 'office_id', id) });
}

/* ═══════════════════════════ HOLIDAYS ══════════════════════════════════ */

function holidaysSave_(ctx, p) {
  requireRole_(ctx, 'admin');
  var rows = (p.holidays || []).filter(function (h) { return h && h.date; }).map(function (h) {
    return { date: str_(h.date).substring(0, 10), name: str_(h.name), kind: str_(h.kind) || 'holiday' };
  });
  replaceTable_('Holidays', rows);
  _holidayCache = null;
  return ok_({ saved: rows.length });
}

/* ═══════════════════════════ ACTIVITY ══════════════════════════════════ */

function activityList_(ctx, p) {
  requireRole_(ctx, 'staff');
  p = p || {};
  var isStaff = roleRank_(ctx.user.role) < ROLES.manager;
  var me = ctx.user.staffId.toUpperCase();
  var rows = readTable_('Activity').filter(function (a) {
    if (isStaff && str_(a.actor_id).toUpperCase() !== me) return false;
    if (p.fileId && str_(a.file_id) !== str_(p.fileId)) return false;
    if (p.actorId && str_(a.actor_id).toUpperCase() !== str_(p.actorId).toUpperCase()) return false;
    if (p.since) { var d = parseDate_(a.ts); if (!d || d < parseDate_(p.since)) return false; }
    return true;
  }).sort(function (a, b) { return str_(b.ts).localeCompare(str_(a.ts)); });

  var files = {};
  readTable_('Files').forEach(function (f) { files[str_(f.file_id)] = str_(f.ref_no); });

  return ok_({
    activity: rows.slice(0, int_(p.limit, 150)).map(function (a) {
      return {
        id: str_(a.activity_id), ts: iso_(parseDate_(a.ts)),
        fileId: str_(a.file_id), fileRef: files[str_(a.file_id)] || '',
        actorId: str_(a.actor_id), actorName: str_(a.actor_name),
        action: str_(a.action), field: str_(a.field),
        from: str_(a.from_val), to: str_(a.to_val), note: str_(a.note),
        channel: str_(a.channel)
      };
    }),
    total: rows.length
  });
}
