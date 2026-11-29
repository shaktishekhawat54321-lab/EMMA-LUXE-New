/* ══════════════════════════════════════════════════════════════════════════
   Office Board — "where is my file right now?"
   ══════════════════════════════════════════════════════════════════════════
   Every live file grouped by the office physically holding it, with a day
   counter per file. This is the screen that answers Example 2 directly:
   the file reached the DC Office and nothing came back.
   ══════════════════════════════════════════════════════════════════════════ */

import { html, render, icon, skeleton, emptyState, on, days, toast } from '../core/ui.js';
import { api } from '../core/api.js';
import { store } from '../core/store.js';
import { setTitle } from '../app.js';
import { boardColumn } from './_components.js';

const KINDS = [
  { id: 'all',      label: 'Everywhere' },
  { id: 'govt',     label: 'Government offices' },
  { id: 'party',    label: 'With parties' },
  { id: 'internal', label: 'In our office' },
  { id: 'external', label: 'Notary / bank / other' }
];

export async function renderBoard(root, params, query) {
  setTitle('Where are my files', html`
    <button class="btn btn-ghost btn-sm" data-act="refresh">${icon('refresh', 15)}</button>`);

  render(root, html`
    <div class="board">
      ${[1, 2, 3].map(() => html`<div class="skel" style="height:300px"></div>`)}
    </div>`);

  let data = await api.dashboard();
  let kind = query.kind || 'all';
  let onlyStuck = false;

  function paint() {
    let board = (data.board || []);
    if (kind !== 'all') board = board.filter(c => c.kind === kind);

    if (onlyStuck) {
      board = board
        .map(c => ({ ...c, files: c.files.filter(f => f.risk !== 'ok') }))
        .filter(c => c.files.length)
        .map(c => ({ ...c, count: c.files.length }));
    }

    const totalFiles = board.reduce((n, c) => n + c.files.length, 0);
    const stuck = (data.board || []).reduce(
      (n, c) => n + c.files.filter(f => f.risk !== 'ok').length, 0);
    const oldest = (data.board || []).reduce(
      (m, c) => Math.max(m, c.oldestDays || 0), 0);

    render(root, html`
      <div class="col gap-4">

        <div class="card tight">
          <div class="row between wrap gap-3">
            <div>
              <div class="row gap-2">
                <span class="big bold">${totalFiles}</span>
                <span class="muted small">file${totalFiles === 1 ? '' : 's'} in ${board.length} place${board.length === 1 ? '' : 's'}</span>
              </div>
              <div class="tiny dim mt-2">
                ${stuck ? `${stuck} past their allowed days · ` : ''}oldest has waited ${days(oldest)}
              </div>
            </div>
            <button class="pill-btn ${onlyStuck ? 'on' : ''}" data-act="stuck">
              ${icon('alert', 14)} Only what is stuck
            </button>
          </div>
        </div>

        <div class="scroll-x">
          ${KINDS.map(k => html`
            <button class="pill-btn ${kind === k.id ? 'on' : ''}" data-kind="${k.id}">${k.label}</button>`)}
        </div>

        ${board.length
          ? html`<div class="board">${board.map(c => boardColumn(c))}</div>`
          : emptyState('grid',
              onlyStuck ? 'Nothing is stuck' : 'No live files here',
              onlyStuck
                ? 'Every file in this view is still inside its allowed time.'
                : 'Files appear here as soon as they are opened and assigned.',
              html`<a class="btn btn-primary" href="#/files/new">${icon('plus', 16)} Open a file</a>`)}

        ${board.filter(c => c.kind === 'govt' && c.phone).length ? html`
          <section class="card">
            <h3 class="mb-3">Office contacts</h3>
            <div class="col gap-2">
              ${board.filter(c => c.phone || c.contact).map(c => html`
                <div class="row gap-3">
                  <i class="office-dot" style="--dot-c:${c.colour}"></i>
                  <span class="grow truncate small semi">${c.name}</span>
                  <span class="tiny dim truncate">${c.contact || ''}</span>
                  ${c.phone ? html`<a class="btn btn-sm" href="tel:${c.phone}">${icon('phone', 14)} Call</a>` : ''}
                </div>`)}
            </div>
          </section>` : ''}
      </div>`);
  }

  paint();

  on(root, 'click', '[data-kind]', (e, el) => { kind = el.dataset.kind; paint(); });
  on(root, 'click', '[data-act="stuck"]', () => { onlyStuck = !onlyStuck; paint(); });

  document.querySelector('[data-act="refresh"]')?.addEventListener('click', async () => {
    data = await api.dashboard();
    paint();
    toast('Board refreshed.', 'ok', 1500);
  });
}
