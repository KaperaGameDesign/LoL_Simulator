// Enumerate unordered item sets lazily. Rune rows are independent except for the two secondary picks.
export function choose(n, k) {
  if (k > n) return 0;
  let count = 1;
  for (let i = 1; i <= k; i++) count = count * (n - i + 1) / i;
  return Math.round(count);
}

function* combinations(ids, k, start = 0, picked = []) {
  if (!k) { yield picked; return; }
  for (let i = start; i <= ids.length - k; i++)
    yield* combinations(ids, k - 1, i + 1, [...picked, ids[i]]);
}

export function searchPlan(col, slots, pool, rows) {
  const options = (key, fixed) => rows[key]?.size ? [...rows[key]] : [fixed];
  const secondary = [0, 1, 2].map(row =>
    options('s' + row, col.secondaryPerks.find(p => p.row === row)?.id)
      .filter(Boolean).map(id => ({ row, id }))).filter(r => r.length);
  const pairs = secondary.length ? [] : [[]];
  if (secondary.length === 1) for (const x of secondary[0]) pairs.push([x]);
  for (const [a, b] of combinations(secondary, 2))
    for (const x of a) for (const y of b) pairs.push([x, y]);
  const axes = [...col.perks.map((v, i) => options('p' + i, v)), pairs,
    ...col.shards.map((v, i) => options('h' + i, v))];
  const pages = axes.reduce((n, a) => n * a.length, 1);
  function* candidates() {
    let order = 0;
    for (const ids of combinations([...pool], slots.length)) {
      for (let i = 0; i < pages; i++) {
        let n = i;
        const values = axes.map(a => {
          const v = a[n % a.length];
          n = Math.floor(n / a.length);
          return v;
        });
        yield { order: order++, ids, perks: values.slice(0, 4), secondaryPerks: values[4], shards: values.slice(5) };
      }
    }
  }
  return { pages, total: choose(pool.size, slots.length) * pages, candidates };
}

export function equip(col, slots, ids, items, reject = () => null) {
  const next = col.items.slice();
  const picks = ids.slice();
  const boot = picks.findIndex(id => items[id].exclusiveGroups.includes('Items/ItemGroups/Boots'));
  if (slots.includes(6)) {
    if (boot < 0) return reject('Bot boots slot requires boots');
    next[6] = picks.splice(boot, 1)[0];
  } else if (col.quest && col.role === 'bot' && boot >= 0) return reject('Boots require the dedicated bot slot');
  for (const slot of slots) if (slot !== 6) next[slot] = picks.shift();
  const seen = new Map();
  const fixed = next.slice(0, col.quest && col.role === 'bot' ? 7 : 6).filter((id,i) => id && !slots.includes(i));
  for (const id of [...fixed, ...ids]) {
    const it = items[id];
    if (!it || it.requiredLevel > col.level || (it.requiredChampion && it.requiredChampion !== col.champion))
      return reject('Champion or level restriction: ' + (it?.name ?? id));
    for (const key of [id, ...it.exclusiveGroups]) {
      if (seen.has(key)) return reject(key === id ? 'Duplicate: ' + it.name :
        seen.get(key) + ' + ' + it.name + (key.startsWith('Items/ItemGroups/') ? ' (' + key.split('/').pop() + ')' : ''));
      seen.set(key, it.name);
    }
  }
  return next;
}

/** Time to kill of a fight result, to the hundredth shown in the table (undefined: the target survived). */
export const timeToKill = (r) => r.killedAt == null ? undefined : Math.round((r.killedAt - r.measurementStart) * 100) / 100;

/**
 * Ranking. Damage goal: a build that kills the target (`ttk`, its time to kill) is above every build that does not, and
 * kills are ordered by their DPS up to the kill. Damage up to the kill grows with the time the kill takes, so it cannot
 * order kills; Ranking DPS excludes overkill. Then the score, the duel's kill time, the
 * price and the search order.
 */
export const compare = (a, b) => (b.ttk !== undefined) - (a.ttk !== undefined) ||
  (a.ttk !== undefined && b.ttk !== undefined ? b.dps - a.dps : 0) || b.score - a.score ||
  (a.killed && b.killed ? a.duration - b.duration : 0) || a.gold - b.gold || a.order - b.order;

