// Custom input (docs/UI_PLAN.md §4.1, after the GW2 combat simulator): a palette of actions, the rotation as editable
// steps (options, delete, drag, undo/redo, Combat Start marker, JSON export/import), and the timeline, step table and
// hit log of a fight result (also used by the other modes).

import { cards, champions, itemIds, kitOf, sourceIcon, sourceName } from './model.js';
import { esc } from './tooltip.js';
import { stepper } from './ui.js';

const IMG = '/images/cdragon/pbe';
const num = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('en-US', { maximumFractionDigits: d });

// ------------------------------------------------------------------ history (per column, in memory)
const history = [{ undo: [], redo: [] }, { undo: [], redo: [] }];
const snapshot = (col) => JSON.stringify({ rotation: col.rotation, combatStart: col.combatStart });
function remember(i, col) {
  history[i].undo.push(snapshot(col));
  if (history[i].undo.length > 200) history[i].undo.shift();
  history[i].redo = [];
}
function restore(col, snap) {
  const s = JSON.parse(snap);
  col.rotation = s.rotation;
  col.combatStart = s.combatStart;
}
const selected = [null, null];
export function resetHistory(i) {
  history[i] = { undo: [], redo: [] };
  selected[i] = cutPick[i] = null;
}

// ------------------------------------------------------------------ palette
/** Item actives and summoners of the build that have an active effect card (D5: available at once). */
function activeSources(col) {
  const out = [];
  for (const id of new Set(itemIds(col).filter(Boolean))) if (isActiveCard(`item:${id}`)) out.push({ item: id });
  for (const id of col.summoners.filter(Boolean)) out.push({ summoner: id });
  return out;
}
const isActiveCard = (key) => !!cards.get(key)?.procs?.some(p => p.on === 'active');

export function actionLabel(a, kit, stage) {
  if (a.wait !== undefined) return `Wait ${num(a.wait, 2)} s`;
  if (a.do === 'active') return a.item ? sourceName(`item:${a.item}`) : sourceName(`summoner:${a.summoner}`);
  if (a.do === 'AA' && !a.aim && !a.targets) return a.attackMode === 'fast' ? 'Fastest AA' : a.attackMode === 'only' ? 'Empowered AA' : 'AA';
  const extra = kit?.ui?.extra?.find((x) => x.id === a.do);
  const variant = variantOf(a, kit);
  const opts = (kit?.ui?.params?.[a.do] ?? []).filter((p) => a[p.id] !== undefined && p.id !== kit?.ui?.variants?.[a.do]?.param).map((p) => `${p.id} ${a[p.id] === true ? 'on' : a[p.id] === false ? 'off' : a[p.id]}`);
  return (variant?.label ?? kit?.ui?.stageLabels?.[a.do]?.[stage - 1] ?? (extra?.label ?? a.do) + (stage ?? '')) + (opts.length ? ` (${opts.join(', ')})` : '');
}
/** The chosen spell of a grouped ability (Hwei's subjects); the first option when the step does not say. */
function variantOf(a, kit) {
  const v = kit?.ui?.variants?.[a.do];
  return v && (v.options.find((o) => o.value === a[v.param]) ?? v.options[0]);
}
function actionIcon(a, alias, kit) {
  if (a.do === 'active') return a.item ? sourceIcon(`item:${a.item}`) : sourceIcon(`summoner:${a.summoner}`);
  const variant = variantOf(a, kit);
  if (variant?.icon) return `${IMG}/abilities/${variant.icon}.png`;
  if (['Q', 'W', 'E', 'R'].includes(a.do)) return `${IMG}/abilities/${alias}_${a.do}.png`;
  return null;
}

/** Actions that may start during the previous one (Shift): item actives, summoners and the kit's instant abilities. */
export const canOverlap = (a, kit) => a.do === 'active' || (kit?.ui?.instant ?? []).includes(a.do);
/** The option that cuts an action short (Ctrl): Xerath R shots, Katarina R knives. */
const cutParam = (a, kit) => (kit?.ui?.params?.[a.do] ?? []).find((p) => p.cut !== undefined);
/** Step whose hit count is being picked (Ctrl+click), per column. */
const cutPick = [null, null];

