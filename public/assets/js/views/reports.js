/* ══════════════════════════════════════════════════════════════════════════
   Reports — where time actually goes
   ══════════════════════════════════════════════════════════════════════════ */

import { html, render, icon, skeleton, emptyState, toast, on, days } from '../core/ui.js';
import { api } from '../core/api.js';
import { setTitle } from '../app.js';
import { statTiles, typeMixBars, workloadTable } from './_components.js';

const TABS = [
  { id: 'overview',    label: 'Overview' },
  { id: 'aging',       label: 'Aging' },
  { id: 'office',      label: 'By office' },
  { id: 'stageTiming', label: 'Slowest steps' },
  { id: 'staff',       label: 'By staff' },
  { id: 'throughput',  label: 'Throughput' }
];

export async function renderReports(root, params, query) {
  setTitle('Reports', html`
    <button class="btn btn-ghost btn-sm" data-act="csv">${icon('download', 15)}<span class="desktop-only"> Export</span></button>`);

  let tab = query.kind || 'overview';
  const cache = {};

  async function load() {
    render(root, html`
      <div class="col gap-4">
        <div class="scroll-x">
          ${TABS.map(t => html`<button class="pill-btn ${tab === t.id ? 'on' : ''}" data-tab="${t.id}">${t.label}</button>`)}
        </div>
        ${skeleton(5)}
      </div>`);

    if (!cache[tab]) cache[tab] = await api.reports(tab);
    const data = cache[tab];

    render(root, html`
      <div class="col gap-4">
        <div class="scroll-x">
          ${TABS.map(t => html`<button class="pill-btn ${tab === t.id ? 'on' : ''}" data-tab="${t.id}">${t.label}</button>`)}
        </div>
        ${renderTab(tab, data)}
      </div>`);
  }

  function renderTab(kind, data) {
    if (kind === 'overview') {
      return html`
        <div class="col gap-5">
          ${statTiles(data.stats)}
          <div class="grid-2">
            <section class="card">
              <h3 class="mb-3">Live work by type</h3>
              ${typeMixBars(data.typeMix)}
            </section>
            <section class="card">
              <h3 class="mb-3">Files by location</h3>
              ${data.board && data.board.length
                ? html`<div class="bar-chart">
                    ${(() => {
                      const max = Math.max(...data.board.map(b => b.count), 1);
                      return data.board.map(b => html`
                        <div class="bar-row">
                          <span class="truncate small">${b.name}</span>
                          <div class="bar-track">
                            <div class="bar-fill" style="width:${(b.count / max) * 100}%;background:${b.colour}"></div>
                          </div>
                          <span class="small semi nowrap">${b.count}</span>
                        </div>`);
                    })()}
                  </div>`
                : html`<p class="muted small">Nothing live.</p>`}
            </section>
          </div>
        </div>`;
    }

    if (kind === 'aging') {
      const total = data.buckets.reduce((n, b) => n + b.count, 0);
      if (!total) return emptyState('clock', 'No live files', 'Nothing to age yet.');
      return html`
        <div class="col gap-4">
          <section class="card">
            <h3 class="mb-3">How long files have been on their current step</h3>
            <div class="bar-chart">
              ${data.buckets.map(b => html`
                <div class="bar-row">
                  <span class="small">${b.label}</span>
                  <div class="bar-track">
                    <div class="bar-fill" style="width:${(b.count / Math.max(...data.buckets.map(x => x.count), 1)) * 100}%;
                         background:${b.min >= 15 ? 'var(--risk-critical)' : b.min >= 8 ? 'var(--risk-overdue)' : b.min >= 4 ? 'var(--risk-warn)' : 'var(--risk-ok)'}"></div>
                  </div>
                  <span class="small semi">${b.count}</span>
                </div>`)}
            </div>
          </section>

          ${data.buckets.filter(b => b.min >= 8 && b.files.length).map(b => html`
            <section class="card flush">
              <div class="card-head"><h3>${b.label}</h3><span class="board-count">${b.count}</span></div>
              <div class="table-wrap">
                <table class="table">
                  <thead><tr><th>Ref</th><th>File</th><th>At</th><th>Step</th><th class="right">Days</th><th>Staff</th></tr></thead>
                  <tbody>
                    ${b.files.map(f => html`
                      <tr>
                        <td class="mono tiny">${f.refNo}</td>
                        <td class="truncate" style="max-width:220px">${f.title}</td>
                        <td class="small">${f.office}</td>
                        <td class="small truncate" style="max-width:200px">${f.stage}</td>
                        <td class="right semi" style="color:var(--risk-critical)">${Math.round(f.days)}</td>
                        <td class="small">${f.assignedTo}</td>
                      </tr>`)}
                  </tbody>
                </table>
              </div>
            </section>`)}
        </div>`;
    }

    if (kind === 'office') {
      if (!data.rows.length) return emptyState('landmark', 'No live files', '');
      const max = Math.max(...data.rows.map(r => r.count), 1);
      return html`
        <section class="card">
          <h3 class="mb-2">Where your files sit</h3>
          <p class="muted small mb-4">
            Compare how long files really take at each office against what you expect.
          </p>
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>Office</th><th>Type</th><th class="right">Files</th><th>Share</th><th class="right">Oldest</th><th class="right">Expected</th></tr></thead>
              <tbody>
                ${data.rows.map(r => html`
                  <tr>
                    <td><div class="row gap-2"><i class="office-dot" style="--dot-c:${r.colour}"></i>
                      <span class="semi">${r.name}</span></div></td>
                    <td class="small dim">${r.kind}</td>
                    <td class="right semi">${r.count}</td>
                    <td style="min-width:110px">
                      <div class="bar-track" style="height:12px">
                        <div class="bar-fill" style="width:${(r.count / max) * 100}%;background:${r.colour}"></div>
                      </div>
                    </td>
                    <td class="right ${r.oldestDays > r.typicalDays ? '' : 'dim'}"
                        style="${r.oldestDays > r.typicalDays ? 'color:var(--risk-critical);font-weight:600' : ''}">
                      ${Math.round(r.oldestDays)}d
                    </td>
                    <td class="right dim">${r.typicalDays}d</td>
                  </tr>`)}
              </tbody>
            </table>
          </div>
        </section>`;
    }

    if (kind === 'stageTiming') {
      if (!data.rows.length) {
        return emptyState('chart', 'Not enough history yet',
          'Once stages start completing, this shows which steps really take longer than you allow for — so you can fix the estimates or chase the office.');
      }
      return html`
        <section class="card flush">
          <div class="card-head">
            <div class="grow">
              <h3>Allowed days vs. real days</h3>
              <div class="tiny dim">Biggest overruns first — your own benchmark data</div>
            </div>
          </div>
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>Work type</th><th>Step</th><th>Office</th>
                <th class="right">Allowed</th><th class="right">Average</th>
                <th class="right">Worst</th><th class="right">Gap</th><th class="right">Samples</th></tr></thead>
              <tbody>
                ${data.rows.map(r => html`
                  <tr>
                    <td class="small truncate" style="max-width:150px">${r.typeName}</td>
                    <td class="small semi truncate" style="max-width:230px">${r.seq}. ${r.stageName}</td>
                    <td class="small dim truncate" style="max-width:140px">${r.officeName}</td>
                    <td class="right dim">${r.sla}</td>
                    <td class="right semi">${r.avg}</td>
                    <td class="right dim">${r.worst}</td>
                    <td class="right">
                      <span class="chip ${r.variance > 3 ? 'critical' : r.variance > 0 ? 'warn' : 'ok'}">
                        ${r.variance > 0 ? '+' : ''}${r.variance}
                      </span>
                    </td>
                    <td class="right dim">${r.n}</td>
                  </tr>`)}
              </tbody>
            </table>
          </div>
        </section>`;
    }

    if (kind === 'staff') {
      return html`<section class="card flush">
        <div class="card-head"><h3>Staff performance</h3></div>
        ${workloadTable(data.rows)}
      </section>`;
    }

    if (kind === 'throughput') {
      if (!data.rows.length) return emptyState('trending-up', 'No history yet', '');
      const max = Math.max(...data.rows.flatMap(r => [r.opened, r.completed]), 1);
      return html`
        <section class="card">
          <h3 class="mb-2">Opened vs. completed</h3>
          <p class="muted small mb-4">If the blue bar keeps beating the green one, work is piling up.</p>
          <div class="bar-chart">
            ${data.rows.map(r => html`
              <div class="bar-row" style="grid-template-columns:72px 1fr auto">
                <span class="small mono">${r.month}</span>
                <div class="col gap-1">
                  <div class="bar-track" style="height:13px">
                    <div class="bar-fill" style="width:${(r.opened / max) * 100}%;background:var(--accent-500)"></div>
                  </div>
                  <div class="bar-track" style="height:13px">
                    <div class="bar-fill" style="width:${(r.completed / max) * 100}%;background:var(--risk-ok)"></div>
                  </div>
                </div>
                <span class="tiny nowrap">
                  <span style="color:var(--accent-500)">${r.opened}</span> /
                  <span style="color:var(--risk-ok)">${r.completed}</span>
                  ${r.avgDays ? html`<br><span class="dim">${days(r.avgDays)} avg</span>` : ''}
                </span>
              </div>`)}
          </div>
        </section>`;
    }

    return '';
  }

  await load();

  on(root, 'click', '[data-tab]', async (e, el) => {
    tab = el.dataset.tab;
    history.replaceState(null, '', '#/reports?kind=' + tab);
    await load();
  });

  const topbar = document.querySelector('#topbar-actions');
  if (topbar) {
    topbar.onclick = async (e) => {
      if (!e.target.closest('[data-act="csv"]')) return;
      try {
        const r = await api.exportCsv({});
        const blob = new Blob([r.csv], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = r.filename;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        toast('CSV downloaded.', 'ok');
      } catch (err) { toast(err.message, 'err'); }
    };
  }
}
