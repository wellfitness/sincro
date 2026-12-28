// «Mis canciones» de Luchar (luchar-biblioteca.js) se carga en un contexto con
// un DOM mínimo, el ZIP y los módulos de Luchar de verdad y una base de datos
// en memoria que usa los mismos normalizadores que la real. Así se comprueba
// el recorrido completo —lista, buscador, borrado con confirmación, exportar
// e importar— sin depender del navegador.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const { makeZip, readZip } = require('../stepmania-web/js/zip.js');
const LucharMusica = require('../stepmania-web/js/luchar-musica.js');
const LucharBackup = require('../stepmania-web/js/luchar-backup.js');
const LucharSelector = require('../stepmania-web/js/luchar-selector.js');
const { normalizarCancion, normalizarPartida, nivelesConCoreografia } = require('../stepmania-web/js/luchar-db.js');
const PUNTUACIONES = readFileSync('stepmania-web/js/scores.js', 'utf8');
const NUCLEO = readFileSync('stepmania-web/js/core.js', 'utf8');
const PAGINA = readFileSync('stepmania-web/js/luchar-biblioteca.js', 'utf8');

const cancion = (titulo, artista, extra = {}) => ({
  title: titulo, artist: artista, bpm: 128, offsetSec: 0.2, duration: 150, audioName: 'cancion.mp3', audioFlags: null,
  audioBlob: { arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer },
  coreos: { suave: { notas: [{ t: 1, carril: 0 }], barras: [], minas: [] }, normal: { notas: [{ t: 2, carril: 1 }], barras: [], minas: [] } },
  addedAt: 1700000000000, ...extra,
});
const partida = (extra = {}) => ({
  chartKey: 'luchar-normal', playerName: 'Ana', score: 1000, grade: 'A', accuracy: 90, maxCombo: 5,
  judgments: { Perfecto: 3 }, mods: { patadas: true }, playedAt: 1700000000000, ...extra,
});

/** Base de datos en memoria con los mismos normalizadores que la de verdad. */
function baseDeDatos() {
  const canciones = [], partidas = [];
  let siguiente = 1;
  const api = {
    NIVELES: ['suave', 'normal', 'intenso'], nivelesConCoreografia, normalizarCancion, normalizarPartida,
    canciones: async () => canciones.slice(),
    partidas: async () => partidas.slice(),
    async guardarCancion(datos) { const c = { ...normalizarCancion(datos), id: siguiente++ }; canciones.push(c); return c.id; },
    async guardarPartida(datos, songId) { partidas.push({ ...normalizarPartida(datos, songId), id: partidas.length + 1 }); },
    async borrarCanciones(ids) { for (const id of ids) await api.borrarCancion(id); },
    async borrarCancion(id) {
      const i = canciones.findIndex((c) => c.id === id);
      if (i >= 0) canciones.splice(i, 1);
      for (let k = partidas.length - 1; k >= 0; k--) if (partidas[k].songId === id) partidas.splice(k, 1);
    },
    sembrar(datos) { const c = { ...normalizarCancion(datos), id: siguiente++ }; canciones.push(c); return c.id; },
    sembrarPartida(datos, songId) { partidas.push({ ...normalizarPartida(datos, songId), id: partidas.length + 1 }); },
    datos: { canciones, partidas },
  };
  return api;
}

function crearElemento(etiqueta) {
  const oyentes = {};
  return {
    etiqueta, dataset: {}, hidden: false, disabled: false, value: '', textContent: '', innerHTML: '', type: '', className: '', hijos: [], atributos: {},
    classList: { add() {}, remove() {} },
    addEventListener(tipo, fn) { (oyentes[tipo] ||= []).push(fn); },
    emitir(tipo) { for (const fn of oyentes[tipo] || []) fn({ target: this }); },
    setAttribute(nombre, valor) { this.atributos[nombre] = valor; },
    append(...nodos) { this.hijos.push(...nodos); },
    replaceChildren(...nodos) { this.hijos = nodos; },
    click() { this.clicado = true; },
    remove() { this.quitado = true; },
  };
}