export function renderRotation(i, col, result, trial) {
  const kit = kitOf(col.champion);
  const wait = result?.endState?.wait ?? {};
  // greyed with the time left when not ready after the last step (still clickable: the champion waits)
  const btn = (attrs, label, title, icon, key) => {
    const left = key ? wait[key] ?? 0 : 0;
    const why = key === 'AA' ? 'attack timer' : 'cooldown';
    return `<button class="pal${left > 0.005 ? ' cd' : ''}" ${attrs} ${title || left > 0.005 ? `title="${esc([title, left > 0.005 ? `${why}: ready ${num(left, 2)} s after the last step (adding it now makes the champion wait)` : ''].filter(Boolean).join('\n'))}"` : ''}>`
      + `${icon ? `<img src="${icon}" alt="" onerror="this.remove()">` : ''}${esc(label)}${left > 0.005 ? `<span class="cdleft">${num(left, 1)}</span>` : ''}</button>`;
  };
  const skills = ['Q', 'W', 'E', 'R'].map((k) => {
    const group = kit?.ui?.variants?.[k];
    if (group) {
      // one button per spell of the group; they share the slot's cooldown
      return `<span class="palgroup" title="${esc(`${k}: these spells share one cooldown`)}">${group.options.map((o) => btn(`data-act="add" data-do="${k}" data-param="${esc(group.param)}" data-variant="${esc(o.value)}" data-tip="spell:${i}:${k}"`, o.value, o.label, `${IMG}/abilities/${o.icon ?? col.champion + '_' + k}.png`, k)).join('')}</span>`;
    }
    // A slot without an action (Aphelios' E shows the weapon queue).
    if (kit?.noAction?.includes(k)) return btn(`data-act="add" data-do="${k}" disabled`, k, `${k} has no action to cast`, `${IMG}/abilities/${col.champion}_${k}.png`, k);
    const icons = kit?.ui?.stages?.[k];
    const stage = icons ? result?.endState?.stages?.[k] ?? 1 : undefined;
    const icon = icons?.[stage - 1] ?? col.champion + '_' + k;
    return btn(`data-act="add" data-do="${k}" ${kit ? `data-tip="spell:${i}:${k}"` : 'disabled'}`, kit?.ui?.stageLabels?.[k]?.[stage - 1] ?? k + (stage ?? ''), kit ? '' : 'no combat kit for this champion yet', `${IMG}/abilities/${icon}.png`, k);
  }).join('');
  const extras = (kit?.ui?.extra ?? []).map((x) => btn(`data-act="add" data-do="${x.id}"`, x.label, x.label)).join('');
  const actives = activeSources(col).map((s) => {
    const key = s.item ? `item:${s.item}` : `summoner:${s.summoner}`;
    const ok = isActiveCard(key);
    return btn(`data-act="add" data-do="active" data-${s.item ? 'item' : 'summoner'}="${s.item ?? s.summoner}" ${ok ? `data-tip="${key}"` : 'disabled'}`, sourceName(key), ok ? '' : `${sourceName(key)}: no combat effect yet`, sourceIcon(key), key);
  }).join('');
  const overlap = ['Q', 'W', 'E', 'R'].filter((k) => canOverlap({ do: k }, kit));
  const cuts = ['Q', 'W', 'E', 'R'].filter((k) => cutParam({ do: k }, kit));
  // the form after the last step (Jinx's weapon): what the next basic attack uses
  const form = kit?.ui?.forms?.[result?.endState?.form];
  const resources = Object.entries(result?.counters ?? {}).map(([k, points]) => {
    const p = points.findLast(p => p.t <= (result.endState?.at ?? Infinity) + 1e-6);
    return p ? `<span class="formtag">${esc(k)} ${p.v}</span>` : '';
  }).join('');
  const formTag = resources + (form ? `<span class="formtag" title="Form after the last step: the next basic attack uses it"><img src="${IMG}/abilities/${form.icon}.png" alt="" onerror="this.remove()">${esc(form.label)}</span>` : '');
  const palette = `<div class="palette">${formTag}${skills}${btn('data-act="add" data-do="AA"', 'AA', 'Basic attack (key A)', null, 'AA')}${btn('data-act="add" data-wait="1"', 'Wait', 'Pause (s), set in the options')}${extras}${actives}
    <button class="pal marker" data-act="marker" title="Combat Start: DPS counts from the next action">⏵ Combat Start</button></div>
    <div class="small muted">Keys Q W E R A add to the build you clicked last · Shift+click: during the previous action (${[...overlap, 'actives, summoners'].join(', ')}) · Ctrl+click: interrupt early (${cuts.length ? cuts.join(', ') : 'nothing for this champion'})</div>`;

  // steps that did not run (the target died before them) are greyed out
  const ran = new Set((result?.log ?? []).filter((l) => l.kind === 'action' || l.kind === 'cast').map((l) => l.activation));
  const steps = col.rotation.map((a, s) => {
    const marker = col.combatStart === s ? `<span class="step marker" data-act="unmark" title="Combat Start (click to remove)">⏵</span>` : '';
    const grey = !!result && a.wait === undefined && !ran.has(s);
    const sp = result?.spans?.find((x) => x.activation === s);
    const stageIcon = sp?.stageIcon ?? kit?.ui?.stages?.[a.do]?.[sp?.stage - 1];
    const icon = stageIcon ? `${IMG}/abilities/${stageIcon}.png` : actionIcon(a, col.champion, kit);
    const when = sp ? stepTimes(sp) : a.wait !== undefined ? '<span class="st-time">pause</span>' : grey ? '<span class="st-time">not used</span>' : '';
    const title = `${sp ? spanText(sp) + '\n' : ''}${a.concurrent ? 'during the previous action\n' : ''}click: options · drag: move`;
    return `${s ? '<span class="arrow">→</span>' : ''}${marker}<span class="step${selected[i] === s ? ' sel' : ''}${grey ? ' grey' : ''}${a.concurrent ? ' conc' : ''}" draggable="true" data-act="step" data-s="${s}" title="${esc(title)}">
      <span class="st-top">${a.concurrent ? '<i class="conc-mark">∥</i>' : ''}${icon ? `<img src="${icon}" alt="" onerror="this.remove()">` : ''}${esc(actionLabel(a, kit, sp?.stage))}<b class="x" data-act="del" data-s="${s}" title="Delete (Shift: delete this and everything after)">✕</b></span>
      <span class="st-bottom">${when}</span></span>`;
  }).join('') + (col.combatStart === col.rotation.length && col.rotation.length ? `<span class="step marker" data-act="unmark">⏵</span>` : '');

  const h = history[i];
  const tools = `<div class="row small">
    <button data-act="undo" ${h.undo.length ? '' : 'disabled'}>Undo</button><button data-act="redo" ${h.redo.length ? '' : 'disabled'}>Redo</button>
    <button data-act="clearRot" ${col.rotation.length ? '' : 'disabled'}>Clear</button>
    <button data-act="export" ${col.rotation.length ? '' : 'disabled'}>Export JSON</button>
    <label class="filebtn">Import JSON<input type="file" accept=".json,application/json" data-act="import" hidden></label>
  </div>`;
  return `<div class="rotation" data-col="${i}">${palette}<div class="steps">${steps || '<span class="muted small">Click the buttons (or press Q, W, E, R, A) to build a rotation.</span>'}</div>${cutPopup(i, col, kit, trial)}${optionsPanel(i, col, kit, result)}${tools}</div>`;
}

