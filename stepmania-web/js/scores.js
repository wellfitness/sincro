// ============================================================================
//  SCORES — Sistema arcade de puntuaciones (store `runs` en IndexedDB).
//
//  Módulo INDEPENDIENTE — lo cargan tanto stepmania-play.html (motor SM) como
//  gh-play.html (motor GH) como rankings.html (vista dedicada). Por eso vive
//  separado de core.js (que es el "core" del motor SM y trae cosas como
//  gamepad polling que no aplican fuera del juego).
//
//  Cada `_scoresOpenDB()` declara el MISMO schema migration que core.js,
//  gh-db.js y autostepper.html. IndexedDB permite múltiples handles a la
//  misma DB con la misma versión; solo el primer abridor dispara
//  `onupgradeneeded`, así que esta duplicación es defensiva — garantiza que
//  abras desde donde abras (motor SM, motor GH, autostepper, rankings) la
//  migración v3→v4 se aplica una vez. Si cambias el schema, actualízalo en
//  los 4 sitios o tendrás VersionError en algún flow.
//
//  Diseño del store `runs` (cada fila = una partida):
//    { id (autoinc), songId, chartKey, chartId ('songId:chartKey'),
//      playerName, playerLower, score, grade, accuracy, maxCombo,
//      judgments, mods, playedAt, gameType ('sm' | 'gh') }
//
//  `gameType` permite distinguir partidas de StepMania y Guitar Hero en la
//  misma DB. Si un run no lo tiene (formato pre-GH), se asume 'sm'.
// ============================================================================

const SCORES_DB_NAME = 'StepManiaWebDB';
const SCORES_DB_VERSION = 4;
let _scoresDbPromise = null;

function _scoresOpenDB() {
  if (_scoresDbPromise) return _scoresDbPromise;
  _scoresDbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(SCORES_DB_NAME, SCORES_DB_VERSION);
    req.onupgradeneeded = e => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('songs')) {
        db.createObjectStore('songs', { keyPath: 'id', autoIncrement: true });
      }
      if (e.oldVersion < 4 && db.objectStoreNames.contains('scores')) {
        db.deleteObjectStore('scores');
      }
      if (!db.objectStoreNames.contains('runs')) {
        const rs = db.createObjectStore('runs', { keyPath: 'id', autoIncrement: true });
        rs.createIndex('songId',      'songId',      { unique: false });
        rs.createIndex('chartId',     'chartId',     { unique: false });
        rs.createIndex('playerLower', 'playerLower', { unique: false });
      }
      if (!db.objectStoreNames.contains('gh-songs')) {
        db.createObjectStore('gh-songs', { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = e => resolve(e.target.result);
    req.onerror = e => reject(e.target.error);
  });
  return _scoresDbPromise;
}