export function poolInputs(col, ids, overrides, runes = []) {
  const inputs = { ...col.inputs };
  for (const [prefix, pool] of [['item:', ids], ['rune:', runes]]) {
    for (const id of pool) {
      const key = prefix + id;
      if (overrides[key]) inputs[key] = { ...inputs[key], ...overrides[key] };
    }
  }
  return inputs;
}

export function matchesBuild(result, bounds, include, exclude) {
  return include.every(id => result.patch.items.includes(id)) &&
    !exclude.some(id => result.patch.items.includes(id)) &&
    bounds.every(({ key, min, max }) => {
      const v = key === 'gold' ? result.gold : result.stats[key];
      return v >= min - 1e-8 && v <= max + 1e-8;
    });
}

// Per-target normalization divides every geometric mean by the same
// constant, so we can truncate the ranking before finding the final maxima.
export function overallScore(values) {
  return Math.exp(values.reduce((sum,v)=>sum+Math.log(Math.max(v,1e-12)),0)/values.length);
}
export function presetScore(result, metric, target) {
  if (metric !== 'damage') return result.score;
  const pool = target.hp + target.shield + Math.min(target.magicShield??0,result.magicBlocked??0);
  return result.ttk === undefined ? Math.min(1,result.damage/pool) : 1 + result.dps/pool;
}

// Only the primary target is counted by scenarioFor. Subtract excess HP damage
// rather than capping at max HP, so shields and pre-marker hits are respected.
export function rankingStats(r) {
  const t = r.targets[0];
  const damage = Math.max(0, r.totalDamage - Math.max(0, t.damage - t.max));
  return { damage, dps: r.duration > 0 ? damage / r.duration : 0 };
}

// 7 resistance profiles x 3 HP rolls. These weights describe a sensitivity
// test, not observed item frequencies. The centre is always first.
const defenses = [
  [0,0,6], [-.55,-.15,3], [-.25,.1,2], [1,0,2],
  [0,1,2], [.75,.9,1], [.25,-.2,2]
];
export function targetVariants(t, level, stage) {
  const progress = Math.min(1, (level-1)/17);
  const gear = stage/6;
  const hpSpread = t.hp * (.05 + .025*progress + .035*gear);
  const armorSpread = 4 + 8*progress + gear*(27 + .10*(t.armor+t.bonusArmor));
  const mrSpread = 3 + 5*progress + gear*(25 + .12*(t.mr+t.bonusMr));
  const variants = [];
  for (const [a,m,w] of defenses) {
    for (const h of [0,-1,1]) {
      const target = {...t};
      for (const [key,bonus,delta] of [['hp','bonusHp',h*hpSpread],['armor','bonusArmor',a*armorSpread],['mr','bonusMr',m*mrSpread]]) {
        // HP includes bonus HP. Resistances store base and bonus separately.
        const bonusDelta = Math.max(-t[bonus], delta*gear);
        target[bonus] += bonusDelta;
        target[key] += key === 'hp' ? delta : delta - bonusDelta;
      }
      variants.push({target, weight:w*(h===0 ? 2 : 1)});
    }
  }
  return variants;
}

export function variedScore(variants, evaluate) {
  let sum = 0, weight = 0;
  for (const v of variants) {
    const score = evaluate(v.target);
    sum += v.weight * Math.log(Math.max(score,1e-12));
    weight += v.weight;
  }
  return Math.exp(sum/weight);
}

// Union by identity keeps a specialist even when it misses the overall cut.
// Can be applied incrementally to bound memory during a large search.
export function finalists(rows, overall = 3000, perTarget = 100) {
  if (rows.length <= overall) return rows;
  const sorted = rows.slice().sort(compare);
  const keep = new Set(sorted.slice(0,overall));
  if (sorted[0].values?.length > 1) {
    for (let j=0; j<sorted[0].values.length; j++) {
      sorted.sort((a,b)=>b.values[j]-a.values[j] || compare(a,b));
      for (const row of sorted.slice(0,perTarget)) keep.add(row);
    }
  }
  return [...keep];
}