/** Times of a step: "0.70 → 0.95 s (0.25 s cast)", and the wait before it. */
export function stepTimes(sp) {
  return `<span class="st-time">${esc(spanShort(sp))}</span>${sp.waited ? `<span class="st-wait ${sp.waited === 'attack timer' ? 'timer' : ''}">⏳ ${num(sp.start - sp.free, 2)} s ${sp.waited === 'cooldown' ? 'cooldown' : sp.waited}</span>` : ''}`;
}

/** Ctrl+click: how many hits before the interrupt, each with the cast time it gives (from a trial run). */
function cutPopup(i, col, kit, trial) {
  const s = cutPick[i];
  const a = col.rotation[s];
  const p = a && cutParam(a, kit);
  if (!p || !trial) return '';
  const opts = [];
  let last = null;
  for (let n = p.min ?? 1; n <= (p.max ?? 15); n++) {
    const rot = col.rotation.slice(0, s + 1).map((x, k) => (k === s ? { ...x, [p.id]: n } : x));
    const sp = trial(rot)?.spans?.find((x) => x.activation === s);
    if (!sp) continue;
    const cast = sp.busyEnd - sp.start;
    if (last !== null && Math.abs(cast - last) < 1e-6) break; // more than the ability has
    last = cast;
    opts.push(`<button data-act="cutPick" data-s="${s}" data-n="${n}" class="${a[p.id] === n ? 'on' : ''}"><b>${n}</b> <span class="muted">${num(cast, 2)} s</span></button>`);
  }
  return `<div class="cutpop"><b>${esc(actionLabel({ do: a.do }, kit))}</b>: interrupt after how many? <span class="muted small">(${esc(p.label)}; cast time in grey)</span>
    <div class="row wrap">${opts.join('')}<button data-act="cutPick" data-s="${s}" data-n="">all (no interrupt)</button></div></div>`;
}

