/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  BHUMI TRACK — Workflow engine
 * ═══════════════════════════════════════════════════════════════════════════
 *  A File is an instance of a Work Type. On creation the Work Type's stage
 *  template is materialised into FileStages rows, so later edits to the
 *  template never rewrite history on files already in flight.
 *
 *  The two rules that solve the problems this system was built for:
 *
 *   • SEQUENCE GATE  — a stage flagged `blocks_next` must be closed before
 *     the following stage may start. This is what makes it impossible to
 *     record "Affidavit done" and quietly skip Notary and the Co-Pattadar
 *     signature.
 *
 *   • HOLDING CLOCK  — the moment a stage is marked `submitted`, the file is
 *     recorded as physically sitting at that office and a clock starts. The
 *     escalation engine (05_Alerts.gs) reads that clock.
 * ═══════════════════════════════════════════════════════════════════════════
 */

var STAGE_OPEN = ['pending', 'in_progress', 'submitted', 'blocked'];
var STAGE_CLOSED = ['completed', 'skipped'];

/* ───────────────────────────── Activity log ───────────────────────────── */

function logActivity_(entry) {
  try {
    insert_('Activity', {
      activity_id: uid_('act'),
      ts: iso_(now_()),
      file_id: str_(entry.file_id),
      stage_uid: str_(entry.stage_uid),
      actor_id: str_(entry.actor_id),
      actor_name: str_(entry.actor_name),
      action: str_(entry.action),
      field: str_(entry.field),
      from_val: str_(entry.from_val).substring(0, 300),
      to_val: str_(entry.to_val).substring(0, 300),
      note: str_(entry.note).substring(0, 800),
      channel: str_(entry.channel) || 'app'
    });
  } catch (e) { logErr_('logActivity', e); }
}

/* ───────────────────────────── Catalogue reads ────────────────────────── */

function officeMap_() {
  var m = {};
  readTable_('Offices').forEach(function (o) { m[str_(o.office_id)] = o; });
  return m;
}

function officeName_(id) {
  var o = findBy_('Offices', 'office_id', id);
  return o ? str_(o.name) : str_(id);
}

function workTypeMap_() {
  var m = {};
  readTable_('WorkTypes').forEach(function (t) { m[str_(t.type_id)] = t; });
  return m;
}

function catalogue_(ctx) {
  var s = settings_();
  return ok_({
    offices: readTable_('Offices')
      .filter(function (o) { return truthy_(o.active); })
      .sort(function (a, b) { return int_(a.sort) - int_(b.sort); })
      .map(function (o) {
        return {
          id: str_(o.office_id), name: str_(o.name), short: str_(o.short),
          kind: str_(o.kind), colour: str_(o.colour), icon: str_(o.icon),
          typicalDays: int_(o.typical_days), contact: str_(o.contact_person),
          phone: str_(o.phone), address: str_(o.address)
        };
      }),
    workTypes: readTable_('WorkTypes')
      .filter(function (t) { return truthy_(t.active); })
      .sort(function (a, b) { return int_(a.sort) - int_(b.sort); })
      .map(function (t) {
        return {
          id: str_(t.type_id), name: str_(t.name), short: str_(t.short),
          category: str_(t.category), description: str_(t.description),
          icon: str_(t.icon), colour: str_(t.colour),
          slaDays: int_(t.default_sla_days), fee: num_(t.default_fee),
          stageCount: filter_('StageTemplates', function (st) {
            return str_(st.type_id) === str_(t.type_id) && truthy_(st.active);
          }).length
        };
      }),
    landClasses: LAND_CLASSES,
    pattaTypes: PATTA_TYPES,
    partyRoles: PARTY_ROLES,
    priorities: PRIORITIES,
    stageStatuses: STAGE_STATUS,
    fileStatuses: FILE_STATUS,
    settings: publicSettings_(s)
  });
}

/** Settings that are safe to expose to every signed-in user. */
function publicSettings_(s) {
  var out = {};
  Object.keys(s).forEach(function (k) {
    if (k.indexOf('_meta.') === 0) return;
    if (k.indexOf('telegram_token') >= 0) return;
    out[k] = s[k];
  });
  return out;
}

function stageTemplates_(ctx, p) {
  var typeId = str_(p && p.typeId);
  var rows = readTable_('StageTemplates').filter(function (st) {
    return (!typeId || str_(st.type_id) === typeId);
  }).sort(function (a, b) {
    return str_(a.type_id).localeCompare(str_(b.type_id)) || int_(a.seq) - int_(b.seq);
  });
  return ok_(rows.map(templateDto_));
}

function templateDto_(st) {
  return {
    templateId: str_(st.template_id), typeId: str_(st.type_id), seq: int_(st.seq),
    stageName: str_(st.stage_name), officeId: str_(st.office_id),
    slaDays: int_(st.sla_days), warnDays: int_(st.warn_days),
    mandatory: truthy_(st.mandatory), requiresAck: truthy_(st.requires_ack),
    requiresRemark: truthy_(st.requires_remark), blocksNext: truthy_(st.blocks_next),
    hint: str_(st.hint), active: truthy_(st.active)
  };
}

/* ───────────────────────────── File creation ──────────────────────────── */

