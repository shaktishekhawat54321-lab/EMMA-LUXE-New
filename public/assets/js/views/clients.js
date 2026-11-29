/* ══════════════════════════════════════════════════════════════════════════
   Clients — the people behind the files
   ══════════════════════════════════════════════════════════════════════════ */

import {
  html, render, icon, skeleton, emptyState, toast, on, sheet,
  confirmSheet, formData, debounce, avatar, colourFor
} from '../core/ui.js';
import { api } from '../core/api.js';
import { store } from '../core/store.js';
import { setTitle } from '../app.js';

export async function renderClients(root, params, query) {
  setTitle('Clients', html`
    <button class="btn btn-primary btn-sm" data-act="add-client">
      ${icon('plus', 16)}<span class="desktop-only"> Add client</span>
    </button>`);

  render(root, skeleton(5));

  let q = query.q || '';
  let clients = [];

  async function load() {
    clients = (await api.clients({ q })).clients || [];
    paint();
  }

  function paint() {
    render(root, html`
      <div class="col gap-4">
        <div class="filter-bar">
          <div class="search-box">
            ${icon('search', 17)}
            <input type="search" id="c-q" value="${q}" placeholder="Name, phone, village, ID number…">
          </div>
          <span class="tiny dim">${clients.length} client${clients.length === 1 ? '' : 's'}</span>
        </div>

        ${clients.length
          ? html`<div class="grid-cards">${clients.map(clientCard)}</div>`
          : emptyState('user', q ? 'No match' : 'No clients yet',
              q ? 'Try a different search.' :
                  'Add the people you work for once, then pick them when opening a file.',
              html`<button class="btn btn-primary" data-act="add-client">${icon('plus', 16)} Add a client</button>`)}
      </div>`);
  }

  function clientCard(c) {
    return html`
      <div class="file-card" style="--risk-c:${colourFor(c.clientId)}" id="client-${c.clientId}">
        <div class="row gap-3">
          ${avatar(c.name, colourFor(c.clientId), 'lg')}
          <div class="grow" style="min-width:0">
            <div class="semi truncate">${c.name}</div>
            <div class="tiny dim">${c.partyRole || 'Client'}${c.village ? ' · ' + c.village : ''}</div>
          </div>
          <button class="btn btn-ghost btn-sm btn-icon" data-edit="${c.clientId}" aria-label="Edit">
            ${icon('edit', 15)}
          </button>
        </div>

        <div class="row gap-2 wrap">
          ${c.activeCount ? html`<span class="chip accent">${c.activeCount} live</span>` : ''}
          ${c.fileCount ? html`<span class="chip">${c.fileCount} total</span>` : html`<span class="chip">No files</span>`}
          ${c.idNumber ? html`<span class="chip mono tiny">${c.idType || 'ID'} ····${String(c.idNumber).slice(-4)}</span>` : ''}
        </div>

        <div class="row gap-2">
          ${c.phone ? html`<a class="btn btn-sm grow" href="tel:${c.phone}">${icon('phone', 14)} ${c.phone}</a>` : ''}
          ${c.fileCount ? html`
            <a class="btn btn-sm grow" href="#/files?q=${encodeURIComponent(c.name)}">
              ${icon('files', 14)} Files
            </a>` : ''}
        </div>
      </div>`;
  }

  await load();

  if (query.focus) {
    setTimeout(() => {
      document.getElementById('client-' + query.focus)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 200);
  }

  const onSearch = debounce(async () => { await load(); }, 300);
  on(root, 'input', '#c-q', (e, el) => { q = el.value.trim(); onSearch(); });

  const openForm = (existing) => clientForm(existing, load);
  on(root, 'click', '[data-act="add-client"]', () => openForm(null));
  on(root, 'click', '[data-edit]', (e, el) => {
    openForm(clients.find(c => c.clientId === el.dataset.edit));
  });

  const topbar = document.querySelector('#topbar-actions');
  if (topbar) topbar.onclick = (e) => { if (e.target.closest('[data-act="add-client"]')) openForm(null); };
}

async function clientForm(existing, onSaved) {
  const { partyRoles } = store.get('catalogue');
  const c = existing || {};

  const action = await sheet({
    title: existing ? 'Edit client' : 'Add a client',
    body: html`
      <form id="client-form" class="col gap-4">
        <div class="grid-2">
          <div class="field">
            <label for="cl-name">Name <span style="color:var(--risk-critical)">*</span></label>
            <input type="text" name="name" id="cl-name" required value="${c.name || ''}">
          </div>
          <div class="field">
            <label for="cl-role">Role</label>
            <select name="partyRole" id="cl-role">
              <option value="">—</option>
              ${partyRoles.map(r => html`<option ${r === c.partyRole ? 'selected' : ''}>${r}</option>`)}
            </select>
          </div>
        </div>
        <div class="grid-2">
          <div class="field"><label>Phone</label>
            <input type="tel" name="phone" inputmode="tel" value="${c.phone || ''}"></div>
          <div class="field"><label>Alternate phone</label>
            <input type="tel" name="altPhone" inputmode="tel" value="${c.altPhone || ''}"></div>
        </div>
        <div class="field"><label>Email</label>
          <input type="email" name="email" value="${c.email || ''}"></div>
        <div class="field"><label>Address</label>
          <textarea name="address">${c.address || ''}</textarea></div>
        <div class="grid-2">
          <div class="field"><label>Village</label>
            <input type="text" name="village" value="${c.village || ''}"></div>
          <div class="field"><label>Mouza</label>
            <input type="text" name="mouza" value="${c.mouza || ''}"></div>
        </div>
        <div class="grid-2">
          <div class="field"><label>Circle</label>
            <input type="text" name="circle" value="${c.circle || ''}"></div>
          <div class="field"><label>District</label>
            <input type="text" name="district" value="${c.district || store.setting('org.district', '')}"></div>
        </div>
        <div class="grid-2">
          <div class="field"><label>ID type</label>
            <select name="idType">
              <option value="">—</option>
              ${['Aadhaar', 'PAN', 'Voter ID', 'Driving Licence', 'Passport', 'Other']
                .map(t => html`<option ${t === c.idType ? 'selected' : ''}>${t}</option>`)}
            </select></div>
          <div class="field"><label>ID number</label>
            <input type="text" name="idNumber" value="${c.idNumber || ''}"></div>
        </div>
        <div class="field"><label>Notes</label>
          <textarea name="notes">${c.notes || ''}</textarea></div>
      </form>`,
    actions: [
      { label: 'Cancel', value: null },
      ...(existing && store.isManager() ? [{ label: 'Delete', value: 'delete', kind: 'btn-danger' }] : []),
      { label: 'Save', value: 'save', kind: 'btn-primary', keepOpen: true }
    ],
    onMount(rootEl, close) {
      const btn = rootEl.querySelector('[data-sheet-act]:last-child');
      btn.addEventListener('click', async () => {
        const p = formData(rootEl.querySelector('#client-form'));
        if (!p.name || !p.name.trim()) {
          const body = rootEl.querySelector('.sheet-body');
          let box = rootEl.querySelector('#inline-err');
          if (!box) {
            box = document.createElement('div');
            box.id = 'inline-err'; box.className = 'banner danger mb-4';
            body.prepend(box);
          }
          render(box, html`${icon('alert-circle', 18)}<span>A name is required.</span>`);
          return;
        }
        if (existing) p.clientId = existing.clientId;
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner"></span> Saving…';
        try {
          await api.saveClient(p);
          close('saved');
        } catch (e) {
          btn.disabled = false;
          btn.textContent = 'Save';
          toast(e.message, 'err');
        }
      });
    }
  });

  if (action === 'saved') { toast('Client saved.', 'ok'); await onSaved(); }

  if (action === 'delete' && existing) {
    const ok = await confirmSheet('Delete this client?',
      `${existing.name} will be removed. Files already linked keep the name recorded on them.`,
      { danger: true, confirmLabel: 'Delete' });
    if (!ok) return;
    try {
      await api.deleteClient(existing.clientId);
      toast('Client deleted.', 'ok');
      await onSaved();
    } catch (e) { toast(e.message, 'err', 6000); }
  }
}
