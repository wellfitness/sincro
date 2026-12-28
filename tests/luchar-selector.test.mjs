import { describe, it, expect } from 'vitest';
import pkg from '../stepmania-web/js/luchar-selector.js';
const { ORDENES, ORDEN_POR_DEFECTO, filtrarCanciones, ordenarCanciones, cancionesVisibles, elegirAlAzar, mejoresMarcas, lideres } = pkg;

const c = (id, title, artist, extra = {}) => ({ id, title, artist, bpm: 120, duration: 150, addedAt: id * 1000, coreos: { normal: {} }, ...extra });
const lista = [
  c(1, 'Café con leche', 'Ana Ruiz', { bpm: 90, duration: 100, coreos: { suave: {}, normal: {} } }),
  c(2, 'Árbol', 'Bruno', { bpm: 140, duration: 200, coreos: { intenso: {} } }),
  c(3, 'Zumo', 'Ana Ruiz', { bpm: 120, duration: 150, coreos: {} }),
];

describe('filtrarCanciones', () => {
  it('busca por título y por artista sin tildes, y exige las dos cosas', () => {
    expect(filtrarCanciones(lista, { titulo: 'cafe' }).map((x) => x.id)).toEqual([1]);
    expect(filtrarCanciones(lista, { artista: 'ana' }).map((x) => x.id)).toEqual([1, 3]);
    expect(filtrarCanciones(lista, { titulo: 'a', artista: 'bruno' }).map((x) => x.id)).toEqual([2]);
    expect(filtrarCanciones(lista, {}).map((x) => x.id)).toEqual([1, 2, 3]);
    expect(filtrarCanciones(lista, { titulo: '   ' }).length).toBe(3);
  });
  it('filtra por nivel con coreografía guardada', () => {
    expect(filtrarCanciones(lista, { nivel: 'suave' }).map((x) => x.id)).toEqual([1]);
    expect(filtrarCanciones(lista, { nivel: 'intenso' }).map((x) => x.id)).toEqual([2]);
    expect(filtrarCanciones(lista, { nivel: 'normal' }).map((x) => x.id)).toEqual([1]);
    expect(filtrarCanciones(lista, { nivel: '' }).length).toBe(3);
  });
  it('no rompe con una lista vacía o sin coreografías', () => {
    expect(filtrarCanciones([], { titulo: 'x' })).toEqual([]);
    expect(filtrarCanciones([{ id: 9, title: 'Suelta', artist: '' }], { nivel: 'suave' })).toEqual([]);
  });
});

describe('ordenarCanciones', () => {
  it('ordena por título y por artista con tildes', () => {
    expect(ordenarCanciones(lista, 'titulo-asc').map((x) => x.title)).toEqual(['Árbol', 'Café con leche', 'Zumo']);
    expect(ordenarCanciones(lista, 'titulo-desc').map((x) => x.title)).toEqual(['Zumo', 'Café con leche', 'Árbol']);
    expect(ordenarCanciones(lista, 'artista-asc').map((x) => x.id)).toEqual([1, 3, 2]);
    expect(ordenarCanciones(lista, 'artista-desc').map((x) => x.id)).toEqual([2, 1, 3]);
  });
  it('ordena por fecha, tempo y duración', () => {
    expect(ordenarCanciones(lista, 'recientes').map((x) => x.id)).toEqual([3, 2, 1]);
    expect(ordenarCanciones(lista, 'antiguas').map((x) => x.id)).toEqual([1, 2, 3]);
    expect(ordenarCanciones(lista, 'bpm-asc').map((x) => x.id)).toEqual([1, 3, 2]);
    expect(ordenarCanciones(lista, 'bpm-desc').map((x) => x.id)).toEqual([2, 3, 1]);
    expect(ordenarCanciones(lista, 'duracion-asc').map((x) => x.id)).toEqual([1, 3, 2]);
    expect(ordenarCanciones(lista, 'duracion-desc').map((x) => x.id)).toEqual([2, 3, 1]);
  });
  it('con un orden desconocido usa el de por defecto y no toca la lista original', () => {
    const original = lista.map((x) => x.id);
    expect(ordenarCanciones(lista, 'inventado').map((x) => x.title)).toEqual(['Árbol', 'Café con leche', 'Zumo']);
    expect(lista.map((x) => x.id)).toEqual(original);
  });
  it('las canciones sin tempo o sin duración van al final', () => {
    const raros = [c(4, 'Sin tempo', 'X', { bpm: null }), c(5, 'Normal', 'Y'), c(6, 'Sin duración', 'Z', { duration: null })];
    expect(ordenarCanciones(raros, 'bpm-asc').map((x) => x.id)).toEqual([5, 4, 6]);
    expect(ordenarCanciones(raros, 'duracion-asc').map((x) => x.id)).toEqual([5, 4, 6]);
  });
});