// ----- CRUD del store `runs` ------------------------------------------------
async function dbRunAdd(run) {
  const db = await _scoresOpenDB();
  return new Promise((res, rej) => {
    const tx = db.transaction('runs', 'readwrite');
    const req = tx.objectStore('runs').add(run);
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}
async function dbRunsForChart(songId, chartKey) {
  const db = await _scoresOpenDB();
  return new Promise((res, rej) => {
    const tx = db.transaction('runs', 'readonly');
    const req = tx.objectStore('runs').index('chartId').getAll(chartIdOf(songId, chartKey));
    req.onsuccess = () => res(req.result || []);
    req.onerror = () => rej(req.error);
  });
}
async function dbRunsForSong(songId) {
  const db = await _scoresOpenDB();
  return new Promise((res, rej) => {
    const tx = db.transaction('runs', 'readonly');
    const req = tx.objectStore('runs').index('songId').getAll(songId);
    req.onsuccess = () => res(req.result || []);
    req.onerror = () => rej(req.error);
  });
}
async function dbRunsAll() {
  const db = await _scoresOpenDB();
  return new Promise((res, rej) => {
    const tx = db.transaction('runs', 'readonly');
    const req = tx.objectStore('runs').getAll();
    req.onsuccess = () => res(req.result || []);
    req.onerror = () => rej(req.error);
  });
}
async function dbRunDelete(id) {
  const db = await _scoresOpenDB();
  return new Promise((res, rej) => {
    const tx = db.transaction('runs', 'readwrite');
    const req = tx.objectStore('runs').delete(id);
    req.onsuccess = () => res();
    req.onerror = () => rej(req.error);
  });
}
async function dbRunsClearForChart(songId, chartKey) {
  const runs = await dbRunsForChart(songId, chartKey);
  await Promise.all(runs.map(r => dbRunDelete(r.id)));
}
async function dbRunsClearForSong(songId) {
  const runs = await dbRunsForSong(songId);
  await Promise.all(runs.map(r => dbRunDelete(r.id)));
}
// Borra SOLO las puntuaciones de un juego para una canción. Los stores `songs`
// (SM) y `gh-songs` (GH) son autoincrement independientes, así que la misma
// canción puede tener id 1 en los dos juegos: borrar por songId a secas
// (dbRunsClearForSong) se llevaba por delante las puntuaciones del otro juego.
// Por eso se filtra por gameType antes de borrar.
async function dbRunsClearForSongByGame(songId, gameType) {
  const runs = filterRunsByGame(await dbRunsForSong(songId), gameType);
  await Promise.all(runs.map(r => dbRunDelete(r.id)));
}

// ----- Helpers puros (testeables sin IndexedDB) -----------------------------
function chartIdOf(songId, chartKey) { return songId + ':' + chartKey; }

// Los stores `songs` (SM) y `gh-songs` (GH) son autoincrement independientes,
// así que el mismo songId numérico puede existir en ambos. Las consultas a
// `runs` por índice `songId` devuelven mezclas — los callers que solo quieren
// ver runs de un juego deben filtrar por gameType. Runs antiguos sin campo se
// asumen 'sm' (formato pre-refactor).
function filterRunsByGame(runs, gameType) {
  return (runs || []).filter(r => (r.gameType || 'sm') === gameType);
}

// Luchar tiene su propia base de datos (`SincroLucharDB`) y su propia copia de
// seguridad, así que la base compartida solo guarda partidas de baile y de
// guitarra. Estos dos helpers mantienen sus runs fuera del JSON de
// puntuaciones: sin ellos, un JSON antiguo o una exportación sin filtrar
// metían filas huérfanas que ninguna pantalla muestra (los runs de Luchar
// anteriores a tener base propia).
function esRunDeLuchar(run) {
  return !!run && typeof run === 'object' && run.gameType === 'luchar';
}

function runsDeLaBaseCompartida(runs) {
  return (runs || []).filter(r => !esRunDeLuchar(r));
}

function sanitizePlayerName(s) {
  const cleaned = String(s == null ? '' : s)
    .replace(/[\x00-\x1f\x7f]/g, '')   // control chars (incluye DEL)
    .replace(/\s+/g, ' ')              // collapse whitespace
    .trim()
    .slice(0, 12);
  return cleaned || 'Anónimo';
}

// Normaliza un texto para buscarlo: quita las tildes, pasa a minúsculas y
// recorta los bordes. Así escribir "auditoria" encuentra "Auditoría" y
// "prueba n" encuentra "Prueba ñ", que era el fallo que hacía que el
// buscador pareciera vacío cuando la biblioteca sí tenía la canción.
function normalizeSearchText(s) {
  return String(s == null ? '' : s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

// El artista ausente se guarda en la biblioteca con la marca 'Unknown' (esa
// marca es la que library.js usa para saber qué canciones reanalizar) y a
// veces se pintaba como un guion suelto. Al pintar, todo eso se traduce al
// mismo texto en español. El valor GUARDADO no se toca, solo la presentación.
const UNKNOWN_ARTIST_MARK = 'Unknown';
function displayArtist(a) {
  const s = String(a == null ? '' : a).trim();
  if (s === '' || s === UNKNOWN_ARTIST_MARK) return 'Artista desconocido';
  return s;
}

// Normaliza un texto libre que viene de un fichero elegido por la usuaria
// (título, artista, nombre de audio). Se usa al importar copias de seguridad:
// sin esto, un `title` que fuese un objeto o un array se guardaba tal cual en
// IndexedDB y reventaba el render de la biblioteca (`(s.title||'')
// .toLowerCase()`), dejando la canción sin poder borrar desde la interfaz.
// Solo se admite texto o un número finito; cualquier otra cosa se vacía.
function normalizeImportedText(raw, maxLen = 120) {
  let s = raw;
  if (typeof s === 'number') {
    if (!Number.isFinite(s)) return '';
    s = String(s);
  }
  if (typeof s !== 'string') return '';
  return s
    .replace(/[\x00-\x1f\x7f]/g, ' ')   // control chars (incluye DEL)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

// Normaliza el grade de un run importado. El grade se pinta dentro de
// atributos `class` en la Biblioteca y en los rankings, así que solo se
// admiten caracteres alfanuméricos (los del motor son AAA/AA/A/B/C/D en
// baile y S/A/B/C/D/F en guitarra).
function normalizeImportedGrade(grade) {
  if (grade == null) return '';
  return String(grade).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 8);
}

// Ajustes que una copia de seguridad puede restaurar. Solo se aceptan las
// claves y los valores que el motor sabe usar: el `settings` de un ZIP
// manipulado se copiaba tal cual sobre los ajustes reales y, con un string
// donde va un número, el cuadro de Ajustes reventaba al llamar a `.toFixed`
// y los ajustes corruptos quedaban guardados en localStorage. Al copiar
// solo claves conocidas de una lista blanca tampoco se puede inyectar
// `__proto__` ni ninguna otra propiedad ajena al motor.
// Ajustes que una copia de seguridad puede restaurar, con el rango que el
// propio cuadro de Ajustes permite (stepmania-play.html: globalOffset -200..200,
// scrollSpeed 0.5..3, cmodBPM y mmodBPM 100..700). El rango importa: sin él,
// un `scrollSpeed: 0` deja la pista quieta y la partida es injugable, y un
// `cmodBPM: 0` deja la velocidad constante a cero.
const IMPORTED_SETTINGS_NUMBERS = {
  globalOffset: { min: -200, max: 200 },
  scrollSpeed:   { min: 0.5,  max: 3 },
  cmodBPM:       { min: 100,  max: 700 },
  mmodBPM:       { min: 100,  max: 700 }
};
const IMPORTED_SETTINGS_ENUMS = {
  speedMode: ['xmod', 'cmod', 'mmod'],
  timingWindow: ['j4', 'j5', 'j6', 'j7']
};
function sanitizeImportedSettings(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, range] of Object.entries(IMPORTED_SETTINGS_NUMBERS)) {
    const v = raw[key];
    // Solo se acepta un número o un texto que lo sea. `Number()` por sí solo
    // convierte null, '', [] y false en 0, y 0 es un número finito: por eso
    // el tipo se comprueba antes de coercionar.
    if (typeof v !== 'number' && typeof v !== 'string') continue;
    if (typeof v === 'string' && v.trim() === '') continue;
    const n = Number(v);
    if (!Number.isFinite(n)) continue;
    out[key] = Math.min(range.max, Math.max(range.min, n));
  }
  for (const [key, allowed] of Object.entries(IMPORTED_SETTINGS_ENUMS)) {
    if (allowed.includes(raw[key])) out[key] = raw[key];
  }
  return out;
}

function rankRuns(runs) {
  return runs.slice().sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (a.playedAt || 0) - (b.playedAt || 0);
  });
}

