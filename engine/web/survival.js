// Survivability, healing & shields view (docs/UI_PLAN.md §4.3): per column eHP and the highest DPS the champion
// survives (HP + resists only, then with healing and shields), the fight at that DPS on the timeline, healing and
// shields by source, and what the champion gives an ally. Engine: src/combat/survival.ts.

import { KNIGHTS_VOW, survival } from '/src/combat/survival.ts';
import { deps } from './model.js';
import { effectIcon as icon } from './ui.js';
import { timelineLegend, renderTimeline } from './rotation.js';
import { esc } from './tooltip.js';

const num = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('en-US', { maximumFractionDigits: d });
const TYPES = [['physical', 'Physical'], ['magic', 'Magic'], ['true', 'True']];
const TYPE_CLASS = { physical: 'phys-t', magic: 'mag-t', true: 'tru-t' };


/** The survivability search for a column's fight (only in this view: it runs the fight a few dozen times). */
export function addSurvival(result, sc, S) {
  if (!result || result.error || !sc) return;
  const e = S.enemy ?? {};
  try {
    result.survival = survival(sc, deps, result, { attackSpeed: e.attackSpeed ?? 1, critChance: e.critChance, redirect: e.worthy ? KNIGHTS_VOW.redirect : 0 });
  } catch (e) {
    result.survival = { error: e.message };
  }
}

/** Fight bar settings of this view: Grievous Wounds, the target's attacks, Knight's Vow. Each column survives its own fight's time. */
export function survivalBar(S) {
  const g = S.grievous ?? {};
  const e = S.enemy ?? {};
  const aps = e.attackSpeed ?? 1;
  return `<div class="row wrap enemy-inputs"><b>Enemy attacks</b>
    <label>Attacks per second <input type="number" class="num" min="0" max="3" step="0.05" value="${aps}" data-act="enemy" data-id="attackSpeed" data-key="enemy:as"></label>
    <label title="Average crit damage is included in the enemy DPS. Crit reduction can lower it.">Crit chance <input type="number" class="num" min="0" max="100" step="5" value="${Math.round(100 * (e.critChance ?? 0))}" data-act="enemy" data-id="critChance" data-key="enemy:crit" data-pct="1" ${aps ? '' : 'disabled'}>%</label>
    <span class="muted small">${aps ? 'Physical damage only. Set to 0 for continuous damage.' : 'Continuous physical damage. Attack and crit effects are off.'} Magic and true damage are continuous.</span>
  </div>
  <div class="row wrap"><b>Effects</b>
    <label title="The ally takes 14% of your physical and magic damage before resistances and heals for 12% of your damage to champions."><input type="checkbox" data-act="enemy" data-id="worthy" data-key="enemy:worthy" ${e.worthy ? 'checked' : ''}> ${icon('item:3109')}Ally protects you with Knight’s Vow</label>
    <label><input type="checkbox" data-act="grievous" data-who="self" data-key="gw:self" ${g.self ? 'checked' : ''}> Grievous Wounds on you</label>
    <label><input type="checkbox" data-act="grievous" data-who="ally" data-key="gw:ally" ${g.ally ? 'checked' : ''}> Grievous Wounds on ally</label>
  </div>`;
}

/** A vs B rows of this view (`row` from renderComparison). */
export function survivalComparison(row) {
  const lim = (type) => (r) => {
    const x = r.survival?.rows?.find((x) => x.type === type);
    return x?.capped ? null : x?.max ?? null;
  };
  return `${row('Fight duration', r => r.survival?.window ?? null, 2, ' s', 'neutral')}
    ${row('Starting HP', r => r.self.startHp)}
    ${TYPES.map(([t, l]) => row(l + ' DPS you survive', lim(t))).join('')}
    ${row('Potential healing', r => r.totalHeal)}${row('Potential healing / s', r => r.hps, 1)}
    ${row('Ally healing + shields', r => r.ally.heal + r.ally.shield)}`;
}

/** The column's results in this view. */
export function renderSurvivalResults(col, S, r) {
  const sv = r.survival;
  const type = TYPES.some(([t]) => t === S.survType) ? S.survType : 'physical';
  const selected = sv?.rows?.find(x => x.type === type);
  const run = selected?.noHits ? null : selected?.run;
  return `${summary(r)}
    ${sv?.error ? `<p class="warn">${esc(sv.error)}</p>` : sv ? table(sv, r, S) : ''}
    ${selected ? `<details class="block" open><summary>Survival timeline</summary>
      <div class="chips small">${TYPES.map(([t, l]) => `<button class="${t === type ? 'on' : ''}" aria-pressed="${t === type}" data-act="survType" data-type="${t}">${l}</button>`).join('')}
        <span class="muted">${run ? `${num(selected.max, 0)} incoming DPS for ${num(sv.window, 2)} s · Lowest HP ${num(run.self.minHp, 1)}` : 'No physical attack landed. Choose another damage type.'}</span></div>
      ${run ? renderTimeline(run, col, 'healing', sv.window) + timelineLegend(run) : ''}</details>
      ${run ? shieldSources(run) : ''}` : ''}
    ${healSources(r, run)}
    ${ally(r)}`;
}

