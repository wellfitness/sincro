import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import pkg from '../stepmania-web/js/luchar-db.js';
const { NIVELES, chartKeyDeNivel, normalizarCancion, normalizarPartida, nivelesConCoreografia } = pkg;

describe('chartKeyDeNivel', () => {
  it('usa el nivel cuando es uno de los tres', () => {
    expect(NIVELES).toEqual(['suave', 'normal', 'intenso']);
    expect(chartKeyDeNivel('suave')).toBe('luchar-suave');
    expect(chartKeyDeNivel('normal')).toBe('luchar-normal');
    expect(chartKeyDeNivel('intenso')).toBe('luchar-intenso');
  });
  it('acepta la clave completa y cae a normal con cualquier otra cosa', () => {
    expect(chartKeyDeNivel('luchar-intenso')).toBe('luchar-intenso');
    expect(chartKeyDeNivel('experto')).toBe('luchar-normal');
    expect(chartKeyDeNivel(null)).toBe('luchar-normal');
    expect(chartKeyDeNivel({})).toBe('luchar-normal');
    expect(chartKeyDeNivel(7)).toBe('luchar-normal');
  });
});

describe('normalizarCancion', () => {
  it('rellena lo que falta', () => {
    const c = normalizarCancion({});
    expect(c.title).toBe('Sin título');
    expect(c.artist).toBe('');
    expect(c.bpm).toBeNull();
    expect(c.offsetSec).toBeNull();
    expect(c.duration).toBeNull();
    expect(c.audioName).toBe('');
    expect(c.audioFlags).toBeNull();
    expect(c.coreos).toEqual({});
    expect(typeof c.addedAt).toBe('number');
  });
  it('limpia textos y descarta números fuera de rango', () => {
    const c = normalizarCancion({ title: '  Hola\u0000 mundo  ', artist: 'A'.repeat(200), bpm: 1000, offsetSec: 0.2, duration: 180, audioName: 'cancion.mp3' });
    expect(c.title).toBe('Hola mundo');
    expect(c.artist.length).toBe(120);
    expect(c.bpm).toBeNull();
    expect(c.offsetSec).toBe(0.2);
    expect(c.duration).toBe(180);
    expect(c.audioName).toBe('cancion.mp3');
  });
  it('no deja pasar objetos ni arrays como texto', () => {
    const c = normalizarCancion({ title: { a: 1 }, artist: ['x'], audioName: [] });
    expect(c.title).toBe('Sin título');
    expect(c.artist).toBe('');
    expect(c.audioName).toBe('');
  });
  it('sanea el aviso de salto de volumen', () => {
    expect(normalizarCancion({ audioFlags: { hasLevelJump: true, tSec: 12.5, deltaDb: -11 } }).audioFlags)
      .toEqual({ hasLevelJump: true, tSec: 12.5, deltaDb: -11 });
    expect(normalizarCancion({ audioFlags: { hasLevelJump: true, tSec: 'x', deltaDb: {} } }).audioFlags).toBeNull();
    expect(normalizarCancion({ audioFlags: { hasLevelJump: false, tSec: 1, deltaDb: 2 } }).audioFlags).toBeNull();
    expect(normalizarCancion({ audioFlags: 'si' }).audioFlags).toBeNull();
  });
  it('guarda la cantidad de golpes y cae a normal si no la conoce', () => {
    expect(normalizarCancion({ densidad: 'intenso' }).densidad).toBe('intenso');
    for (const densidad of [undefined, 'otra', 3, {}]) expect(normalizarCancion({ densidad }).densidad).toBe('normal');
  });
  it('conserva el audio y las coreografías sin tocarlos', () => {
    const audioBlob = { arrayBuffer: () => Promise.resolve(new ArrayBuffer(1)) };
    const coreos = { normal: { notas: [], barras: [], minas: [] } };
    const c = normalizarCancion({ title: 'X', audioBlob, coreos });
    expect(c.audioBlob).toBe(audioBlob);
    expect(c.coreos).toBe(coreos);
  });
  it('no se rompe con datos que no son una canción', () => {
    for (const malo of [null, 'x', 7, []]) {
      expect(normalizarCancion(malo).title).toBe('Sin título');
    }
  });
});

describe('nivelesConCoreografia', () => {
  it('devuelve solo los niveles que tienen coreografía', () => {
    expect(nivelesConCoreografia({ suave: { notas: [] }, intenso: { notas: [] } })).toEqual(['suave', 'intenso']);
    expect(nivelesConCoreografia({ normal: { notas: [] } })).toEqual(['normal']);
    expect(nivelesConCoreografia({})).toEqual([]);
    expect(nivelesConCoreografia(null)).toEqual([]);
  });
});

