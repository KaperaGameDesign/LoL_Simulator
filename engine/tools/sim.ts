// Runs combat scenarios (scenarios/*.json) and writes reports to reports/sim/<name>.md and .json.
//
// Usage:  npm run sim                      -> all scenarios
//         npm run sim -- xerath_full_combo  -> one scenario (file name without .json)

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, loadBurstPresets, loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { runScenario, type Scenario } from '../src/combat/scenario.ts';
import { scenarioMarkdown } from '../src/combat/report.ts';

const dir = join(ROOT, 'scenarios');
const out = join(ROOT, 'reports', 'sim');
mkdirSync(out, { recursive: true });

const data = loadGameData('pbe');
const deps = { data, cards: loadEffectCards(), kits: KITS, loadChampion: (a: string) => loadChampion(a), loadBurst: loadBurstPresets };
const wanted = process.argv.slice(2);

for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
  const id = file.replace(/\.json$/, '');
  if (wanted.length && !wanted.includes(id)) continue;
  const sc: Scenario = JSON.parse(readFileSync(join(dir, file), 'utf-8'));
  const r = runScenario(sc, deps);
  const names = {
    items: (sc.items ?? []).filter(Boolean).map((i) => data.items[String(i)]?.name ?? String(i)),
    runes: (sc.runes ?? []).map((i) => data.runes.perks[String(i)]?.name ?? String(i)),
  };
  writeFileSync(join(out, `${id}.md`), scenarioMarkdown(sc, r, names), 'utf-8');
  writeFileSync(join(out, `${id}.json`), JSON.stringify({ scenario: sc, result: r }, null, 1), 'utf-8');
  console.log(`${id}: ${r.totalDamage.toFixed(1)} damage in ${r.duration.toFixed(3)} s${r.warnings.length ? ` (${r.warnings.length} warnings)` : ''} -> reports/sim/${id}.md`);
}