function fileCreate_(ctx, p) {
  requireRole_(ctx, 'staff');
  if (roleRank_(ctx.user.role) < ROLES.manager && !settingBool_('rules.allow_staff_create_file', true)) {
    return fail_('FORBIDDEN', 'Only a Manager or Admin can open a new file.');
  }

  var typeId = str_(p.typeId).trim();
  var type = findBy_('WorkTypes', 'type_id', typeId);
  if (!type) return fail_('BAD_INPUT', 'Choose a valid work type.');

  var title = str_(p.title).trim();
  if (!title) title = str_(type.name) + (p.clientName ? ' — ' + str_(p.clientName) : '');

  return withLock_(function () {
    var fileId = uid_('file');
    var refNo = str_(p.refNo).trim() || nextRefNo_();
    var ts = iso_(now_());
    var assignedTo = str_(p.assignedTo).trim().toUpperCase() || ctx.user.staffId;

    var tmpl = filter_('StageTemplates', function (st) {
      return str_(st.type_id) === typeId && truthy_(st.active);
    }).sort(function (a, b) { return int_(a.seq) - int_(b.seq); });

    if (!tmpl.length) return fail_('NO_TEMPLATE', 'That work type has no stages defined. Add them in Settings → Workflows.');

    var s = settings_();
    var first = tmpl[0];
    var firstDue = addWorkingDays_(now_(), int_(first.sla_days, 1), s);

    var stages = tmpl.map(function (st, i) {
      return {
        stage_uid: uid_('stg'),
        file_id: fileId,
        seq: int_(st.seq, i + 1),
        stage_name: str_(st.stage_name),
        office_id: str_(st.office_id),
        status: i === 0 ? 'in_progress' : 'pending',
        assigned_to: assignedTo,
        sla_days: int_(st.sla_days, 1),
        started_at: i === 0 ? ts : '',
        submitted_at: '',
        completed_at: '',
        due_at: i === 0 ? iso_(firstDue) : '',
        ack_no: '', doc_url: '', remarks: '', completed_by: '',
        mandatory: truthy_(st.mandatory) ? 'true' : '',
        requires_ack: truthy_(st.requires_ack) ? 'true' : '',
        blocks_next: truthy_(st.blocks_next) ? 'true' : '',
        escalation_level: 0, last_nudge_at: '', nudge_count: 0, days_held: 0
      };
    });

    insertMany_('FileStages', stages);

    var targetDate = p.targetDate ? iso_(parseDate_(p.targetDate))
                                  : iso_(addWorkingDays_(now_(), int_(type.default_sla_days, 30), s));

    insert_('Files', {
      file_id: fileId,
      ref_no: refNo,
      title: title,
      type_id: typeId,
      client_id: str_(p.clientId),
      client_name: str_(p.clientName),
      counterparty: str_(p.counterparty),
      copattadars: str_(p.copattadars),
      patta_no: str_(p.pattaNo),
      patta_type: str_(p.pattaType),
      dag_no: str_(p.dagNo),
      land_class: str_(p.landClass),
      area_bigha: num_(p.areaBigha, 0),
      area_katha: num_(p.areaKatha, 0),
      area_lecha: num_(p.areaLecha, 0),
      village: str_(p.village),
      mouza: str_(p.mouza),
      circle: str_(p.circle),
      district: str_(p.district) || str_(setting_('org.district', '')),
      assigned_to: assignedTo,
      priority: PRIORITIES.indexOf(str_(p.priority)) >= 0 ? str_(p.priority) : 'Normal',
      status: 'active',
      hold_reason: '',
      current_seq: int_(first.seq, 1),
      current_stage: str_(first.stage_name),
      current_office: str_(first.office_id),
      stage_entered_at: ts,
      stage_due_at: iso_(firstDue),
      last_activity_at: ts,
      last_activity_by: ctx.user.staffId,
      risk: 'ok',
      progress_pct: 0,
      fee_quoted: num_(p.feeQuoted, 0),
      fee_received: num_(p.feeReceived, 0),
      target_date: targetDate,
      completed_at: '',
      tags: str_(p.tags),
      notes: str_(p.notes),
      created_at: ts,
      created_by: ctx.user.staffId,
      updated_at: ts,
      updated_by: ctx.user.staffId
    });

    logActivity_({
      file_id: fileId, actor_id: ctx.user.staffId, actor_name: ctx.user.name,
      action: 'file_created', to_val: refNo + ' · ' + title,
      note: str_(type.name) + ' — ' + stages.length + ' stages'
    });

    if (settingBool_('alerts.notify_admin_on_new', false)) {
      raiseAlert_({
        kind: 'file_created', severity: 'info', file_id: fileId, file_ref: refNo,
        title: 'New file opened: ' + refNo,
        body: title + ' — assigned to ' + assignedTo,
        target_role: 'admin', deeplink: '#/file/' + fileId
      });
    }

    return ok_({ fileId: fileId, refNo: refNo });
  });
}

/* ───────────────────────────── File reads ────────────────────────────── */

