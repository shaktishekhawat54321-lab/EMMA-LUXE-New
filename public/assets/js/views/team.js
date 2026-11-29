/* ══════════════════════════════════════════════════════════════════════════
   Team — add staff, set PINs, see who is carrying what
   ══════════════════════════════════════════════════════════════════════════ */

import {
  html, render, icon, skeleton, toast, on, sheet, confirmSheet,
  avatar, colourFor, timeAgo, formData, emptyState
} from '../core/ui.js';
import { api } from '../core/api.js';
import { store } from '../core/store.js';
import { setTitle } from '../app.js';
import { workloadTable } from './_components.js';

export async function renderTeam(root) {
  const isAdmin = store.isAdmin();

  setTitle('Team', isAdmin ? html`
    <button class="btn btn-primary btn-sm" data-act="add-staff">
      ${icon('user-plus', 16)}<span class="desktop-only"> Add staff</span>
    </button>` : '');

  render(root, skeleton(5));

  let staff = [];
  let workload = [];

  async function load() {
    const [s, dash] = await Promise.all([api.staff(), api.dashboard()]);
    staff = s || [];
    workload = dash.workload || [];
    paint();
  }

  function paint() {
    const active = staff.filter(s => s.status !== 'inactive');
    const inactive = staff.filter(s => s.status === 'inactive');
    const loadById = {};
    workload.forEach(w => { loadById[w.staffId] = w; });

    render(root, html`
      <div class="col gap-5">

        ${!staff.length ? emptyState('users', 'No staff yet',
            'Add each person who handles files. They sign in with the Staff ID and PIN you give them.',
            isAdmin ? html`<button class="btn btn-primary" data-act="add-staff">${icon('user-plus', 16)} Add your first staff member</button>` : '')
        : html`
          <section>
            <div class="row between mb-3">
              <h3>People</h3>
              <span class="tiny dim">${active.length} active${inactive.length ? ` · ${inactive.length} disabled` : ''}</span>
            </div>
            <div class="grid-cards">
              ${active.map(s => staffCard(s, loadById[s.staffId], isAdmin))}
            </div>
          </section>

          ${store.flag('feature.staff_scorecard', true) && workload.length ? html`
            <section class="card flush">
              <div class="card-head">
                <div class="grow">
                  <h3>Scorecard</h3>
                  <div class="tiny dim">Last 30 days — who finishes on time and who is slipping</div>
                </div>
              </div>
              ${workloadTable(workload)}
            </section>` : ''}

          ${inactive.length ? html`
            <section>
              <h3 class="mb-3">Disabled accounts</h3>
              <div class="grid-cards">
                ${inactive.map(s => staffCard(s, loadById[s.staffId], isAdmin))}
              </div>
            </section>` : ''}

          ${isAdmin ? html`
            <section class="card">
              <div class="row between mb-3">
                <div>
                  <h3>Signed-in devices</h3>
                  <div class="tiny dim">Sign a device out if a phone is lost or a person leaves</div>
                </div>
                <button class="btn btn-sm" data-act="sessions">${icon('refresh', 14)} Load</button>
              </div>
              <div id="sessions-host"></div>
            </section>` : ''}
        `}
      </div>`);
  }

  function staffCard(s, w, canEdit) {
    const locked = s.lockedUntil && new Date(s.lockedUntil) > new Date();
    return html`
      <div class="file-card" style="--risk-c:${s.colour || colourFor(s.staffId)}">
        <div class="row gap-3">
          ${avatar(s.name, s.colour, 'lg')}
          <div class="grow" style="min-width:0">
            <div class="row gap-2">
              <span class="semi truncate">${s.name}</span>
              ${s.role === 'admin' ? html`<span class="chip accent">Admin</span>`
                : s.role === 'manager' ? html`<span class="chip accent">Manager</span>` : ''}
            </div>
            <div class="tiny dim">${s.staffId}${s.designation ? ' · ' + s.designation : ''}</div>
          </div>
          ${canEdit ? html`
            <button class="btn btn-ghost btn-sm btn-icon" data-edit="${s.staffId}" aria-label="Edit">
              ${icon('edit', 15)}
            </button>` : ''}
        </div>

        ${locked ? html`
          <div class="banner danger" style="padding:8px 12px">${icon('lock', 15)}
            <span class="tiny">Locked after wrong PINs until ${new Date(s.lockedUntil).toLocaleTimeString()}</span>
          </div>` : ''}
        ${s.mustChangePin ? html`
          <div class="chip warn">${icon('key', 12)} Must set a new PIN at next sign-in</div>` : ''}

        ${w ? html`
          <div class="row gap-2 wrap">
            <span class="chip">${w.active} live</span>
            ${w.overdue ? html`<span class="chip overdue">${w.overdue} overdue</span>` : ''}
            ${w.stale ? html`<span class="chip stale">${w.stale} quiet</span>` : ''}
            ${w.onTimePct !== null
              ? html`<span class="chip ${w.onTimePct >= 80 ? 'ok' : 'warn'}">${w.onTimePct}% on time</span>` : ''}
          </div>` : ''}

        <div class="row between tiny dim">
          <span>${s.phone || 'no phone'}</span>
          <span>${s.lastSeen ? 'seen ' + timeAgo(s.lastSeen) : 'never signed in'}</span>
        </div>

        ${canEdit ? html`
          <div class="row gap-2">
            <button class="btn btn-sm grow" data-reset="${s.staffId}">${icon('key', 14)} Reset PIN</button>
            <a class="btn btn-sm grow" href="#/files?assignedTo=${s.staffId}">${icon('files', 14)} Files</a>
          </div>` : ''}
      </div>`;
  }

  await load();

  /* ── Add staff ── */
  const addStaff = async () => {
    let created = null;
    await sheet({
      title: 'Add a staff member',
      subtitle: 'They sign in with the Staff ID and PIN you set here.',
      body: html`
        <form id="staff-form" class="col gap-4">
          <div class="grid-2">
            <div class="field">
              <label for="s-id">Staff ID <span style="color:var(--risk-critical)">*</span></label>
              <input type="text" name="staffId" id="s-id" required maxlength="20"
                     placeholder="RAJU01" autocapitalize="characters" spellcheck="false">
              <span class="help">Letters, numbers, - and _ only.</span>
            </div>
            <div class="field">
              <label for="s-name">Full name <span style="color:var(--risk-critical)">*</span></label>
              <input type="text" name="name" id="s-name" required placeholder="Rajesh Kalita">
            </div>
          </div>
          <div class="grid-2">
            <div class="field">
              <label for="s-role">Role</label>
              <select name="role" id="s-role">
                <option value="staff" selected>Staff — sees only their own files</option>
                <option value="manager">Manager — sees everything, can reassign</option>
                <option value="admin">Admin — full control and settings</option>
              </select>
            </div>
            <div class="field">
              <label for="s-desig">Designation</label>
              <input type="text" name="designation" id="s-desig" placeholder="Field Executive">
            </div>
          </div>
          <div class="grid-2">
            <div class="field">
              <label for="s-phone">Phone</label>
              <input type="tel" name="phone" id="s-phone" inputmode="tel">
            </div>
            <div class="field">
              <label for="s-email">Email</label>
              <input type="email" name="email" id="s-email">
            </div>
          </div>
          <div class="field">
            <label for="s-pin">Starting PIN</label>
            <input type="text" name="pin" id="s-pin" inputmode="numeric" maxlength="8"
                   placeholder="Leave blank and we will generate one">
            <span class="help">4 to 8 digits. They will be asked to change it on first sign-in.</span>
          </div>
          <div class="field">
            <label for="s-circles">Circles they cover</label>
            <input type="text" name="circles" id="s-circles" placeholder="Guwahati, Sonapur">
          </div>
        </form>`,
      actions: [
        { label: 'Cancel', value: null },
        { label: 'Add staff member', value: 'add', kind: 'btn-primary', keepOpen: true }
      ],
      onMount(rootEl, close) {
        const btn = rootEl.querySelector('[data-sheet-act]:last-child');
        btn.addEventListener('click', async () => {
          const p = formData(rootEl.querySelector('#staff-form'));
          p.mustChangePin = true;
          if (!p.staffId || !p.name) {
            return inlineErr(rootEl, 'Staff ID and name are both required.');
          }
          btn.disabled = true;
          btn.innerHTML = '<span class="spinner"></span> Adding…';
          try {
            created = await api.createStaff(p);
            close('added');
          } catch (e) {
            btn.disabled = false;
            btn.textContent = 'Add staff member';
            inlineErr(rootEl, e.message);
          }
        });
      }
    });

    if (!created) return;
    await credentialsSheet(created.staffId, created.pin);
    await load();
  };

  on(root, 'click', '[data-act="add-staff"]', addStaff);
  const topbar = document.querySelector('#topbar-actions');
  if (topbar) topbar.onclick = (e) => { if (e.target.closest('[data-act="add-staff"]')) addStaff(); };

  /* ── Reset PIN ── */
  on(root, 'click', '[data-reset]', async (e, el) => {
    const id = el.dataset.reset;
    const ok = await confirmSheet('Reset the PIN?',
      `${id} will be signed out of every device and must set a new PIN at their next sign-in.`,
      { confirmLabel: 'Reset PIN' });
    if (!ok) return;
    try {
      const r = await api.resetPin({ staffId: id });
      await credentialsSheet(id, r.pin);
      await load();
    } catch (err) { toast(err.message, 'err'); }
  });

  /* ── Edit staff ── */
  on(root, 'click', '[data-edit]', async (e, el) => {
    const s = staff.find(x => x.staffId === el.dataset.edit);
    if (!s) return;

    const action = await sheet({
      title: s.name,
      subtitle: `${s.staffId} · ${s.role}`,
      body: html`
        <form id="edit-staff" class="col gap-4">
          <div class="grid-2">
            <div class="field"><label>Full name</label>
              <input type="text" name="name" value="${s.name}"></div>
            <div class="field"><label>Designation</label>
              <input type="text" name="designation" value="${s.designation || ''}"></div>
          </div>
          <div class="grid-2">
            <div class="field"><label>Phone</label>
              <input type="tel" name="phone" value="${s.phone || ''}"></div>
            <div class="field"><label>Email</label>
              <input type="email" name="email" value="${s.email || ''}"></div>
          </div>
          <div class="grid-2">
            <div class="field"><label>Role</label>
              <select name="role">
                <option value="staff" ${s.role === 'staff' ? 'selected' : ''}>Staff</option>
                <option value="manager" ${s.role === 'manager' ? 'selected' : ''}>Manager</option>
                <option value="admin" ${s.role === 'admin' ? 'selected' : ''}>Admin</option>
              </select></div>
            <div class="field"><label>Circles covered</label>
              <input type="text" name="circles" value="${s.circles || ''}"></div>
          </div>
          <label class="switch">
            <input type="checkbox" name="status" ${s.status !== 'inactive' ? 'checked' : ''}>
            <span class="switch-track"></span>
            <span class="small">Account is active</span>
          </label>
          ${s.lockedUntil && new Date(s.lockedUntil) > new Date() ? html`
            <label class="switch">
              <input type="checkbox" name="unlock" checked>
              <span class="switch-track"></span>
              <span class="small">Unlock now (they entered the wrong PIN too many times)</span>
            </label>` : ''}
          <div class="field"><label>Notes</label>
            <textarea name="notes">${s.notes || ''}</textarea></div>
        </form>`,
      actions: [
        { label: 'Cancel', value: null },
        { label: 'Sign out all devices', value: 'revoke' },
        { label: 'Save', value: 'save', kind: 'btn-primary', keepOpen: true }
      ],
      onMount(rootEl, close) {
        const btn = rootEl.querySelector('[data-sheet-act]:last-child');
        btn.addEventListener('click', async () => {
          const p = formData(rootEl.querySelector('#edit-staff'));
          p.staffId = s.staffId;
          p.status = p.status ? 'active' : 'inactive';
          btn.disabled = true;
          try {
            await api.updateStaff(p);
            close('saved');
          } catch (err) {
            btn.disabled = false;
            inlineErr(rootEl, err.message);
          }
        });
      }
    });

    if (action === 'saved') { toast('Saved.', 'ok'); await load(); }
    if (action === 'revoke') {
      try {
        const r = await api.revokeSessions(s.staffId);
        toast(`Signed out ${r.revoked} device(s).`, 'ok');
      } catch (err) { toast(err.message, 'err'); }
    }
  });

  /* ── Sessions ── */
  on(root, 'click', '[data-act="sessions"]', async (e, el) => {
    const host = document.getElementById('sessions-host');
    render(host, html`<div class="row center"><span class="spinner"></span></div>`);
    try {
      const rows = await api.staffSessions();
      render(host, rows.length
        ? html`<div class="table-wrap"><table class="table">
            <thead><tr><th>Staff</th><th>Device</th><th>Signed in</th><th>Last used</th></tr></thead>
            <tbody>${rows.map(r => html`<tr>
              <td class="semi">${r.staffId}</td>
              <td class="small">${r.device || '—'}</td>
              <td class="small dim">${timeAgo(r.issuedAt)}</td>
              <td class="small dim">${timeAgo(r.lastUsed)}</td>
            </tr>`)}</tbody></table></div>`
        : html`<p class="muted small">Nobody is signed in right now.</p>`);
    } catch (err) {
      render(host, html`<p class="small" style="color:var(--risk-critical)">${err.message}</p>`);
    }
  });
}

