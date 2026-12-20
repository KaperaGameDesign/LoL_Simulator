// Static build of the app for GitHub Pages (no dependencies).
// Produces <root>/site with the same files the local server (tools/serve.ts) hands out:
// engine/web, engine/src converted to JS, normalized PBE data, presets, icons and the effect cards.
// Absolute URLs (/src/x.ts, /data/…) become relative ones, so the site works under /<repo>/.
// Every module URL carries ?v=<hash of the build>: after a deploy a browser never pairs a new module with an
// older cached copy of a module it imports (GitHub Pages caches each file for 10 minutes).
//
// Usage (in engine/):  npm run build:site

import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { ROOT, loadEffectCards } from '../src/load-node.ts';

const ENGINE = join(ROOT, 'engine');
const OUT = join(ROOT, 'site');
const NODE_ONLY = new Set(['load-node.ts']);

const files = (dir: string) =>
  (readdirSync(dir, { recursive: true, withFileTypes: true }) as any[])
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath ?? e.path, e.name).slice(dir.length + 1).replaceAll('\\', '/'));

function write(rel: string, body: string | Buffer) {
  const file = join(OUT, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, body);
}

/** /src/x.ts -> ./src/x.js, /data/… -> ./data/… (only right after a quote, so prose is left alone). */
function relativeUrls(text: string): string {
  return text
    .replace(/(['"`])\/(src|data|images|presets)\//g, '$1./$2/')
    .replace(/(['"`])\/effects\.json/g, '$1./effects.json')
    .replace(/(['"`]\.\/src\/[^'"`]+)\.ts(['"`])/g, '$1.js$2');
}

rmSync(OUT, { recursive: true, force: true });

// 1. the page itself
for (const rel of files(join(ENGINE, 'web'))) {
  const src = join(ENGINE, 'web', rel);
  if (/\.(js|html|css)$/.test(rel)) write(rel, relativeUrls(readFileSync(src, 'utf-8')));
  else write(rel, readFileSync(src));
}

// 2. the engine: TypeScript -> JavaScript, imports point at the .js files
let modules = 0;
for (const rel of files(join(ENGINE, 'src'))) {
  if (!rel.endsWith('.ts') || NODE_ONLY.has(rel)) continue;
  const js = stripTypeScriptTypes(readFileSync(join(ENGINE, 'src', rel), 'utf-8'))
    .replace(/(\bfrom\s*['"]\.{1,2}\/[^'"]+)\.ts(['"])/g, '$1.js$2')
    .replace(/(\bimport\s*\(?\s*['"]\.{1,2}\/[^'"]+)\.ts(['"])/g, '$1.js$2');
  write(`src/${rel.slice(0, -3)}.js`, js);
  modules++;
}

// 3. data
cpSync(join(ROOT, 'data', 'normalized', 'pbe'), join(OUT, 'data'), { recursive: true });
cpSync(join(ROOT, 'presets'), join(OUT, 'presets'), { recursive: true });
cpSync(join(ROOT, 'images', 'cdragon', 'pbe'), join(OUT, 'images', 'cdragon', 'pbe'), { recursive: true });
write('effects.json', JSON.stringify([...loadEffectCards().values()]));
write('.nojekyll', '');

// 4. one version for the whole build, on every module, worker and stylesheet URL
const hash = createHash('sha256');
for (const rel of files(OUT).sort()) hash.update(rel).update(readFileSync(join(OUT, rel)));
const version = hash.digest('hex').slice(0, 12);
const MODULE = /((?:\bfrom|\bimport|\bnew URL)\s*\(?\s*['"]\.{1,2}\/[^'"?\n]+\.js)(['"])/g;
for (const rel of files(OUT)) {
  if (rel.endsWith('.js')) write(rel, readFileSync(join(OUT, rel), 'utf-8').replace(MODULE, `$1?v=${version}$2`));
  else if (rel.endsWith('.html')) write(rel, readFileSync(join(OUT, rel), 'utf-8')
    .replace(/(\b(?:src|href)=")([^":?]+\.(?:js|css))(")/g, `$1$2?v=${version}$3`));
}

// 5. nothing may still point at the site root, at a .ts file or at a module without the version
const problems: string[] = [];
for (const rel of files(OUT)) {
  if (!/\.(js|html|css)$/.test(rel)) continue;
  const text = readFileSync(join(OUT, rel), 'utf-8');
  for (const m of text.matchAll(/['"`]\/(src|data|images|presets|effects\.json)\b[^'"`\n]*/g)) problems.push(`${rel}: ${m[0]}`);
  for (const m of text.matchAll(/\b(?:from|import)\s*\(?\s*['"][^'"\n]+\.ts['"]/g)) problems.push(`${rel}: ${m[0]}`);
  for (const m of text.matchAll(/(?:\bfrom|\bimport|\bnew URL)\s*\(?\s*['"]\.{1,2}\/[^'"\n]+\.js['"]/g)) problems.push(`${rel}: ${m[0]}`);
  if (rel.endsWith('.html')) for (const m of text.matchAll(/\b(?:src|href)="[^":?]+\.(?:js|css)"/g)) problems.push(`${rel}: ${m[0]}`);
}
if (problems.length) {
  console.error(problems.join('\n'));
  throw new Error(`${problems.length} unresolved path(s) in the static build`);
}

console.log(`site/: ${files(OUT).length} files, ${modules} engine modules, version ${version}`);