function fileDto_(f, types, offices) {
  var t = types[str_(f.type_id)];
  var o = offices[str_(f.current_office)];
  return {
    fileId: str_(f.file_id),
    refNo: str_(f.ref_no),
    title: str_(f.title),
    typeId: str_(f.type_id),
    typeName: t ? str_(t.name) : str_(f.type_id),
    typeShort: t ? str_(t.short) : '',
    typeColour: t ? str_(t.colour) : '#64748b',
    typeIcon: t ? str_(t.icon) : 'file-text',
    clientId: str_(f.client_id),
    clientName: str_(f.client_name),
    counterparty: str_(f.counterparty),
    copattadars: str_(f.copattadars),
    pattaNo: str_(f.patta_no),
    pattaType: str_(f.patta_type),
    dagNo: str_(f.dag_no),
    landClass: str_(f.land_class),
    area: { bigha: num_(f.area_bigha), katha: num_(f.area_katha), lecha: num_(f.area_lecha) },
    village: str_(f.village), mouza: str_(f.mouza),
    circle: str_(f.circle), district: str_(f.district),
    assignedTo: str_(f.assigned_to),
    priority: str_(f.priority) || 'Normal',
    status: str_(f.status) || 'active',
    holdReason: str_(f.hold_reason),
    currentSeq: int_(f.current_seq),
    currentStage: str_(f.current_stage),
    currentOffice: str_(f.current_office),
    currentOfficeName: o ? str_(o.name) : str_(f.current_office),
    currentOfficeShort: o ? str_(o.short) : '',
    currentOfficeColour: o ? str_(o.colour) : '#64748b',
    stageEnteredAt: iso_(parseDate_(f.stage_entered_at)),
    stageDueAt: iso_(parseDate_(f.stage_due_at)),
    lastActivityAt: iso_(parseDate_(f.last_activity_at)),
    lastActivityBy: str_(f.last_activity_by),
    risk: str_(f.risk) || 'ok',
    progressPct: int_(f.progress_pct),
    feeQuoted: num_(f.fee_quoted), feeReceived: num_(f.fee_received),
    targetDate: iso_(parseDate_(f.target_date)),
    completedAt: iso_(parseDate_(f.completed_at)),
    tags: str_(f.tags), notes: str_(f.notes),
    createdAt: iso_(parseDate_(f.created_at)),
    createdBy: str_(f.created_by),
    updatedAt: iso_(parseDate_(f.updated_at))
  };
}

function stageDto_(st, offices) {
  var o = offices[str_(st.office_id)];
  return {
    stageUid: str_(st.stage_uid),
    fileId: str_(st.file_id),
    seq: int_(st.seq),
    stageName: str_(st.stage_name),
    officeId: str_(st.office_id),
    officeName: o ? str_(o.name) : str_(st.office_id),
    officeShort: o ? str_(o.short) : '',
    officeColour: o ? str_(o.colour) : '#64748b',
    officeIcon: o ? str_(o.icon) : 'building',
    status: str_(st.status) || 'pending',
    assignedTo: str_(st.assigned_to),
    slaDays: int_(st.sla_days),
    startedAt: iso_(parseDate_(st.started_at)),
    submittedAt: iso_(parseDate_(st.submitted_at)),
    completedAt: iso_(parseDate_(st.completed_at)),
    dueAt: iso_(parseDate_(st.due_at)),
    ackNo: str_(st.ack_no),
    docUrl: str_(st.doc_url),
    remarks: str_(st.remarks),
    completedBy: str_(st.completed_by),
    mandatory: truthy_(st.mandatory),
    requiresAck: truthy_(st.requires_ack),
    blocksNext: truthy_(st.blocks_next),
    escalationLevel: int_(st.escalation_level),
    daysHeld: num_(st.days_held),
    nudgeCount: int_(st.nudge_count),
    lastNudgeAt: iso_(parseDate_(st.last_nudge_at))
  };
}

function fileList_(ctx, p) {
  requireRole_(ctx, 'staff');
  p = p || {};
  var types = workTypeMap_(), offices = officeMap_();
  var isStaffOnly = roleRank_(ctx.user.role) < ROLES.manager;

  var rows = readTable_('Files');
  var out = [];

  var fStatus = str_(p.status);
  var fAssigned = str_(p.assignedTo).toUpperCase();
  var fType = str_(p.typeId);
  var fOffice = str_(p.officeId);
  var fRisk = str_(p.risk);
  var q = str_(p.q).toLowerCase().trim();

  for (var i = 0; i < rows.length; i++) {
    var f = rows[i];
    if (isStaffOnly && str_(f.assigned_to).toUpperCase() !== ctx.user.staffId.toUpperCase()
        && str_(f.created_by).toUpperCase() !== ctx.user.staffId.toUpperCase()) continue;
    if (fStatus && str_(f.status) !== fStatus) continue;
    if (!fStatus && str_(f.status) === 'cancelled') continue;
    if (fAssigned && str_(f.assigned_to).toUpperCase() !== fAssigned) continue;
    if (fType && str_(f.type_id) !== fType) continue;
    if (fOffice && str_(f.current_office) !== fOffice) continue;
    if (fRisk && str_(f.risk) !== fRisk) continue;
    if (q) {
      var hay = [f.ref_no, f.title, f.client_name, f.counterparty, f.patta_no,
                 f.dag_no, f.village, f.mouza, f.circle, f.tags, f.current_stage]
                .join(' ').toLowerCase();
      if (hay.indexOf(q) === -1) continue;
    }
    out.push(fileDto_(f, types, offices));
  }

  var sortBy = str_(p.sort) || 'urgency';
  var rank = { critical: 0, overdue: 1, warn: 2, stale: 1, ok: 3 };
  out.sort(function (a, b) {
    if (sortBy === 'recent') return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    if (sortBy === 'ref') return a.refNo.localeCompare(b.refNo);
    if (sortBy === 'client') return a.clientName.localeCompare(b.clientName);
    var ra = rank[a.risk] === undefined ? 3 : rank[a.risk];
    var rb = rank[b.risk] === undefined ? 3 : rank[b.risk];
    if (ra !== rb) return ra - rb;
    return (a.stageDueAt || '9999').localeCompare(b.stageDueAt || '9999');
  });

  var limit = int_(p.limit, 0);
  return ok_({ files: limit ? out.slice(0, limit) : out, total: out.length });
}

