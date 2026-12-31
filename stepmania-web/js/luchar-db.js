// ============================================================================
//  LUCHAR — base de datos propia: canciones (audio + coreografías) y partidas.
//
//  Luchar tiene su propia librería, separada de la de baile y de la de guitarra,
//  así que vive en su propia base de datos (`SincroLucharDB`) y no toca el
//  esquema compartido de `StepManiaWebDB`: añadir un almacén allí obligaría a
//  subir de versión en los cuatro ficheros que la abren (core.js, scores.js,
//  gh-db.js y autostepper.html).
//
//  Almacenes:
//   - `canciones`: { id, title, artist, bpm, offsetSec, duration, densidad, audioName,
//     audioFlags, audioBlob, coreos: { suave, normal, intenso }, addedAt }.
//     Las coreografías se guardan empaquetadas (sin estado de partida) y las
//     valida `LucharMusica.desempaquetarCoreografia` al cargarlas o importarlas.
//   - `runs`: una fila por partida, con la misma forma que los runs del resto
//     de Sincro para que los rankings y los helpers de `scores.js` sirvan igual.
//
//  Los helpers puros (normalizarCancion, normalizarPartida, chartKeyDeNivel y
//  nivelesConCoreografia) se prueban en Node; el envoltorio de IndexedDB se
//  comprueba en el navegador, igual que el resto de envoltorios de la suite.
// ============================================================================
(function () {
const DB_NAME = 'SincroLucharDB';
const DB_VERSION = 1;
const NIVELES = ['suave', 'normal', 'intenso'];
// Las mismas de luchar-musica.js, que no se carga en todas las páginas.
const DENSIDADES = ['suave', 'normal', 'intenso'];

const _objeto = (x) => (x !== null && typeof x === 'object' && !Array.isArray(x) ? x : {});

// La clave de la dificultad en las partidas: 'luchar-suave', 'luchar-normal' o
// 'luchar-intenso'. Acepta el nivel suelto o la clave completa; cualquier otra
// cosa cae en 'normal', que es el nivel por defecto del modo.
function chartKeyDeNivel(nivel) {
  const limpio = typeof nivel === 'string' ? nivel.replace(/^luchar-/, '') : '';
  return 'luchar-' + (NIVELES.includes(limpio) ? limpio : 'normal');
}

// El aviso de salto de volumen que deja el análisis del audio. Solo se conserva
// si trae los tres datos y el salto existe de verdad.
function normalizarAudioFlags(valor) {
  const d = _objeto(valor);
  if (d.hasLevelJump !== true) return null;
  if (!Number.isFinite(+d.tSec) || !Number.isFinite(+d.deltaDb)) return null;
  return { hasLevelJump: true, tSec: +d.tSec, deltaDb: +d.deltaDb };
}

// Metadatos de una canción, con lista blanca y rangos. El audio y las
// coreografías se guardan tal cual: el audio es un Blob y las coreografías las
// valida `LucharMusica` al cargarlas.
function normalizarCancion(datos) {
  const d = _objeto(datos);
  const texto = (v, porDefecto, max) => {
    const s = typeof v === 'string' ? v : (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
    return s.replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) || porDefecto;
  };
  const numero = (v, min, max) => (Number.isFinite(+v) && +v >= min && +v <= max ? +v : null);
  return {
    title: texto(d.title, 'Sin título', 120),
    artist: texto(d.artist, '', 120),
    bpm: numero(d.bpm, 40, 300),
    offsetSec: numero(d.offsetSec, -30, 30),
    duration: numero(d.duration, 0, 3600),
    // Cuántos golpes lleva, para que al volver a crear la coreografía se mantenga.
    densidad: DENSIDADES.includes(d.densidad) ? d.densidad : 'normal',
    audioName: texto(d.audioName, '', 160),
    audioFlags: normalizarAudioFlags(d.audioFlags),
    audioBlob: d.audioBlob ?? null,
    coreos: _objeto(d.coreos),
    addedAt: Number.isFinite(+d.addedAt) ? +d.addedAt : Date.now(),
  };
}

// Qué niveles tienen coreografía guardada, en orden.
function nivelesConCoreografia(coreos) {
  const d = _objeto(coreos);
  return NIVELES.filter((nivel) => !!d[nivel]);
}

// Los helpers de puntuación son globales en el navegador (scores.js se carga
// antes). En Node, donde las pruebas importan este módulo suelto, se cargan con
// require. El guard comprueba que estoy en Node, no que scores.js esté cargado:
// si scores.js fallara en el navegador, el require no existe y el error sería
// un ReferenceError en vez de un aviso claro.
function _helpersPuntuacion() {
  if (typeof sanitizePlayerName === 'function' && typeof chartIdOf === 'function') {
    return { sanitizePlayerName, chartIdOf, normalizeImportedGrade };
  }
  if (typeof require === 'function' && typeof module !== 'undefined') return require('./scores.js');
  throw new Error('luchar-db.js necesita scores.js para guardar partidas');
}

// Copia de un objeto de una partida (judgments, mods) con lista blanca: solo
// claves propias con valores primitivos y acotados.
function _objetoDeRun(valor) {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return {};
  const salida = {};
  for (const [clave, v] of Object.entries(valor).slice(0, 24)) {
    const k = String(clave).slice(0, 24);
    if (typeof v === 'number' && Number.isFinite(v)) salida[k] = v;
    else if (typeof v === 'boolean') salida[k] = v;
    else if (typeof v === 'string') salida[k] = v.slice(0, 24);
  }
  return salida;
}

// Reconstruye una partida con lista blanca. El songId lo pone quien la guarda
// (la canción de la librería de Luchar), nunca el fichero del que venga.
function normalizarPartida(datos, songId) {
  const { sanitizePlayerName, chartIdOf, normalizeImportedGrade } = _helpersPuntuacion();
  const d = _objeto(datos);
  const chartKey = chartKeyDeNivel(d.chartKey);
  const playerName = sanitizePlayerName(d.playerName);
  const numero = (v, porDefecto) => (Number.isFinite(+v) ? +v : porDefecto);
  return {
    songId,
    chartKey,
    chartId: chartIdOf(songId, chartKey),
    playerName,
    playerLower: playerName.toLowerCase(),
    grade: normalizeImportedGrade(d.grade),
    score: Math.round(numero(d.score, 0)),
    accuracy: numero(d.accuracy, 0),
    maxCombo: Math.round(numero(d.maxCombo, 0)),
    judgments: _objetoDeRun(d.judgments),
    mods: _objetoDeRun(d.mods),
    playedAt: numero(d.playedAt, Date.now()),
    gameType: 'luchar',
  };
}

// ---------- IndexedDB --------------------------------------------------------
let _db = null;

function abrir() {
  if (_db) return _db;
  _db = new Promise((resolve, reject) => {
    const peticion = indexedDB.open(DB_NAME, DB_VERSION);
    peticion.onupgradeneeded = () => {
      const db = peticion.result;
      if (!db.objectStoreNames.contains('canciones')) {
        db.createObjectStore('canciones', { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains('runs')) {
        const runs = db.createObjectStore('runs', { keyPath: 'id', autoIncrement: true });
        runs.createIndex('songId', 'songId', { unique: false });
        runs.createIndex('chartId', 'chartId', { unique: false });
        runs.createIndex('playerLower', 'playerLower', { unique: false });
      }
    };
    peticion.onsuccess = () => resolve(peticion.result);
    peticion.onerror = () => reject(peticion.error);
  });
  // Si la apertura falla, no se queda la promesa rechazada: la siguiente
  // llamada vuelve a intentarlo.
  _db.catch(() => { _db = null; });
  return _db;
}

function _leer(almacen, metodo, ...args) {
  return abrir().then((db) => new Promise((resolve, reject) => {
    const peticion = db.transaction(almacen, 'readonly').objectStore(almacen)[metodo](...args);
    peticion.onsuccess = () => resolve(peticion.result);
    peticion.onerror = () => reject(peticion.error);
  }));
}

function _escribir(almacenes, preparar) {
  return abrir().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(almacenes, 'readwrite');
    const salida = preparar(tx);
    tx.oncomplete = () => resolve(salida);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transacción abortada'));
  }));
}

// Borra canciones y sus partidas en la misma transacción, para que no queden
// partidas huérfanas si algo falla a mitad.
function _borrarConPartidas(tx, ids) {
  const canciones = tx.objectStore('canciones'), runs = tx.objectStore('runs');
  for (const id of ids) {
    canciones.delete(id);
    const cursor = runs.index('songId').openCursor(IDBKeyRange.only(id));
    cursor.onsuccess = () => { const c = cursor.result; if (c) { c.delete(); c.continue(); } };
  }
}

const canciones = () => _leer('canciones', 'getAll');
const cancion = (id) => _leer('canciones', 'get', id).then((c) => c || null);

function guardarCancion(datos) {
  const alta = { id: null };
  return _escribir('canciones', (tx) => {
    const peticion = tx.objectStore('canciones').add(normalizarCancion(datos));
    peticion.onsuccess = () => { alta.id = peticion.result; };
  }).then(() => alta.id);
}

// `cambiar` recibe la canción tal como está guardada y devuelve cómo queda, o null
// para no tocarla. Se lee y se escribe en la misma transacción, así no se pisa un
// cambio hecho en otra pestaña ni vuelve una canción borrada. Dice si ha escrito.
function actualizarCancion(id, cambiar) {
  let hecho = false;
  return _escribir('canciones', (tx) => {
    const almacen = tx.objectStore('canciones'), peticion = almacen.get(id);
    peticion.onsuccess = () => {
      const nueva = peticion.result && cambiar(peticion.result);
      if (nueva) { almacen.put({ ...normalizarCancion(nueva), id }); hecho = true; }
    };
  }).then(() => hecho);
}

const borrarCancion = (id) => _escribir(['canciones', 'runs'], (tx) => _borrarConPartidas(tx, [id]));
const borrarCanciones = (ids) => _escribir(['canciones', 'runs'], (tx) => _borrarConPartidas(tx, ids));

const partidas = () => _leer('runs', 'getAll');

function partidasDeCancion(id) {
  return abrir().then((db) => new Promise((resolve, reject) => {
    const peticion = db.transaction('runs', 'readonly').objectStore('runs').index('songId').getAll(IDBKeyRange.only(id));
    peticion.onsuccess = () => resolve(peticion.result || []);
    peticion.onerror = () => reject(peticion.error);
  }));
}

function guardarPartida(datos, songId) {
  const alta = { id: null };
  return _escribir('runs', (tx) => {
    const peticion = tx.objectStore('runs').add(normalizarPartida(datos, songId));
    peticion.onsuccess = () => { alta.id = peticion.result; };
  }).then(() => alta.id);
}

function borrarPartidasDeCancion(id) {
  return _escribir('runs', (tx) => {
    const runs = tx.objectStore('runs');
    const cursor = runs.index('songId').openCursor(IDBKeyRange.only(id));
    cursor.onsuccess = () => { const c = cursor.result; if (c) { c.delete(); c.continue(); } };
  });
}

const borrarTodasLasPartidas = () => _escribir('runs', (tx) => { tx.objectStore('runs').clear(); });

const api = {
  DB_NAME, DB_VERSION, NIVELES,
  chartKeyDeNivel, normalizarCancion, normalizarPartida, nivelesConCoreografia,
  abrir, canciones, cancion, guardarCancion, actualizarCancion, borrarCancion, borrarCanciones,
  partidas, partidasDeCancion, guardarPartida, borrarPartidasDeCancion, borrarTodasLasPartidas,
};
if (typeof window !== 'undefined') window.LucharDB = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
