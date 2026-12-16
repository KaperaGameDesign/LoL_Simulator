// Damage over time for both builds (fight section): damage dealt so far or average DPS so far.
// Hover shows both builds' values at that moment.

import { esc } from './tooltip.js';

const num = (v, d = 0) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('en-US', { maximumFractionDigits: d });
export const CHART_METRICS = [
  ['damage', 'Damage dealt', 'Total damage dealt so far'],
  ['dps', 'Average DPS', 'Damage so far / time since the fight started'],
];
/** The healing view's metrics. */
export const HEAL_METRICS = [
  ['heal', 'Potential healing', 'Total healing including overheal'],
  ['hps', 'Potential HP/s', 'Healing including overheal divided by elapsed time'],
];
const W = 640;
const H = 220;
const PAD = { l: 48, r: 10, t: 10, b: 22 };
const POINTS = 240;
const COLORS = ['var(--a)', 'var(--b)'];

const HEALING = new Set(['heal', 'hps']);
/** Counted damage (or healing) of a result (after Combat Start) as [t, cumulative]; the fight starts at `from`. */
function cumulative(r, metric) {
  const from = r.measurementStart;
  let sum = 0;
  const events = HEALING.has(metric) ? r.heals ?? [] : r.countedDamages;
  const pts = events.filter((d) => d.t >= from - 1e-9).map((d) => [d.t - from, (sum += d.final)]);
  return { pts, end: r.duration };
}
function valueAt({ pts }, t) {
  let lo = 0;
  let hi = pts.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid][0] <= t + 1e-9) lo = mid + 1;
    else hi = mid;
  }
  return lo ? pts[lo - 1][1] : 0;
}
function sample(c, metric, t) {
  if (t > c.end + 1e-9) return null;
  const v = valueAt(c, t);
  if (metric === 'damage' || metric === 'heal') return v;
  return t > 0.05 ? v / t : null;
}

export function renderChart(results, metric = 'dps') {
  const ok = results.map((r) => (r && !r.error && (HEALING.has(metric) ? r.heals : r.countedDamages)?.length ? cumulative(r, metric) : null));
  const metrics = HEALING.has(metric) ? HEAL_METRICS : CHART_METRICS;
  if (!ok.some(Boolean)) return '';
  const end = Math.max(...ok.filter(Boolean).map((c) => c.end), 0.5);
  const ts = [...new Set([...Array.from({ length: POINTS + 1 }, (_, k) => (end * k) / POINTS),
    ...ok.filter(Boolean).map(c => c.end)])].sort((a, b) => a - b);
  const series = ok.map((c) => (c ? ts.map((t) => sample(c, metric, t)) : null));
  const max = Math.max(1, ...series.flat().filter((v) => v != null)) * 1.08;
  const x = (t) => PAD.l + ((W - PAD.l - PAD.r) * t) / end;
  const y = (v) => H - PAD.b - ((H - PAD.t - PAD.b) * v) / max;
  const lines = series.map((s, i) => {
    if (!s) return '';
    let d = '';
    let pen = false;
    s.forEach((v, k) => {
      if (v == null) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${x(ts[k]).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return `<path d="${d}" fill="none" stroke="${COLORS[i]}" stroke-width="2" stroke-linejoin="round"/>`;
  }).join('');
  const kills = results.map((r, i) => (r?.killedAt != null && ok[i] ? `<line x1="${x(r.killedAt - (r.measurementStart))}" x2="${x(r.killedAt - (r.measurementStart))}" y1="${PAD.t}" y2="${H - PAD.b}" stroke="${COLORS[i]}" stroke-dasharray="3 3" opacity=".7"><title>${i ? 'B' : 'A'}: target dies</title></line>` : '')).join('');
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const v = (max / 1.08) * f;
    return `<line x1="${PAD.l}" x2="${W - PAD.r}" y1="${y(v)}" y2="${y(v)}" stroke="#1d2733"/><text x="${PAD.l - 6}" y="${y(v) + 3}" text-anchor="end">${v >= 10000 ? `${num(v / 1000, 1)}k` : num(v)}</text>`;
  }).join('');
  const step = end > 20 ? 5 : end > 8 ? 1 : 0.5;
  const xTicks = [];
  for (let t = 0; t <= end + 1e-9; t += step) xTicks.push(`<text x="${x(t)}" y="${H - 6}" text-anchor="middle">${num(t, 1)}s</text>`);
  const data = esc(JSON.stringify({ ts: ts.map((t) => +t.toFixed(4)), s: series.map((s) => s && s.map((v) => (v == null ? null : +v.toFixed(1)))), end, W, l: PAD.l, r: PAD.r, metric }));
  return `<div class="chart">
    <div class="chips small">${metrics.map(([id, label, title]) => `<button class="${id === metric ? 'on' : ''}" data-act="chart" data-metric="${id}" title="${esc(title)}">${label}</button>`).join('')}
      <span class="muted">· <b class="colA-text">A</b> and <b class="colB-text">B</b>, from fight start${results.some((r) => r?.combatStartAt != null) ? ' (or Combat Start)' : ''}; dashed: target dies</span></div>
    <div class="chartbox"><svg viewBox="0 0 ${W} ${H}" data-chart="${data}">${yTicks}${xTicks.join('')}${kills}${lines}<line class="cursor" y1="${PAD.t}" y2="${H - PAD.b}" stroke="#fff" stroke-dasharray="2 3" opacity="0"/></svg>
    <div class="charttip" hidden></div></div></div>`;
}

const LABEL = Object.fromEntries([...CHART_METRICS, ...HEAL_METRICS].map(([id, l]) => [id, l]));
document.addEventListener('mousemove', (e) => {
  const svg = e.target.closest?.('svg[data-chart]');
  document.querySelectorAll('.charttip').forEach((tip) => { if (!svg || tip.parentElement !== svg.parentElement) tip.hidden = true; });
  document.querySelectorAll('svg[data-chart] .cursor').forEach((c) => { if (c.ownerSVGElement !== svg) c.setAttribute('opacity', '0'); });
  if (!svg) return;
  const d = JSON.parse(svg.dataset.chart);
  const box = svg.getBoundingClientRect();
  const px = ((e.clientX - box.left) / box.width) * d.W;
  const t = Math.min(d.end, Math.max(0, ((px - d.l) / (d.W - d.l - d.r)) * d.end));
  const k = d.ts.reduce((best, x, i) => Math.abs(x - t) < Math.abs(d.ts[best] - t) ? i : best, 0);
  const cur = svg.querySelector('.cursor');
  const cx = d.l + ((d.W - d.l - d.r) * d.ts[k]) / d.end;
  cur.setAttribute('x1', cx);
  cur.setAttribute('x2', cx);
  cur.setAttribute('opacity', '.6');
  const tip = svg.parentElement.querySelector('.charttip');
  const v = (i) => (d.s[i] && d.s[i][k] != null ? num(d.s[i][k]) : '—');
  tip.innerHTML = `<b>${num(d.ts[k], 2)} s</b> · ${LABEL[d.metric]}<br><span class="colA-text">A</span> ${v(0)}<br><span class="colB-text">B</span> ${v(1)}`;
  tip.hidden = false;
  const left = ((cx / d.W) * box.width);
  tip.style.left = `${left + 12 + 150 > box.width ? left - 150 : left + 12}px`;
});