function fileGet_(ctx, p) {
  requireRole_(ctx, 'staff');
  var fileId = str_(p.fileId);
  var f = findBy_('Files', 'file_id', fileId);
  if (!f) return fail_('NOT_FOUND', 'File not found.');

  if (roleRank_(ctx.user.role) < ROLES.manager) {
    var mine = str_(f.assigned_to).toUpperCase() === ctx.user.staffId.toUpperCase()
            || str_(f.created_by).toUpperCase() === ctx.user.staffId.toUpperCase();
    if (!mine) return fail_('FORBIDDEN', 'This file is not assigned to you.');
  }

  var offices = officeMap_(), types = workTypeMap_();
  var stages = filter_('FileStages', function (st) { return str_(st.file_id) === fileId; })
                 .sort(function (a, b) { return int_(a.seq) - int_(b.seq); })
                 .map(function (st) { return stageDto_(st, offices); });

  var activity = filter_('Activity', function (a) { return str_(a.file_id) === fileId; })
                   .sort(function (a, b) { return str_(b.ts).localeCompare(str_(a.ts)); })
                   .slice(0, 120)
                   .map(function (a) {
                     return {
                       id: str_(a.activity_id), ts: iso_(parseDate_(a.ts)),
                       stageUid: str_(a.stage_uid), actorId: str_(a.actor_id),
                       actorName: str_(a.actor_name), action: str_(a.action),
                       field: str_(a.field), from: str_(a.from_val), to: str_(a.to_val),
                       note: str_(a.note)
                     };
                   });

  var comments = filter_('Comments', function (c) { return str_(c.file_id) === fileId; })
                   .sort(function (a, b) { return str_(a.ts).localeCompare(str_(b.ts)); })
                   .map(function (c) {
                     return {
                       id: str_(c.comment_id), stageUid: str_(c.stage_uid),
                       staffId: str_(c.staff_id), staffName: str_(c.staff_name),
                       ts: iso_(parseDate_(c.ts)), body: str_(c.body),
                       pinned: truthy_(c.pinned)
                     };
                   });

  var alerts = filter_('Alerts', function (a) {
    return str_(a.file_id) === fileId && ['new', 'sent', 'read'].indexOf(str_(a.status)) >= 0;
  }).map(alertDto_);

  return ok_({
    file: fileDto_(f, types, offices),
    stages: stages,
    activity: activity,
    comments: comments,
    alerts: alerts
  });
}

/* ───────────────────────────── File mutation ──────────────────────────── */

var FILE_EDITABLE = {
  title: 'title', clientId: 'client_id', clientName: 'client_name',
  counterparty: 'counterparty', copattadars: 'copattadars',
  pattaNo: 'patta_no', pattaType: 'patta_type', dagNo: 'dag_no',
  landClass: 'land_class', village: 'village', mouza: 'mouza',
  circle: 'circle', district: 'district', priority: 'priority',
  tags: 'tags', notes: 'notes'
};

function fileUpdate_(ctx, p) {
  requireRole_(ctx, 'staff');
  var fileId = str_(p.fileId);
  var f = findBy_('Files', 'file_id', fileId);
  if (!f) return fail_('NOT_FOUND', 'File not found.');

  var patch = {}, changes = [];
  Object.keys(FILE_EDITABLE).forEach(function (k) {
    if (p[k] === undefined) return;
    var col = FILE_EDITABLE[k];
    var nv = str_(p[k]);
    if (str_(f[col]) !== nv) { patch[col] = nv; changes.push({ field: col, from: str_(f[col]), to: nv }); }
  });
  ['areaBigha:area_bigha', 'areaKatha:area_katha', 'areaLecha:area_lecha',
   'feeQuoted:fee_quoted', 'feeReceived:fee_received'].forEach(function (pair) {
    var a = pair.split(':'), k = a[0], col = a[1];
    if (p[k] === undefined) return;
    var nv = num_(p[k], 0);
    if (num_(f[col]) !== nv) { patch[col] = nv; changes.push({ field: col, from: str_(f[col]), to: String(nv) }); }
  });
  if (p.targetDate !== undefined) {
    var td = iso_(parseDate_(p.targetDate));
    if (str_(f.target_date) !== td) { patch.target_date = td; changes.push({ field: 'target_date', from: str_(f.target_date), to: td }); }
  }

  // Reassignment
  if (p.assignedTo !== undefined) {
    var newAssignee = str_(p.assignedTo).toUpperCase();
    if (newAssignee && newAssignee !== str_(f.assigned_to).toUpperCase()) {
      if (roleRank_(ctx.user.role) < ROLES.manager && !settingBool_('rules.allow_staff_reassign', false)) {
        return fail_('FORBIDDEN', 'Only a Manager or Admin can reassign a file.');
      }
      if (!findBy_('Staff', 'staff_id', newAssignee)) return fail_('BAD_INPUT', 'Unknown staff ID.');
      patch.assigned_to = newAssignee;
      changes.push({ field: 'assigned_to', from: str_(f.assigned_to), to: newAssignee });
      // Open stages follow the file.
      filter_('FileStages', function (st) {
        return str_(st.file_id) === fileId && STAGE_OPEN.indexOf(str_(st.status)) >= 0;
      }).forEach(function (st) {
        update_('FileStages', 'stage_uid', st.stage_uid, { assigned_to: newAssignee });
      });
      raiseAlert_({
        kind: 'reassigned', severity: 'info', file_id: fileId, file_ref: str_(f.ref_no),
        title: 'File assigned to you: ' + str_(f.ref_no),
        body: str_(f.title) + ' — now at ' + officeName_(f.current_office),
        target_staff: newAssignee, deeplink: '#/file/' + fileId
      });
    }
  }

  // Status: hold / resume / cancel
  if (p.status !== undefined && FILE_STATUS.indexOf(str_(p.status)) >= 0) {
    var ns = str_(p.status);
    if (ns !== str_(f.status)) {
      if ((ns === 'cancelled' || ns === 'completed') && roleRank_(ctx.user.role) < ROLES.manager) {
        return fail_('FORBIDDEN', 'Only a Manager or Admin can close or cancel a file.');
      }
      if (ns === 'completed') {
        var openMandatory = filter_('FileStages', function (st) {
          return str_(st.file_id) === fileId && truthy_(st.mandatory)
                 && STAGE_CLOSED.indexOf(str_(st.status)) === -1;
        });
        if (openMandatory.length) {
          return fail_('INCOMPLETE', 'Cannot close this file — ' + openMandatory.length +
            ' required stage(s) are still open, starting with "' + str_(openMandatory[0].stage_name) + '".');
        }
        patch.completed_at = iso_(now_());
      }
      patch.status = ns;
      patch.hold_reason = ns === 'on_hold' ? str_(p.holdReason) : '';
      changes.push({ field: 'status', from: str_(f.status), to: ns });
    }
  }

  if (!Object.keys(patch).length) return ok_({ updated: false });

  patch.updated_at = iso_(now_());
  patch.updated_by = ctx.user.staffId;
  patch.last_activity_at = iso_(now_());
  patch.last_activity_by = ctx.user.staffId;
  update_('Files', 'file_id', fileId, patch);

  changes.forEach(function (c) {
    logActivity_({
      file_id: fileId, actor_id: ctx.user.staffId, actor_name: ctx.user.name,
      action: 'file_updated', field: c.field, from_val: c.from, to_val: c.to
    });
  });

  recomputeFile_(fileId);
  return ok_({ updated: true, changes: changes.length });
}