describe('cancionesVisibles', () => {
  it('filtra y después ordena', () => {
    expect(cancionesVisibles(lista, { artista: 'ana' }, 'titulo-desc').map((x) => x.title)).toEqual(['Zumo', 'Café con leche']);
  });
});

describe('elegirAlAzar', () => {
  it('elige una de las canciones', () => {
    expect(elegirAlAzar(lista, () => 0).id).toBe(1);
    expect(elegirAlAzar(lista, () => 0.5).id).toBe(2);
    expect(elegirAlAzar(lista, () => 0.99).id).toBe(3);
  });
  it('sin canciones devuelve null', () => {
    expect(elegirAlAzar([], () => 0)).toBeNull();
    expect(elegirAlAzar(null)).toBeNull();
  });
});

describe('mejoresMarcas', () => {
  const run = (songId, nivel, playerName, score, playedAt = 1) => ({ songId, chartKey: `luchar-${nivel}`, playerName, score, grade: 'A', playedAt });
  it('se queda con la mejor de cada canción y nivel, sin mezclar niveles', () => {
    const m = mejoresMarcas([run(1, 'normal', 'Ana', 100), run(1, 'normal', 'Leo', 300), run(1, 'suave', 'Ana', 900), run(2, 'normal', 'Ana', 50)]);
    expect(m.get('1:normal').playerName).toBe('Leo');
    expect(m.get('1:suave').score).toBe(900);
    expect(m.get('2:normal').score).toBe(50);
    expect(m.has('2:suave')).toBe(false);
  });
  it('en un empate manda quien lo consiguió antes', () => {
    expect(mejoresMarcas([run(1, 'normal', 'Leo', 100, 20), run(1, 'normal', 'Ana', 100, 10)]).get('1:normal').playerName).toBe('Ana');
  });
  it('sin partidas no hay marcas', () => { expect(mejoresMarcas(undefined).size).toBe(0); });
});

describe('lideres', () => {
  const run = (songId, nivel, playerName, score, playedAt = 1) => ({ songId, chartKey: `luchar-${nivel}`, playerName, score, playedAt });
  it('da la mejor partida de cada canción en cualquier nivel, y en un empate la más antigua', () => {
    const m = lideres([run(1, 'normal', 'Ana', 100), run(1, 'suave', 'Leo', 300), run(2, 'normal', 'Leo', 50, 20), run(2, 'intenso', 'Ana', 50, 10)]);
    expect([m.get(1).playerName, m.get(1).chartKey, m.get(2).playerName]).toEqual(['Leo', 'luchar-suave', 'Ana']);
    expect(lideres(undefined).size).toBe(0);
  });
});

describe('ORDENES', () => {
  it('ofrece los valores del desplegable, con el de por defecto entre ellos', () => {
    const valores = ORDENES.map((o) => o.valor);
    expect(valores).toContain(ORDEN_POR_DEFECTO);
    expect(new Set(valores).size).toBe(valores.length);
    expect(ORDENES.every((o) => o.valor && o.etiqueta)).toBe(true);
    for (const v of ['titulo-asc', 'titulo-desc', 'artista-asc', 'artista-desc', 'recientes', 'antiguas', 'bpm-asc', 'bpm-desc', 'duracion-asc', 'duracion-desc']) {
      expect(valores).toContain(v);
    }
  });
});
