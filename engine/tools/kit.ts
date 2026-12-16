// Read-only kit inspection. Usage from engine: npm run kit -- Ezreal [Q]
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { dataDir, loadBurstPresets, loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { evaluateAll, spellContext, statNameFn } from '../src/entities.ts';
import { formulaText } from '../src/describe.ts';
import { championSheet } from '../src/stats.ts';

const [query, filter] = process.argv.slice(2);
const aliases = readdirSync(join(dataDir(), 'champions')).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5));
const alias = aliases.find(a => a.toLowerCase() === query?.toLowerCase());
const slot = filter?.toUpperCase();
if (!alias || (slot && !/^[PQWER]$/.test(slot))) {
  console.error('Usage: npm run kit -- <PBE alias> [P|Q|W|E|R]');
  console.error('Registered:', Object.keys(KITS).join(', '));
  if (query && !alias) console.error('Unknown alias:', query);
  process.exitCode = 1;
} else {
  const data = loadGameData(), ch = loadChampion(alias), kit = KITS[alias];
  const card = loadEffectCards().get('champion:' + alias);
  const sheet = championSheet(ch, 18);
  const resource = ch.stats.resource.type;
  console.log(alias, '·', data.meta.version, '·', kit ? 'registered' : 'AA only');
  console.log('Card:', card?.file ?? 'none', '· Burst:', loadBurstPresets(alias).map(p => p.name).join(', ') || 'none');
  console.log('Resource:', resource === 0 ? 'mana' : resource === 1 ? 'energy' : resource === null ? 'none in data' : `type ${resource} — review before using mana logic`);
  console.log('Raw PBE fields. Rank arrays omit index 0 and may contain padding. Check actual ranks, range and timing.');
  for (const k of slot ?? 'PQWER') {
    const entry = ch.spells[k];
    console.log(`\n${k} · root ${entry?.root ?? 'missing'}`);
    if (!entry?.spells[entry.root]) console.log('  Missing root. Inspect subspells and forms.');
    for (const [id, sp] of Object.entries<any>(entry?.spells ?? {})) {
      const fields = ['cost', 'cooldown', 'castRange'].filter(key => sp[key]?.length)
        .map(key => key + '=' + sp[key].slice(1).join('/'));
      for (const key of ['mCastTime', 'spellCastTime']) if (sp[key] != null) fields.push(key + '=' + sp[key]);
      if (sp.missile?.speed) fields.push('speed=' + sp.missile.speed);
      if (sp.missile?.travelTime) fields.push('travel=' + sp.missile.travelTime);
      console.log(' ', id, fields.join(' '));
      if (sp.mSpellTags?.length) console.log('    tags', sp.mSpellTags.join(', '));
      const entries = Object.entries(sp.dataValues ?? {});
      if (slot) {
        for (const [key, value] of entries) {
          const ranks = Array.isArray(value) ? value.slice(1) : [value];
          console.log('   ', key, '=', new Set(ranks).size === 1 ? ranks[0] : ranks.join('/'));
        }
      } else if (entries.length) console.log('    data', entries.map(([key]) => key).join(', '));
      const values = evaluateAll(spellContext(data, sp, 1, sheet));
      for (const [name, calc] of Object.entries<any>(sp.calculations ?? {})) {
        const result = values[name];
        const issues = [...result.missing, ...result.unsupported];
        console.log('   ', name, '=', formulaText(calc, statNameFn(data.meta), sp.calculations),
          issues.length ? '⚠ rank 1: ' + issues.join(', ') : '');
      }
    }
    for (const [id, hit] of Object.entries(kit?.hits ?? {})) {
      if (id.split(':')[0] === k) console.log('  kit', id, JSON.stringify(hit));
    }
  }
  for (const note of kit?.notModeled ?? []) console.log('Limit:', note);
}