function bestRunPerPlayer(runs) {
  const byPlayer = new Map();
  for (const r of runs) {
    const key = r.playerLower || (r.playerName || '').toLowerCase();
    const prev = byPlayer.get(key);
    if (!prev || r.score > prev.score ||
        (r.score === prev.score && (r.playedAt || 0) < (prev.playedAt || 0))) {
      byPlayer.set(key, r);
    }
  }
  return rankRuns(Array.from(byPlayer.values()));
}

// ----- Último nombre de jugador (localStorage) ------------------------------
const LAST_PLAYER_KEY = 'sincro-last-player';
function getLastPlayerName() {
  try { return localStorage.getItem(LAST_PLAYER_KEY) || ''; } catch (e) { return ''; }
}
function setLastPlayerName(name) {
  try { localStorage.setItem(LAST_PLAYER_KEY, name); } catch (e) {}
}

// ----- Export/Import JSON de puntuaciones -----------------------------------
// El backup ZIP completo (backup.js / gh-backup.js) incluye canciones + audio
// + runs y pesa mucho. Estas funciones permiten exportar SOLO los runs como
// JSON ligero, asumiendo que el usuario importará en un dispositivo que ya
// tenga la misma biblioteca (mismos songIds). Si los songIds no coinciden el
// import los descarta — IDs cambian al re-importar canciones.
async function exportRunsJson() {
  const runs = runsDeLaBaseCompartida(await dbRunsAll());
  const payload = {
    type: 'sincro-runs',
    version: 1,
    exportedAt: new Date().toISOString(),
    count: runs.length,
    runs: runs.map(({ id, ...rest }) => rest)  // id se regenera al importar
  };
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `sincro-puntuaciones-${new Date().toISOString().slice(0,10)}.json`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return { count: runs.length, sizeKB: (blob.size / 1024).toFixed(1) };
}