function montar({ sembrar, confirmar = () => true } = {}) {
  const ids = {}, logo = crearElemento('div'), archivados = [], errores = [];
  const documento = {
    getElementById: (id) => (ids[id] ||= crearElemento('div')),
    createElement: crearElemento,
    querySelector: (sel) => (sel === '#topbar .logo' ? logo : null),
    addEventListener() {},
    body: crearElemento('body'),
  };
  // En el HTML los dos avisos de biblioteca vacía o sin resultados nacen ocultos.
  documento.getElementById('sinCanciones').hidden = true;
  documento.getElementById('sinResultados').hidden = true;
  const db = baseDeDatos(), ajustes = {};
  if (sembrar) sembrar(db);
  const entorno = {
    console: { log() {}, warn() {}, error: (...a) => errores.push(a.map((x) => (x && x.stack) || String(x)).join(' ')) },
    // Los arrays de bytes tienen que ser los de este proceso: los módulos de
    // verdad (zip.js, luchar-backup.js) comprueban `instanceof Uint8Array` y un
    // array creado dentro del contexto no lo pasa, así que la canción se
    // omitiría con «Falta su audio». En el navegador solo hay un realm.
    setTimeout, clearTimeout, URL, Blob, TextEncoder, TextDecoder, Uint8Array, confirm: confirmar,
    document: documento,
    location: { protocol: 'http:', hostname: 'localhost', href: '' },
    makeZip: (archivos) => { archivados.push(...archivos); return makeZip(archivos); },
    readZip, LucharMusica, LucharDB: db, LucharBackup, LucharSelector,
    LucharAjustes: { guardarAjuste: (nombre, valor) => { ajustes[nombre] = valor; } },
  };
  entorno.window = entorno;
  vm.createContext(entorno);
  vm.runInContext(PUNTUACIONES, entorno);
  vm.runInContext(NUCLEO, entorno);
  vm.runInContext(PAGINA, entorno);
  return { entorno, ids, db, ajustes, archivados, errores, filas: () => (ids.canciones ? ids.canciones.hijos : []) };
}

async function esperar(condicion, ms = 15000, m) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) {
    if (condicion()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('Se agotó la espera' + (m && m.errores.length ? ': ' + m.errores.join(' | ') : ''));
}
const conUna = async (m) => { await esperar(() => m.filas().length === 1, 15000, m); if (m.errores.length) throw new Error('La página ha fallado: ' + m.errores.join(' | ')); };
// Cada fila lleva la casilla, el título, el detalle, quién lidera y sus botones.
const parte = (fila, clase) => fila.hijos.find((h) => h.className.split(' ').includes(clase));
const casillaDe = (fila) => fila.hijos[0], botonBorrar = (fila) => parte(fila, 'borrar');
const tituloDe = (fila) => parte(fila, 'nombre').hijos[0].textContent;
const detalleDe = (fila) => parte(fila, 'detalle').textContent;
const liderDe = (fila) => { const l = parte(fila, 'lider'); return l.textContent || l.hijos.slice(1).map((h) => h.textContent).join(' '); };
const archivoZip = (zip) => ({ arrayBuffer: async () => zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) });