function summary(r) {
  const m = r.self.multipliers;
  const pct = (v) => `${v >= 1 ? '+' : '−'}${num(Math.abs(100 * (v - 1)), 1)}%`;
  return `<div class="summary">
    <div><span class="muted">HP</span><b>${num(r.self.startHp, 0)}</b></div>
    <div><span class="muted">Armor / MR</span><b>${num(r.statSamples[0].stats.armor, 0)} / ${num(r.statSamples[0].stats.mr, 0)}</b></div>
    <div><span class="muted">Potential healing</span><b class="heal-t">${num(r.totalHeal, 0)}</b></div>
    <div><span class="muted">Potential HP/s</span><b class="heal-t">${num(r.hps, 1)}</b></div>
  </div><div class="small muted">Potential healing includes overheal in the original rotation. The table below shows actual HP restored under fire.${m.selfHeal !== 1 || m.selfShield !== 1 ? ` Healing received ${pct(m.selfHeal)} · Shields received ${pct(m.selfShield)}.` : ''}</div>`;
}

function table(sv, r, S) {
  const rows = sv.rows;
  const speed = S.enemy?.attackSpeed ?? 1;
  const duration = num(sv.window, 2);
  const number = value => num(value, 0);
  const line = (label, format, cls = '') => `<tr class="${cls}"><th scope="row">${label}</th>${rows.map(x =>
    `<td>${x.noHits && cls !== 'ehp' ? (cls === 'limit' ? 'No hits' : '—') : format(x)}</td>`).join('')}</tr>`;
  const gain = x => {
    const delta = 100 * (x.max / x.bare - 1);
    if (x.capped || Math.abs(delta) < 0.3) return '';
    return `<span class="${delta > 0 ? 'pos' : 'neg'} small">${delta > 0 ? '+' : ''}${num(delta, 1)}%</span>`;
  };
  const full = x => `${x.capped ? '≥ ' : ''}${number(x.max)}`;
  const pair = (a, b) => `${number(a)} <span class="muted">/ ${number(b)}</span>`;
  return `<details class="block survival-panel" open><summary>Survivability · ${duration} s</summary>
    <p class="surv-guide">How much <b>incoming DPS</b> can you survive for <b>${duration} s</b>? Each column tests one damage type. The enemy’s DPS is measured <b>before reductions</b>. You must stay at <b>1 HP or more</b> throughout.</p>
    <table class="surv">
      <thead><tr><th scope="col">Incoming damage</th>${TYPES.map(([t, l]) => `<th scope="col" class="${TYPE_CLASS[t]}">${l}</th>`).join('')}</tr></thead>
      <tbody>
        ${line('Effective HP <small>HP + resistances</small>', x => number(x.ehpStart) + (Math.abs(x.ehpFight - x.ehpStart) > 0.5 ? ` <span class="muted" title="With resistances averaged over the fight">→ ${number(x.ehpFight)}</span>` : ''), 'ehp')}
        ${line('DPS limit <small>HP + resistances only</small>', x => number(x.bare))}
        ${line('Max incoming DPS <small>With healing, life steal, shields &amp; damage reduction</small>', x => `<b>${full(x)}</b> ${gain(x)}`, 'limit')}
        ${line(`Enemy DPS × ${duration} s <small>Before reductions, estimated</small>`, x => (x.capped ? '≥ ' : '') + number(x.survived))}
      </tbody>
      <tbody>
        <tr class="surv-subhead"><th colspan="4">At the maximum incoming DPS</th></tr>
        ${line('HP lost to damage <small>after shields and reductions</small>', x => number(x.run.self.damageTaken - x.run.self.absorbed))}
        ${line('HP restored / overheal', x => pair(x.run.self.effectiveHeal, x.run.self.overheal))}
        ${line('Blocked / available shielding', x => pair(x.run.self.absorbed, x.run.self.shieldsGiven))}
        ${rows.some(x => x.struck) ? line('Hits taken / damage reflected', x => x.struck ? pair(x.struck, x.reflected) : '—') : ''}
        ${rows.some(x => x.attackReduced) ? line('Attack damage prevented by items', x => x.attackReduced ? number(x.attackReduced) : '—') : ''}
        ${rows.some(x => x.redirected) ? line(`${icon('item:3109')}Redirected to ally <small>before resistances</small>`, x => x.redirected ? number(x.redirected) : '—') : ''}
        ${rows.some(x => x.delayed) ? line(`${icon('item:6333')}Ignore Pain <small>estimated damage still due</small>`, x => x.delayed ? number(x.delayed) : '—') : ''}
      </tbody>
    </table>
    ${speed && !rows[0].noHits ? '<p class="small muted">DPS × time assumes a steady rate. Attack timing and slows can change how much damage actually lands.</p>' : ''}
    ${rows[0].noHits ? '<p class="warn small">The fight ends before the first enemy attack. Extend the fight or set attacks per second to 0 for continuous physical damage.</p>' : ''}
    <p class="small muted">The percentage shows how much more incoming DPS you survive compared with HP and resistances alone. Healing includes life steal, omnivamp and HP regeneration.</p>
    ${S.enemy?.worthy ? `<div class="item-report small">${icon('item:3109')}<div><b>Knight’s Vow</b> redirects ${num(100 * KNIGHTS_VOW.redirect)}% of physical and magic damage. Estimated ally healing is <b>${number(KNIGHTS_VOW.heal * r.targetDamage.champions)} HP</b> (${num(100 * KNIGHTS_VOW.heal)}% of damage to all champions). <span class="muted">Assumes the ally stays above 30% HP.</span></div></div>` : ''}
    <details class="surv-notes small"><summary>How the estimate works</summary>
      <p>Effective HP is the raw damage needed to deplete your starting HP after resistances. An arrow shows the estimate with changing resistances over the fight.</p>
      <p>Each test starts at time zero and includes preparation. We replay the fight at different enemy DPS levels and round the survival estimate. A ≥ sign means the simulation stopped before finding a lethal value.</p>
      <p>${speed ? `The enemy starts at ${num(speed, 2)} attacks/s with ${num(100 * (S.enemy?.critChance ?? 0), 0)}% crit. The first hit lands halfway through the first attack interval. Crit damage is averaged.` : 'All damage types are continuous. Effects that require a basic attack are inactive.'} Shields and damage blocks absorb damage before it reaches your HP. Overheal is healing beyond your missing HP.</p>
      ${rows.some(x => x.delayed) ? '<p>Ignore Pain is shown separately. The DPS test applies the damage immediately.</p>' : ''}
    </details></details>`;
}