function fileDelete_(ctx, p) {
  requireRole_(ctx, 'admin');
  var fileId = str_(p.fileId);
  var f = findBy_('Files', 'file_id', fileId);
  if (!f) return fail_('NOT_FOUND', 'File not found.');
  removeWhere_('FileStages', function (st) { return str_(st.file_id) === fileId; });
  removeWhere_('Comments', function (c) { return str_(c.file_id) === fileId; });
  removeWhere_('Alerts', function (a) { return str_(a.file_id) === fileId; });
  remove_('Files', 'file_id', fileId);
  logActivity_({
    actor_id: ctx.user.staffId, actor_name: ctx.user.name,
    action: 'file_deleted', to_val: str_(f.ref_no) + ' · ' + str_(f.title)
  });
  return ok_({ deleted: true });
}

/* ═════════════════════════ THE STAGE GATE ═══════════════════════════════ */

/**
 * Returns the stage that blocks `seq` from starting, or null if clear.
 * A stage blocks when it is mandatory, flagged blocks_next, earlier in the
 * sequence, and still open.
 */
function findBlocker_(fileId, seq) {
  if (!settingBool_('rules.enforce_sequence', true)) return null;
  var earlier = filter_('FileStages', function (st) {
    return str_(st.file_id) === fileId
        && int_(st.seq) < seq
        && truthy_(st.blocks_next)
        && truthy_(st.mandatory)
        && STAGE_CLOSED.indexOf(str_(st.status)) === -1;
  }).sort(function (a, b) { return int_(a.seq) - int_(b.seq); });
  return earlier.length ? earlier[0] : null;
}

