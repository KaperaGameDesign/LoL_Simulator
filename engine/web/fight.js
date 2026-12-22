// Damage section (docs/UI_PLAN.md §4): shared target and mode (D1), per column: pre-stacked start, the mode's input
// (priority list, burst combo, custom rotation) and results (summary, by source direct and marginal), A vs B comparison.

import { runScenario } from '/src/combat/scenario.ts';
import { presets, stageFor } from '/src/target-presets.ts';
import { data, targetFor, bursts, defaultPriority, deps, itemIds, kitOf, prestackValue, reactsToAllyHeals, scenarioFor, sourceIcon, sourceName } from './model.js';
import { timelineLegend, actionLabel, handleRotation, renderHitLog, renderRotation, renderStepTable, renderTimeline, spanText, stepTimes } from './rotation.js';
import { controlInput } from './setup.js';
import { esc } from './tooltip.js';
import { stepper, effectIcon } from './ui.js';
import { renderChart } from './chart.js';
import { addSurvival, renderSurvivalResults, survivalBar, survivalComparison } from './survival.js';

const num = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('en-US', { maximumFractionDigits: d });
const MODES = [['sustained', 'Sustained'], ['burst', 'Burst'], ['custom', 'Custom']];
const NAMES = ['Build A', 'Build B'];
const CLS = ['colA', 'colB'];

/**
 * Runs the fight of a column. Errors are shown in the column instead of breaking the page. `survival: false` leaves
 * the survivability search (dozens of runs) to `survivalFor`, so the page can do it as a separate step.
 */
export function runFight(col, S, comp, { survival = true } = {}) {
  const sc = scenarioFor(col, S, comp);
  if (!sc) return null;
  try {
    const result = runScenario(sc, deps);
    if (survival) survivalFor(result, col, S, comp);
    return result;
  } catch (e) {
    return { error: e.message };
  }
}

/** The survivability search for a fight result, in the survivability view only. */
export function survivalFor(result, col, S, comp) {
  if (view(S) === 'survival' && result && !result.error && !result.pendingStart) addSurvival(result, scenarioFor(col, S, comp), S);
}

// ------------------------------------------------------------------ shared bar
// Small line icons keep the controls distinct from item art and the two build colors.
const GLYPHS = {
  dummy: 'M12 2v4m0 12v4M2 12h4m12 0h4M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  hp: 'M12 21 3.8 12C-1 6 6 0 12 6c6-6 13 0 8.2 6Z',
  bonusHp: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z',
  armor: 'm4 10 2-6 6-2 6 2 2 6v8l-6 4v-9l6-3M4 10v8l6 4v-9Z',
  mr: 'm12 2 9 8-9 12L3 10ZM3 10h18M12 2 9 10l3 12 3-12Z',
  shield: 'M12 2 3 6v5q1 7 9 11 8-4 9-11V6Z',
  move: 'M6 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0m0 0h10a3 3 0 1 0 0-6H9a3 3 0 1 1 0-6h12m-4-3 4 3-4 3',
  mode: 'M3 6h6m4 0h8M3 18h11m4 0h3M3 12h2m4 0h12M9 4v4m5 8v4M5 10v4',
  results: 'M4 20v-6m7 6V5m7 15V9',
};
function glyph(key) {
  return `<svg class="glyph ${key}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${GLYPHS[key]}"/></svg>`;
}

