// Loads normalized data from disk (Node). The browser will have an equivalent based on fetch().

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GameData } from './entities.ts';
import type { ChampionData } from './stats.ts';
import type { Card } from './effects.ts';
import type { BurstPreset } from './combat/modes.ts';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export function dataDir(label = 'pbe') {
  return join(ROOT, 'data', 'normalized', label);
}

function readJson(path: string) {
  return JSON.parse(readFileSync(path, 'utf-8'));
}

export function loadGameData(label = 'pbe'): GameData {
  const d = dataDir(label);
  return {
    meta: readJson(join(d, 'meta.json')),
    items: readJson(join(d, 'items.json')),
    runes: readJson(join(d, 'runes.json')),
    strings: readJson(join(d, 'strings.json')),
    summoners: readJson(join(d, 'summoners.json')),
  };
}

export function loadChampion(alias: string, label = 'pbe'): ChampionData & Record<string, any> {
  return readJson(join(dataDir(label), 'champions', `${alias}.json`));
}

/** Burst combos of a champion (presets/burst/<alias>.json); none = []. */
export function loadBurstPresets(alias: string): BurstPreset[] {
  const f = join(ROOT, 'presets', 'burst', `${alias}.json`);
  return existsSync(f) ? readJson(f) : [];
}

/** All effect cards from effects/ (subfolders items, runes, champions, misc), key = source. */
export function loadEffectCards(): Map<string, Card> {
  const out = new Map<string, Card>();
  const dir = join(ROOT, 'effects');
  for (const f of readdirSync(dir, { recursive: true }) as string[]) {
    if (!f.endsWith('.json')) continue;
    const card: Card = { ...readJson(join(dir, f)), file: `effects/${f.replaceAll('\\', '/')}` };
    if (out.has(card.source)) throw new Error(`Two cards for ${card.source}: ${out.get(card.source)!.file} and ${card.file}`);
    out.set(card.source, card);
  }
  return out;
}
