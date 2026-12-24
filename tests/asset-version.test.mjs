// Versión en las direcciones de JS y CSS.
//
// El service worker sirve el HTML de la red y el JS/CSS de su caché. Tras un
// despliegue, quien ya tenía la web recibe HTML nuevo y, si la dirección del
// JS no cambia, JS viejo. Con `?v=N` la caché antigua no puede responder.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import vm from 'node:vm';

const sw = readFileSync('sw.js', 'utf8');
const ctx = { self: { addEventListener() {} }, URL, Request };
vm.createContext(ctx);
const { version, precache } = vm.runInContext(
  `${sw}\n;({ version: CACHE_VERSION, precache: PRECACHE_URLS })`, ctx);
const N = version.replace('sincro-v', '');

const refs = readdirSync('.').filter((f) => f.endsWith('.html')).flatMap((html) =>
  [...readFileSync(html, 'utf8').matchAll(/<(?:script|link)\b[^>]*?(?:src|href)="\/?(stepmania-web\/[^"]+)"/g)]
    .map((m) => ({ html, url: m[1] })));

describe('versión en las direcciones de JS y CSS', () => {
  it('encuentra las referencias de las páginas', () => {
    expect(N).toMatch(/^\d+$/);
    expect(refs.length).toBeGreaterThan(40);
  });

  it('cada página pide sus archivos con la versión de CACHE_VERSION', () => {
    const mal = refs.filter((r) => !r.url.endsWith(`?v=${N}`)).map((r) => `${r.html}: ${r.url}`);
    expect(mal).toEqual([]);
  });

  it('todo lo que piden las páginas está en el precache, con la misma dirección', () => {
    const faltan = refs.filter((r) => !precache.includes(`/${r.url}`)).map((r) => `${r.html}: ${r.url}`);
    expect(faltan).toEqual([]);
  });

  it('cada archivo del precache existe y no hay direcciones repetidas', () => {
    const rutas = precache.map((u) => (u === '/' ? 'index.html' : u.slice(1).split('?')[0]));
    expect(rutas.filter((r) => !existsSync(r))).toEqual([]);
    expect(new Set(precache).size).toBe(precache.length);
  });
});
