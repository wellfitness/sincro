import { describe, it, expect } from 'vitest';
import { statSync, readFileSync } from 'node:fs';
import pkg from '../stepmania-web/js/luchar-descarga.js';
const { CACHE, ARCHIVOS, TOTAL, descargarDetector } = pkg;

const base = 'https://sincro.test/stepmania-web/js/luchar-lib/';
const trozo = 1000000;
const respuesta = (bytes) => new Response(new ReadableStream({ start(c) { for (let q = bytes; q > 0; q -= trozo) c.enqueue(new Uint8Array(Math.min(q, trozo))); c.close(); } }), { headers: { 'Content-Type': 'application/wasm' } });
const pedirDe = (pedidas) => async (url) => { pedidas.push(url); return respuesta(ARCHIVOS.find(([n]) => url.endsWith(n))[1]); };
const almacenEn = (mapa, put) => ({ open: async () => ({ match: async (u) => mapa.get(u), put: put || (async (u, r) => { mapa.set(u, r); }) }) });

describe('descarga del detector', () => {
  it('los tamaños apuntados son los de los archivos del proyecto', () => {
    for (const [nombre, bytes] of ARCHIVOS) expect(statSync('stepmania-web/js/luchar-lib/' + nombre).size, nombre).toBe(bytes);
  });
  it('el service worker usa la misma caché y no la borra', () => {
    expect(readFileSync('sw.js', 'utf8')).toContain(`'${CACHE}'`);
  });
  it('baja todo, avanza sin retroceder hasta 1 y la segunda vez no pide nada', async () => {
    const mapa = new Map(), pedidas = [], pasos = [];
    const opciones = { base, pedir: pedirDe(pedidas), almacen: almacenEn(mapa), alAvanzar: (v) => pasos.push(v) };
    await descargarDetector(opciones);
    expect(pedidas.length).toBe(4);
    expect(pasos.length).toBeGreaterThan(15);
    expect(pasos.every((v, i) => !i || v >= pasos[i - 1])).toBe(true);
    expect(pasos.at(-1)).toBe(1);
    expect((await mapa.get(base + 'pose_landmarker_lite.task').arrayBuffer()).byteLength).toBe(5777746);
    await descargarDetector(opciones);
    expect(pedidas.length).toBe(4);
  });
  it('sin almacén o sin sitio descarga igual', async () => {
    const pedidas = [];
    await descargarDetector({ base, pedir: pedirDe(pedidas), almacen: undefined });
    await descargarDetector({ base, pedir: pedirDe(pedidas), almacen: almacenEn(new Map(), async () => { throw new Error('lleno'); }) });
    expect(pedidas.length).toBe(8);
  });
  it('falla si el servidor da error o la descarga se para', async () => {
    await expect(descargarDetector({ base, almacen: undefined, pedir: async () => new Response('', { status: 404 }) })).rejects.toThrow('404');
    await expect(descargarDetector({ base, almacen: undefined, espera: 20, pedir: () => new Promise(() => {}) })).rejects.toThrow('parada');
    const colgada = async () => new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array(10)); } }));
    await expect(descargarDetector({ base, almacen: undefined, espera: 20, pedir: colgada })).rejects.toThrow('parada');
  });
  it('un archivo de otro tamaño no se da por bueno ni se guarda', async () => {
    const mapa = new Map();
    await expect(descargarDetector({ base, almacen: almacenEn(mapa), pedir: async () => new Response('<html>Entra en la wifi</html>') })).rejects.toThrow('tamaño');
    expect(mapa.size).toBe(0);
  });
  it('se guarda con el tipo que necesita el navegador, diga lo que diga el servidor', async () => {
    const mapa = new Map();
    await descargarDetector({ base, pedir: pedirDe([]), almacen: almacenEn(mapa) });
    expect(mapa.get(base + 'vision_bundle.js').headers.get('content-type')).toBe('text/javascript');
    expect(mapa.get(base + 'wasm/vision_wasm_internal.wasm').headers.get('content-type')).toBe('application/wasm');
  });
  it('TOTAL es la suma', () => { expect(TOTAL).toBe(20734977); });
});
