/* ══════════════════════════════════════════════════════════════════════════
   Files — register and intake
   ══════════════════════════════════════════════════════════════════════════ */

import {
  html, render, icon, skeleton, emptyState, toast, on, $, $$,
  formData, debounce, sheet
} from '../core/ui.js';
import { api } from '../core/api.js';
import { store } from '../core/store.js';
import { setTitle } from '../app.js';
import * as router from '../core/router.js';
import { fileCard } from './_components.js';

/* ═══════════════════════════ List ═══════════════════════════ */

const STATUS_TABS = [
  { id: 'active',    label: 'Live' },
  { id: 'on_hold',   label: 'On hold' },
  { id: 'completed', label: 'Completed' },
  { id: '',          label: 'All' }
];

export async function renderFiles(root, params, query) {
  const isManager = store.isManager();

  setTitle(isManager ? 'All files' : 'My files', html`
    <a class="btn btn-primary btn-sm desktop-only" href="#/files/new">${icon('plus', 16)} New file</a>`);

  let filters = {
    status: query.status !== undefined ? query.status : 'active',
    typeId: query.typeId || '',
    officeId: query.officeId || '',
    assignedTo: query.assignedTo || '',
    risk: query.risk || '',
    q: query.q || '',
    sort: query.sort || 'urgency'
  };

  let staff = [];
  if (isManager) {
    try { staff = await api.staff(); } catch { staff = []; }
  }

  const listHost = () => $('#file-list', root);

  function paintFrame(total) {
    const { workTypes, offices } = store.get('catalogue');
    render(root, html`
      <div class="col gap-4">

        <div class="scroll-x">
          ${STATUS_TABS.map(t => html`
            <button class="pill-btn ${filters.status === t.id ? 'on' : ''}" data-status="${t.id}">
              ${t.label}
            </button>`)}
        </div>

        <div class="filter-bar">
          <div class="search-box">
            ${icon('search', 17)}
            <input type="search" id="f-q" placeholder="Ref no, client, patta, dag, village…"
                   value="${filters.q}" autocomplete="off">
          </div>

          <select id="f-type" aria-label="Work type">
            <option value="">All work types</option>
            ${workTypes.map(t => html`
              <option value="${t.id}" ${filters.typeId === t.id ? 'selected' : ''}>${t.name}</option>`)}
          </select>

          <select id="f-office" aria-label="Currently at">
            <option value="">Anywhere</option>
            ${offices.map(o => html`
              <option value="${o.id}" ${filters.officeId === o.id ? 'selected' : ''}>${o.name}</option>`)}
          </select>

          ${isManager && staff.length ? html`
            <select id="f-staff" aria-label="Assigned to">
              <option value="">Everyone</option>
              ${staff.map(s => html`
                <option value="${s.staffId}" ${filters.assignedTo === s.staffId ? 'selected' : ''}>
                  ${s.name}
                </option>`)}
            </select>` : ''}

          <select id="f-sort" aria-label="Sort">
            <option value="urgency" ${filters.sort === 'urgency' ? 'selected' : ''}>Most urgent first</option>
            <option value="recent" ${filters.sort === 'recent' ? 'selected' : ''}>Recently updated</option>
            <option value="ref" ${filters.sort === 'ref' ? 'selected' : ''}>File number</option>
            <option value="client" ${filters.sort === 'client' ? 'selected' : ''}>Client name</option>
          </select>

          ${hasActiveFilter() ? html`
            <button class="btn btn-ghost btn-sm" data-act="clear">${icon('x', 14)} Clear</button>` : ''}

          ${isManager && store.flag('feature.export', true) ? html`
            <button class="btn btn-ghost btn-sm" data-act="export">${icon('download', 15)} CSV</button>` : ''}
        </div>

        <div id="file-count" class="tiny dim">${total === null ? '' : `${total} file${total === 1 ? '' : 's'}`}</div>
        <div id="file-list"></div>
      </div>

      <a class="fab mobile-only" href="#/files/new" aria-label="New file">${icon('plus', 24)}</a>`);
  }

  function hasActiveFilter() {
    return filters.typeId || filters.officeId || filters.assignedTo || filters.risk || filters.q;
  }

  async function load() {
    const host = listHost();
    if (host) render(host, skeleton(5));
    try {
      const data = await api.files(filters);
      const files = data.files || [];
      const countEl = $('#file-count', root);
      if (countEl) countEl.textContent = `${data.total} file${data.total === 1 ? '' : 's'}`;

      render(listHost(), files.length
        ? html`<div class="grid-cards">${files.map(f => fileCard(f, { showAssignee: isManager }))}</div>`
        : emptyState('files',
            hasActiveFilter() ? 'Nothing matches those filters' : 'No files here yet',
            hasActiveFilter()
              ? 'Try clearing a filter or searching for something else.'
              : 'Open a file and every stage, office and deadline is tracked automatically.',
            hasActiveFilter()
              ? html`<button class="btn" data-act="clear">Clear filters</button>`
              : html`<a class="btn btn-primary" href="#/files/new">${icon('plus', 16)} Open a file</a>`));
    } catch (e) {
      render(listHost(), html`
        <div class="banner danger">${icon('alert-circle', 18)}
          <div><strong>Could not load files.</strong><div class="small mt-2">${e.message}</div></div>
        </div>`);
    }
  }

  function syncUrl() {
    const qs = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => { if (v) qs.set(k, v); });
    history.replaceState(null, '', '#/files' + (qs.toString() ? '?' + qs : ''));
  }

  paintFrame(null);
  await load();

  const reload = () => { syncUrl(); load(); };

  on(root, 'click', '[data-status]', (e, el) => {
    filters.status = el.dataset.status;
    paintFrame(null);
    reload();
  });

  on(root, 'click', '[data-act="clear"]', () => {
    filters = { status: filters.status, typeId: '', officeId: '', assignedTo: '', risk: '', q: '', sort: 'urgency' };
    paintFrame(null);
    reload();
  });

  on(root, 'change', 'select', (e, el) => {
    if (el.id === 'f-type') filters.typeId = el.value;
    if (el.id === 'f-office') filters.officeId = el.value;
    if (el.id === 'f-staff') filters.assignedTo = el.value;
    if (el.id === 'f-sort') filters.sort = el.value;
    reload();
  });

  const onSearch = debounce(() => { reload(); }, 320);
  on(root, 'input', '#f-q', (e, el) => { filters.q = el.value.trim(); onSearch(); });

  on(root, 'click', '[data-act="export"]', async (e, el) => {
    el.disabled = true;
    try {
      const r = await api.exportCsv({ status: filters.status });
      const blob = new Blob([r.csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = r.filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast('CSV downloaded.', 'ok');
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      el.disabled = false;
    }
  });
}

/* ═══════════════════════════ New file ═══════════════════════════ */

export async function renderNewFile(root) {
  setTitle('Open a new file');

  const { workTypes, landClasses, pattaTypes, priorities } = store.get('catalogue');
  const isManager = store.isManager();

  let staff = [];
  if (isManager) { try { staff = await api.staff(); } catch { staff = []; } }

  let clients = [];
  if (store.flag('feature.clients', true)) {
    try { clients = (await api.clients()).clients || []; } catch { clients = []; }
  }

  let selectedType = null;
  let busy = false;

  const categories = [...new Set(workTypes.map(t => t.category))];

  function paint() {
    render(root, html`
      <form id="new-file" class="col gap-4" style="max-width:860px">

        <!-- 1. What kind of work -->
        <section class="card">
          <h3>1 · What kind of work is this?</h3>
          <p class="muted small mt-2 mb-4">
            The stages, the offices and the allowed days all come from this choice.
            You can change any of them later on the file itself.
          </p>

          ${categories.map(cat => html`
            <div class="mb-4">
              <div class="upper dim mb-2">${cat}</div>
              <div class="grid-cards" style="grid-template-columns:repeat(auto-fill,minmax(230px,1fr))">
                ${workTypes.filter(t => t.category === cat).map(t => html`
                  <button type="button" class="file-card" data-type="${t.id}"
                          style="${selectedType === t.id
                            ? `border-color:${t.colour};box-shadow:0 0 0 2px ${t.colour}33;--risk-c:${t.colour}`
                            : `--risk-c:${t.colour}66`}">
                    <div class="row gap-2">
                      <span style="color:${t.colour}">${icon(t.icon, 18)}</span>
                      <span class="semi grow" style="line-height:1.3">${t.name}</span>
                      ${selectedType === t.id ? html`<span style="color:${t.colour}">${icon('check', 17)}</span>` : ''}
                    </div>
                    <div class="tiny dim">${t.stageCount} stages · about ${t.slaDays} days</div>
                  </button>`)}
              </div>
            </div>`)}
        </section>

        <!-- 2. Client & parties -->
        <section class="card">
          <h3 class="mb-4">2 · Client and parties</h3>
          <div class="col gap-4">
            ${clients.length ? html`
              <div class="field">
                <label for="clientId">Existing client</label>
                <select name="clientId" id="clientId">
                  <option value="">— New / not listed —</option>
                  ${clients.map(c => html`
                    <option value="${c.clientId}" data-name="${c.name}">
                      ${c.name}${c.village ? ` · ${c.village}` : ''}
                    </option>`)}
                </select>
              </div>` : ''}

            <div class="grid-2">
              <div class="field">
                <label for="clientName">Client name <span style="color:var(--risk-critical)">*</span></label>
                <input type="text" name="clientName" id="clientName" required placeholder="Who is this file for?">
              </div>
              <div class="field">
                <label for="counterparty">Other party</label>
                <input type="text" name="counterparty" id="counterparty" placeholder="Buyer / seller on the other side">
              </div>
            </div>

            <div class="field">
              <label for="copattadars">Co-Pattadars</label>
              <input type="text" name="copattadars" id="copattadars"
                     placeholder="Comma separated — every joint holder on the patta">
              <span class="help">
                Listing them now means the system can chase each signature later. A missed
                co-pattadar is the single most common reason a file stalls.
              </span>
            </div>
          </div>
        </section>

        <!-- 3. Land particulars -->
        <section class="card">
          <h3 class="mb-4">3 · Land particulars</h3>
          <div class="col gap-4">
            <div class="grid-3">
              <div class="field">
                <label for="pattaNo">Patta no.</label>
                <input type="text" name="pattaNo" id="pattaNo" placeholder="e.g. PP-118">
              </div>
              <div class="field">
                <label for="dagNo">Dag no.</label>
                <input type="text" name="dagNo" id="dagNo" placeholder="e.g. 452">
              </div>
              <div class="field">
                <label for="pattaType">Patta type</label>
                <select name="pattaType" id="pattaType">
                  <option value="">—</option>
                  ${pattaTypes.map(p => html`<option value="${p}">${p}</option>`)}
                </select>
              </div>
            </div>

            <div class="grid-2">
              <div class="field">
                <label for="landClass">Land class</label>
                <select name="landClass" id="landClass">
                  <option value="">—</option>
                  ${landClasses.map(c => html`<option value="${c}">${c}</option>`)}
                </select>
              </div>
              <div class="field">
                <label>Area</label>
                <div class="row gap-2">
                  <input type="number" name="areaBigha" placeholder="Bigha" min="0" step="0.01" aria-label="Bigha">
                  <input type="number" name="areaKatha" placeholder="Katha" min="0" step="0.01" aria-label="Katha">
                  <input type="number" name="areaLecha" placeholder="Lecha" min="0" step="0.01" aria-label="Lecha">
                </div>
              </div>
            </div>

            <div class="grid-2">
              <div class="field">
                <label for="village">Village</label>
                <input type="text" name="village" id="village">
              </div>
              <div class="field">
                <label for="mouza">Mouza</label>
                <input type="text" name="mouza" id="mouza">
              </div>
            </div>

            <div class="grid-2">
              <div class="field">
                <label for="circle">Revenue circle</label>
                <input type="text" name="circle" id="circle">
              </div>
              <div class="field">
                <label for="district">District</label>
                <input type="text" name="district" id="district"
                       value="${store.setting('org.district', '')}">
              </div>
            </div>
          </div>
        </section>

        <!-- 4. Handling -->
        <section class="card">
          <h3 class="mb-4">4 · Who handles it, and by when</h3>
          <div class="col gap-4">
            <div class="grid-2">
              <div class="field">
                <label for="assignedTo">Assigned to</label>
                ${isManager && staff.length ? html`
                  <select name="assignedTo" id="assignedTo">
                    ${staff.filter(s => s.status !== 'inactive').map(s => html`
                      <option value="${s.staffId}" ${s.staffId === (store.get('user') || {}).staffId ? 'selected' : ''}>
                        ${s.name} (${s.staffId})
                      </option>`)}
                  </select>`
                  : html`<input type="text" value="${(store.get('user') || {}).name || ''}" disabled>`}
              </div>
              <div class="field">
                <label for="priority">Priority</label>
                <select name="priority" id="priority">
                  ${priorities.map(p => html`
                    <option value="${p}" ${p === 'Normal' ? 'selected' : ''}>${p}</option>`)}
                </select>
              </div>
            </div>

            <div class="grid-2">
              <div class="field">
                <label for="targetDate">Promised to the client by</label>
                <input type="date" name="targetDate" id="targetDate">
                <span class="help">Leave blank to use the normal time for this work type.</span>
              </div>
              ${store.flag('feature.fees', true) ? html`
                <div class="field">
                  <label for="feeQuoted">Fee quoted (₹)</label>
                  <input type="number" name="feeQuoted" id="feeQuoted" min="0" step="1">
                </div>` : ''}
            </div>

            <div class="field">
              <label for="title">File title</label>
              <input type="text" name="title" id="title" placeholder="Left blank, we will name it for you">
            </div>

            <div class="field">
              <label for="notes">Notes</label>
              <textarea name="notes" id="notes" placeholder="Anything the person handling this needs to know"></textarea>
            </div>
          </div>
        </section>

        <div class="sticky-actions">
          <a class="btn" href="#/files">Cancel</a>
          <button type="submit" class="btn btn-primary btn-lg" ${busy ? 'disabled' : ''}>
            ${busy ? html`<span class="spinner"></span> Opening…` : html`${icon('check', 18)} Open file`}
          </button>
        </div>
      </form>`);
  }

  paint();

  on(root, 'click', '[data-type]', (e, el) => {
    selectedType = el.dataset.type;
    $$('[data-type]', root).forEach(b => {
      const t = store.workType(b.dataset.type);
      b.setAttribute('style', b.dataset.type === selectedType
        ? `border-color:${t.colour};box-shadow:0 0 0 2px ${t.colour}33;--risk-c:${t.colour}`
        : `--risk-c:${t.colour}66`);
      const tick = b.querySelector('[data-tick]');
      if (tick) tick.remove();
    });
  });

  on(root, 'change', '#clientId', (e, el) => {
    const opt = el.selectedOptions[0];
    const nameField = $('#clientName', root);
    if (opt && opt.dataset.name && nameField) nameField.value = opt.dataset.name;
  });

  on(root, 'submit', '#new-file', async (e) => {
    e.preventDefault();
    if (busy) return;

    if (!selectedType) {
      toast('Choose what kind of work this is first.', 'warn');
      root.scrollTo({ top: 0, behavior: 'smooth' });
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const form = $('#new-file', root);
    const payload = formData(form);
    payload.typeId = selectedType;

    if (!payload.clientName || !String(payload.clientName).trim()) {
      toast('Client name is required.', 'warn');
      $('#clientName', root)?.focus();
      return;
    }

    busy = true;
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Opening…';

    try {
      const r = await api.createFile(payload);
      toast(`File ${r.refNo} opened.`, 'ok');
      router.navigate('/file/' + r.fileId);
    } catch (err) {
      busy = false;
      btn.disabled = false;
      btn.textContent = 'Open file';
      if (err.code === 'QUEUED') {
        toast(err.message, 'warn', 6000);
        router.navigate('/files');
      } else {
        toast(err.message, 'err', 6000);
      }
    }
  });
}

export { sheet };