function stageUpdate_(ctx, p) {
  requireRole_(ctx, 'staff');
  var stageUid = str_(p.stageUid);
  var st = findBy_('FileStages', 'stage_uid', stageUid);
  if (!st) return fail_('NOT_FOUND', 'Stage not found.');

  var fileId = str_(st.file_id);
  var f = findBy_('Files', 'file_id', fileId);
  if (!f) return fail_('NOT_FOUND', 'Parent file not found.');

  if (roleRank_(ctx.user.role) < ROLES.manager) {
    var mine = str_(f.assigned_to).toUpperCase() === ctx.user.staffId.toUpperCase();
    if (!mine) return fail_('FORBIDDEN', 'This file is not assigned to you.');
  }
  if (str_(f.status) === 'cancelled') return fail_('CLOSED', 'This file has been cancelled.');

  var newStatus = str_(p.status || st.status);
  if (STAGE_STATUS.indexOf(newStatus) === -1) return fail_('BAD_INPUT', 'Unknown stage status.');

  var oldStatus = str_(st.status) || 'pending';
  var s = settings_();
  var ts = now_();
  var patch = {}, notes = [];

  // ── Gate 1: sequence enforcement ────────────────────────────────────────
  if (oldStatus === 'pending' && newStatus !== 'pending' && newStatus !== 'skipped') {
    var blocker = findBlocker_(fileId, int_(st.seq));
    if (blocker) {
      return fail_('SEQUENCE_BLOCKED',
        'Stage ' + int_(blocker.seq) + ' — "' + str_(blocker.stage_name) + '" (' +
        officeName_(blocker.office_id) + ') must be completed first.',
        { blockerUid: str_(blocker.stage_uid), blockerSeq: int_(blocker.seq),
          blockerName: str_(blocker.stage_name) });
    }
  }

  // ── Gate 2: acknowledgement number ──────────────────────────────────────
  var ackNo = p.ackNo !== undefined ? str_(p.ackNo).trim() : str_(st.ack_no);
  if (settingBool_('rules.require_ack', true) && truthy_(st.requires_ack)
      && (newStatus === 'submitted' || newStatus === 'completed') && !ackNo) {
    return fail_('ACK_REQUIRED',
      'Enter the office acknowledgement / receipt / case number before marking this stage ' + newStatus + '.');
  }

  // ── Gate 3: remark required when overdue ────────────────────────────────
  var remarks = p.remarks !== undefined ? str_(p.remarks).trim() : str_(st.remarks);
  if (settingBool_('rules.require_remark_on_delay', true)) {
    var due = parseDate_(st.due_at);
    var isOverdue = due && due < ts && STAGE_CLOSED.indexOf(newStatus) === -1;
    if (isOverdue && !remarks) {
      return fail_('REMARK_REQUIRED',
        'This stage is past its due date. Add a short remark explaining the delay before updating.');
    }
  }

  // ── Gate 4: skipping ────────────────────────────────────────────────────
  if (newStatus === 'skipped') {
    if (truthy_(st.mandatory) && roleRank_(ctx.user.role) < ROLES.admin) {
      return fail_('FORBIDDEN', 'This stage is mandatory — only an Admin may skip it.');
    }
    if (!settingBool_('rules.allow_skip', true) && roleRank_(ctx.user.role) < ROLES.admin) {
      return fail_('FORBIDDEN', 'Skipping stages is switched off in Settings.');
    }
    if (!remarks) return fail_('REMARK_REQUIRED', 'Give a reason for skipping this stage.');
  }

  // ── Apply transition ────────────────────────────────────────────────────
  patch.status = newStatus;
  patch.ack_no = ackNo;
  patch.remarks = remarks;
  if (p.docUrl !== undefined) patch.doc_url = str_(p.docUrl).trim();
  if (p.slaDays !== undefined && roleRank_(ctx.user.role) >= ROLES.manager) {
    patch.sla_days = int_(p.slaDays, int_(st.sla_days));
  }

  var slaDays = int_(patch.sla_days !== undefined ? patch.sla_days : st.sla_days, 1);

  if (oldStatus === 'pending' && newStatus !== 'pending') {
    patch.started_at = iso_(ts);
    patch.due_at = iso_(addWorkingDays_(ts, slaDays, s));
  }
  if (newStatus === 'submitted' && oldStatus !== 'submitted') {
    patch.submitted_at = iso_(ts);
    // The holding clock restarts when the file physically changes hands.
    patch.due_at = iso_(addWorkingDays_(ts, slaDays, s));
    notes.push('Lodged at ' + officeName_(st.office_id) + (ackNo ? ' · Ack ' + ackNo : ''));
  }
  if (STAGE_CLOSED.indexOf(newStatus) >= 0) {
    patch.completed_at = iso_(ts);
    patch.completed_by = ctx.user.staffId;
    patch.escalation_level = 0;
  } else {
    patch.completed_at = '';
    patch.completed_by = '';
  }
  if (newStatus === 'blocked' && !remarks) {
    return fail_('REMARK_REQUIRED', 'Say what the file is blocked on.');
  }

  var startRef = parseDate_(patch.started_at || st.started_at) || parseDate_(f.stage_entered_at) || ts;
  patch.days_held = Math.round(elapsedDays_(startRef, ts, s) * 10) / 10;

  update_('FileStages', 'stage_uid', stageUid, patch);

  // The staleness clock is driven by this field. Without resetting it here,
  // a file would still read as "no update" immediately after being updated.
  update_('Files', 'file_id', fileId, {
    last_activity_at: iso_(ts),
    last_activity_by: ctx.user.staffId,
    updated_at: iso_(ts),
    updated_by: ctx.user.staffId
  });

  logActivity_({
    file_id: fileId, stage_uid: stageUid,
    actor_id: ctx.user.staffId, actor_name: ctx.user.name,
    action: 'stage_' + newStatus, field: 'status',
    from_val: oldStatus, to_val: newStatus,
    note: [str_(st.stage_name)].concat(notes).concat(remarks ? ['— ' + remarks] : []).join(' ')
  });

  // Resolve any open alerts for this stage — the staff member has responded.
  resolveAlertsForStage_(stageUid, ctx.user.staffId);

  // ── Auto-advance ────────────────────────────────────────────────────────
  if (STAGE_CLOSED.indexOf(newStatus) >= 0 && settingBool_('rules.auto_advance', true)) {
    advanceFile_(fileId, ctx, s);
  }

  recomputeFile_(fileId);

  var updated = findBy_('FileStages', 'stage_uid', stageUid);
  var fresh = findBy_('Files', 'file_id', fileId);
  var offices = officeMap_(), types = workTypeMap_();
  return ok_({
    stage: stageDto_(updated, offices),
    file: fileDto_(fresh, types, offices),
    nextStage: fresh ? str_(fresh.current_stage) : ''
  });
}

