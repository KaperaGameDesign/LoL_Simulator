// In-game conformance tests: every file in verification/cases/*.json holds values read in game (screenshots, Practice Tool).
// Adding a new case = a new JSON file, no code changes. Format description: verification/README.md

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadGameData, loadChampion, loadEffectCards, ROOT } from '../src/load-node.ts';
import { addBonus, attackTiming, neutralSheet, total } from '../src/stats.ts';
import { evaluateAll, itemContext, runeContext, spellContext } from '../src/entities.ts';
import { computeBuild } from '../src/build.ts';

const data = loadGameData('pbe');
const cards = loadEffectCards();
const dir = join(ROOT, 'verification', 'cases');

function near(actual: number, expected: number, tol: number, msg: string) {
  assert.ok(Math.abs(actual - expected) <= tol + 1e-9, `${msg}: got ${actual}, expected ${expected} ±${tol}`);
}

for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
  const whole = JSON.parse(readFileSync(join(dir, file), 'utf-8'));
  // A case may hold several builds of one test: each entry of "variants" overrides the shared fields.
  const runs = whole.variants ? whole.variants.map((v: any) => ({ ...whole, ...v })) : [whole];

  for (const c of runs) test(`${file}${c.name ? ' ' + c.name : ''}`, async (t) => {
    const champ: any = c.champion ? loadChampion(c.champion) : null;
    // Champion state at the time of the screenshot: build (items, runes and shards, effect state) + any other bonuses.
    let sheet = champ
      ? computeBuild(data, cards, { champion: champ, level: c.level, items: c.itemsOwned, runes: c.shards, ranks: c.ranks, state: c.state }).sheet
      : null;
    if (sheet && c.bonusStats) sheet = addBonus(sheet, c.bonusStats);

    for (const s of c.championStats ?? []) {
      await t.test(`${c.champion} lvl ${c.level} ${s.stat}${s.formula ? ' ' + s.formula : ''}`, () =>
        near(s.formula === 'bonus' ? (sheet!.bonus[s.stat] ?? 0) : total(sheet!, s.stat), s.expected, s.tolerance, s.stat));
    }
    for (const e of c.attackTiming ?? []) {
      await t.test(`${c.champion} windup at AS ${total(sheet!, 'attackSpeed').toFixed(3)}`, () => {
        const tm = attackTiming(champ, total(sheet!, 'attackSpeed'));
        near(tm.windupTime, e.windup, e.tolerance, `${c.champion} windup (${e.shown ?? ''})`);
      });
    }
    for (const e of c.spells ?? []) {
      const ab = champ.spells[e.slot];
      const sp = e.spell ? ab.spells[e.spell] : ab.spells[ab.root];
      const what = e.calc ?? e.field;
      await t.test(`${c.champion} ${e.slot} R${e.rank} ${what}`, () => {
        let v: number;
        if (e.calc) {
          const r = evaluateAll(spellContext(data, sp, e.rank, sheet!))[e.calc];
          assert.ok(r, `missing formula ${e.calc} in ${e.slot}`);
          v = r.value;
        } else if (e.field === 'cooldown') {
          v = (sp.cooldown[e.rank] * 100) / (100 + total(sheet!, 'abilityHaste')); // AH -> CD
        } else {
          v = sp[e.field][e.rank];
        }
        near(v, e.expected, e.tolerance, `${c.champion} ${e.slot} ${what} (${e.shown ?? ''})`);
      });
    }
    for (const e of c.items ?? []) {
      const it = data.items[e.id];
      await t.test(`${it.name} ${e.calc}`, () => {
        const r = evaluateAll(itemContext(data, it, sheet!))[e.calc];
        assert.ok(r, `missing formula ${e.calc} in item ${e.id}`);
        near(r.value, e.expected, e.tolerance, `${it.name} ${e.calc} (${e.shown ?? ''})`);
      });
    }
    for (const e of c.levelCurves ?? []) {
      const it = data.items[e.id];
      await t.test(`${it.name} ${e.calc} lvl ${e.level}${e.ranged ? ' ranged' : ''}`, () => {
        const r = evaluateAll(itemContext(data, it, neutralSheet(e.level, e.ranged)))[e.calc];
        near(r.value, e.expected, e.tolerance, `${it.name} ${e.calc}`);
      });
    }
    for (const e of c.runes ?? []) {
      const pk = data.runes.perks[String(e.id)];
      await t.test(`${pk.name} ${e.calc}${e.ranged ? ' ranged' : ''}`, () => {
        const sh = neutralSheet(e.level ?? 1, !!e.ranged);
        Object.assign(sh.base, e.baseStats ?? {});
        const r = evaluateAll(runeContext(data, pk, sh))[e.calc];
        near(r.value, e.expected, e.tolerance, `${pk.name} ${e.calc}`);
      });
    }
  });
}
