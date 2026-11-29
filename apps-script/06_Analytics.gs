/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  BHUMI TRACK — Dashboard, Office Board, Attention Queue & Reports
 * ═══════════════════════════════════════════════════════════════════════════
 */

/** Headline numbers. Used by the dashboard and the morning brief. */
function dashboardStats_() {
  var s = settings_();
  var ts = now_();
  var files = readTable_('Files');
  var offices = officeMap_();

  var st = {
    total: 0, active: 0, onHold: 0, completed: 0, cancelled: 0,
    overdue: 0, critical: 0, warn: 0, stale: 0, noUpdate: 0,
    dueToday: 0, dueThisWeek: 0, atGovt: 0, withParty: 0, inHouse: 0,
    completedThisMonth: 0, openedThisMonth: 0, feeOutstanding: 0
  };

  var monthStart = new Date(ts.getFullYear(), ts.getMonth(), 1);
  var weekAhead = addDays_(ts, 7);
  var todayStr = ymd_(ts);

  files.forEach(function (f) {
    st.total++;
    var status = str_(f.status);
    if (status === 'active') st.active++;
    else if (status === 'on_hold') st.onHold++;
    else if (status === 'completed') st.completed++;
    else if (status === 'cancelled') st.cancelled++;

    var created = parseDate_(f.created_at);
    if (created && created >= monthStart) st.openedThisMonth++;
    var done = parseDate_(f.completed_at);
    if (done && done >= monthStart) st.completedThisMonth++;

    if (status !== 'active') return;

    var risk = str_(f.risk);
    if (risk === 'critical') { st.critical++; st.overdue++; }
    else if (risk === 'overdue') st.overdue++;
    else if (risk === 'warn') st.warn++;
    else if (risk === 'stale') st.stale++;

    var due = parseDate_(f.stage_due_at);
    if (due) {
      if (ymd_(due) === todayStr) st.dueToday++;
      if (due <= weekAhead && due >= ts) st.dueThisWeek++;
    }

    var o = offices[str_(f.current_office)];
    var kind = o ? str_(o.kind) : '';
    if (kind === 'govt') st.atGovt++;
    else if (kind === 'party') st.withParty++;
    else if (kind === 'internal') st.inHouse++;

    var outstanding = num_(f.fee_quoted) - num_(f.fee_received);
    if (outstanding > 0) st.feeOutstanding += outstanding;
  });

  // Files lodged at an office with no update past the threshold.
  var openStages = filter_('FileStages', function (x) { return str_(x.status) === 'submitted'; });
  openStages.forEach(function (x) {
    var f = findBy_('Files', 'file_id', x.file_id);
    if (!f || str_(f.status) !== 'active') return;
    var o = offices[str_(x.office_id)];
    var limit = (o && str_(o.kind) === 'govt') ? num_(s['sla.stale_days_govt'], 3) : num_(s['sla.stale_days'], 2);
    var quiet = elapsedDays_(parseDate_(f.last_activity_at) || parseDate_(x.submitted_at) || ts, ts, s);
    if (quiet >= limit) st.noUpdate++;
  });

  return st;
}

