// Copia de seguridad propia de Luchar: se empaqueta en un ZIP con el índice de
// canciones, su audio, sus coreografías y sus partidas, y se lee con las
// mismas salvaguardas. Lo que se puede comprobar sin navegador (empaquetar y
// leer) se prueba aquí; el guardado en la base de datos vive en la página.
import { describe, it, expect } from 'vitest';
import pkg from '../stepmania-web/js/luchar-backup.js';
import musica from '../stepmania-web/js/luchar-musica.js';
import { makeZip, readZip } from '../stepmania-web/js/zip.js';
const { VERSION_COPIA, empaquetarCopia, leerCopia } = pkg;

const codificar = (valor) => new TextEncoder().encode(JSON.stringify(valor));
const texto = (archivo) => JSON.parse(new TextDecoder().decode(archivo.data));
const audioDe = (bytes) => ({ arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
const cancion = (id, extra = {}) => ({
  id, title: 'Canción ' + id, artist: 'Ana', bpm: 120, offsetSec: 0.1, duration: 150, audioName: 'cancion' + id + '.mp3',
  audioFlags: null, audioBlob: audioDe(new Uint8Array([1, 2, 3, id])), addedAt: 1700000000000 + id,
  coreos: {
    suave: { notas: [{ t: 1, carril: 0 }], barras: [], minas: [] },
    normal: { notas: [{ t: 2, carril: 5 }], barras: [{ t: 3, tipo: 'salto' }], minas: [] },
    intenso: { notas: [], barras: [], minas: [] },
  },
  ...extra,
});
const partida = (songId, extra = {}) => ({
  id: 1, songId, chartKey: 'luchar-normal', chartId: 'x', playerName: 'Ana', playerLower: 'ana', grade: 'A',
  score: 1000, accuracy: 90, maxCombo: 5, judgments: { Perfecto: 1 }, mods: { patadas: true }, playedAt: 1700000000000, gameType: 'luchar', ...extra,
});
const copiar = (canciones, partidas) => empaquetarCopia({ canciones, partidas, ahora: 5 });

describe('empaquetarCopia', () => {
  it('escribe el índice, las canciones, su audio y las partidas', async () => {
    const { archivos, omitidas } = await copiar([cancion(1), cancion(2)], [partida(1), partida(2)]);
    expect(omitidas).toEqual([]);
    expect(archivos.map((a) => a.name)).toEqual(['meta.json', 'canciones.json', 'audio/1.mp3', 'audio/2.mp3', 'partidas.json']);
    expect(texto(archivos[0])).toEqual({ app: 'sincro-luchar', version: VERSION_COPIA, exportedAt: 5, canciones: 2, partidas: 2 });
    const indice = texto(archivos[1]);
    expect(indice.map((c) => c.id)).toEqual([1, 2]);
    expect(indice[0].audio).toBe('audio/1.mp3');
    expect(indice[0].title).toBe('Canción 1');
    expect(indice[0].audioBlob).toBeUndefined();
    expect(archivos[2].data).toEqual(new Uint8Array([1, 2, 3, 1]));
    expect(texto(archivos[4]).map((p) => p.songId)).toEqual([1, 2]);
  });
  it('deja fuera las canciones sin audio, y sus partidas', async () => {
    const { archivos, omitidas } = await copiar([cancion(1, { audioBlob: null }), cancion(2)], [partida(1), partida(2)]);
    expect(archivos.map((a) => a.name)).toEqual(['meta.json', 'canciones.json', 'audio/2.mp3', 'partidas.json']);
    expect(omitidas).toEqual([{ titulo: 'Canción 1', motivo: 'No tiene audio guardado.' }]);
    expect(texto(archivos[1]).map((c) => c.id)).toEqual([2]);
    expect(texto(archivos[3]).map((p) => p.songId)).toEqual([2]);
  });
  it('no se rompe con una biblioteca vacía', async () => {
    const { archivos, omitidas } = await copiar([], []);
    expect(archivos.map((a) => a.name)).toEqual(['meta.json', 'canciones.json', 'partidas.json']);
    expect(texto(archivos[0])).toMatchObject({ canciones: 0, partidas: 0 });
    expect(omitidas).toEqual([]);
  });
});

describe('leerCopia', () => {
  it('devuelve las canciones con su audio y sus partidas', async () => {
    const { archivos } = await copiar([cancion(1), cancion(2)], [partida(1), partida(2, { chartKey: 'luchar-suave' })]);
    const copia = leerCopia(archivos);
    expect(copia.meta.exportedAt).toBe(5);
    expect(copia.canciones.map((c) => c.idOriginal)).toEqual([1, 2]);
    expect(copia.canciones[0].cancion.title).toBe('Canción 1');
    expect(copia.canciones[0].cancion.artist).toBe('Ana');
    expect(copia.canciones[0].cancion.duration).toBe(150);
    expect(copia.canciones[0].cancion.audioBlob).toBeNull();
    expect(copia.canciones[0].cancion.coreos.normal.notas[0].carril).toBe(5);
    // Una coreografía de antes sigue siendo de antes, para que el juego la renueve. Una nueva se queda como está.
    expect(musica.coreosAntiguas(copia.canciones[0].cancion.coreos)).toBe(true);
    const nueva = musica.empaquetarCoreografia({ notas: [{ t: 1, carril: 6 }] }), c = cancion(1, { coreos: { normal: nueva } });
    expect(leerCopia((await copiar([c], [])).archivos).canciones[0].cancion.coreos).toEqual({ normal: nueva });
    expect(copia.canciones[0].audio).toEqual({ nombre: 'audio/1.mp3', bytes: new Uint8Array([1, 2, 3, 1]), tipo: 'audio/mpeg' });
    expect(copia.partidas.map((p) => p.songId)).toEqual([1, 2]);
    expect(copia.partidas[1].datos.chartKey).toBe('luchar-suave');
    expect(copia.omitidas).toEqual([]);
  });
  it('rechaza lo que no es una copia de Luchar', () => {
    expect(() => leerCopia([])).toThrow(/copia de Luchar/);
    expect(() => leerCopia([{ name: 'meta.json', data: codificar({ app: 'otra', version: 1 }) }])).toThrow(/copia de Luchar/);
    expect(() => leerCopia([{ name: 'meta.json', data: new TextEncoder().encode('no es json') }])).toThrow(/copia de Luchar/);
    expect(() => leerCopia([{ name: 'meta.json', data: codificar({ app: 'sincro-luchar', version: VERSION_COPIA + 1 }) }])).toThrow(/más nueva/);
    expect(() => leerCopia([{ name: 'meta.json', data: codificar({ app: 'sincro-luchar', version: VERSION_COPIA }) }])).toThrow(/canciones/);
    expect(() => leerCopia([{ name: 'meta.json', data: codificar({ app: 'sincro-luchar', version: VERSION_COPIA }), name2: 1 }])).toThrow();
  });
  it('deja fuera las canciones cuyo audio no está o está vacío', async () => {
    const { archivos } = await copiar([cancion(1), cancion(2)], [partida(1), partida(2)]);
    const sinAudio = archivos.filter((a) => a.name !== 'audio/1.mp3');
    const copia = leerCopia(sinAudio);
    expect(copia.canciones.map((c) => c.idOriginal)).toEqual([2]);
    expect(copia.partidas.map((p) => p.songId)).toEqual([2]);
    expect(copia.omitidas.length).toBe(1);
    const vacio = archivos.map((a) => (a.name === 'audio/2.mp3' ? { name: a.name, data: new Uint8Array() } : a));
    expect(leerCopia(vacio).canciones.map((c) => c.idOriginal)).toEqual([1]);
  });
  it('omite las canciones que repiten identificador o audio', async () => {
    const { archivos } = await copiar([cancion(1), cancion(2)], [partida(1)]);
    const [uno, dos] = texto(archivos[1]);
    const manipulado = archivos.map((a) => (a.name === 'canciones.json' ? { ...a, data: codificar([uno, { ...dos, id: 1 }, { ...dos, id: 9, audio: uno.audio }, dos]) } : a));
    const copia = leerCopia(manipulado);
    expect(copia.canciones.map((c) => c.idOriginal)).toEqual([1, 2]);
    expect(copia.omitidas).toHaveLength(2);
    expect(copia.partidas).toHaveLength(1);
  });
  it('descarta las coreografías que no son válidas y las partidas huérfanas', async () => {
    const { archivos } = await copiar([cancion(1)], [partida(1), partida(99)]);
    const indice = texto(archivos[1]);
    indice[0].coreos.normal = { notas: [{ t: 1, carril: 9 }], barras: [], minas: [] };
    archivos[1] = { name: 'canciones.json', data: codificar(indice) };
    const copia = leerCopia(archivos);
    expect(Object.keys(copia.canciones[0].cancion.coreos)).toEqual(['suave', 'intenso']);
    expect(copia.partidas.map((p) => p.songId)).toEqual([1]);
  });
  it('pone tope a lo que se puede importar', async () => {
    const { archivos } = await copiar([cancion(1)], []);
    const indice = texto(archivos[1]);
    const muchas = Array.from({ length: 5001 }, (_, i) => ({ ...indice[0], id: i + 1 }));
    expect(() => leerCopia([archivos[0], { name: 'canciones.json', data: codificar(muchas) }, archivos[2]])).toThrow(/demasiadas canciones/);
  });
});

describe('la copia dentro de un ZIP de verdad', () => {
  it('sobrevive a makeZip y readZip', async () => {
    const { archivos } = await copiar([cancion(1, { title: 'Café ñ' })], [partida(1)]);
    const copia = leerCopia(readZip(makeZip(archivos)));
    expect(copia.canciones.map((c) => c.cancion.title)).toEqual(['Café ñ']);
    expect(copia.canciones[0].audio.bytes).toEqual(new Uint8Array([1, 2, 3, 1]));
    expect(copia.partidas.length).toBe(1);
  });
});