export function renderFightBar(S, comps) {
  const preset = Object.hasOwn(presets, S.target.preset) ? S.target.preset : '';
  const summary = (col, i) => {
    if (!comps[i]) return '';
    const t = targetFor(col, S.target);
    return `<p class="small"><b class="${CLS[i]}-text">${i?'B':'A'} · Lv ${col.level} · ${stageFor(itemIds(col),data.items)} items</b>
      · ${num(t.hp,0)} HP (+${num(t.bonusHp,0)} bonus included) · ${num(t.armor+t.bonusArmor)} armor · ${num(t.mr+t.bonusMr)} MR
      · ${num(t.shield,0)} shield/heal${t.magicShield?' + '+num(t.magicShield,0)+' magic shield':''}</p>`;
  };
  const stat = (k, label, step = 1) => `<span class="dummy-field"><span>${glyph(k)}${label}</span>${stepper(`aria-label="${label}" data-act="target" data-id="${k}" data-key="t:${k}"`, S.target[k], { min: k === 'hp' ? 1 : 0, step, wide: true })}</span>`;
  const tabs = (key, active, choices) => `<div class="tabs">${choices.map(([id, label]) => `<button class="${id === active ? 'on' : ''}" aria-pressed="${id === active}" data-act="${key}" data-${key}="${id}">${label}</button>`).join('')}</div>`;
  const movement = {
    approach: ['Approach when needed', 'Walk into range, then stop.'],
    kite: ['Kite between attacks', 'Reaction delay after AA windup. Set 0 ms for perfect kiting.'],
    stand: ['Stand still', 'Skip out-of-range actions.'],
    legacy: ['Legacy · ignore range', 'Counts hits outside range and without enough mana or energy.'],
  };
  return `<div class="fightbar">
    <section class="card dummy-panel">
      <h2>${glyph('dummy')}Target dummy</h2>
      <select aria-label="Target dummy" data-act="target" data-id="preset" data-key="t:preset">
        <option value="">Custom</option>${Object.keys(presets).map(k=>`<option ${k===preset?'selected':''}>${k}</option>`).join('')}
      </select>
      ${preset ? `<p class="muted small">${presets[preset].join(' · ')} · Average stats at each build’s level and completed item count. Includes estimated stacks and one defensive cast.</p>${S.cols.map(summary).join('')}` : `
      <div class="dummy-fields">${stat('hp', 'HP', 50)}${stat('bonusHp', 'Bonus HP', 50)}${stat('armor', 'Armor')}${stat('mr', 'MR')}${stat('shield', 'Shield', 50)}</div>
      <p class="muted small">Bonus HP is part of total HP. Both builds face the same dummy.</p>`}
      ${S.cols.some(col => itemIds(col).some(id => deps.cards.get('item:' + id)?.secondTarget))
        ? `<label class="small"><input type="checkbox" data-act="assumeNearby" ${S.assumeNearby !== false ? 'checked' : ''}> Add a nearby dummy for item effects in single-target combos</label>` : ''}
    </section>
    <section class="card position-panel">
      <h2>${glyph('move')}Position</h2>
      <div class="position-row">
        <label>Start <select data-act="autoDistance" data-key="t:auto">
          <option value="aa" ${S.autoDistance ? 'selected' : ''}>AA range per build</option>
          <option value="fixed" ${!S.autoDistance ? 'selected' : ''}>Fixed distance</option>
        </select></label>
        ${S.autoDistance ? `<span class="ranges" title="Normal attack range before a charged RFC bonus">${comps.map((c, i) => `<b data-range="${i}" class="${CLS[i]}-text">${i ? 'B' : 'A'} ${c ? num(c.res.stats.attackRange.total, 0) : '—'}</b>`).join('')}</span>` : stepper('aria-label="Distance" data-act="target" data-id="distance" data-key="t:distance"', S.target.distance, { min: 0, step: 25, wide: true })}
      </div>
      <div class="position-row"><label>Movement <select data-act="movement" data-key="t:movement">
        ${Object.entries(movement).map(([key, [title]]) => `<option value="${key}" ${S.movement === key ? 'selected' : ''}>${title}</option>`).join('')}
      </select></label>
      ${S.movement === 'kite' ? `<span class="field">${stepper('aria-label="Reaction delay in ms" data-act="reaction" data-key="t:reaction"', S.reactionMs, { min: 0, max: 2000, step: 25 })} ms</span>` : ''}</div>
      <p class="${S.movement === 'legacy' ? 'warn' : 'muted'} small">${movement[S.movement][1]}</p>
    </section>
    <section class="card mode-panel">
      <h2>${glyph('mode')}Rotation</h2>
      ${tabs('mode', S.mode, MODES)}
      <div class="row"><label>Crit <select data-act="crit" data-key="t:crit">${['expected', 'never', 'always'].map(c => `<option ${S.crit === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      ${S.mode === 'sustained' ? `<span class="field">Seconds ${stepper('aria-label="Seconds" data-act="seconds" data-key="t:seconds"', S.seconds, { min: 1, max: 300, step: 5 })}</span>` : ''}
      <label class="small" title="Every item active in the build is used as soon as it is ready and in range, without being in the rotation. An active you add to a Custom rotation yourself is used only there."><input type="checkbox" data-act="autoActives" data-key="t:autoActives" ${S.autoActives !== false ? 'checked' : ''}> Use item actives</label></div>
      <p class="muted small">${MODE_HELP[S.mode]}</p>
    </section>
    <section class="card view-panel">
      <h2>${glyph('results')}Results</h2>
      ${tabs('view', view(S), VIEWS)}
      <p class="muted small">${view(S) === 'survival' ? 'Test how much incoming DPS each build can survive for its own fight duration.' : 'Damage and DPS track the primary target. Extra hits appear in the breakdown.'}</p>
    </section>
    ${view(S) === 'survival' ? `<section class="card enemy-panel">${survivalBar(S)}</section>` : ''}
  </div>`;
}
const VIEWS = [['damage', 'Damage'], ['survival', 'Survivability, healing & shields']];
/** The results view: damage, or survivability (older saved pages said "healing"). */
const view = (S) => (S.view === 'survival' || S.view === 'healing' ? 'survival' : 'damage');
const MODE_HELP = {
  sustained: 'Repeat by priority until timeout or kill.',
  burst: 'Use each champion’s preset combo.',
  custom: 'Select an area ability to set Targets hit.',
};

// ------------------------------------------------------------------ comparison
export function renderComparison(results, S) {
  const [a, b] = results;
  if (!a?.totalDamage && !b?.totalDamage && !a?.totalHeal && !b?.totalHeal) return '';
  const healing = view(S) === 'survival';
  const multi = results.some(r => r?.targetDamage?.breakdown.some(t => t.target && t.damage > 0));
  /** better: 'high' or 'low' (the color of the difference). */
  const row = (label, f, d = 0, unit = '', better = 'high') => {
    const va = a && !a.error && !a.pendingStart ? f(a) : null;
    const vb = b && !b.error && !b.pendingStart ? f(b) : null;
    const diff = va != null && vb != null ? vb - va : null;
    const good = diff && (better === 'high' ? diff > 0 : diff < 0);
    return `<tr><td>${label}</td><td>${va == null ? '—' : num(va, d) + unit}</td><td>${vb == null ? '—' : num(vb, d) + unit}</td>
      <td class="${better === 'neutral' || !diff || Math.abs(diff) < 1e-9 ? '' : good ? 'pos' : 'neg'}">${diff == null ? '' : `${diff > 0 ? '+' : ''}${num(diff, d)}${unit}${va ? ` (${diff > 0 ? '+' : ''}${num(100 * diff / va, 1)}%)` : ''}`}</td></tr>`;
  };
  return `<div class="card cmp"><h2>Build A vs Build B</h2><div class="cmpgrid"><div><table><tr><th></th><th class="colA-text">Build A</th><th class="colB-text">Build B</th><th>B − A</th></tr>
    ${healing
      ? survivalComparison(row)
      : `${row('Primary damage', (r) => r.totalDamage)}${row('Primary DPS', (r) => r.dps)}
    ${multi ? row('All targets', r => r.targetDamage.all, 0, '', 'neutral') + row('Targets hit', r => r.targetDamage.breakdown.filter(t => t.damage > 0).length, 0, '', 'neutral') : ''}${row('Time', (r) => r.duration, 2, ' s', 'low')}
    ${row('Target dies at', (r) => r.killedAt, 2, ' s', 'low')}${results.some(r => r && !r.energy) ? row('Mana spent', r => r.energy ? null : r.mana.spent, 0, '', 'low') : ''}${results.some(r => r?.energy) ? row('Energy spent', r => r.energy?.spent, 0, '', 'low') : ''}`}</table>
    <div class="small muted">${healing ? 'Higher incoming DPS limits mean more survivability over the same duration.' : multi ? 'The chart and DPS track the primary target. All targets includes every hit, including item effects.' : 'Green favors B for damage, time or resource cost.'}</div></div>
    ${renderChart(results, healing ? (S.chart === 'heal' ? 'heal' : 'hps') : S.chart === 'damage' ? 'damage' : 'dps')}</div></div>`;
}

// ------------------------------------------------------------------ per column
const head = (i, comp) => `<h2>${NAMES[i]}${comp ? `: ${esc(comp.ch.name)}${kitOf(comp.ch.alias) ? '' : ' <span class="tag">no combat kit: basic attacks and actives only</span>'}` : ''}</h2>`;

/** What the column fights with: pre-stacking, then the priority list, the burst combo or the custom rotation. */
export function renderFightInput(i, col, S, comp, result) {
  if (!comp) return `<div class="card fightcol ${CLS[i]}" data-col="${i}">${head(i, comp)}<p class="muted">No champion.</p></div>`;
  const ok = result && !result.error ? result : null;
  let input = '';
  if (S.mode === 'sustained') input = priorityEditor(i, col);
  else if (S.mode === 'burst') input = burstPicker(col, ok);
  else {
    // trial runs of the rotation (Ctrl+click: cast time for each number of hits)
    const trial = (rotation) => {
      try {
        return runScenario({ ...scenarioFor({ ...col, rotation, combatStart: null }, S, comp), marginal: false }, deps);
      } catch {
        return null;
      }
    };
    input = renderRotation(i, col, ok, trial);
  }
  return `<div class="card fightcol ${CLS[i]}" data-col="${i}">${head(i, comp)}${prestack(i, col, comp)}${input}
    ${result?.error ? `<p class="warn">${esc(result.error)}</p>` : ''}</div>`;
}

/** The fight's result: summary, timeline, per action, by source, hits, warnings. */
export function renderFightResults(i, col, S, comp, result, axisEnd) {
  if (!comp || !result || result.error) return `<div class="card fightcol ${CLS[i]}" data-col="${i}">${head(i, comp)}<p class="muted">No result.</p></div>`;
  if (result.pendingStart) return `<div class="card fightcol ${CLS[i]}">${head(i, comp)}<p class="warn">Add a playable action after Combat Start to measure this rotation.</p></div>`;
  const diagnostic = result.warnings.length ? `<div class="alert" role="status">⚠ ${esc(result.warnings[0])}${result.warnings.length > 1 ? ` (+${result.warnings.length - 1} more)` : ''}</div>` : '';
  if (view(S) === 'survival') return `<div class="card fightcol ${CLS[i]}" data-col="${i}">${head(i, comp)}${diagnostic}${renderSurvivalResults(col, S, result)}${warnings(result)}</div>`;
  return `<div class="card fightcol ${CLS[i]}" data-col="${i}">${head(i, comp)}
    ${diagnostic}${summary(result)}
    <div class="motion-info small">Distance <b>${num(result.movement.initial, 0)} → ${num(result.movement.distance, 0)}</b>
      · Walked <b>${num(result.movement.walked, 0)}</b>
    </div>
    <details class="block" open><summary>Timeline</summary>${renderTimeline(result, col, 'damage', axisEnd)}${timelineLegend(result)}</details>
    <details class="block" open><summary>Per action</summary>${renderStepTable(result, col)}</details>
    ${sources(result)}
    ${renderHitLog(result)}
    ${warnings(result)}
  </div>`;
}

const warnings = (r) => (r.warnings.length || r.notModeled.length
  ? `<details class="block"><summary>Warnings and not modeled (${r.warnings.length + r.notModeled.length})</summary><ul class="small">${r.warnings.map((w) => `<li class="warn">${esc(w)}</li>`).join('')}${r.notModeled.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></details>` : '');
function prestack(i, col, comp) {
  const list = comp.combat.filter((c) => !c.control.assume);
  const assumed = comp.combat.filter((c) => c.control.assume);
  // enchanter items react to healing or shielding an ally; the kits do not say which abilities do
  const allyHeals = reactsToAllyHeals(col) ? `<label class="small" title="Each Q, W, E or R cast counts as healing or shielding an ally: Staff of Flowing Water, Ardent Censer, Echoes of Helia, Dream Maker react (with no amount: Moonstone's chain needs a heal of an item)"><input type="checkbox" data-act="abilitiesHealAlly" ${col.abilitiesHealAlly ? 'checked' : ''}> Your abilities heal or shield an ally</label>` : '';
  const assume = assumed.length || allyHeals ? `<div class="prestack"><span class="small">Assume for the whole fight:</span>
    ${assumed.map((cv) => `<label class="small"><input type="checkbox" data-act="assume" data-src="${cv.source}" data-id="${cv.control.id}" ${col.assume?.[cv.source]?.[cv.control.id] ? 'checked' : ''}> ${esc(cv.sourceName)}: ${esc(cv.control.label)}</label>`).join(' ')}
    ${allyHeals}<span class="muted small">conditions the simulation cannot know</span></div>` : '';
  if (!list.length) return assume;
  const fields = col.prestack ? `<div class="inputs">${[...Map.groupBy(list, (c) => c.source)].map(([src, l]) => `<div class="ctl"><div class="src">${esc(l[0].sourceName)}</div>${l.map((cv) =>
    `<label><span>${esc(cv.control.label)}</span><span>${controlInput(cv, prestackValue(col, cv), `data-act="prestackValue" data-src="${src}" data-id="${cv.control.id}" data-key="${i}:pre:${src}:${cv.control.id}"`)}</span></label>`).join('')}</div>`).join('')}</div>` : '';
  return `<div class="prestack"><label class="small"><input type="checkbox" data-act="prestack" ${col.prestack ? 'checked' : ''}> Start the fight pre-stacked</label>
    <span class="muted small">${col.prestack ? 'combat effects start from these values' : 'off: the fight starts as in the game (charged items start charged)'}</span>${fields}</div>${assume}`;
}

// ------------------------------------------------------------------ priority list (mode 1)
const IMG = '/images/cdragon/pbe';
/** The chip picked by the first of two taps, per column (the second tap swaps them). */
const prioPicked = [null, null];
const prioList = (col) => [...(col.priority ?? defaultPriority(col.champion))];

function priorityEditor(i, col) {
  const all = kitOf(col.champion) ? [...['Q', 'W', 'E', 'R'].filter(p => kitOf(col.champion).actions[p]), 'AA'] : ['AA'];
  const modes = kitOf(col.champion)?.ui?.params?.AA?.find(p => p.id === 'attackMode');
  const on = prioList(col);
  const off = all.filter((p) => !on.includes(p));
  const chip = (p, enabled) => `<button class="pchip${enabled ? '' : ' off'}${prioPicked[i] === p ? ' picked' : ''}" draggable="true" data-act="prio" data-p="${p}"
      ${p !== 'AA' ? `data-tip="spell:${i}:${p}"` : 'title="Basic attack"'}>${p === 'AA' ? '<span class="ba">AA</span>' : `<img src="${IMG}/abilities/${col.champion}_${p}.png" alt="" onerror="this.remove()">`}<b>${p === 'AA' ? '' : p}</b>
      ${enabled ? `<span class="x" data-act="prioOff" data-p="${p}" title="Leave out">✕</span>` : ''}</button>`;
  const blocked = on.indexOf('AA') >= 0 && on.indexOf('AA') < on.length - 1 ? `<div class="warn small">Move ${on.slice(on.indexOf('AA') + 1).join(', ')} before AA to cast them. AA blocks later entries even during its cooldown.</div>` : '';
  return `<div class="prios">
    <div class="row"><b class="small">Cast priority</b>
      <span class="prio-on" data-prio-zone="on">${on.map((p) => chip(p, true)).join('<span class="gt">›</span>') || '<span class="muted small">empty: drag here</span>'}</span>
      <span class="muted small">drag, or tap two to swap</span>
      ${col.priority ? '<button class="link small" data-act="prioReset">Restore default</button>' : ''}</div>
    ${off.length ? `<div class="row"><span class="muted small">Not used</span><span class="prio-off" data-prio-zone="off">${off.map((p) => chip(p, false)).join('')}</span><span class="muted small">tap or drag to add</span></div>` : ''}
    ${modes && on.includes('AA') ? `<label class="small" title="${esc(kitOf(col.champion).ui.hints.AA)}">Attack <select data-act="attackMode"><option value="">Auto</option>${modes.options.map(o => `<option value="${o.value}" ${col.attackMode === o.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select></label>` : ''}
    ${blocked}</div>`;
}

/** Drag a chip onto another (takes its place), onto the list (goes last) or onto "Not used" (left out). */
export function wirePriorityDrag(root, colOf, changed) {
  let drag = null;
  const colIndex = (el) => Number(el.closest('[data-col]')?.dataset.col);
  root.addEventListener('dragstart', (e) => {
    const c = e.target.closest?.('.pchip');
    if (!c) return;
    drag = { p: c.dataset.p, col: colIndex(c) };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', c.dataset.p);
  });
  const target = (e) => {
    const el = e.target.closest?.('.pchip, [data-prio-zone]');
    return drag && el && colIndex(el) === drag.col ? el : null;
  };
  root.addEventListener('dragover', (e) => { if (target(e)) e.preventDefault(); });
  root.addEventListener('drop', (e) => {
    const el = target(e);
    if (!el) return;
    e.preventDefault();
    const col = colOf(drag.col);
    const on = prioList(col).filter((p) => p !== drag.p);
    const zone = el.closest('[data-prio-zone]')?.dataset.prioZone;
    if (zone === 'on') {
      const at = el.classList.contains('pchip') ? prioList(col).indexOf(el.dataset.p) : -1;
      const end = on.includes('AA') ? on.indexOf('AA') : on.length;
      on.splice(at < 0 ? end : at, 0, drag.p);
    }
    col.priority = on;
    prioPicked[drag.col] = null;
    drag = null;
    changed();
  });
  root.addEventListener('dragend', () => { drag = null; });
}

function burstPicker(col, result) {
  const list = bursts(col.champion);
  if (!list.length) return `<p class="muted small">No burst combo for ${esc(col.champion)} yet (presets/burst/${esc(col.champion)}.json).</p>`;
  const cur = list.find((p) => p.name === col.burst) ?? list[0];
  const kit = kitOf(col.champion);
  return `<div class="row wrap"><label class="small">Combo <select data-act="burst">${list.map((p) => `<option ${p.name === cur.name ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
    <span class="small muted">${esc(cur.description ?? '')}</span></div>
    <div class="steps ro">${cur.timeline.map((a, s) => {
      const sp = result?.spans?.find((x) => x.activation === s);
      const icon = sp?.stageIcon ?? kit?.ui?.stages?.[a.do]?.[sp?.stage - 1];
      return `${s ? '<span class="arrow">→</span>' : ''}<span class="step" ${sp ? `title="${esc(spanText(sp))}"` : ''}><span class="st-top">${icon ? `<img src="${IMG}/abilities/${icon}.png" alt="">` : ''}${esc(actionLabel(a, kit, sp?.stage))}</span>${sp ? `<span class="st-bottom">${stepTimes(sp)}</span>` : ''}</span>`;
    }).join('')}</div>
    <button class="link small" data-act="toCustom">Edit as custom input →</button>`;
}

function summary(r) {
  const kill = r.killedAt != null ? `<b class="pos">dies at ${num(r.killedAt, 2)} s</b>` : `survives with <b>${num(r.targetHp.left, 0)}</b> / ${num(r.targetHp.max, 0)} HP`;
  return `<div class="summary">
    <div><span class="muted">Primary damage</span><b>${num(r.totalDamage, 0)}</b></div>
    <div><span class="muted">DPS</span><b>${num(r.dps, 0)}</b></div>
    <div><span class="muted">Time</span><b>${num(r.duration, 2)} s</b></div>
    ${r.energy ? `<div><span class="muted">Energy spent</span><b>${num(r.energy.spent, 0)}</b><span class="muted small"> · ${num(r.energy.left, 0)} left</span></div>` : `<div><span class="muted">Mana</span><b>${num(r.mana.spent, 0)}</b><span class="muted small"> / ${num(r.mana.start, 0)}</span></div>`}
  </div>${damageProfile(r)}<div class="small">Target ${kill}${targetShield(r)}${r.combatStartAt != null ? ` · counted from Combat Start at ${num(r.combatStartAt, 2)} s` : ''}</div>${otherTargets(r)}`;
}

/** The target's shield: what it took (Serpent's Fang's extra included). */
function targetShield(r) {
  const hits = r.damages.filter((d) => !d.target && d.shielded);
  if (!hits.length) return '';
  const took = hits.reduce((s, d) => s + d.shielded, 0);
  const extra = hits.reduce((s, d) => s + (d.shieldExtra ?? 0), 0);
  return ` · its shield took <b>${num(took, 0)}</b>${extra > 0 ? ` (${num(extra, 0)} of it extra damage to shields)` : ''}`;
}

/** Item procs and area hits share the same target. Nothing here changes the primary DPS. */
function otherTargets(r) {
  const extra = r.targetDamage.breakdown.filter(t => t.target > 0 && t.damage > 0);
  if (!extra.length) return '';
  const count = extra.length + Number(r.totalDamage > 0);
  const overlap = r.targetDamage.breakdown[0].sources.find(s => s.key === 'item:3085');
  const effect = s => {
    const label = s.key === 'item:3085' ? (s.label.endsWith('rocket splash') ? 'Runaan’s splash' : 'Runaan’s bolt')
      : /^(item|rune):/.test(s.key) ? sourceName(s.key) : s.label;
    return `<span title="${esc(s.label)} · ${s.hits} ${s.hits === 1 ? 'hit' : 'hits'}">${effectIcon(s.key)}${esc(label)}${s.hits > 1 ? ' ×' + s.hits : ''}&nbsp;<b>${num(s.damage, 0)}</b></span>`;
  };
  return `<div class="extra-damage small">
    <div class="impact"><strong>All targets · ${num(r.targetDamage.all, 0)} damage</strong>
      <span class="muted">${count} ${count === 1 ? 'target' : 'targets'} hit · ${num(r.totalDamage, 0)} primary + ${num(r.targetDamage.all - r.totalDamage, 0)} other</span></div>
    ${overlap ? `<div class="breakdown">Included in primary damage · ${effect(overlap)}</div>` : ''}
    ${extra.map(t => `<div class="victim"><b>Target ${t.target + 1} · ${num(t.damage, 0)}</b>
      ${r.targets[t.target].secondary ? '<span class="muted"> · Assumes one nearby dummy for item effects</span>' : ''}
      <div class="breakdown">${t.sources.map(effect).join('')}</div></div>`).join('')}
  </div>`;
}

const PROFILE = [['physical', 'Physical', 'phys'], ['magic', 'Magic', 'mag'], ['true', 'True', 'tru']];

/** Damage profile: the share of physical, magic and true damage (a bar and the numbers). */
function damageProfile(r) {
  if (!r.totalDamage || !r.byType) return '';
  const parts = PROFILE.map(([t, l, c]) => ({ l, c, v: r.byType[t] ?? 0 })).filter((p) => p.v > 0);
  return `<div class="profile small" title="Damage dealt by type (after resistances)"><div class="profile-bar">${parts.map((p) => `<span class="${p.c}" style="width:${(100 * p.v / r.totalDamage).toFixed(2)}%"></span>`).join('')}</div>
    ${parts.map((p) => `<span class="${p.c}-t">${p.l} <b>${num(100 * p.v / r.totalDamage, 1)}%</b></span>`).join(' · ')}</div>`;
}

function sources(r) {
  const marg = new Map((r.marginal ?? []).map((m) => [m.key, m]));
  const metric = r.marginal?.[0]?.metric ?? 'damage';
  const lost = (m) => (m ? `<span class="${m.share > 0.0005 ? 'neg' : m.share < -0.0005 ? 'pos' : 'muted'}" title="${metric === 'dps' ? 'DPS' : 'Damage'} without it: ${num(m.without, 0)} (${m.delta >= 0 ? '−' : '+'}${num(Math.abs(m.delta), 0)})">${m.share > 0 ? '−' : m.share < 0 ? '+' : ''}${num(Math.abs(100 * m.share), 2)}%</span>` : '');
  const rows = r.bySource.map((s) => {
    const m = marg.get(s.key);
    marg.delete(s.key);
    const icon = sourceIcon(s.key);
    return `<tr><td>${icon ? `<img class="icon tiny" src="${icon}" alt="">` : ''}${esc(s.label)}</td><td>${num(s.damage, 0)}</td><td><span class="bar" style="width:${(100 * s.share).toFixed(1)}%"></span>${num(100 * s.share, 1)}%</td><td>${lost(m)}</td></tr>`;
  });
  // items and runes with no damage of their own (stats only) still have a value
  for (const m of marg.values()) if (Math.abs(m.share) > 0.00005) {
    const icon = sourceIcon(m.key);
    rows.push(`<tr class="muted"><td>${icon ? `<img class="icon tiny" src="${icon}" alt="">` : ''}${esc(m.label)} <span class="tag">stats</span></td><td></td><td></td><td>${lost(m)}</td></tr>`);
  }
  const what = metric === 'dps' ? 'DPS' : 'total damage';
  return `<details class="block" open><summary>By source</summary><table class="sources"><tr><th>Source</th><th>Direct</th><th>Share</th><th title="The same fight run again without this item or rune">${metric === 'dps' ? 'DPS' : 'Damage'} lost without it</th></tr>${rows.join('')}</table>
    <p class="small muted">Direct: damage the source deals itself. Lost without it: the same fight run again without that item or rune (its stats too), as a share of ${what}. Both fights are compared over the same time: up to the earlier of the two kills, or the whole fight when the target survives (burns and other damage over time included until they end), including the full killing hit and overkill. Hover a value for the numbers.</p></details>`;
}

// ------------------------------------------------------------------ events
export function handleFightBar(e, S) {
  const el = e.target.closest('[data-act]');
  if (!el) return false;
  const act = el.dataset.act;
  if (e.type === 'click' && act === 'mode') { S.mode = el.dataset.mode; return true; }
  if (e.type === 'click' && act === 'chart') { S.chart = el.dataset.metric; return true; }
  if (e.type === 'click' && act === 'view') { S.view = el.dataset.view; return true; }
  if (e.type !== 'input') return false;
  if (act === 'target') {
    if (el.dataset.id === 'preset') { S.target.preset = el.value; return true; }
    const min = el.dataset.id === 'hp' ? 1 : 0;
    S.target[el.dataset.id] = Math.max(min, Number(el.value) || min);
    return true;
  }
  if (act === 'autoDistance') { S.autoDistance = el.value === 'aa'; return true; }
  if (act === 'assumeNearby') { S.assumeNearby = el.checked; return true; }
  if (act === 'movement') { S.movement = el.value; return true; }
  if (act === 'reaction') { S.reactionMs = Math.max(0, Math.min(2000, Number(el.value) || 0)); return true; }
  if (act === 'crit') { S.crit = el.value; return true; }
  if (act === 'autoActives') { S.autoActives = el.checked; return true; }
  if (act === 'seconds') { S.seconds = Math.max(1, Math.min(300, Number(el.value) || 30)); return true; }
  if (act === 'grievous') { S.grievous = { ...S.grievous, [el.dataset.who]: el.checked }; return true; }
  if (act === 'enemy') {
    const value = el.type === 'checkbox' ? el.checked : Math.min(Number(el.max), Math.max(0, Number(el.value) || 0));
    S.enemy = { ...S.enemy, [el.dataset.id]: el.dataset.pct ? value / 100 : value };
    return true;
  }
  return false;
}

export function handleFightColumn(e, i, col, S) {
  const el = e.target.closest('[data-act]');
  if (!el) return false;
  const act = el.dataset.act;
  if (e.type === 'input') {
    if (act === 'prestack') { col.prestack = el.checked; return true; }
    if (act === 'abilitiesHealAlly') { col.abilitiesHealAlly = el.checked; return true; }
    if (act === 'assume') { ((col.assume ??= {})[el.dataset.src] ??= {})[el.dataset.id] = el.checked; return true; }
    if (act === 'prestackValue') { (col.prestackValues[el.dataset.src] ??= {})[el.dataset.id] = el.type === 'checkbox' ? el.checked : Math.max(0, Number(el.value) || 0); return true; }
    if (act === 'attackMode') { col.attackMode = el.value; return true; }
    if (act === 'burst') { col.burst = el.value; return true; }
  }
  if (e.type === 'click' && act === 'survType') { S.survType = el.dataset.type; return true; }
  if (e.type === 'click' && act === 'prioReset') {
    col.priority = null;
    prioPicked[i] = null;
    return true;
  }
  if (e.type === 'click' && act === 'prioOff') {
    col.priority = prioList(col).filter((p) => p !== el.dataset.p);
    prioPicked[i] = null;
    return true;
  }
  if (e.type === 'click' && act === 'prio') {
    const on = prioList(col);
    const p = el.dataset.p;
    const picked = prioPicked[i];
    prioPicked[i] = null;
    if (!on.includes(p)) {
      on.splice(on.includes('AA') ? on.indexOf('AA') : on.length, 0, p);
      col.priority = on;
    }
    else if (picked === null || !on.includes(picked)) prioPicked[i] = p;
    else if (picked !== p) {
      const a = on.indexOf(picked);
      const b = on.indexOf(p);
      [on[a], on[b]] = [on[b], on[a]];
      col.priority = on;
    }
    return true;
  }
  if (e.type === 'click' && act === 'toCustom') {
    const list = bursts(col.champion);
    const cur = list.find((p) => p.name === col.burst) ?? list[0];
    col.rotation = structuredClone(cur.timeline);
    col.combatStart = null;
    S.mode = 'custom';
    return true;
  }
  return handleRotation(e, i, col);
}