function dashboard_(ctx, p) {
  requireRole_(ctx, 'staff');
  var isStaff = roleRank_(ctx.user.role) < ROLES.manager;
  var me = ctx.user.staffId.toUpperCase();
  var s = settings_();
  var offices = officeMap_(), types = workTypeMap_();
  var ts = now_();

  var all = readTable_('Files');
  var scope = isStaff ? all.filter(function (f) { return str_(f.assigned_to).toUpperCase() === me; }) : all;

  var stats = isStaff ? scopedStats_(scope, offices, s, ts) : dashboardStats_();

  // Attention queue — ranked by what will hurt most if ignored.
  var queue = [];
  scope.filter(function (f) { return str_(f.status) === 'active'; }).forEach(function (f) {
    var stage = findOne_('FileStages', function (x) {
      return str_(x.file_id) === str_(f.file_id) && STAGE_CLOSED.indexOf(str_(x.status)) === -1;
    });
    if (!stage) return;
    var risk = assessRisk_(f, stage, s);
    if (risk.level === 'ok') return;
    var weight = { critical: 100, overdue: 70, stale: 55, warn: 25, hold: 5 }[risk.level] || 0;
    weight += Math.min(40, risk.overdueBy * 3) + Math.min(25, risk.staleDays * 2);
    if (str_(f.priority) === 'Urgent') weight += 30;
    else if (str_(f.priority) === 'High') weight += 15;
    queue.push({
      fileId: str_(f.file_id), refNo: str_(f.ref_no), title: str_(f.title),
      clientName: str_(f.client_name), assignedTo: str_(f.assigned_to),
      stageName: str_(stage.stage_name), stageUid: str_(stage.stage_uid),
      stageStatus: str_(stage.status),
      officeId: str_(stage.office_id),
      officeName: offices[str_(stage.office_id)] ? str_(offices[str_(stage.office_id)].name) : str_(stage.office_id),
      officeShort: offices[str_(stage.office_id)] ? str_(offices[str_(stage.office_id)].short) : '',
      officeColour: offices[str_(stage.office_id)] ? str_(offices[str_(stage.office_id)].colour) : '#64748b',
      risk: risk.level, elapsed: risk.elapsed, sla: risk.sla,
      overdueBy: risk.overdueBy, staleDays: risk.staleDays,
      reasons: risk.reasons, priority: str_(f.priority),
      ackNo: str_(stage.ack_no), score: Math.round(weight)
    });
  });
  queue.sort(function (a, b) { return b.score - a.score; });

  // Recent movement
  var recent = filter_('Activity', function (a) {
    return !isStaff || str_(a.actor_id).toUpperCase() === me;
  }).sort(function (a, b) { return str_(b.ts).localeCompare(str_(a.ts)); })
    .slice(0, 25)
    .map(function (a) {
      return {
        ts: iso_(parseDate_(a.ts)), actorName: str_(a.actor_name),
        action: str_(a.action), note: str_(a.note),
        fileId: str_(a.file_id)
      };
    });

  return ok_({
    stats: stats,
    attention: queue.slice(0, 40),
    attentionTotal: queue.length,
    recent: recent,
    board: officeBoard_(scope, offices, s, ts),
    workload: isStaff ? [] : workload_(all, s, ts),
    typeMix: typeMix_(scope, types)
  });
}

function scopedStats_(files, offices, s, ts) {
  var st = { total: files.length, active: 0, onHold: 0, completed: 0, cancelled: 0,
             overdue: 0, critical: 0, warn: 0, stale: 0, noUpdate: 0,
             dueToday: 0, dueThisWeek: 0, atGovt: 0, withParty: 0, inHouse: 0,
             completedThisMonth: 0, openedThisMonth: 0, feeOutstanding: 0 };
  var todayStr = ymd_(ts), weekAhead = addDays_(ts, 7);
  var monthStart = new Date(ts.getFullYear(), ts.getMonth(), 1);
  files.forEach(function (f) {
    var status = str_(f.status);
    if (status === 'active') st.active++;
    else if (status === 'on_hold') st.onHold++;
    else if (status === 'completed') st.completed++;
    var done = parseDate_(f.completed_at);
    if (done && done >= monthStart) st.completedThisMonth++;
    if (status !== 'active') return;
    var risk = str_(f.risk);
    if (risk === 'critical') { st.critical++; st.overdue++; }
    else if (risk === 'overdue') st.overdue++;
    else if (risk === 'warn') st.warn++;
    else if (risk === 'stale') { st.stale++; st.noUpdate++; }
    var due = parseDate_(f.stage_due_at);
    if (due) {
      if (ymd_(due) === todayStr) st.dueToday++;
      if (due <= weekAhead && due >= ts) st.dueThisWeek++;
    }
    var o = offices[str_(f.current_office)];
    var kind = o ? str_(o.kind) : '';
    if (kind === 'govt') st.atGovt++;
    else if (kind === 'party') st.withParty++;
    else if (kind === 'internal') st.inHouse++;
  });
  return st;
}

/**
 * THE OFFICE BOARD — "where is my file right now?"
 * Every live file grouped by the office physically holding it, with how
 * long it has been sitting there.
 */
