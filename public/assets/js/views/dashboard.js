/* ══════════════════════════════════════════════════════════════════════════
   Today — the first thing anyone sees
   ══════════════════════════════════════════════════════════════════════════ */

import { html, render, icon, skeleton, emptyState } from '../core/ui.js';
import { api } from '../core/api.js';
import { store } from '../core/store.js';
import { setTitle } from '../app.js';
import {
  statTiles, attentionRow, boardColumn, activityList,
  workloadTable, sectionHead, typeMixBars
} from './_components.js';

export async function renderDashboard(root) {
  const user = store.get('user') || {};
  const isManager = store.isManager();
  const firstName = String(user.name || '').split(' ')[0] || 'there';

  setTitle('Today', html`
    <a class="btn btn-primary btn-sm desktop-only" href="#/files/new">
      ${icon('plus', 16)} New file
    </a>`);

  render(root, html`
    <div class="col gap-5">
      <div>${skeleton(1)}</div>
      <div class="tiles">
        ${[1, 2, 3, 4, 5, 6].map(() => html`<div class="skel" style="height:92px"></div>`)}
      </div>
      <div class="skel" style="height:260px"></div>
    </div>`);

  const data = await api.dashboard();
  const stats = data.stats || {};
  const attention = data.attention || [];
  const board = (data.board || []).filter(c => c.kind === 'govt' || c.kind === 'party');

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const headline = headlineFor(stats, attention);

  render(root, html`
    <div class="col gap-5">

      <!-- Greeting + the single most important sentence -->
      <section class="card" style="padding:var(--sp-5)">
        <div class="row between wrap gap-4">
          <div style="min-width:0">
            <div class="muted small">${greeting}, ${firstName}</div>
            <h2 class="mt-2">${headline.title}</h2>
            <p class="muted small mt-2">${headline.detail}</p>
          </div>
          ${headline.action}
        </div>
      </section>

      ${statTiles(stats, { compact: !isManager })}

      <!-- Attention queue -->
      ${store.flag('feature.attention', true) ? html`
      <section class="card flush">
        <div class="card-head">
          <div class="grow">
            <h3>Needs chasing today</h3>
            <div class="tiny dim">Ranked by what costs you most if it waits another day</div>
          </div>
          ${attention.length > 6
            ? html`<a class="btn btn-ghost btn-sm" href="#/attention">
                     See all ${data.attentionTotal} ${icon('chevronRight', 14)}</a>` : ''}
        </div>
        ${attention.length
          ? html`<div>${attention.slice(0, 6).map((a, i) => attentionRow(a, i + 1))}</div>`
          : emptyState('check-circle', 'Nothing is stuck',
              'Every live file is inside its allowed time. This is what a good day looks like.')}
      </section>` : ''}

      <!-- Where the files are -->
      ${store.flag('feature.office_board', true) && board.length ? html`
      <section>
        ${sectionHead('Where your files are right now',
          html`<a class="btn btn-ghost btn-sm" href="#/board">Full board ${icon('chevronRight', 14)}</a>`)}
        <div class="board">
          ${board.slice(0, 4).map(c => boardColumn(c, { limit: 3 }))}
        </div>
      </section>` : ''}

      <div class="grid-2">
        <!-- Work mix -->
        <section class="card">
          ${sectionHead('Live work by type')}
          ${typeMixBars(data.typeMix)}
        </section>

        <!-- Recent movement -->
        <section class="card">
          ${sectionHead('Latest movement',
            html`<a class="btn btn-ghost btn-sm" href="#/files?sort=recent">All ${icon('chevronRight', 14)}</a>`)}
          ${activityList((data.recent || []).slice(0, 10))}
        </section>
      </div>

      ${isManager && data.workload && data.workload.length ? html`
      <section class="card flush">
        <div class="card-head">
          <div class="grow">
            <h3>Team load</h3>
            <div class="tiny dim">Who is carrying what, and who has gone quiet</div>
          </div>
          <a class="btn btn-ghost btn-sm" href="#/team">Manage ${icon('chevronRight', 14)}</a>
        </div>
        ${workloadTable(data.workload)}
      </section>` : ''}

    </div>

    <a class="fab mobile-only" href="#/files/new" aria-label="New file">${icon('plus', 24)}</a>
  `);
}

/**
 * One honest sentence about the state of the business, chosen by severity.
 */
function headlineFor(stats, attention) {
  const critical = attention.filter(a => a.risk === 'critical').length;
  const noUpdate = stats.noUpdate || 0;
  const overdue = stats.overdue || 0;
  const dueToday = stats.dueToday || 0;

  if (critical) {
    return {
      title: `${critical} file${critical === 1 ? '' : 's'} need${critical === 1 ? 's' : ''} you now`,
      detail: 'These are well past their allowed time. Every extra day here is a day your client waits.',
      action: html`<a class="btn btn-danger" href="#/attention">${icon('alert', 17)} Open the queue</a>`
    };
  }
  if (noUpdate) {
    return {
      title: `${noUpdate} file${noUpdate === 1 ? ' is' : 's are'} sitting at an office with no update`,
      detail: 'Someone lodged these and nothing has come back. A phone call today usually unblocks them.',
      action: html`<a class="btn btn-primary" href="#/board">${icon('grid', 17)} See where they are</a>`
    };
  }
  if (overdue) {
    return {
      title: `${overdue} file${overdue === 1 ? '' : 's'} past the allowed days`,
      detail: 'Not critical yet, but they will be if they are not moved this week.',
      action: html`<a class="btn btn-primary" href="#/attention">${icon('alert', 17)} Review</a>`
    };
  }
  if (dueToday) {
    return {
      title: `${dueToday} stage${dueToday === 1 ? '' : 's'} due today`,
      detail: 'Clear these and nothing slips into the overdue list tomorrow.',
      action: html`<a class="btn btn-primary" href="#/attention">${icon('clock', 17)} See today</a>`
    };
  }
  if (!stats.active) {
    return {
      title: 'No live files yet',
      detail: 'Open your first file and every stage, office and deadline will be tracked from here.',
      action: html`<a class="btn btn-primary" href="#/files/new">${icon('plus', 17)} Open a file</a>`
    };
  }
  return {
    title: 'Everything is on track',
    detail: `All ${stats.active} live file${stats.active === 1 ? '' : 's'} are inside their allowed time. You will be alerted the moment one is not.`,
    action: html`<a class="btn" href="#/board">${icon('grid', 17)} View the board</a>`
  };
}