/** Healing on yourself by source: counted in full (this fight, no damage taken), what it restored at the limit, and what is lost without it. */
function healSources(r, run) {
  const used = new Map((run?.healBySource ?? []).map((s) => [s.key, s.effective]));
  // sources that heal only when you take damage (Second Wind, Lifeline omnivamp) are only in the fight at the limit
  const list = [...(r.healBySource ?? []), ...(run?.healBySource ?? []).filter((s) => !r.healBySource?.some((x) => x.key === s.key)).map((s) => ({ ...s, heal: null, share: null }))];
  if (!list.length) return '';
  const marg = new Map((r.marginal ?? []).map((m) => [m.key, m.heal]));
  const metric = r.marginal?.[0]?.heal?.metric ?? 'heal';
  const lost = (m) => (m ? `<span class="${m.share > 0.0005 ? 'neg' : m.share < -0.0005 ? 'pos' : 'muted'}" title="${metric === 'hps' ? 'HPS' : 'Healing'} without it: ${num(m.without, metric === 'hps' ? 1 : 0)} (${m.delta >= 0 ? '−' : '+'}${num(Math.abs(m.delta), metric === 'hps' ? 1 : 0)})">${m.share > 0 ? '−' : m.share < 0 ? '+' : ''}${num(Math.abs(100 * m.share), 2)}%</span>` : '');
  const rows = list.map((s) => {
    const m = marg.get(s.key);
    marg.delete(s.key);
    const inFull = s.heal === null ? '<td class="muted" title="Heals only when you take damage">—</td><td></td>'
      : `<td>${num(s.heal, 0)}</td><td><span class="bar heal" style="width:${Math.max(0, 100 * s.share).toFixed(1)}%"></span>${num(100 * s.share, 1)}%</td>`;
    return `<tr${s.heal < 0 ? ' class="neg"' : ''}><td>${icon(s.key)}${esc(s.label)} <span class="muted small">${esc(s.via.join(', '))}</span></td>${inFull}
      <td>${run ? num(used.get(s.key) ?? 0, 0) : ''}</td><td>${s.heal === null ? '' : lost(m)}</td></tr>`;
  });
  // sources that heal nothing themselves but change how much you heal (more damage: more life steal)
  for (const [key, m] of marg) if (m && Math.abs(m.share) > 0.00005) {
    const label = r.marginal.find((x) => x.key === key)?.label ?? key;
    rows.push(`<tr class="muted"><td>${icon(key)}${esc(label)} <span class="tag">indirect</span></td><td></td><td></td><td></td><td>${lost(m)}</td></tr>`);
  }
  return `<details class="block" open><summary>Healing on you by source</summary><table class="sources"><tr><th>Source</th><th title="This fight with no damage taken: every heal counted in full">Potential</th><th>Share</th>
    <th title="In the fight at the limit (the damage type above): what restored HP">HP restored</th><th title="The same fight (no damage taken) run again without this item or rune">${metric === 'hps' ? 'HPS' : 'Healing'} lost without it</th></tr>${rows.join('')}</table>
    <p class="small muted">Potential healing includes overheal. HP restored comes from the selected survival test. Indirect sources change how much other sources heal.</p>${hurtHeals(r, run)}</details>`;
}