function officeBoard_(files, offices, s, ts) {
  var byOffice = {};
  Object.keys(offices).forEach(function (id) {
    var o = offices[id];
    if (!truthy_(o.active)) return;
    if (id === 'ARCHIVE') return;
    byOffice[id] = {
      officeId: id, name: str_(o.name), short: str_(o.short), kind: str_(o.kind),
      colour: str_(o.colour), icon: str_(o.icon), sort: int_(o.sort),
      typicalDays: int_(o.typical_days), contact: str_(o.contact_person),
      phone: str_(o.phone), files: [], worst: 'ok', oldestDays: 0
    };
  });

  files.filter(function (f) { return str_(f.status) === 'active'; }).forEach(function (f) {
    var oid = str_(f.current_office) || 'OFFICE';
    if (!byOffice[oid]) {
      byOffice[oid] = { officeId: oid, name: oid, short: oid, kind: 'external',
                        colour: '#64748b', icon: 'building', sort: 99,
                        files: [], worst: 'ok', oldestDays: 0 };
    }
    var stage = findOne_('FileStages', function (x) {
      return str_(x.file_id) === str_(f.file_id) && STAGE_CLOSED.indexOf(str_(x.status)) === -1;
    });
    var risk = stage ? assessRisk_(f, stage, s) : { level: 'ok', elapsed: 0, staleDays: 0, sla: 1, overdueBy: 0, reasons: [] };
    var entry = {
      fileId: str_(f.file_id), refNo: str_(f.ref_no), title: str_(f.title),
      clientName: str_(f.client_name), assignedTo: str_(f.assigned_to),
      stageName: str_(f.current_stage), stageStatus: stage ? str_(stage.status) : '',
      ackNo: stage ? str_(stage.ack_no) : '',
      days: risk.elapsed, sla: risk.sla, risk: risk.level,
      staleDays: risk.staleDays, priority: str_(f.priority),
      lodgedAt: stage ? iso_(parseDate_(stage.submitted_at)) : ''
    };
    byOffice[oid].files.push(entry);
    if (SEVERITY_RANK[riskToSeverity_(risk.level)] > SEVERITY_RANK[riskToSeverity_(byOffice[oid].worst)]) {
      byOffice[oid].worst = risk.level;
    }
    if (risk.elapsed > byOffice[oid].oldestDays) byOffice[oid].oldestDays = risk.elapsed;
  });

  return Object.keys(byOffice)
    .map(function (k) { return byOffice[k]; })
    .filter(function (c) { return c.files.length > 0; })
    .sort(function (a, b) {
      if (b.files.length !== a.files.length) return b.files.length - a.files.length;
      return a.sort - b.sort;
    })
    .map(function (c) {
      c.files.sort(function (x, y) { return y.days - x.days; });
      c.count = c.files.length;
      c.oldestDays = Math.round(c.oldestDays * 10) / 10;
      return c;
    });
}

function riskToSeverity_(level) {
  return { critical: 'critical', overdue: 'high', stale: 'high', warn: 'warn' }[level] || 'info';
}

/** Per-staff workload and reliability. */
function workload_(files, s, ts) {
  var byStaff = {};
  readTable_('Staff').filter(function (x) { return str_(x.status).toLowerCase() !== 'inactive'; })
    .forEach(function (x) {
      byStaff[str_(x.staff_id).toUpperCase()] = {
        staffId: str_(x.staff_id), name: str_(x.name), role: str_(x.role),
        colour: str_(x.colour) || '#6366f1',
        active: 0, overdue: 0, stale: 0, dueToday: 0, completed30: 0,
        onTime: 0, late: 0, lastSeen: iso_(parseDate_(x.last_seen)),
        touchedToday: false
      };
    });

  var todayStr = ymd_(ts), thirty = addDays_(ts, -30);

  files.forEach(function (f) {
    var id = str_(f.assigned_to).toUpperCase();
    var w = byStaff[id];
    if (!w) return;
    if (str_(f.status) === 'active') {
      w.active++;
      var risk = str_(f.risk);
      if (risk === 'overdue' || risk === 'critical') w.overdue++;
      if (risk === 'stale') w.stale++;
      var due = parseDate_(f.stage_due_at);
      if (due && ymd_(due) === todayStr) w.dueToday++;
    }
    if (str_(f.status) === 'completed') {
      var done = parseDate_(f.completed_at);
      if (done && done >= thirty) {
        w.completed30++;
        var target = parseDate_(f.target_date);
        if (target && done <= target) w.onTime++; else if (target) w.late++;
      }
    }
  });

  filter_('Activity', function (a) {
    var d = parseDate_(a.ts);
    return d && ymd_(d) === todayStr;
  }).forEach(function (a) {
    var w = byStaff[str_(a.actor_id).toUpperCase()];
    if (w) w.touchedToday = true;
  });

  return Object.keys(byStaff).map(function (k) {
    var w = byStaff[k];
    var closed = w.onTime + w.late;
    w.onTimePct = closed ? Math.round((w.onTime / closed) * 100) : null;
    return w;
  }).sort(function (a, b) { return b.active - a.active; });
}

