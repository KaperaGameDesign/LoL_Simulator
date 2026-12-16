// Every assumption marker (❓ A<n>) in the engine code and effect cards must be listed in verification/ASSUMPTIONS.md.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../src/load-node.ts';

function files(dir: string, ext: RegExp): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf-8' }).filter((f) => ext.test(f)).map((f) => join(dir, f));
}

test('assumption IDs in code and cards are listed in ASSUMPTIONS.md', () => {
  const listed = new Set([...readFileSync(join(ROOT, 'verification', 'ASSUMPTIONS.md'), 'utf-8').matchAll(/^\| (A\d+) \|/gm)].map((m) => m[1]));
  const used = new Map<string, string>();
  for (const f of [...files(join(ROOT, 'engine', 'src'), /\.ts$/), ...files(join(ROOT, 'effects'), /\.json$/)]) {
    for (const m of readFileSync(f, 'utf-8').matchAll(/❓ (A\d+)/g)) used.set(m[1], f);
  }
  const missing = [...used].filter(([id]) => !listed.has(id)).map(([id, f]) => `${id} (${f})`);
  assert.deepEqual(missing, [], 'IDs missing from verification/ASSUMPTIONS.md');
});