function optionsPanel(i, col, kit, result) {
  const s = selected[i];
  const a = col.rotation[s];
  if (s === null || !a) return '';
  const stage = result?.spans?.find(x => x.activation === s)?.stage;
  const field = (p) => {
    const v = a[p.id];
    const attrs = `data-act="opt" data-s="${s}" data-id="${p.id}" data-type="${p.type}" data-key="${i}:opt:${s}:${p.id}"`;
    if (p.type === 'toggle') return `<label class="small"><input type="checkbox" ${attrs} ${(v ?? p.default) ? 'checked' : ''}> ${esc(p.label)}</label>`;
    if (p.type === 'select') return `<label class="small">${esc(p.label)} <select ${attrs}><option value="">default (${esc(p.hint ?? '')})</option>${p.options.map((o) => `<option value="${o.value}" ${v === o.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select></label>`;
    return `<span class="field small"><span>${esc(p.label)}</span>${stepper(attrs, v ?? '', { min: p.min ?? 0, max: p.max ?? null, step: p.step ?? 0.05, placeholder: p.hint ?? '', wide: true })}</span>`;
  };
  let params = [];
  if (a.wait !== undefined) params = [{ id: 'wait', label: 'Seconds', type: 'number', min: 0, step: 0.05 }];
  else if (kit?.ui?.params?.[a.do]) params = kit.ui.params[a.do].filter(p => (!p.stage || !stage || stage === p.stage) && (!p.visible || p.visible(a, itemIds(col))));
  const group = kit?.ui?.variants?.[a.do];
  if (group) params = [{ id: group.param, label: 'Spell', type: 'select', hint: group.options[0].label, options: group.options.slice(1) }, ...params];
  const targets = kit?.ui?.area?.includes(a.do) && !(stage > 1 && kit.ui.firstStageTargets?.includes(a.do)) ? [{ id: 'targets', label: 'Targets hit', type: 'number', min: 1, max: 5, step: 1, hint: '1' }] : [];
  return `<div class="options"><b>Step ${s + 1}: ${esc(actionLabel(a, kit, stage))}</b>
    ${[...params, ...targets].map(field).join(' ')}
    ${kit?.ui?.hints?.[a.do] ? `<span class="muted small">${esc(kit.ui.hints[a.do])}</span>` : ''}
    ${s > 0 && (canOverlap(a, kit) || a.concurrent) ? `<label class="small"><input type="checkbox" data-act="optConc" data-s="${s}" ${a.concurrent ? 'checked' : ''}> during the previous action</label>` : ''}
    <button class="link small" data-act="deselect">close</button></div>`;
}

// ------------------------------------------------------------------ events
const say = (text) => window.dispatchEvent(new CustomEvent('lol:flash', { detail: text }));

function add(i, col, a, e) {
  const kit = kitOf(col.champion);
  remember(i, col);
  if (e?.shiftKey && col.rotation.length) {
    if (canOverlap(a, kit)) a.concurrent = true;
    else say(`${actionLabel(a, kit)} has a cast time: it cannot start during another action, so it goes after it.`);
  }
  col.rotation.push(a);
  cutPick[i] = null;
  if (e?.ctrlKey || e?.metaKey) {
    if (cutParam(a, kit)) cutPick[i] = col.rotation.length - 1;
    else say(`${actionLabel(a, kit)} cannot be interrupted early.`);
  }
  if (a.wait !== undefined) selected[i] = col.rotation.length - 1;
}

/** Keyboard shortcuts Q/W/E/R/A for the column last used. */
export function rotationKey(e, i, col) {
  const k = e.key.toUpperCase();
  if (!['Q', 'W', 'E', 'R', 'A'].includes(k) || e.altKey) return false;
  if (k !== 'A' && !kitOf(col.champion)) return false;
  add(i, col, { do: k === 'A' ? 'AA' : k }, e);
  return true;
}

export function handleRotation(e, i, col) {
  const el = e.target.closest('[data-act]');
  if (!el) return false;
  const act = el.dataset.act;
  const s = Number(el.dataset.s);
  if (e.type === 'click') {
    if (act !== 'cutPick') cutPick[i] = null;
    switch (act) {
      case 'add': {
        if (el.dataset.wait) { add(i, col, { wait: Number(el.dataset.wait) }, e); return true; }
        const a = { do: el.dataset.do };
        if (el.dataset.item) a.item = Number(el.dataset.item);
        if (el.dataset.summoner) a.summoner = Number(el.dataset.summoner);
        if (el.dataset.variant) a[el.dataset.param] = el.dataset.variant;
        add(i, col, a, e);
        return true;
      }
      case 'marker': remember(i, col); col.combatStart = col.rotation.length; return true;
      case 'unmark': remember(i, col); col.combatStart = null; return true;
      case 'del':
        remember(i, col);
        col.rotation = e.shiftKey ? col.rotation.slice(0, s) : col.rotation.filter((_, j) => j !== s);
        if (col.combatStart !== null && col.combatStart > s) col.combatStart = e.shiftKey ? null : col.combatStart - 1;
        if (col.combatStart !== null && col.combatStart > col.rotation.length) col.combatStart = null;
        if (col.rotation[0]?.concurrent) delete col.rotation[0].concurrent;
        selected[i] = null;
        e.stopPropagation();
        return true;
      case 'step': selected[i] = selected[i] === s ? null : s; return true;
      case 'cutPick': {
        const a = col.rotation[s];
        const p = a && cutParam(a, kitOf(col.champion));
        cutPick[i] = null;
        if (!p) return true;
        remember(i, col);
        if (el.dataset.n === '') delete a[p.id];
        else a[p.id] = Number(el.dataset.n);
        return true;
      }
      case 'deselect': selected[i] = null; return true;
      case 'undo': if (!history[i].undo.length) return false; history[i].redo.push(snapshot(col)); restore(col, history[i].undo.pop()); selected[i] = null; return true;
      case 'redo': if (!history[i].redo.length) return false; history[i].undo.push(snapshot(col)); restore(col, history[i].redo.pop()); selected[i] = null; return true;
      case 'clearRot': remember(i, col); col.rotation = []; col.combatStart = null; selected[i] = null; return true;
      case 'export': {
        const blob = new Blob([JSON.stringify({ champion: col.champion, rotation: col.rotation, combatStart: col.combatStart }, null, 2)], { type: 'application/json' });
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `rotation-${col.champion ?? 'none'}.json` });
        a.click();
        URL.revokeObjectURL(a.href);
        return false;
      }
    }
    return false;
  }
  if (e.type === 'input' || e.type === 'change') {
    const a = col.rotation[s];
    if (act === 'opt' && a) {
      if (e.type === 'change' && el.type !== 'number') return false;
      remember(i, col);
      const id = el.dataset.id;
      if (el.dataset.type === 'toggle') a[id] = el.checked;
      else if (el.dataset.type === 'select') { if (el.value) a[id] = el.value; else delete a[id]; }
      else if (el.value === '') { if (id !== 'wait') delete a[id]; }
      else {
        const value = Math.max(Number(el.min) || 0, Math.min(Number(el.value), el.max ? Number(el.max) : 3600));
        a[id] = el.step === '1' ? Math.round(value) : value;
      }
      return true;
    }
    if (act === 'optConc' && a) { remember(i, col); if (el.checked) a.concurrent = true; else delete a.concurrent; return true; }
    if (act === 'import' && e.type === 'change' && el.files?.[0]) {
      el.files[0].text().then((t) => {
        try {
          const j = JSON.parse(t);
          if (j.champion && j.champion !== col.champion) throw new Error('This rotation is for ' + j.champion);
          const steps = Array.isArray(j) ? j : j.rotation;
          if (!Array.isArray(steps) || steps.length > 2000 || steps.some(a => !a || (typeof a.do !== 'string' && !Number.isFinite(a.wait)))) throw new Error('Invalid steps');
          remember(i, col);
          col.rotation = Array.isArray(j) ? j : j.rotation ?? [];
          col.combatStart = Array.isArray(j) ? null : j.combatStart ?? null;
          selected[i] = null;
          window.dispatchEvent(new Event('lol:changed'));
        } catch (err) { alert(`Not a rotation file: ${err.message}`); }
      });
      return false;
    }
  }
  return false;
}

/** Drag to reorder steps (within a column). `colOf(i)` gives the column state. */
export function wireDrag(root, colOf, changed) {
  let from = null;
  let fromCol = null;
  const stepOf = (e) => e.target.closest?.('.step[data-s]');
  const colIndex = (el) => Number(el.closest('[data-col]')?.dataset.col);
  root.addEventListener('dragstart', (e) => {
    const st = stepOf(e);
    if (!st) return;
    from = Number(st.dataset.s);
    fromCol = colIndex(st);
    e.dataTransfer.effectAllowed = 'move';
  });
  root.addEventListener('dragover', (e) => {
    const st = stepOf(e);
    if (from !== null && st && colIndex(st) === fromCol) e.preventDefault();
  });
  root.addEventListener('drop', (e) => {
    const st = stepOf(e);
    if (from === null || !st || colIndex(st) !== fromCol) return;
    e.preventDefault();
    const to = Number(st.dataset.s);
    const col = colOf(fromCol);
    if (to !== from) {
      remember(fromCol, col);
      const [a] = col.rotation.splice(from, 1);
      col.rotation.splice(to, 0, a);
      if (col.rotation[0]?.concurrent) delete col.rotation[0].concurrent;
      selected[fromCol] = null;
      changed();
    }
    from = null;
  });
  root.addEventListener('dragend', () => { from = null; });
}

// ------------------------------------------------------------------ timeline, steps, hits
const TYPE_CLASS = { physical: 'phys', magic: 'mag', true: 'tru' };

/** Row order of the timeline: abilities, basic attack, then the rest in order of use. */
const ROW_ORDER = ['Q', 'W', 'E', 'R', 'AA'];
function rowLabel(row, col, kit) {
  if (row === 'AA') return 'AA';
  if (ROW_ORDER.includes(row)) return row;
  if (row.startsWith('champion:')) return `${sourceName(row)} (passive)`;
  if (row === 'vamp:lifeSteal') return 'Life steal';
  if (row === 'vamp:omnivamp') return 'Omnivamp';
  if (row === 'vamp:regen') return 'Health regen';
  if (row.includes(':')) return sourceName(row);
  return kit?.ui?.extra?.find((x) => x.id === row)?.label ?? row;
}
function rowIcon(row, col) {
  if (['Q', 'W', 'E', 'R'].includes(row)) return `${IMG}/abilities/${col.champion}_${row}.png`;
  if (row.includes(':') && !row.startsWith('vamp:')) return sourceIcon(row);
  return null;
}
const secs = (t) => `${num(t, 2)} s`;
/** A span in short lines (hover): name, start → end with cast time, any wait. */
export function spanText(sp) {
  const busy = sp.busyEnd - sp.start;
  const lines = [sp.name, busy > 1e-6 ? `${num(sp.start, 2)} → ${secs(sp.busyEnd)} (cast time ${secs(busy)})` : `${secs(sp.start)} (instant)`];
  if (sp.distance != null) lines.push('Distance ' + num(sp.distance, 0));
  if (sp.waited) lines.push(`waited ${secs(sp.start - sp.free)} for ${sp.waited}`);
  return lines.join('\n');
}
/** Short text of a step: "0.70 → 0.95 s (0.25 s cast)". */
export function spanShort(sp) {
  const busy = sp.busyEnd - sp.start;
  return busy > 1e-6 ? `${num(sp.start, 2)} → ${secs(sp.busyEnd)} (${secs(busy)} cast)` : `${secs(sp.start)} (instant)`;
}

export const timelineLegend = result => `<div class="legend small muted">
  <span><i class="lg gbar"></i>cast time</span>
  <span><i class="lg ginstant"></i>instant</span>
  <span><i class="lg gwait cd"></i>waiting for a cooldown</span>
  <span><i class="lg gwait timer"></i>waiting for the attack timer</span>
  <span><i class="lg travel"></i>approach</span>
  ${result?.movement?.segments.some(s => s.kind === 'exitRing') ? '<span><i class="lg travel exitRing"></i>exit ring</span>' : ''}
  <span><i class="lg travel kite"></i>kite</span>
  <span><i class="lg travel blink"></i>blink or dash</span>
  <span><i class="lg gtick mag"></i>damage (<b class="phys-t">physical</b> <b class="mag-t">magic</b> <b class="tru-t">true</b>; short: a damage-over-time tick)</span>
  <span><i class="lg gstack"></i>stack or counted hit</span>
  <span><i class="lg gproc"></i>max stacks, or an effect without damage</span>
  <span><i class="lg gbuff"></i>effect active</span>
  <span><i class="lg gheal"></i>heal (lighter: on the ally)</span>
  <span><i class="lg gshield"></i>shield (until it ends)</span>
  <span>stats: hover a line for its value at that time</span></div>`;

/** Short stat names for the stats rows. */
const STAT_NAMES = {
  ad: 'AD', ap: 'AP', armor: 'armor', mr: 'MR', hp: 'max HP', hpNow: 'HP', shield: 'shield', attackSpeed: 'AS', abilityHaste: 'AH', moveSpeed: 'MS', critChance: 'crit',
  lethality: 'lethality', magicPenFlat: 'magic pen', magicPenPercent: '% magic pen', armorPenPercent: '% armor pen', attackRange: 'attack range',
};
const statText = (k, v) => (['critChance', 'magicPenPercent', 'armorPenPercent'].includes(k) ? `${num(v * 100, 1)}%` : k === 'attackSpeed' ? num(v, 3) : num(v, 1));

/**
 * Timeline: what the champion does (top row), one row per ability, basic attack and active, then one row per effect
 * (items, runes, summoners): its damage, stacks, buffs and heals. At the bottom, the stats that change during the
 * fight and the target's HP and resistances, with their values on hover.
 */
export function renderTimeline(result, col, mode = 'damage', until = 0) {
  if (!result?.spans?.length && !result?.movement?.segments.length) return '';
  const healing = mode === 'healing';
  const kit = kitOf(col?.champion);
  const spans = result.spans;
  const end = Math.max(until, result.endState?.at ?? 0, result.measurementStart + result.duration, result.damages.at(-1)?.t ?? 0, ...spans.map((s) => s.busyEnd)) + (until ? 0 : 0.15);
  const pct = (t) => `${(100 * Math.min(t, end) / end).toFixed(3)}%`;
  const inside = (t) => t <= end + 1e-9;
  const rows = new Map();
  const ensure = (row) => rows.get(row) ?? rows.set(row, { row, spans: [], ticks: [], procs: [], stacks: [], heals: [], buffs: [], shields: [] }).get(row);
  for (const r of ROW_ORDER) if (spans.some((s) => s.row === r)) ensure(r);
  const rowOf = new Map();
  for (const sp of spans) {
    ensure(sp.row).spans.push(sp);
    rowOf.set(sp.activation, rows.get(sp.row));
  }
  // champion damage on its action's row (a dagger pickup on "pickup"), effects on their own row
  const champRow = (d) => rowOf.get(d.activation) ?? (d.slot ? ensure(d.slot) : ensure(d.key.endsWith(':AA') ? 'AA' : 'other'));
  // damage view: damage, stacks, buffs, and heals of effects (life steal and omnivamp have their rows in the healing view)
  // healing view: only effects that heal, their heals sized by amount, with their stacks and buffs
  if (!healing) for (const d of result.damages) (d.key.startsWith('champion:') ? champRow(d) : ensure(d.key)).ticks.push(d);
  const healers = new Set(result.log.filter((l) => (l.kind === 'heal' || l.kind === 'shield') && l.source).map((l) => l.source));
  if (healing) for (const s of result.shields ?? []) if (inside(s.t)) ensure(s.key).shields.push(s);
  const shown = (src) => !healing || healers.has(src);
  for (const l of result.log) {
    if (!l.source || !inside(l.t) || !shown(l.source)) continue;
    if (l.kind === 'proc' && !l.quiet) ensure(l.source).procs.push(l);
    else if (l.kind === 'stack') ensure(l.source).stacks.push(l);
    else if (l.kind === 'heal' && (healing || !l.source.startsWith('vamp:'))) ensure(l.source).heals.push(l);
  }
  for (const b of result.buffs ?? []) if (inside(b.start) && shown(b.source)) ensure(b.source).buffs.push(b);
  const maxHeal = Math.max(1, ...result.log.filter((l) => l.kind === 'heal').map((l) => l.amount));
  const healHeight = (h) => (healing ? `;height:${(5 + 14 * Math.sqrt(h.amount / maxHeal)).toFixed(1)}px;top:auto;bottom:1px` : '');
  // a dot only where no damage of the same effect lands at the same moment
  for (const r of rows.values()) r.procs = r.procs.filter((p) => !r.ticks.some((d) => Math.abs(d.t - p.t) < 1e-6));

  const waitBar = (sp) => (sp.waited
    ? `<div class="gwait ${sp.waited === 'attack timer' ? 'timer' : sp.waited === 'range' ? 'range' : 'cd'}" style="left:${pct(sp.free)};width:${pct(sp.start - sp.free)}" title="${esc(`${sp.name}\nwaiting ${secs(sp.start - sp.free)} for ${sp.waited}`)}"></div>` : '');
  const bar = (sp, me = '') => waitBar(sp) + (sp.busyEnd > sp.start + 1e-6
    ? `<div class="gbar${me}" style="left:${pct(sp.start)};width:${pct(sp.busyEnd - sp.start)}" title="${esc(spanText(sp))}"></div>`
    : `<div class="ginstant${me}" style="left:${pct(sp.start)}" title="${esc(spanText(sp))}"></div>`);
  const tick = (d) => {
    const dot = d.tags?.includes('Periodic');
    const cls = `gtick ${TYPE_CLASS[d.type] ?? ''}${dot ? ' dot' : ''}${d.strong ? ' strong' : ''}`;
    return `<div class="${cls}" style="left:${pct(d.t)}" title="${esc(`${d.label}${d.strong ? ' (empowered)' : ''}\n${num(d.final)} ${d.type} damage at ${secs(d.t)} · distance ${num(d.distance, 0)}`)}"></div>`;
  };
  const track = (r) => `${r.buffs.map((b) => `<div class="gbuff" style="left:${pct(b.start)};width:${pct(Math.max(0.02, (b.end ?? end) - b.start))}" title="${esc(`${b.label}\n${secs(b.start)} → ${secs(b.end ?? end)}`)}"></div>`).join('')}
      ${r.spans.map((sp) => bar(sp)).join('')}
      ${r.ticks.map(tick).join('')}
      ${r.shields.map((s) => `<div class="gshield${s.ally ? ' ally' : ''}" style="left:${pct(s.t)};width:${pct(Math.max(0.02, Math.min(end, s.end) - s.t))}" title="${esc(`${s.label}${s.ally ? ' (ally)' : ''}\n${num(s.amount)} shield at ${secs(s.t)}${s.against ? ` (${s.against} damage only)` : ''}${s.decay ? ', decays' : ''}${s.ally ? '' : `\nblocked ${num(s.absorbed)}`}`)}"></div>`).join('')}
      ${r.heals.map((h) => `<div class="gheal${h.ally ? ' ally' : ''}" style="left:${pct(h.t)}${healHeight(h)}" title="${esc(`${h.text}\n+${num(h.amount)} HP at ${secs(h.t)}`)}"></div>`).join('')}
      ${r.stacks.map((l) => `<div class="${l.full ? 'gproc' : 'gstack'}" style="left:${pct(l.t)}" title="${esc(`${l.text}\nat ${secs(l.t)}`)}"></div>`).join('')}
      ${r.procs.map((p) => `<div class="gproc" style="left:${pct(p.t)}" title="${esc(`${p.text}\nat ${secs(p.t)}`)}"></div>`).join('')}`;
  const label = (r) => {
    const icon = r.row === 'other' ? null : rowIcon(r.row, col);
    const name = r.row === 'other' ? 'other' : rowLabel(r.row, col, kit);
    const heal = r.heals.reduce((a, h) => a + h.amount, 0);
    const title = heal ? `${name}\nhealed ${num(heal)} HP in total` : name;
    return `<div class="glabel" title="${esc(title)}">${icon ? `<img src="${icon}" alt="" onerror="this.remove()">` : ''}${esc(name)}</div>`;
  };
  const isAction = (r) => r.spans.length || ROW_ORDER.includes(r.row);
  const hasMarks = (r) => r.ticks.length || r.procs.length || r.stacks.length || r.heals.length || r.buffs.length || r.shields.length;
  const ordered = [...rows.values()].filter(isAction).concat([...rows.values()].filter((r) => !isAction(r) && hasMarks(r)));
  const firstEffect = ordered.findIndex((r) => !isAction(r));
  const axis = [];
  const step = end > 20 ? 5 : end > 8 ? 1 : 0.5;
  for (let t = 0; t <= end; t += step) axis.push(`<span style="left:${pct(t)}">${num(t, 1)}</span>`);
  const marker = result.combatStartAt != null ? `<div class="csmark" style="left:${pct(result.combatStartAt)}" title="Combat Start"></div>` : '';
  const kill = result.killedAt != null ? `<div class="killmark" style="left:${pct(result.killedAt)}" title="Target dies at ${secs(result.killedAt)}"></div>` : '';
  const champName = esc(champions[col?.champion]?.name ?? 'Champion');
  return `<div class="gantt">
    <div class="grow champrow"><div class="glabel"><b>${champName}</b></div><div class="gtrack">${spans.map((sp) => bar(sp, ' me')).join('')}</div></div>
    ${formRow(result, kit, end, pct)}
    ${stepRows(Object.entries(result.counters ?? {}).map(([key, points]) => ({key, points: points.filter(p => p.t <= end)})).filter(s => s.points.length), end, pct, 'Count')}
    ${movementRows(result.movement, end, pct)}
    ${ordered.map((r, k) => `${k === firstEffect ? '<div class="gsep">effects</div>' : ''}<div class="grow${isAction(r) ? '' : ' effect'}">${label(r)}<div class="gtrack">${track(r)}</div></div>`).join('')}
    <div class="gsep">stats</div>
    ${healing ? hpRows(result, champName, end, pct) : ''}
    ${statsRow(result, champName, end, pct)}
    ${targetRow(result, end, pct)}
    <div class="grow axisrow"><div class="glabel muted">time (s)</div><div class="gtrack axis">${axis.join('')}${marker}${kill}</div></div></div>`;
}

/** The champion's form over time (Jinx's weapon): a band per form with its icon. */
function formRow(result, kit, end, pct) {
  const forms = kit?.ui?.forms;
  if (!forms || !result.forms?.length) return '';
  const band = (f) => {
    const info = forms[f.form] ?? { label: f.form };
    const to = Math.min(end, f.end ?? end);
    return `<div class="gform ${esc(f.form)}" style="left:${pct(f.start)};width:${pct(Math.max(0, to - f.start))}" title="${esc(`${info.label}\n${secs(f.start)} → ${secs(to)}`)}">`
      + `${info.icon ? `<img src="${IMG}/abilities/${info.icon}.png" alt="" onerror="this.remove()">` : ''}<span>${esc(info.label)}</span></div>`;
  };
  return `<div class="grow formrow"><div class="glabel">Form</div><div class="gtrack">${result.forms.filter((f) => f.start < end).map(band).join('')}</div></div>`;
}

/**
 * One row per stat that changes during the fight: a step line from its lowest to its highest value (the range is in
 * the label), and on hover the value over that stretch of time and the change from the fight's start.
 */
function movementRows(m, end, pct) {
  if (!m) return '';
  const marks = m.segments.map(s => `<div class="travel ${s.kind}" style="left:${pct(s.start)};width:${pct(s.end - s.start)}"
    title="${s.kind === 'exitRing' ? 'Exit ring' : s.kind}${s.units ? ' · ' + num(s.units, 1) + ' units walked' : ''} · ${num(s.from, 0)} → ${num(s.to, 0)} · ${secs(s.start)}–${secs(s.end)}"></div>`).join('');
  const energy = m.energy.filter(p => p.t <= end).map(p => ({ t: p.t, v: p.stacks }));
  return (marks ? `<div class="grow"><div class="glabel">Walked ${num(m.walked, 0)}</div><div class="gtrack">${marks}</div></div>` : '')
    + (energy.length ? stepRows([{ key: 'Energized', points: energy }], end, pct, 'Charge') : '');
}

function stepRows(series, end, pct, who) {
  return series.map(({ key, points }) => {
    const vals = points.map((p) => p.v);
    const lo = Math.min(...vals), hi = Math.max(...vals);
    const name = STAT_NAMES[key] ?? key;
    const y = (v) => (hi - lo < 1e-9 ? 50 : 85 - 70 * (v - lo) / (hi - lo)).toFixed(1);
    const x = (t) => (1000 * Math.min(t, end) / end).toFixed(1);
    let d = `M0 ${y(points[0].v)}`;
    for (const p of points.slice(1)) d += ` H${x(p.t)} V${y(p.v)}`;
    d += ' H1000';
    const v0 = points[0].v;
    const hover = points.map((p, i) => {
      const to = points[i + 1]?.t ?? end;
      const diff = Math.abs(p.v - v0) > 1e-6 ? ` (${p.v > v0 ? '+' : '−'}${statText(key, Math.abs(p.v - v0))})` : '';
      return `<div class="ghover" style="left:${pct(p.t)};width:${pct(to - p.t)}" title="${esc(`${who} ${name} ${statText(key, p.v)}${diff}\n${secs(p.t)} → ${secs(to)}`)}"></div>`;
    }).join('');
    return `<div class="grow statrow"><div class="glabel" title="${esc(`${who}: ${name} from ${statText(key, lo)} to ${statText(key, hi)}`)}">${esc(name)} <span class="muted">${statText(key, lo)}–${statText(key, hi)}</span></div>
      <div class="gtrack"><svg class="gline" viewBox="0 0 1000 100" preserveAspectRatio="none"><path d="${d}"/></svg>${hover}</div></div>`;
  }).join('');
}

/** The champion's HP and shields over the fight (survivability: the fight with damage coming in). */
function hpRows(result, champName, end, pct) {
  const samples = (result.hpSamples ?? []).filter((x) => x.t <= end);
  if (samples.length < 2) return '';
  const series = [{ key: 'hpNow', points: changes(samples.map((x) => ({ t: x.t, v: x.hp }))) }];
  if (samples.some((x) => x.shield > 0)) series.push({ key: 'shield', points: changes(samples.map((x) => ({ t: x.t, v: x.shield }))) });
  return `<div class="gsub">${champName}: HP and shields</div>${stepRows(series, end, pct, champName)}`;
}

/** The champion's stats that change during the fight (stacks, buffs): one step line each. */
function statsRow(result, champName, end, pct) {
  const samples = (result.statSamples ?? []).filter((x) => x.t <= end);
  if (!samples.length) return '';
  const keys = Object.keys(samples[0].stats).filter((k) => samples.some((x) => Math.abs(x.stats[k] - samples[0].stats[k]) > 1e-6));
  if (!keys.length) return `<div class="grow statrow"><div class="glabel muted">${champName}</div><div class="gtrack"><span class="gnote">no stat changes during the fight</span></div></div>`;
  const series = keys.map((key) => ({ key, points: changes(samples.map((x) => ({ t: x.t, v: x.stats[key] }))) }));
  return `<div class="gsub">${champName}</div>${stepRows(series, end, pct, champName)}`;
}

/** The primary target's armor and MR after reductions (Black Cleaver, Malignance...): step lines when they change. */
function targetRow(result, end, pct) {
  const hits = result.damages.filter((d) => d.target === 0 && d.t <= end && d.targetArmor !== undefined);
  if (!hits.length) return '';
  const series = ['armor', 'mr']
    .map((key) => ({ key, points: changes(hits.map((d) => ({ t: d.t, v: key === 'armor' ? d.targetArmor : d.targetMr }))) }))
    .map((s) => ({ ...s, points: [{ t: 0, v: s.points[0].v }, ...s.points.slice(1)] }));
  const moving = series.filter((s) => s.points.length > 1);
  const still = series.filter((s) => s.points.length === 1).map((s) => `${STAT_NAMES[s.key]} ${statText(s.key, s.points[0].v)}`);
  return `<div class="gsub">Target</div>${stepRows(moving, end, pct, 'Target')}
    ${still.length ? `<div class="grow statrow"><div class="glabel muted">${moving.length ? 'unchanged' : 'armor, MR'}</div><div class="gtrack"><span class="gnote">${esc(still.join(' · '))}${moving.length ? '' : ' (no change during the fight)'}</span></div></div>` : ''}`;
}

/** Points where the value changes (the first one always). */
function changes(points) {
  return points.filter((p, i) => i === 0 || Math.abs(p.v - points[i - 1].v) > 1e-6);
}

/** Per action: total, DPS, average per use, damage per second of busy time, uses (UI_PLAN §4.1 step table). */
export function renderStepTable(result, col) {
  if (!result?.spans) return '';
  const kit = kitOf(col.champion);
  const byAct = new Map();
  for (const d of result.countedDamages) byAct.set(d.activation, (byAct.get(d.activation) ?? 0) + d.final);
  const groups = new Map();
  for (const sp of result.spans) {
    const g = groups.get(sp.row) ?? { uses: 0, dmg: 0, busy: 0, waited: 0 };
    g.uses++;
    g.busy += sp.busyEnd - sp.start;
    g.waited += sp.waited ? sp.start - sp.free : 0;
    g.dmg += byAct.get(sp.activation) ?? 0;
    groups.set(sp.row, g);
  }
  const counted = new Set(result.spans.map((s) => s.activation));
  const other = [...byAct].filter(([a]) => !counted.has(a)).reduce((s, [, v]) => s + v, 0);
  const dur = result.duration || 1;
  const rows = [...groups].sort((a, b) => b[1].dmg - a[1].dmg).map(([row, g]) => `<tr><td>${esc(rowLabel(row, col, kit))}</td><td>${num(g.dmg, 0)}</td><td>${num(g.dmg / dur, 0)}</td><td>${num(g.dmg / g.uses, 0)}</td><td>${g.busy > 0.01 ? num(g.dmg / g.busy, 0) : '—'}</td><td>${num(g.busy, 2)} s</td><td>${g.waited > 0.001 ? `${num(g.waited, 2)} s` : ''}</td><td>${g.uses}</td></tr>`);
  if (other > 0) rows.push(`<tr class="muted"><td>not tied to an action (burns, delayed procs)</td><td>${num(other, 0)}</td><td>${num(other / dur, 0)}</td><td></td><td></td><td></td><td></td><td></td></tr>`);
  return `<table class="steps-table"><tr><th>Action</th><th>Damage</th><th>DPS</th><th>Per use</th><th title="Damage per second of its cast time">Dmg / cast time</th><th title="Animation, charge, channel or windup">Cast time</th><th title="Time spent waiting for range, cooldown or the attack timer">Waited</th><th>Uses</th></tr>${rows.join('')}</table>`;
}

export function renderHitLog(result) {
  if (!result?.damages.length) return '';
  return `<details class="hitlog"><summary>Hit log (${result.damages.length} hits)</summary><table><tr><th>Time</th><th>Hit</th><th title="Distance at impact. Two values show AA launch → impact.">Distance</th><th>Type</th><th>Raw</th><th>Dealt</th><th>Target HP</th></tr>
    ${result.damages.map((d) => `<tr><td>${num(d.t, 3)}</td><td>${esc(d.label)}${d.target ? ` <span class="muted">→ ${esc(result.targets[d.target]?.name ?? d.target)}</span>` : ''}${(d.amplifiers ?? []).map(a => `<div class="muted small">${esc(a.label)} ${a.value >= 0 ? '+' : ''}${num(a.value * 100, 2)}%</div>`).join('')}</td><td>${d.launchDistance != null && Math.abs(d.launchDistance - d.distance) >= 0.5 ? num(d.launchDistance, 0) + ' → ' : ''}${num(d.distance, 0)}</td><td class="${TYPE_CLASS[d.type] ?? ''}">${d.type}</td><td>${num(d.raw)}</td><td>${num(d.final)}</td><td>${num(Math.max(0, d.hpAfter), 0)}</td></tr>`).join('')}</table></details>`;
}

