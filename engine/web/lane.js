// Lane view: minion waves with a timer, the gold and level of a champion who kills every minion alone, purchases per
// wave, the skill order, and what a rotation leaves on a caster, a melee and a cannon minion (src/lane.ts).

import { defaultSkillOrder, laneTimeline, MINION_TYPES, TRAVEL_MID, TRAVEL_SIDE } from '/src/lane.ts';
import { champions, data, deps, KITS, preload, runeIds } from './model.js';
import { openPicker } from './picker.js';
import { actionLabel } from './rotation.js';
import { esc } from './tooltip.js';

const IMG = '/images/cdragon/pbe';
const SLOTS = ['Q', 'W', 'E', 'R'];
const LEVELS = Array.from({ length: 18 }, (_, i) => i + 1);
const NAMES = { melee: 'Melee', caster: 'Caster', siege: 'Cannon' };
const PLURAL = { melee: 'Melee minions', caster: 'Casters', siege: 'Cannons' };
const clock = (t) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`;
const int = (v) => Math.round(v).toLocaleString('en-US');
const KIT_CHAMPIONS = Object.keys(KITS).filter((a) => champions[a]).sort((a, b) => champions[a].name.localeCompare(champions[b].name));
const itemImg = (id, cls = '') => `<img class="${cls}" src="${IMG}/items/${id}.png" alt="${esc(data.items[id]?.name ?? '')}">`;

export function lane(root, save) {
  let S, signature, rows = [], error = '';
  const L = () => S.lane;
  const kit = () => KITS[L().champion];
  const runes = () => (L().runes === 'a' ? runeIds(S.cols[0]) : L().runes === 'b' ? runeIds(S.cols[1]) : []);
  const order = () => L().order ?? defaultSkillOrder(kit());

  async function sync(state) {
    S = state;
    const key = JSON.stringify([L(), runes(), data.meta.version]);
    if (key === signature) return;
    signature = key;
    if (L().champion) await preload(L().champion);
    if (signature !== key) return; // a newer change is on its way
    compute();
    render();
  }

  function compute() {
    const l = L();
    rows = [];
    error = '';
    if (!l.champion) return;
    try {
      rows = laneTimeline({
        champion: l.champion, runes: runes(), skillOrder: order(), buys: l.buys, rotation: l.rotation,
        until: l.until, travel: l.travel === 'side' ? TRAVEL_SIDE : TRAVEL_MID,
      }, deps);
    } catch (e) {
      error = e.message;
      console.error(e);
    }
  }

  // ---------------------------------------------------------------- rendering
  function controls() {
    const l = L();
    const option = (value, label, current) => `<option value="${value}" ${String(current) === String(value) ? 'selected' : ''}>${esc(label)}</option>`;
    const build = (i) => `Build ${'AB'[i]}${S.cols[i].champion ? ' · ' + (champions[S.cols[i].champion]?.name ?? S.cols[i].champion) : ''} (${runeIds(S.cols[i]).length})`;
    return `<div class="row"><h2>Lane</h2>
      ${l.champion ? `<img class="icon" src="${IMG}/champion-icons/${champions[l.champion].id}.png" alt="">` : ''}
      <label>Champion <select data-set="champion"><option value="">Choose…</option>${KIT_CHAMPIONS.map((a) => option(a, champions[a].name, l.champion ?? '')).join('')}</select></label>
      <label>Lane <select data-set="travel">${option('mid', 'Mid', l.travel)}${option('side', 'Top or bot', l.travel)}</select></label>
      <label>Until <select data-set="until">${[600, 900, 1200, 1500, 1800].map((t) => option(t, clock(t), l.until)).join('')}</select></label>
      <label>Runes <select data-set="runes">${option('none', 'None', l.runes)}${option('a', build(0), l.runes)}${option('b', build(1), l.runes)}</select></label>
      <span class="muted small">You are alone in lane and last-hit every minion: all the gold and all the XP.</span></div>`;
  }

  function skillGrid() {
    const ord = order();
    const reached = rows.length ? rows[rows.length - 1].levelAfter : 18;
    const bad = new Set(rows.flatMap((r) => r.problems).map((p) => Number(p.match(/^Level (\d+):/)?.[1])).filter(Boolean));
    return `<div class="lane-box"><div class="row"><b>Skill order</b>
      <span class="muted small">Click a cell to put that level's point there.</span>
      <button class="link" data-act="orderReset" ${L().order ? '' : 'disabled'}>Reset to default</button></div>
      <table class="lane-skills"><tr><th></th>${LEVELS.map((l) => `<th class="${l > reached ? 'late' : ''}">${l}</th>`).join('')}</tr>
      ${SLOTS.map((slot) => `<tr><th><img src="${IMG}/abilities/${L().champion}_${slot}.png" alt="" onerror="this.remove()">${slot}</th>${LEVELS.map((l) => {
        const on = ord[l - 1] === slot;
        return `<td class="${l > reached ? 'late' : ''}"><button data-act="order" data-level="${l}" data-slot="${slot}" aria-pressed="${on}" aria-label="Level ${l}: ${slot}" class="${on && bad.has(l) ? 'bad' : ''}">${on ? slot : ''}</button></td>`;
      }).join('')}</tr>`).join('')}</table></div>`;
  }

  function rotation() {
    const k = kit(), l = L();
    const alias = l.champion;
    const pal = (id, label, icon, disabled = false) => `<button class="pal" data-act="add" data-do="${esc(id)}" ${disabled ? 'disabled' : ''}>${icon ? `<img src="${icon}" alt="" onerror="this.remove()">` : ''}${esc(label)}</button>`;
    const steps = l.rotation.map((a, i) => {
      const icon = SLOTS.includes(a.do) ? `<img src="${IMG}/abilities/${alias}_${a.do}.png" alt="" onerror="this.remove()">` : '';
      return `${i ? '<span class="arrow">→</span>' : ''}<button class="step" data-act="step" data-i="${i}" title="Remove"><span class="st-top">${icon}${esc(actionLabel(a, k))}</span></button>`;
    }).join('');
    return `<div class="lane-box"><div class="row"><b>Rotation on a minion</b>
      ${SLOTS.map((s) => pal(s, s, `${IMG}/abilities/${alias}_${s}.png`, !!k?.noAction?.includes(s))).join('')}
      ${pal('AA', 'AA')}${(k?.ui?.extra ?? []).map((x) => pal(x.id, x.label)).join('')}
      <button class="pal" data-act="wait">Wait 1 s</button>
      <button class="link" data-act="clearRotation" ${l.rotation.length ? '' : 'disabled'}>Clear</button></div>
      <div class="row steps">${steps || '<span class="muted">Add actions, for example Q then W: each wave shows the HP a caster, a melee and a cannon minion have left.</span>'}</div>
      <div class="muted small">Cast at each wave on one minion of each type, from full HP, with the level, ranks and items you have then. Click a step to remove it.</div></div>`;
  }

  function summary() {
    if (!L().rotation.length || !rows.length) return '';
    const parts = MINION_TYPES.map((type) => {
      const first = rows.find((r) => r.minions[type]?.left === 0);
      return first ? `<span class="val"><b>${PLURAL[type]}</b> die from wave ${first.wave} · ${clock(first.arrive)} · level ${first.level}</span>`
        : `<span class="val"><b>${PLURAL[type]}</b> <i>survive every wave shown</i></span>`;
    });
    return `<div class="row">${parts.join('')}</div>`;
  }

  function minionCell(m) {
    if (!m) return '<td class="mn none">—</td>';
    const left = Math.ceil(m.left - 1e-9);
    const dead = left <= 0;
    const title = `${int(m.damage)} damage to ${int(m.hp)} HP${m.armor ? ` · ${m.armor.toFixed(1)} armor` : ''}${dead && m.killedAt !== null ? ` · dead after ${m.killedAt.toFixed(2)} s` : ''}`;
    return `<td class="mn ${dead ? 'dead' : ''}" title="${esc(title)}"><div class="hpbar"><i style="width:${Math.max(0, Math.min(100, (left / m.hp) * 100))}%"></i></div>
      ${dead ? '<b>Dead</b>' : `<b>${int(left)}</b>`} <small>/ ${int(m.hp)}</small></td>`;
  }

  function table() {
    if (error) return `<p class="warn">${esc(error)}</p>`;
    const casting = L().rotation.length > 0;
    return `<div class="lane-scroll"><table class="lane-table"><thead><tr>
      <th>Wave</th><th title="When the wave reaches the lane (it spawns earlier)">Time</th><th>Minions</th><th>Level</th>
      <th title="Gold you have when the wave arrives, after this row's purchases">Gold</th>
      <th>Caster</th><th>Melee</th><th>Cannon</th><th title="Mana the rotation costs / your mana pool">Mana</th><th>Buy</th><th>Items</th><th>Stats</th><th></th></tr></thead><tbody>
      ${rows.map((r) => {
        const start = r.wave === 0;
        const minions = start ? '<span class="muted">Starting items</span>'
          : `${r.count.melee} melee · ${r.count.caster} caster${r.count.siege ? ' · <b class="cannontag">cannon</b>' : ''}`;
        const gold = `${int(r.gold.earned)} earned − ${int(r.gold.spent)} spent${start ? '' : ` · this wave gives ${r.gold.wave}`}`;
        const s = r.stats;
        const stats = [['AD', s.ad], ['AP', s.ap], ['AH', s.basicAbilityHaste]].filter(([k, v]) => k === 'AD' || v > 0.5).map(([k, v]) => `${k} <b>${int(v)}</b>`).join(' · ');
        return `<tr class="${r.count.siege ? 'cannon' : ''}">
          <td>${start ? 'Start' : r.wave}</td>
          <td title="${start ? '' : `Spawns at ${clock(r.spawn)}`}"><b>${clock(r.arrive)}</b></td>
          <td class="small">${minions}</td>
          <td><b>${r.level}</b>${r.learned.length ? ` <span class="learned">+${r.learned.join(' +')}</span>` : ''}</td>
          <td class="${r.gold.available < 0 ? 'neg' : ''}" title="${esc(gold)}"><b>${int(Math.floor(r.gold.available + 1e-9)).replace('-', '−')}</b></td>
          ${start || !casting ? '<td class="mn none"></td>'.repeat(3) : MINION_TYPES.slice().sort((a, b) => ['caster', 'melee', 'siege'].indexOf(a) - ['caster', 'melee', 'siege'].indexOf(b)).map((t) => (r.count[t] ? minionCell(r.minions[t]) : '<td class="mn none">—</td>')).join('')}
          <td class="small">${r.mana ? `${int(r.mana.spent)} / ${int(r.mana.pool)}` : ''}</td>
          <td><div class="buy">${r.bought.map((b) => `<button class="bought${b.failed ? ' failed' : ''}" data-act="unbuy" data-n="${b.index}" data-tip="item:${b.item}" aria-label="Remove ${esc(data.items[b.item]?.name ?? '')}">${itemImg(b.item)}<small>${b.failed ? 'no slot' : '−' + b.cost}</small></button>`).join('')}<button data-act="buy" data-wave="${r.wave}" aria-label="Buy an item at ${start ? 'the start' : 'wave ' + r.wave}">+</button></div></td>
          <td class="inv">${r.items.map((id) => `<span data-tip="item:${id}">${itemImg(id)}</span>`).join('')}</td>
          <td class="small stats" title="${esc(`HP ${int(s.hp)} · mana ${int(s.mana)} · attack speed ${s.attackSpeed.toFixed(2)}`)}">${stats}</td>
          <td class="small warn problems">${r.problems.map(esc).join('<br>')}</td></tr>`;
      }).join('')}</tbody></table></div>`;
  }

  function notes() {
    const limits = kit()?.notModeled ?? [];
    return `<details class="lane-notes"><summary>What this view assumes</summary><ul class="small muted">
      <li>Every minion dies to you and you are alone in lane: 100% of the gold and XP of each wave. Gold: 500 at the start, 2.04 a second from 1:05, minions.</li>
      <li>The level, ranks and items in a row are the ones you have when that wave arrives; its own gold and XP count from the next row.</li>
      <li>The rotation hits one minion from full HP. Minions, the turret and other champions deal no damage, and area abilities are not spread over the wave.</li>
      <li>Rune effects that need a champion (keystones, Scorch, Cheap Shot…) and champion-only item effects do not trigger on minions. Stacking items start without stacks.</li>
      <li>Abilities that can only target champions (Veigar's R, Malzahar's R…) are not blocked: on a minion they still show their damage.</li>
      <li>Items cannot be sold. Buying an item uses up the components you already own.</li>
      <li>Wave times: every 30 s from 0:30, every 25 s from 14:00. A wave reaches the middle of mid 23 s after it spawns, 33 s in a side lane (assumed).</li>
      ${limits.length ? `<li>${esc(champions[L().champion].name)}: ${limits.map(esc).join('; ')}</li>` : ''}</ul></details>`;
  }

  function render() {
    root.innerHTML = controls() + (L().champion
      ? `<div class="lane-grid">${skillGrid()}${rotation()}</div>${summary()}${table()}<div class="row"><button class="link" data-act="clearBuys" ${L().buys.length ? '' : 'disabled'}>Remove all purchases</button></div>${notes()}`
      : '<p class="muted">Choose a champion with a combat kit to see its waves, gold and levels.</p>');
  }

  // ---------------------------------------------------------------- events
  function changed() {
    save();
    sync(S);
  }

  root.addEventListener('change', (e) => {
    const key = e.target.dataset?.set;
    if (!key) return;
    const l = L();
    if (key === 'champion') Object.assign(l, { champion: e.target.value || null, order: null, rotation: [] });
    else l[key] = key === 'until' ? Number(e.target.value) : e.target.value;
    changed();
  });

  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const l = L(), act = b.dataset.act;
    if (act === 'order') {
      const level = Number(b.dataset.level);
      l.order = order().slice();
      l.order[level - 1] = l.order[level - 1] === b.dataset.slot ? '' : b.dataset.slot;
    } else if (act === 'orderReset') l.order = null;
    else if (act === 'add') l.rotation.push({ do: b.dataset.do });
    else if (act === 'wait') l.rotation.push({ wait: 1 });
    else if (act === 'step') l.rotation.splice(Number(b.dataset.i), 1);
    else if (act === 'clearRotation') l.rotation = [];
    else if (act === 'unbuy') l.buys.splice(Number(b.dataset.n), 1);
    else if (act === 'clearBuys') l.buys = [];
    else if (act === 'buy') {
      const wave = Number(b.dataset.wave);
      const row = rows.find((r) => r.wave === wave);
      return openPicker({
        title: `Lane · buy at ${wave ? `wave ${wave} (${clock(row.arrive)})` : 'the start'} · ${int(Math.floor(row.gold.available))} gold`, noClear: true, slot: 0, col: 0,
        onPick: (id) => { if (id) { l.buys.push({ wave, item: id }); changed(); } },
      });
    } else return;
    changed();
  });

  return sync;
}