describe('Mis canciones de Luchar', () => {
  it('pinta cada canción con su artista, tempo, duración, niveles y partidas', async () => {
    const m = montar({ sembrar: (db) => { const id = db.sembrar(cancion('Café con leche', 'Ana Ruiz')); db.sembrar(cancion('Otra', '')); db.sembrarPartida(partida(), id); } });
    await esperar(() => m.filas().length === 2);
    expect(m.filas().map(tituloDe)).toEqual(['Café con leche', 'Otra']);
    expect(detalleDe(m.filas()[0])).toBe('Ana Ruiz · 128 pulsos por minuto · 2:30 · Suave, Normal · 1 partida');
    expect(detalleDe(m.filas()[1])).toBe('Artista desconocido · 128 pulsos por minuto · 2:30 · Suave, Normal · 0 partidas');
    expect(m.ids.sinCanciones.hidden).toBe(true);
    expect(m.ids.sinResultados.hidden).toBe(true);
  });

  it('el buscador filtra sin tildes y avisa cuando no hay resultados', async () => {
    const m = montar({ sembrar: (db) => { db.sembrar(cancion('Café con leche', 'Ana Ruiz')); db.sembrar(cancion('Otra', '')); } });
    await esperar(() => m.filas().length === 2);
    m.ids.filtro.value = 'cafe';
    m.ids.filtro.emitir('input');
    expect(m.filas().map(tituloDe)).toEqual(['Café con leche']);
    expect(m.ids.sinResultados.hidden).toBe(true);
    m.ids.filtro.value = 'zzz';
    m.ids.filtro.emitir('input');
    expect(m.filas().length).toBe(0);
    expect(m.ids.sinResultados.hidden).toBe(false);
    expect(m.ids.sinCanciones.hidden).toBe(true);
  });

  it('busca también por artista, y exige las dos cosas', async () => {
    const m = montar({ sembrar: (db) => { db.sembrar(cancion('Alba', 'Ana Ruiz')); db.sembrar(cancion('Alba', 'Óscar')); db.sembrar(cancion('Brisa', 'Óscar')); } });
    await esperar(() => m.filas().length === 3);
    m.ids.filtroArtista.value = 'oscar';
    m.ids.filtroArtista.emitir('input');
    expect(m.filas().map(tituloDe)).toEqual(['Alba', 'Brisa']);
    m.ids.filtro.value = 'alba';
    m.ids.filtro.emitir('input');
    expect(m.filas().length).toBe(1);
  });

  it('dice quién lidera cada canción, resume la biblioteca y lleva a jugar', async () => {
    const m = montar({ sembrar: (db) => {
      const id = db.sembrar(cancion('Alba', 'Ana'));
      db.sembrarPartida(partida({ score: 500, playerName: 'Ana' }), id);
      db.sembrarPartida(partida({ score: 900, playerName: 'Leo', grade: 'S', chartKey: 'luchar-suave' }), id);
      db.sembrar(cancion('Brisa', 'Ana'));
    } });
    await esperar(() => m.filas().length === 2);
    expect(m.filas().map(liderDe)).toEqual(['Leo S', 'Sin jugar']);
    expect(m.ids.cifraCanciones.textContent).toBe(2);
    expect(m.ids.cifraTiempo.textContent).toBe('5 min');
    expect(m.ids.cifraPartidas.textContent).toBe(2);
    parte(m.filas()[1], 'jugar').emitir('click');
    expect(m.ajustes.cancionId).toBe(2);
    expect(m.entorno.location.href).toBe('luchar.html');
  });

  it('borrar pide confirmación y borra la canción con sus partidas', async () => {
    const preguntas = [];
    let responder = false;
    const m = montar({
      sembrar: (db) => { const id = db.sembrar(cancion('Café con leche', 'Ana Ruiz')); db.sembrarPartida(partida(), id); },
      confirmar: (texto) => { preguntas.push(texto); return responder; },
    });
    await conUna(m);
    botonBorrar(m.filas()[0]).emitir('click');
    expect(preguntas[0]).toContain('«Café con leche»');
    expect(preguntas[0]).toContain('También se borrarán sus puntuaciones');
    expect(m.db.datos.canciones.length).toBe(1);
    responder = true;
    botonBorrar(m.filas()[0]).emitir('click');
    await esperar(() => m.db.datos.canciones.length === 0 && m.filas().length === 0);
    expect(m.db.datos.partidas).toEqual([]);
    expect(m.ids.estado.textContent).toBe('Se ha borrado «Café con leche».');
    expect(m.ids.sinCanciones.hidden).toBe(false);
  });

  it('borra varias marcadas con un solo aviso y avisa de las que no se ven', async () => {
    const preguntas = [];
    let responder = false;
    const m = montar({
      sembrar: (db) => { for (const t of ['Alba', 'Brisa', 'Coral']) db.sembrarPartida(partida(), db.sembrar(cancion(t, 'Ana'))); },
      confirmar: (texto) => { preguntas.push(texto); return responder; },
    });
    await esperar(() => m.filas().length === 3);
    expect(m.ids.borrarMarcadas.disabled).toBe(true);
    for (const i of [0, 2]) { const c = casillaDe(m.filas()[i]); c.checked = true; c.emitir('change'); }
    expect(m.ids.borrarMarcadas.disabled).toBe(false);
    m.ids.filtro.value = 'alba';
    m.ids.filtro.emitir('input');
    m.ids.borrarMarcadas.emitir('click');
    expect(preguntas.length).toBe(1);
    expect(preguntas[0]).toContain('2 canciones');
    expect(preguntas[0]).toContain('todas sus puntuaciones');
    expect(preguntas[0]).toContain('1 no se ve');
    expect(m.db.datos.canciones.length).toBe(3);
    responder = true;
    m.ids.borrarMarcadas.emitir('click');
    await esperar(() => m.ids.estado?.textContent === '2 canciones borradas.');
    expect(m.db.datos.canciones.map((c) => c.title)).toEqual(['Brisa']);
    expect(m.db.datos.partidas.length).toBe(1);
    expect(m.ids.borrarMarcadas.disabled).toBe(true);
  });

  it('exporta una copia que se puede volver a leer', async () => {
    const m = montar({ sembrar: (db) => { const id = db.sembrar(cancion('Café con leche', 'Ana Ruiz')); db.sembrarPartida(partida(), id); } });
    await conUna(m);
    m.ids.exportar.emitir('click');
    await esperar(() => m.ids.estado.textContent.startsWith('Copia exportada'));
    expect(m.ids.estado.textContent).toBe('Copia exportada con 1 canción.');
    expect(m.ids.exportar.disabled).toBe(false);
    expect(m.archivados.map((a) => a.name)).toEqual(['meta.json', 'canciones.json', 'audio/1.mp3', 'partidas.json']);
    const copia = LucharBackup.leerCopia(readZip(makeZip(m.archivados)));
    expect(copia.canciones.map((c) => c.cancion.title)).toEqual(['Café con leche']);
    expect(copia.canciones[0].audio.bytes).toEqual(new Uint8Array([1, 2, 3]));
    expect(copia.partidas.length).toBe(1);
  });

  it('importar una copia añade las canciones y recoloca sus partidas', async () => {
    const m = montar({ sembrar: (db) => { db.sembrar(cancion('Ya estaba', 'Ana')); } });
    await conUna(m);
    const origen = baseDeDatos();
    const id = origen.sembrar(cancion('Café con leche', 'Ana Ruiz'));
    origen.sembrarPartida(partida(), id);
    const { archivos } = await LucharBackup.empaquetarCopia({ canciones: origen.datos.canciones, partidas: origen.datos.partidas, ahora: 1 });
    m.ids.importar.files = [archivoZip(makeZip(archivos))];
    m.ids.importar.emitir('change');
    await esperar(() => m.ids.estado.textContent !== '' && !m.ids.estado.textContent.startsWith('Leyendo'), 15000, m);
    expect(m.filas().length).toBe(2);
    const nueva = m.db.datos.canciones[1];
    expect(nueva.title).toBe('Café con leche');
    expect(nueva.audioBlob).toBeInstanceOf(Blob);
    expect(nueva.coreos.normal.notas[0].carril).toBe(1);
    expect(m.db.datos.partidas.length).toBe(1);
    expect(m.db.datos.partidas[0].songId).toBe(nueva.id);
    expect(m.db.datos.partidas[0].chartId).toBe(nueva.id + ':luchar-normal');
    expect(m.db.datos.partidas[0].gameType).toBe('luchar');
    expect(m.ids.estado.textContent).toBe('Copia importada: 1 canción importada · 1 partida.');
  });

  it.each([
    [1, 'Se ha importado 1 canción.'],
    [2, 'Se han importado 2 canciones.'],
  ])('si la importación se corta tras %i, dice cuántas han entrado', async (entran, texto) => {
    const m = montar();
    await esperar(() => m.ids.sinCanciones.hidden === false);
    const origen = baseDeDatos();
    for (const t of ['Una', 'Dos', 'Tres']) origen.sembrar(cancion(t, 'Ana'));
    const { archivos } = await LucharBackup.empaquetarCopia({ canciones: origen.datos.canciones, partidas: [], ahora: 1 });
    const guardar = m.db.guardarCancion;
    let van = 0;
    m.db.guardarCancion = async (c) => { if (van++ === entran) throw new Error('corte'); return guardar.call(m.db, c); };
    m.ids.importar.files = [archivoZip(makeZip(archivos))];
    m.ids.importar.emitir('change');
    await esperar(() => m.ids.estado.textContent !== '' && !m.ids.estado.textContent.startsWith('Leyendo'), 15000, m);
    expect(m.ids.estado.textContent).toBe(`La importación se ha cortado. ${texto}`);
  });

  it('un archivo que no es una copia de Luchar se rechaza sin tocar la biblioteca', async () => {
    const m = montar({ sembrar: (db) => { db.sembrar(cancion('Ya estaba', 'Ana')); } });
    await conUna(m);
    const zip = makeZip([{ name: 'meta.json', data: new TextEncoder().encode(JSON.stringify({ app: 'otra', version: 1 })) }]);
    m.ids.importar.files = [archivoZip(zip)];
    m.ids.importar.emitir('change');
    await esperar(() => m.ids.estado.textContent.startsWith('No se ha podido importar'));
    expect(m.ids.estado.textContent).toContain('copia de Luchar');
    expect(m.db.datos.canciones.length).toBe(1);
    expect(m.filas().length).toBe(1);
  });

  it('con la biblioteca vacía lo dice', async () => {
    const m = montar();
    await esperar(() => m.ids.sinCanciones.hidden === false);
    expect(m.filas().length).toBe(0);
    expect(m.ids.sinResultados.hidden).toBe(true);
  });
});