function typeMix_(files, types) {
  var m = {};
  files.forEach(function (f) {
    if (str_(f.status) !== 'active') return;
    var id = str_(f.type_id);
    if (!m[id]) {
      var t = types[id];
      m[id] = { typeId: id, name: t ? str_(t.name) : id, short: t ? str_(t.short) : id,
                colour: t ? str_(t.colour) : '#64748b', count: 0, overdue: 0 };
    }
    m[id].count++;
    if (['overdue', 'critical'].indexOf(str_(f.risk)) >= 0) m[id].overdue++;
  });
  return Object.keys(m).map(function (k) { return m[k]; })
           .sort(function (a, b) { return b.count - a.count; });
}

/* ───────────────────────────── Reports ──────────────────────────────── */

function reports_(ctx, p) {
  requireRole_(ctx, 'manager');
  var kind = str_(p.kind) || 'overview';
  var s = settings_();
  var ts = now_();
  var offices = officeMap_(), types = workTypeMap_();
  var files = readTable_('Files');

  if (kind === 'aging') {
    var buckets = [
      { label: '0–3 days', min: 0, max: 3, count: 0, files: [] },
      { label: '4–7 days', min: 4, max: 7, count: 0, files: [] },
      { label: '8–14 days', min: 8, max: 14, count: 0, files: [] },
      { label: '15–30 days', min: 15, max: 30, count: 0, files: [] },
      { label: '30+ days', min: 31, max: 99999, count: 0, files: [] }
    ];
    files.filter(function (f) { return str_(f.status) === 'active'; }).forEach(function (f) {
      var stage = findOne_('FileStages', function (x) {
        return str_(x.file_id) === str_(f.file_id) && STAGE_CLOSED.indexOf(str_(x.status)) === -1;
      });
      if (!stage) return;
      var risk = assessRisk_(f, stage, s);
      for (var i = 0; i < buckets.length; i++) {
        if (risk.elapsed >= buckets[i].min && risk.elapsed <= buckets[i].max) {
          buckets[i].count++;
          buckets[i].files.push({
            refNo: str_(f.ref_no), title: str_(f.title),
            office: officeName_(stage.office_id), stage: str_(stage.stage_name),
            days: risk.elapsed, assignedTo: str_(f.assigned_to), risk: risk.level
          });
          break;
        }
      }
    });
    return ok_({ kind: kind, buckets: buckets });
  }

  if (kind === 'stageTiming') {
    // Average real-world days per stage per work type — your own benchmark data.
    var agg = {};
    filter_('FileStages', function (x) { return str_(x.status) === 'completed'; }).forEach(function (x) {
      var f = findBy_('Files', 'file_id', x.file_id);
      if (!f) return;
      var start = parseDate_(x.started_at), end = parseDate_(x.completed_at);
      if (!start || !end) return;
      var key = str_(f.type_id) + '||' + int_(x.seq) + '||' + str_(x.stage_name);
      if (!agg[key]) {
        agg[key] = { typeId: str_(f.type_id),
                     typeName: types[str_(f.type_id)] ? str_(types[str_(f.type_id)].name) : str_(f.type_id),
                     seq: int_(x.seq), stageName: str_(x.stage_name),
                     officeName: officeName_(x.office_id),
                     sla: int_(x.sla_days), n: 0, total: 0, worst: 0 };
      }
      var d = elapsedDays_(start, end, s);
      agg[key].n++; agg[key].total += d;
      if (d > agg[key].worst) agg[key].worst = d;
    });
    var rows = Object.keys(agg).map(function (k) {
      var a = agg[k];
      a.avg = Math.round((a.total / a.n) * 10) / 10;
      a.worst = Math.round(a.worst * 10) / 10;
      a.variance = Math.round((a.avg - a.sla) * 10) / 10;
      delete a.total;
      return a;
    }).sort(function (a, b) { return b.variance - a.variance; });
    return ok_({ kind: kind, rows: rows });
  }

  if (kind === 'staff') {
    return ok_({ kind: kind, rows: workload_(files, s, ts) });
  }

  if (kind === 'office') {
    var board = officeBoard_(files, offices, s, ts);
    return ok_({ kind: kind, rows: board.map(function (c) {
      return { officeId: c.officeId, name: c.name, kind: c.kind, colour: c.colour,
               count: c.count, oldestDays: c.oldestDays, worst: c.worst,
               typicalDays: c.typicalDays };
    }) });
  }

  if (kind === 'throughput') {
    var months = {};
    files.forEach(function (f) {
      var c = parseDate_(f.created_at), d = parseDate_(f.completed_at);
      if (c) {
        var ck = Utilities.formatDate(c, APP.TZ, 'yyyy-MM');
        months[ck] = months[ck] || { month: ck, opened: 0, completed: 0, avgDays: 0, _sum: 0, _n: 0 };
        months[ck].opened++;
      }
      if (d) {
        var dk = Utilities.formatDate(d, APP.TZ, 'yyyy-MM');
        months[dk] = months[dk] || { month: dk, opened: 0, completed: 0, avgDays: 0, _sum: 0, _n: 0 };
        months[dk].completed++;
        if (c) { months[dk]._sum += daysBetween_(c, d); months[dk]._n++; }
      }
    });
    var out = Object.keys(months).sort().map(function (k) {
      var m = months[k];
      m.avgDays = m._n ? Math.round((m._sum / m._n) * 10) / 10 : 0;
      delete m._sum; delete m._n;
      return m;
    });
    return ok_({ kind: kind, rows: out.slice(-18) });
  }

  // overview
  return ok_({
    kind: 'overview',
    stats: dashboardStats_(),
    typeMix: typeMix_(files, types),
    board: officeBoard_(files, offices, s, ts).map(function (c) {
      return { name: c.name, count: c.count, oldestDays: c.oldestDays, colour: c.colour };
    })
  });
}