// Resultado: { imported, skipped, skippedLuchar, failed, total }
//   imported      = filas insertadas
//   skipped       = filas con songId no encontrado en `songs` ni `gh-songs`
//   skippedLuchar = filas de Luchar omitidas (van en la copia de Luchar)
//   failed        = filas que no se pudieron insertar
//   total         = filas en el archivo
async function importRunsJson(file) {
  const text = await file.text();
  let payload;
  try { payload = JSON.parse(text); }
  catch (e) { throw new Error('El archivo no es un JSON válido.'); }
  if (!payload || payload.type !== 'sincro-runs' || !Array.isArray(payload.runs)) {
    throw new Error('Este archivo no es una copia de puntuaciones de Sincro.');
  }
  // Verificamos qué songIds existen en la DB local (tanto SM `songs` como GH
  // `gh-songs`). Si un run apunta a un songId ausente, lo descartamos — sin
  // canción asociada el ranking no tendría sentido.
  const db = await _scoresOpenDB();
  const [smIds, ghIds] = await Promise.all([
    new Promise((res, rej) => {
      const tx = db.transaction('songs', 'readonly');
      const req = tx.objectStore('songs').getAllKeys();
      req.onsuccess = () => res(new Set(req.result || []));
      req.onerror = () => rej(req.error);
    }),
    new Promise((res, rej) => {
      const tx = db.transaction('gh-songs', 'readonly');
      const req = tx.objectStore('gh-songs').getAllKeys();
      req.onsuccess = () => res(new Set(req.result || []));
      req.onerror = () => rej(req.error);
    })
  ]);
  let imported = 0, skipped = 0, skippedLuchar = 0, failed = 0;
  for (const run of payload.runs) {
    // Una entrada que no es un objeto (null, un número, un string) no se puede
    // leer. Antes estas dos líneas estaban FUERA del try y un `null` dentro
    // del array abortaba la importación entera sin importar ni una run
    // válida. Ahora se cuentan como fallidas y se sigue.
    if (!run || typeof run !== 'object') { failed++; continue; }
    // Luchar no vive en esta base: sus puntuaciones se guardan y se restauran
    // con la copia de seguridad de «Mis canciones» de Luchar.
    if (esRunDeLuchar(run)) { skippedLuchar++; continue; }
    const gameType = run.gameType || 'sm';
    const validIds = gameType === 'gh' ? ghIds : smIds;
    if (!validIds.has(run.songId)) { skipped++; continue; }
    // Cada run va protegido: un run con datos inválidos no puede abortar la
    // importación entera y dejar la puntuaciones a medias sin avisar.
    try {
      // El `id` se descarta: el store usa autoincrement y un id repetido
      // hace fallar `add` con ConstraintError.
      const { id: _discardedRunId, ...runData } = run;
      const playerName = sanitizePlayerName(runData.playerName);
      await dbRunAdd({
        ...runData,
        // Los numéricos se coaccionan: llegan de un fichero que elige la
        // usuaria y se pintan sin escapar en los rankings.
        score:    Number.isFinite(+runData.score)    ? Math.round(+runData.score)    : 0,
        accuracy: Number.isFinite(+runData.accuracy) ? +runData.accuracy             : 0,
        maxCombo: Number.isFinite(+runData.maxCombo) ? Math.round(+runData.maxCombo) : 0,
        // El grade solo admite caracteres alfanuméricos (los del motor son
        // AAA/AA/A/B/C/D en baile y S/A/B/C/D/F en guitarra).
        grade: normalizeImportedGrade(runData.grade),
        chartId: chartIdOf(runData.songId, runData.chartKey),
        playerName,
        playerLower: playerName.toLowerCase(),
        gameType
      });
      imported++;
    } catch (e) {
      failed++;
      console.warn('Puntuación no importada:', e);
    }
  }
  return { imported, skipped, skippedLuchar, failed, total: payload.runs.length };
}

// ----- Doble export CJS para tests (Vitest) ---------------------------------
// Solo helpers puros — las funciones de IndexedDB/localStorage no son testeables
// en Node sin mocks pesados. Mismo patrón que parser.js y difficulty-tiers.js.
// Excepción: `dbRunsClearForSongByGame` sí se exporta. Es la única función que
// toca IndexedDB que necesita arnés, porque el fallo que previene (borrar las
// puntuaciones del otro juego) pierde datos de la usuaria y la prueba monta un
// IndexedDB mínimo en memoria para comprobar exactamente eso.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    chartIdOf,
    sanitizePlayerName,
    normalizeSearchText,
    displayArtist,
    normalizeImportedText,
    normalizeImportedGrade,
    sanitizeImportedSettings,
    rankRuns,
    bestRunPerPlayer,
    filterRunsByGame,
    esRunDeLuchar,
    runsDeLaBaseCompartida,
    dbRunsClearForSongByGame
  };
}