describe('normalizarPartida', () => {
  const datos = {
    songId: 999, chartKey: 'luchar-intenso', chartId: 'inventado',
    playerName: '  Elena  ', playerLower: 'lo que sea',
    grade: 'S', score: 2290.4, accuracy: 91.5, maxCombo: 12.6,
    judgments: { Perfecto: 10, Bien: 2 }, mods: { patadas: true },
    playedAt: 1700000000000, gameType: 'sm', truco: 'no debe pasar'
  };
  it('reconstruye con lista blanca y fija el juego', () => {
    const r = normalizarPartida(datos, 3);
    expect(r).toEqual({
      songId: 3, chartKey: 'luchar-intenso', chartId: '3:luchar-intenso',
      playerName: 'Elena', playerLower: 'elena',
      grade: 'S', score: 2290, accuracy: 91.5, maxCombo: 13,
      judgments: { Perfecto: 10, Bien: 2 }, mods: { patadas: true },
      playedAt: 1700000000000, gameType: 'luchar'
    });
  });
  it('no arrastra claves ajenas ni el songId del fichero', () => {
    const r = normalizarPartida(datos, 3);
    expect(r.truco).toBeUndefined();
    expect(r.songId).toBe(3);
  });
  it('pone valores por defecto cuando los datos no valen', () => {
    const r = normalizarPartida({ chartKey: 'experto', playerName: null, score: 'muchos', grade: '<b>', judgments: 'x', mods: [1, 2] }, 5);
    expect(r.chartKey).toBe('luchar-normal');
    expect(r.chartId).toBe('5:luchar-normal');
    expect(r.playerName).toBe('Anónimo');
    expect(r.playerLower).toBe('anónimo');
    expect(r.score).toBe(0);
    expect(r.accuracy).toBe(0);
    expect(r.maxCombo).toBe(0);
    expect(r.grade).toBe('b');
    expect(r.judgments).toEqual({});
    expect(r.mods).toEqual({});
    expect(typeof r.playedAt).toBe('number');
  });
  it('acota judgments y mods a valores primitivos y cortos', () => {
    const r = normalizarPartida({ judgments: { a: 1, b: 'x'.repeat(80), c: { dentro: 1 }, d: [1], e: true }, mods: {} }, 1);
    expect(r.judgments.a).toBe(1);
    expect(r.judgments.b.length).toBe(24);
    expect(r.judgments.c).toBeUndefined();
    expect(r.judgments.d).toBeUndefined();
    expect(r.judgments.e).toBe(true);
  });
});

describe('actualizarCancion', () => {
  // Un almacén en memoria con lo justo que usa actualizarCancion: leer y escribir en la misma transacción.
  const filas = new Map();
  const almacen = (tx) => ({
    get: (id) => { const p = {}; queueMicrotask(() => { p.result = filas.get(id); p.onsuccess(); queueMicrotask(() => tx.oncomplete()); }); return p; },
    put: (f) => { filas.set(f.id, f); },
  });
  const db = { transaction: () => { const tx = {}; tx.objectStore = () => almacen(tx); return tx; } };
  beforeEach(() => {
    filas.clear(); filas.set(7, { ...normalizarCancion({ title: 'Una', bpm: 120, offsetSec: 0, coreos: { normal: 'vieja' } }), id: 7 });
    globalThis.indexedDB = { open: () => { const p = { result: db }; queueMicrotask(() => p.onsuccess()); return p; } };
  });
  afterEach(() => { delete globalThis.indexedDB; });
  it('cambia lo que hay guardado en ese momento y conserva lo demás', async () => {
    expect(await pkg.actualizarCancion(7, (c) => ({ ...c, coreos: { normal: 'nueva' } }))).toBe(true);
    expect(filas.get(7)).toMatchObject({ id: 7, title: 'Una', bpm: 120, coreos: { normal: 'nueva' } });
  });
  it('no resucita una canción borrada ni escribe si no hay nada que cambiar', async () => {
    expect(await pkg.actualizarCancion(7, () => null)).toBe(false);
    expect(filas.get(7).coreos).toEqual({ normal: 'vieja' });
    filas.clear();
    expect(await pkg.actualizarCancion(7, (c) => ({ ...c, coreos: {} }))).toBe(false);
    expect(filas.size).toBe(0);
  });
});