/** Move the file on to the next open stage. */
function advanceFile_(fileId, ctx, s) {
  var stages = filter_('FileStages', function (st) { return str_(st.file_id) === fileId; })
                 .sort(function (a, b) { return int_(a.seq) - int_(b.seq); });

  var next = null;
  for (var i = 0; i < stages.length; i++) {
    if (STAGE_CLOSED.indexOf(str_(stages[i].status)) === -1) { next = stages[i]; break; }
  }

  if (!next) {
    // Everything closed — the file is finished.
    var f = findBy_('Files', 'file_id', fileId);
    update_('Files', 'file_id', fileId, {
      status: 'completed', completed_at: iso_(now_()),
      current_stage: 'Completed', current_office: 'ARCHIVE',
      progress_pct: 100, risk: 'ok'
    });
    logActivity_({
      file_id: fileId, actor_id: ctx ? ctx.user.staffId : 'system',
      actor_name: ctx ? ctx.user.name : 'System',
      action: 'file_completed', to_val: f ? str_(f.ref_no) : fileId
    });
    if (settingBool_('alerts.notify_admin_on_complete', true) && f) {
      raiseAlert_({
        kind: 'file_completed', severity: 'success', file_id: fileId, file_ref: str_(f.ref_no),
        title: 'File completed: ' + str_(f.ref_no),
        body: str_(f.title) + ' — closed by ' + (ctx ? ctx.user.name : 'system'),
        target_role: 'admin', deeplink: '#/file/' + fileId
      });
    }
    return null;
  }

  if (str_(next.status) === 'pending') {
    var due = addWorkingDays_(now_(), int_(next.sla_days, 1), s || settings_());
    update_('FileStages', 'stage_uid', next.stage_uid, {
      status: 'in_progress', started_at: iso_(now_()), due_at: iso_(due)
    });
  }
  return next;
}

/* ───────────────────── Per-file stage customisation ───────────────────── */

function stageAdd_(ctx, p) {
  requireRole_(ctx, 'manager');
  var fileId = str_(p.fileId);
  var f = findBy_('Files', 'file_id', fileId);
  if (!f) return fail_('NOT_FOUND', 'File not found.');
  var name = str_(p.stageName).trim();
  if (!name) return fail_('BAD_INPUT', 'Stage name is required.');

  var stages = filter_('FileStages', function (st) { return str_(st.file_id) === fileId; });
  var afterSeq = p.afterSeq !== undefined ? int_(p.afterSeq) : Math.max.apply(null, [0].concat(stages.map(function (st) { return int_(st.seq); })));

  // Shift everything after the insertion point.
  stages.filter(function (st) { return int_(st.seq) > afterSeq; })
        .sort(function (a, b) { return int_(b.seq) - int_(a.seq); })
        .forEach(function (st) {
          update_('FileStages', 'stage_uid', st.stage_uid, { seq: int_(st.seq) + 1 });
        });

  insert_('FileStages', {
    stage_uid: uid_('stg'), file_id: fileId, seq: afterSeq + 1,
    stage_name: name, office_id: str_(p.officeId) || 'OFFICE',
    status: 'pending', assigned_to: str_(f.assigned_to),
    sla_days: int_(p.slaDays, 2),
    mandatory: truthy_(p.mandatory) ? 'true' : '',
    requires_ack: truthy_(p.requiresAck) ? 'true' : '',
    blocks_next: truthy_(p.blocksNext) ? 'true' : '',
    escalation_level: 0, nudge_count: 0, days_held: 0,
    remarks: str_(p.remarks)
  });

  logActivity_({
    file_id: fileId, actor_id: ctx.user.staffId, actor_name: ctx.user.name,
    action: 'stage_added', to_val: name
  });
  recomputeFile_(fileId);
  return ok_({ added: true });
}

function stageRemove_(ctx, p) {
  requireRole_(ctx, 'manager');
  var st = findBy_('FileStages', 'stage_uid', str_(p.stageUid));
  if (!st) return fail_('NOT_FOUND', 'Stage not found.');
  if (truthy_(st.mandatory) && roleRank_(ctx.user.role) < ROLES.admin) {
    return fail_('FORBIDDEN', 'Mandatory stages can only be removed by an Admin.');
  }
  var fileId = str_(st.file_id);
  remove_('FileStages', 'stage_uid', str_(p.stageUid));
  logActivity_({
    file_id: fileId, actor_id: ctx.user.staffId, actor_name: ctx.user.name,
    action: 'stage_removed', to_val: str_(st.stage_name)
  });
  recomputeFile_(fileId);
  return ok_({ removed: true });
}

/* ───────────────────────────── Comments ──────────────────────────────── */

function commentAdd_(ctx, p) {
  requireRole_(ctx, 'staff');
  var fileId = str_(p.fileId);
  if (!findBy_('Files', 'file_id', fileId)) return fail_('NOT_FOUND', 'File not found.');
  var body = str_(p.body).trim();
  if (!body) return fail_('BAD_INPUT', 'Write something first.');

  var id = uid_('cmt');
  insert_('Comments', {
    comment_id: id, file_id: fileId, stage_uid: str_(p.stageUid),
    staff_id: ctx.user.staffId, staff_name: ctx.user.name,
    ts: iso_(now_()), body: body.substring(0, 2000), pinned: truthy_(p.pinned) ? 'true' : ''
  });
  update_('Files', 'file_id', fileId, {
    last_activity_at: iso_(now_()), last_activity_by: ctx.user.staffId
  });
  logActivity_({
    file_id: fileId, stage_uid: str_(p.stageUid),
    actor_id: ctx.user.staffId, actor_name: ctx.user.name,
    action: 'comment', note: body.substring(0, 200)
  });
  return ok_({ commentId: id });
}