/** Show the new credentials once, clearly, with a copy button. */
async function credentialsSheet(staffId, pin) {
  await sheet({
    title: 'Give these to the staff member',
    dismissible: false,
    body: html`
      <div class="banner warn mb-4">${icon('alert', 18)}
        <span>This PIN is shown once. Write it down or copy it now.</span>
      </div>
      <div class="card tight center-text">
        <div class="upper dim">Staff ID</div>
        <div class="big bold mono mt-2">${staffId}</div>
        <div class="divider"></div>
        <div class="upper dim">Starting PIN</div>
        <div class="mono bold mt-2" style="font-size:2rem;letter-spacing:.3em">${pin}</div>
      </div>
      <button class="btn btn-block mt-4" id="copy-creds">${icon('copy', 16)} Copy both</button>
      <p class="tiny dim mt-4">
        They will be asked to choose their own PIN the first time they sign in.
        Send them the site link and tell them to add it to their home screen.
      </p>`,
    actions: [{ label: 'Done', value: true, kind: 'btn-primary' }],
    onMount(rootEl) {
      rootEl.querySelector('#copy-creds').addEventListener('click', async (e) => {
        const text = `Bhumi Track sign-in\nStaff ID: ${staffId}\nPIN: ${pin}\n${location.origin}`;
        try {
          await navigator.clipboard.writeText(text);
          e.currentTarget.textContent = 'Copied';
        } catch {
          toast('Copy failed — note it down manually.', 'warn');
        }
      });
    }
  });
}

function inlineErr(rootEl, message) {
  const body = rootEl.querySelector('.sheet-body');
  let box = rootEl.querySelector('#inline-err');
  if (!box) {
    box = document.createElement('div');
    box.id = 'inline-err';
    box.className = 'banner danger mb-4';
    body.prepend(box);
  }
  render(box, html`${icon('alert-circle', 18)}<span>${message}</span>`);
  body.scrollTo({ top: 0, behavior: 'smooth' });
}
