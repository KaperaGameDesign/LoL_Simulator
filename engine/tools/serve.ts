// Local app server (no dependencies). The browser gets the same engine code as the tests:
// .ts files from engine/src are converted to JS on the fly (Node: module.stripTypeScriptTypes).
//
// Usage:  npm run app   ->  http://localhost:4173

import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { ROOT, loadEffectCards } from '../src/load-node.ts';

const PORT = Number(process.env.PORT ?? 4173);
const ENGINE = join(ROOT, 'engine');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
};

/** URL path -> file on disk; only the listed folders, never escaping them. */
const ROUTES: [string, string][] = [
  ['/src/', join(ENGINE, 'src')],
  ['/data/', join(ROOT, 'data', 'normalized', 'pbe')],
  ['/images/', join(ROOT, 'images')],
  ['/presets/', join(ROOT, 'presets')],
  ['/', join(ENGINE, 'web')],
];

function resolve(urlPath: string): string | null {
  for (const [prefix, dir] of ROUTES) {
    if (!urlPath.startsWith(prefix)) continue;
    const rel = urlPath.slice(prefix.length) || 'index.html';
    const file = normalize(join(dir, decodeURIComponent(rel)));
    if (!file.startsWith(dir + sep) && file !== dir) return null;
    return existsSync(file) && statSync(file).isFile() ? file : null;
  }
  return null;
}

createServer((req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname;
  try {
    if (path === '/effects.json') {
      // cards are read on every request: change a card = refresh the page
      return send(res, 200, TYPES['.json'], JSON.stringify([...loadEffectCards().values()]));
    }
    const file = resolve(path);
    if (!file) return send(res, 404, 'text/plain; charset=utf-8', `Not found: ${path}`);
    if (file.endsWith('.ts')) return send(res, 200, TYPES['.js'], stripTypeScriptTypes(readFileSync(file, 'utf-8')));
    send(res, 200, TYPES[extname(file)] ?? 'application/octet-stream', readFileSync(file));
  } catch (e) {
    send(res, 500, 'text/plain; charset=utf-8', String((e as Error).stack ?? e));
  }
}).listen(PORT, () => console.log(`LoL tool: http://localhost:${PORT}`));

function send(res: any, code: number, type: string, body: string | Buffer) {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}