/** CSV export of the live file register. */
function exportCsv_(ctx, p) {
  requireRole_(ctx, 'manager');
  var types = workTypeMap_(), offices = officeMap_();
  var rows = [['Ref No', 'Title', 'Work Type', 'Client', 'Patta No', 'Dag No',
               'Village', 'Mouza', 'Circle', 'Assigned To', 'Priority', 'Status',
               'Current Stage', 'Currently At', 'Days On Stage', 'Risk',
               'Progress %', 'Target Date', 'Opened', 'Completed']];
  var s = settings_(), ts = now_();

  readTable_('Files').forEach(function (f) {
    if (p && p.status && str_(f.status) !== str_(p.status)) return;
    var stage = findOne_('FileStages', function (x) {
      return str_(x.file_id) === str_(f.file_id) && STAGE_CLOSED.indexOf(str_(x.status)) === -1;
    });
    var days = stage ? assessRisk_(f, stage, s).elapsed : 0;
    rows.push([
      str_(f.ref_no), str_(f.title),
      types[str_(f.type_id)] ? str_(types[str_(f.type_id)].name) : str_(f.type_id),
      str_(f.client_name), str_(f.patta_no), str_(f.dag_no),
      str_(f.village), str_(f.mouza), str_(f.circle),
      str_(f.assigned_to), str_(f.priority), str_(f.status),
      str_(f.current_stage),
      offices[str_(f.current_office)] ? str_(offices[str_(f.current_office)].name) : str_(f.current_office),
      days, str_(f.risk), int_(f.progress_pct),
      str_(f.target_date).substring(0, 10),
      str_(f.created_at).substring(0, 10),
      str_(f.completed_at).substring(0, 10)
    ]);
  });

  var csv = rows.map(function (r) {
    return r.map(function (c) {
      var v = str_(c);
      return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    }).join(',');
  }).join('\n');

  return ok_({ filename: 'bhumi-files-' + ymd_(now_()) + '.csv', csv: csv });
}

/* ───────────────────────── Global search ────────────────────────────── */

function search_(ctx, p) {
  requireRole_(ctx, 'staff');
  var q = str_(p.q).toLowerCase().trim();
  if (q.length < 2) return ok_({ files: [], clients: [] });

  var isStaff = roleRank_(ctx.user.role) < ROLES.manager;
  var me = ctx.user.staffId.toUpperCase();
  var types = workTypeMap_(), offices = officeMap_();

  var files = readTable_('Files').filter(function (f) {
    if (isStaff && str_(f.assigned_to).toUpperCase() !== me) return false;
    var hay = [f.ref_no, f.title, f.client_name, f.counterparty, f.copattadars,
               f.patta_no, f.dag_no, f.village, f.mouza, f.circle, f.tags,
               f.current_stage, f.notes].join(' ').toLowerCase();
    return hay.indexOf(q) >= 0;
  }).slice(0, 30).map(function (f) { return fileDto_(f, types, offices); });

  var clients = readTable_('Clients').filter(function (c) {
    var hay = [c.name, c.phone, c.alt_phone, c.village, c.mouza, c.id_number].join(' ').toLowerCase();
    return hay.indexOf(q) >= 0;
  }).slice(0, 20).map(clientDto_);

  return ok_({ files: files, clients: clients });
}