/** Reminder: heals that need damage taken (Second Wind, Doran's Shield) are not in "In full"; how much they gave at the limit. */
function hurtHeals(r, run) {
  const window = r.survival?.window;
  if (!run || !window) return '';
  // heals of effects the fight without damage never triggers (by label: Doran's Shield also has health regen)
  const isEffect = h => !h.ally && (h.kind === 'heal' || h.kind === 'drain' || (h.kind === 'regen' && !h.key.startsWith('vamp:')));
  const quiet = new Set(r.heals.filter(isEffect).map((h) => h.label));
  const only = new Map();
  for (const h of run.heals) if (isEffect(h) && !quiet.has(h.label)) only.set(h.label, (only.get(h.label) ?? 0) + h.effective);
  if (!only.size) return '';
  const parts = [...only].map(([label, v]) => `${esc(label)} <b>${num(v, 0)}</b> (${num(v / window, 1)} HP/s)`).join(', ');
  return `<p class="small">Heals only when you take damage, so not in "In full": ${parts} in the fight at the limit, next to <b>${num(r.hps, 1)}</b> HPS of everything else in full. They grow with missing HP: their range is in Effect values.</p>`;
}

function shieldSources(run) {
  const list = run.self.shieldBySource;
  if (!list.length) return '';
  return `<details class="block" open><summary>Shields and damage blocks on you by source (at the limit)</summary><table class="sources"><tr><th>Source</th><th>Given</th><th>Blocked</th></tr>
    ${list.map((s) => `<tr><td>${icon(s.key)}${esc(s.label)}</td><td>${num(s.given, 0)}</td><td>${num(s.absorbed, 0)}</td></tr>`).join('')}</table>
    <p class="small muted">Given: what the shields were worth (heal and shield power and shields received as parts of their sources). Blocked: damage they took before ending or decaying. A damage block (Bone Plating) lowers each of the next few hits: given is the block × the hits.</p></details>`;
}

function ally(r) {
  const a = r.ally;
  const m = r.self.multipliers;
  const rows = a.bySource.map((s) => `<tr><td>${icon(s.key)}${esc(s.label)}</td><td>${s.heal ? num(s.heal, 0) : ''}</td><td>${s.shield ? num(s.shield, 0) : ''}</td></tr>`).join('');
  return `<details class="block" open><summary>Ally</summary>
    <div class="small">Your heals on an ally ×${num(m.allyHeal, 3)}, shields ×${num(m.allyShield, 3)}.${a.heal + a.shield > 0 ? ` In this fight: healing <b>${num(a.heal, 0)}</b> (${num(a.hps, 1)} HPS), shields <b>${num(a.shield, 0)}</b>.` : ''}</div>
    ${rows ? `<table class="sources"><tr><th>Source</th><th>Healing</th><th>Shields</th></tr>${rows}</table>` : '<p class="muted small">Nothing in the build heals or shields an ally in this fight (actives such as Locket, Redemption and Mikael\'s do when used in the rotation).</p>'}
    ${a.effects?.length ? `<p class="small">Effects on the ally: ${a.effects.map((e) => `${icon(e.key)}${esc(e.label.replace(/^.*?: /, ''))} <b>×${e.count}</b>`).join(', ')}</p>` : ''}
    <p class="small muted">The ally is a dummy next to you: it takes no damage, so its heals count in full. Heals and shields on the ally from items (Locket, Redemption, Diadem's Consonance) trigger Staff of Flowing Water, Ardent Censer, Echoes of Helia, Moonstone and Dream Maker; your abilities do with the fight's checkbox "Your abilities heal or shield an ally" (the kits do not say which heal; Aery's shield still needs that).</p></details>`;
}
