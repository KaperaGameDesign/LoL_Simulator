// Find shared mechanics before implementing a batch. Root spell tags are hints, not hit declarations.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { KITS } from '../src/combat/kits/index.ts';
import { dataDir, loadChampion } from '../src/load-node.ts';

const aliases = readdirSync(join(dataDir(), 'champions')).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5));
const pending = aliases.filter(a => !Object.hasOwn(KITS, a));
const args = process.argv.slice(2);
const filter = args[0] === '--tag' ? args[1] : undefined;
if (args[0] === '--tag' && args.length !== 2) throw new Error('Usage: npm run kit:batch -- --tag Trait_AttackReset');
const selected = !args.length || filter ? pending : [...new Set(args.map(name => {
  const alias = aliases.find(a => a.toLowerCase() === name.toLowerCase());
  if (!alias) throw new Error('Unknown PBE alias: ' + name);
  return alias;
}))];

const groups = new Map<string, { champions: Set<string>; slots: string[] }>();
const resources = new Map<string, number>();
for (const alias of selected) {
  const ch = loadChampion(alias);
  const type = ch.stats.resource.type;
  const resource = type === 0 ? 'mana' : type == null ? 'unspecified' : 'type ' + type;
  resources.set(resource, (resources.get(resource) ?? 0) + 1);
  const details: string[] = [];
  for (const slot of 'PQWER') {
    const entry = ch.spells[slot];
    const root = entry?.spells[entry.root];
    const tags: string[] = root?.mSpellTags ?? [];
    for (const tag of new Set(tags)) {
      if (!groups.has(tag)) groups.set(tag, { champions: new Set(), slots: [] });
      const group = groups.get(tag)!;
      group.champions.add(alias);
      group.slots.push(alias + '.' + slot);
    }
    if (!args.length || (filter && !tags.includes(filter))) continue;
    const missiles = Object.entries<any>(entry?.spells ?? {}).filter(([, s]) => s.missile?.speed > 0)
      .map(([id, s]) => id + '@' + s.missile.speed);
    details.push([
      slot, root ? entry.root : 'MISSING ROOT', 'cast=' + (root?.mCastTime ?? root?.spellCastTime ?? '?'),
      'range[1]=' + (root?.castRange?.[1] ?? '?'), 'calc=' + (Object.keys(root?.calculations ?? {}).join(',') || '-'),
      ...missiles, tags.map(t => t.replace(/^Trait_/, '')).join(' '),
    ].join(' '));
  }
  if (details.length) console.log(alias, '·', resource, '\n  ' + details.join('\n  '));
}
if (filter && !groups.has(filter)) throw new Error('No pending root spells with tag ' + filter);
console.log(`${pending.length} of ${aliases.length} champions pending. PBE root tags and raw ranges require review.`);
if (!filter) console.log('Selected resources', Object.fromEntries(resources));
for (const [tag, group] of [...groups].sort((a, b) => b[1].slots.length - a[1].slots.length)) {
  if (filter ? tag !== filter : args.length && group.champions.size < 2) continue;
  console.log(tag, group.champions.size, 'champions,', group.slots.length, 'slots', args.length ? group.slots.join(' ') : '');
}