/* ───────────────────────────── Recompute ─────────────────────────────── */

/**
 * Refresh the denormalised fields on a Files row: where the file is, what
 * stage it is on, how far along it is and how risky it looks right now.
 */
function recomputeFile_(fileId) {
  var f = findBy_('Files', 'file_id', fileId);
  if (!f) return null;

  var stages = filter_('FileStages', function (st) { return str_(st.file_id) === fileId; })
                 .sort(function (a, b) { return int_(a.seq) - int_(b.seq); });
  if (!stages.length) return null;

  var s = settings_();
  var closed = stages.filter(function (st) { return STAGE_CLOSED.indexOf(str_(st.status)) >= 0; });
  var pct = Math.round((closed.length / stages.length) * 100);

  var current = null;
  for (var i = 0; i < stages.length; i++) {
    if (STAGE_CLOSED.indexOf(str_(stages[i].status)) === -1) { current = stages[i]; break; }
  }

  var patch = { progress_pct: pct, updated_at: iso_(now_()) };

  if (!current) {
    patch.current_seq = stages.length;
    patch.current_stage = 'Completed';
    patch.current_office = 'ARCHIVE';
    patch.stage_due_at = '';
    patch.risk = 'ok';
    if (str_(f.status) === 'active') { patch.status = 'completed'; patch.completed_at = iso_(now_()); }
  } else {
    patch.current_seq = int_(current.seq);
    patch.current_stage = str_(current.stage_name);
    patch.current_office = str_(current.office_id);
    patch.stage_entered_at = iso_(parseDate_(current.started_at) || parseDate_(f.stage_entered_at) || now_());
    patch.stage_due_at = iso_(parseDate_(current.due_at));
    patch.risk = assessRisk_(f, current, s).level;
  }

  update_('Files', 'file_id', fileId, patch);
  return patch;
}

/**
 * Risk assessment for the stage a file is sitting on.
 * Returns { level, elapsed, sla, overdueBy, staleDays, reasons[] }
 */
function assessRisk_(f, stage, s) {
  s = s || settings_();
  var ts = now_();
  var reasons = [];

  if (str_(f.status) === 'on_hold') {
    return { level: 'hold', elapsed: 0, sla: 0, overdueBy: 0, staleDays: 0, reasons: ['On hold'] };
  }
  if (str_(f.status) === 'completed' || str_(f.status) === 'cancelled') {
    return { level: 'ok', elapsed: 0, sla: 0, overdueBy: 0, staleDays: 0, reasons: [] };
  }

  var started = parseDate_(stage.submitted_at) || parseDate_(stage.started_at)
              || parseDate_(f.stage_entered_at) || parseDate_(f.created_at) || ts;
  var elapsed = elapsedDays_(started, ts, s);
  var sla = Math.max(1, int_(stage.sla_days, 1));
  var warnRatio = clamp_(num_(s['sla.warn_ratio'], 0.7), 0.3, 0.95);
  var critMult = Math.max(1.2, num_(s['sla.critical_multiplier'], 2));

  // Staleness — no activity recorded on this file at all.
  var lastTouch = parseDate_(f.last_activity_at) || started;
  var staleDays = elapsedDays_(lastTouch, ts, s);

  var office = findBy_('Offices', 'office_id', stage.office_id);
  var isGovt = office && str_(office.kind) === 'govt';
  var staleLimit = isGovt ? num_(s['sla.stale_days_govt'], 3) : num_(s['sla.stale_days'], 2);

  var level = 'ok';
  var overdueBy = Math.max(0, elapsed - sla);

  if (elapsed >= sla * critMult) { level = 'critical'; reasons.push('Overdue by ' + pluralDays_(overdueBy)); }
  else if (elapsed >= sla)       { level = 'overdue';  reasons.push('Overdue by ' + pluralDays_(overdueBy)); }
  else if (elapsed >= sla * warnRatio) { level = 'warn'; reasons.push('Due in ' + pluralDays_(sla - elapsed)); }

  // A file lodged at an office with no update is its own category of problem,
  // even when the stage SLA has not yet run out.
  if (str_(stage.status) === 'submitted' && staleDays >= staleLimit) {
    reasons.push('No update for ' + pluralDays_(staleDays) + ' at ' + officeName_(stage.office_id));
    if (level === 'ok' || level === 'warn') level = 'stale';
  }
  if (str_(stage.status) === 'blocked') {
    reasons.push('Blocked: ' + str_(stage.remarks));
    if (level === 'ok') level = 'warn';
  }

  var idleLimit = num_(s['sla.idle_file_days'], 5);
  if (staleDays >= idleLimit && level === 'ok') {
    level = 'stale';
    reasons.push('No activity on this file for ' + pluralDays_(staleDays));
  }

  return {
    level: level,
    elapsed: Math.round(elapsed * 10) / 10,
    sla: sla,
    overdueBy: Math.round(overdueBy * 10) / 10,
    staleDays: Math.round(staleDays * 10) / 10,
    reasons: reasons
  };
}

/** Recompute every active file — called by the scheduled scan. */
function recomputeAll_() {
  var files = filter_('Files', function (f) {
    return ['active', 'on_hold'].indexOf(str_(f.status)) >= 0;
  });
  files.forEach(function (f) {
    try { recomputeFile_(str_(f.file_id)); } catch (e) { logErr_('recomputeAll', e); }
  });
  return files.length;
}
