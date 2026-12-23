// ============================================================================
//  GH-BACKUP — exporta toda la biblioteca Guitar Hero (charts + audio +
//  calibración de la guitarra) a un ZIP, y la restaura desde uno previo.
//
//  Equivalente a backup.js (StepMania) pero opera sobre GHLibrary (gh-db.js).
//  Lleva su propio `ghMakeZip`/`ghReadZip` (modo store, sin compresión) para
//  no depender de los autosteppers standalone (gh-autostepper.html), que
//  embeben su propio encoder y viven en otras páginas.
// ============================================================================

// ----- ZIP encoder (mode "store", no compression) ---------------------------
// Duplicado funcional del makeZip embebido en autostepper.html y
// gh-autostepper.html. Mantener los tres alineados si se tocan headers.
let _GH_CRC_TABLE = null;
function _ghCrc32(data) {
  if (!_GH_CRC_TABLE) {
    _GH_CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      _GH_CRC_TABLE[n] = c;
    }
  }
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < data.length; i++) crc = (crc >>> 8) ^ _GH_CRC_TABLE[(crc ^ data[i]) & 0xFF];
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function ghMakeZip(files) {
  const enc = new TextEncoder();
  const local = [], central = [];
  let offset = 0;
  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const data = f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data);
    const crc = _ghCrc32(data), size = data.length;
    const lh = new Uint8Array(30 + nameBytes.length);
    const lhv = new DataView(lh.buffer);
    lhv.setUint32(0, 0x04034b50, true); lhv.setUint16(4, 20, true);
    lhv.setUint16(6, 0, true); lhv.setUint16(8, 0, true);
    lhv.setUint16(10, 0, true); lhv.setUint16(12, 0x0021, true);
    lhv.setUint32(14, crc, true); lhv.setUint32(18, size, true); lhv.setUint32(22, size, true);
    lhv.setUint16(26, nameBytes.length, true); lhv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);
    local.push(lh, data);
    const ch = new Uint8Array(46 + nameBytes.length);
    const chv = new DataView(ch.buffer);
    chv.setUint32(0, 0x02014b50, true); chv.setUint16(4, 20, true); chv.setUint16(6, 20, true);
    chv.setUint16(8, 0, true); chv.setUint16(10, 0, true); chv.setUint16(12, 0, true);
    chv.setUint16(14, 0x0021, true); chv.setUint32(16, crc, true);
    chv.setUint32(20, size, true); chv.setUint32(24, size, true);
    chv.setUint16(28, nameBytes.length, true); chv.setUint16(30, 0, true);
    chv.setUint16(32, 0, true); chv.setUint16(34, 0, true);
    chv.setUint16(36, 0, true); chv.setUint32(38, 0, true); chv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);
    central.push(ch);
    offset += lh.length + data.length;
  }
  let centralSize = 0; for (const c of central) centralSize += c.length;
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(4, 0, true); ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true); ev.setUint16(20, 0, true);
  let total = 0;
  for (const p of local) total += p.length;
  total += centralSize + 22;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of local) { out.set(p, pos); pos += p.length; }
  for (const c of central) { out.set(c, pos); pos += c.length; }
  out.set(eocd, pos);
  return out;
}

// ----- Límites de recursos de la lectura -------------------------------------
// El ZIP lo elige la usuaria, así que el bucle no puede hacer un trabajo
// ilimitado. Sin estos topes, un ZIP pequeño con miles de entradas apuntando
// todas al mismo bloque hacía que el CRC se calculara miles de veces sobre el
// mismo bloque y dejaba la pestaña congelada. El tope de trabajo es
// proporcional al tamaño del fichero, así que una copia de seguridad legítima
// entra de sobra.
// Los mismos valores están en los otros dos lectores de ZIP del proyecto
// (zip.js → readZip y gh-play.html → parseZipStore). Si se tocan, se tocan
// los tres: los tres tienen que rechazar lo mismo.
const GH_ZIP_MAX_ENTRIES = 20000;
const GH_ZIP_MAX_HASH_RATIO = 8;
const GH_ZIP_MIN_HASH_BUDGET = 4 * 1024 * 1024;

// ----- ZIP reader (store mode only) -----------------------------------------
// Mismo criterio que el lector de "zip.js": el ZIP lo elige la usuaria, así que
// no nos fiamos de lo que declara. Se comprueba que la cabecera local y los
// datos caben en el buffer y que el CRC coincide con los bytes leídos, para
// que un ZIP manipulado no acabe en la biblioteca como un chart "restaurado"
// con audio corrupto dentro.
function ghReadZip(uint8) {
  const dv = new DataView(uint8.buffer, uint8.byteOffset, uint8.byteLength);
  let eocdOffset = -1;
  for (let i = uint8.length - 22; i >= Math.max(0, uint8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocdOffset = i; break; }
  }
  if (eocdOffset === -1) throw new Error('ZIP inválido: EOCD no encontrado');
  const numEntries = dv.getUint16(eocdOffset + 10, true);
  const cdSize     = dv.getUint32(eocdOffset + 12, true);
  const cdOffset   = dv.getUint32(eocdOffset + 16, true);
  // Tope de entradas: el EOCD declara un uint16 (hasta 65.535) y una copia
  // legítima usa dos ficheros por partitura más el metadata, así que 20.000
  // entradas dejan margen de sobra para cualquier biblioteca real.
  if (numEntries > GH_ZIP_MAX_ENTRIES) {
    throw new Error('ZIP corrupto: el fichero declara demasiadas entradas.');
  }
  if (cdOffset > uint8.length || cdSize > uint8.length || cdOffset + cdSize > uint8.length) {
    throw new Error('ZIP corrupto: el directorio central declarado no cabe en el archivo.');
  }
  // Presupuesto de trabajo para la verificación del CRC: el total verificado
  // no puede multiplicarse sin límite.
  let hashBudget = Math.max(GH_ZIP_MIN_HASH_BUDGET, uint8.length * GH_ZIP_MAX_HASH_RATIO);
  // El CRC de una misma región se calcula una sola vez.
  const crcCache = new Map();
  const dec = new TextDecoder();
  const out = [];
  let p = cdOffset;
  for (let i = 0; i < numEntries; i++) {
    if (p + 46 > uint8.length || dv.getUint32(p, true) !== 0x02014b50) {
      throw new Error('ZIP corrupto: entrada CD inválida');
    }
    const method  = dv.getUint16(p + 10, true);
    const crc     = dv.getUint32(p + 16, true);
    const sizeC   = dv.getUint32(p + 20, true);
    const sizeU   = dv.getUint32(p + 24, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extLen  = dv.getUint16(p + 30, true);
    const cmtLen  = dv.getUint16(p + 32, true);
    const lhOff   = dv.getUint32(p + 42, true);
    const name    = dec.decode(uint8.subarray(p + 46, p + 46 + nameLen));
    // El mensaje NO incluye el nombre de la entrada (viene del archivo que
    // elige la usuaria y este error se pinta en la interfaz). Mismo criterio
    // que el lector de backup.js: mensaje fijo, sin texto del atacante.
    if (method !== 0) throw new Error(`ZIP: una entrada usa compresión no soportada (método ${method}). Sincro solo restaura ZIP sin compresión.`);
    if (sizeC !== sizeU) throw new Error('ZIP corrupto: el tamaño declarado de una entrada no cuadra.');
    if (lhOff + 30 > uint8.length) {
      throw new Error('ZIP corrupto: una entrada apunta fuera del archivo.');
    }
    const lhNameLen = dv.getUint16(lhOff + 26, true);
    const lhExtLen  = dv.getUint16(lhOff + 28, true);
    const dataStart = lhOff + 30 + lhNameLen + lhExtLen;
    if (dataStart + sizeU > uint8.length) {
      throw new Error('ZIP corrupto: una entrada declara más datos de los que contiene el archivo.');
    }
    // El trabajo de verificación se paga con el presupuesto: sin este tope,
    // miles de entradas apuntando al mismo bloque multiplican el CRC.
    if (sizeU > hashBudget) {
      throw new Error('ZIP corrupto: el contenido declarado supera lo que el tamaño del fichero permite verificar.');
    }
    hashBudget -= sizeU;
    const data = uint8.subarray(dataStart, dataStart + sizeU);
    // El CRC de una región repetida se calcula una vez y se reutiliza.
    const cacheKey = lhOff + ':' + sizeU;
    let actualCrc = crcCache.get(cacheKey);
    if (actualCrc === undefined) {
      actualCrc = _ghCrc32(data);
      crcCache.set(cacheKey, actualCrc);
    }
    if (actualCrc !== crc) {
      throw new Error('ZIP corrupto: el contenido de una entrada no coincide con su checksum.');
    }
    out.push({ name, data });
    p += 46 + nameLen + extLen + cmtLen;
  }
  return out;
}

// ----- Helpers --------------------------------------------------------------
function _ghSafeFn(s) {
  return String(s || 'song').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60);
}
function _ghGetExt(name) {
  const m = /\.([a-zA-Z0-9]+)$/.exec(name || '');
  return m ? '.' + m[1].toLowerCase() : '';
}

// ----- Export ----------------------------------------------------------------
async function exportGHBackupZip() {
  const status = document.getElementById('ghBackupStatus');
  const setStatus = (html) => { if (status) status.innerHTML = html; };
  setStatus('Empaquetando biblioteca...');
  if (!window.GHLibrary) {
    setStatus('<span style="color:var(--color-error)">✗ GHLibrary no disponible</span>');
    return;
  }
  const entries = await window.GHLibrary.all();
  const enc = new TextEncoder();
  const files = [];

  // metadata.json incluye la calibración de la guitarra (única configuración
  // persistente que GH guarda en localStorage). El backup permite restaurar
  // todo el flujo: charts + audio + mapping físico de la guitarra.
  let guitarMapping = null;
  try {
    const stored = localStorage.getItem('guitar-mapping');
    if (stored) guitarMapping = JSON.parse(stored);
  } catch (e) { /* mapping inválido → no se incluye, sigue */ }

  const meta = {
    // v2 añade el array `runs` por canción (puntuaciones arcade). Backups v1
    // se siguen importando — `runs` queda undefined y los charts se restauran
    // sin ranking.
    version: 2,
    kind: 'gh-backup',
    exportedAt: new Date().toISOString(),
    guitarMapping,
    songs: []
  };

  for (const e of entries) {
    const folder = _ghSafeFn(e.title) + '_' + e.id;
    const audioExt = _ghGetExt(e.audioName || 'song.mp3') || '.mp3';
    const audioPath = `${folder}/song${audioExt}`;
    const chartPath = `${folder}/notes.chart`;
    const audioBytes = new Uint8Array(await e.audioBlob.arrayBuffer());
    files.push({ name: audioPath, data: audioBytes });
    files.push({ name: chartPath, data: enc.encode(e.chartText || '') });
    // Filtramos por gameType='gh' — la DB es compartida con SM y un songId
    // numérico puede coincidir entre ambos stores (autoincrement separado).
    const runs = filterRunsByGame(await dbRunsForSong(e.id), 'gh');
    meta.songs.push({
      ...window.GhChart.normalizeTiming(e),
      title: e.title, artist: e.artist,
      bpm: e.bpm, duration: e.duration,
      audioName: e.audioName, audioPath, chartPath,
      diffs: e.diffs, totalNotes: e.totalNotes,
      genre: e.genre, charter: e.charter,
      addedAt: e.addedAt,
      // Strip campos regenerables al importar (id viene del autoincrement
      // nuevo, chartId/playerLower se recalculan en función del nuevo songId).
      runs: runs.map(({ id, songId, chartId, playerLower, ...rest }) => rest)
    });
  }
  files.push({ name: 'metadata.json', data: enc.encode(JSON.stringify(meta, null, 2)) });

  const zipBytes = ghMakeZip(files);
  const blob = new Blob([zipBytes], { type: 'application/zip' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `sincro-gh-backup-${new Date().toISOString().slice(0,10)}.zip`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  setStatus(`<span style="color:var(--color-success)">✓ Backup descargado (${(blob.size/1024/1024).toFixed(1)} MB · ${entries.length} chart${entries.length === 1 ? '' : 's'})</span>`);
}

// Parser mínimo de song.ini (formato Clone Hero / Phase Shift). Devuelve un
// objeto plano con keys en minúsculas, valores como string o int. Los `song.ini`
// reales suelen llevar [song] como header y líneas `key = value` con comillas
// opcionales alrededor del valor. No respetamos secciones porque Clone Hero
// solo usa una.
function _ghParseSongIni(text) {
  const out = {};
  const NUMERIC_KEYS = new Set([
    'year', 'song_length', 'preview_start_time', 'preview_end_time',
    'delay', 'diff_guitar', 'diff_bass', 'diff_rhythm', 'diff_drums',
    'diff_keys', 'diff_vocals', 'diff_band', 'video_start_time',
    'video_end_time', 'album_track', 'playlist_track'
  ]);
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith(';') || line.startsWith('#') || line.startsWith('[')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim().toLowerCase();
    let val = line.slice(eq + 1).trim();
    if (/^".*"$/.test(val)) val = val.slice(1, -1);
    if (NUMERIC_KEYS.has(key)) {
      const n = parseInt(val, 10);
      out[key] = isNaN(n) ? val : n;
    } else {
      out[key] = val;
    }
  }
  return out;
}

// Restauración de ZIPs sin metadata.json — formato Clone Hero / autostepper:
// cada canción en su carpeta con notes.chart + song.ini + song.<ext>. Toda la
// info necesaria está embebida: title/artist/charter/genre/song_length en el
// .ini, BPM/diffs/notas en el .chart. No hay guitarMapping ni runs porque ese
// formato nunca los llevó — se sigue restaurando lo demás.
async function _ghImportAutostepperLayout(entries, setStatus) {
  const dec = new TextDecoder();
  const chartEntries = entries.filter(e => /(^|\/)notes\.chart$/i.test(e.name));
  if (chartEntries.length === 0) {
    setStatus('<span style="color:var(--color-error)">✗ ZIP sin metadata.json y sin notes.chart en subcarpetas — no parece un backup de Sincro GH ni un export del autostepper.</span>');
    return;
  }
  let imported = 0, skipped = 0;
  for (const chartEntry of chartEntries) {
    const folder = chartEntry.name.slice(0, -'notes.chart'.length);
    const siblings = entries.filter(e => e.name.startsWith(folder) && !e.name.slice(folder.length).includes('/'));
    // Audio: el que elige GhChart (song.<ext> primero; si no, el mayor que no
    // sea preview ni crowd).
    const audioEntry = window.GhChart.pickSongAudio(siblings.map(e => ({ name: e.name, size: e.data.length, data: e.data })));
    if (!audioEntry) { skipped++; continue; }
    const iniEntry = siblings.find(e => /(^|\/)song\.ini$/i.test(e.name));

    const chartText = dec.decode(chartEntry.data);
    const chartMeta = window.GHLibrary.extractMeta(chartText);
    const iniMeta = iniEntry ? _ghParseSongIni(dec.decode(iniEntry.data)) : {};

    const folderLabel = folder.replace(/\/$/, '') || 'Untitled';
    const title = iniMeta.name || chartMeta.name || folderLabel;
    const artist = iniMeta.artist || chartMeta.artist || '';
    const bpm = chartMeta.bpm || 120;
    const durationSec = typeof iniMeta.song_length === 'number' ? iniMeta.song_length / 1000 : 0;
    const audioName = audioEntry.name.split('/').pop();
    const ext = _ghGetExt(audioName);
    const mime = ext === '.wav' ? 'audio/wav'
              : ext === '.ogg' ? 'audio/ogg'
              : ext === '.flac' ? 'audio/flac'
              : ext === '.opus' ? 'audio/ogg'
              : 'audio/mpeg';
    const audioBlob = new Blob([audioEntry.data], { type: mime });
    try {
      await window.GHLibrary.add({
        ...window.GhChart.parseSongIni(iniEntry ? dec.decode(iniEntry.data) : ''),
        title, artist, bpm, duration: durationSec,
        chartText, audioBlob, audioName,
        diffs: chartMeta.diffs,
        totalNotes: chartMeta.totalNotes,
        genre: iniMeta.genre || '',
        charter: iniMeta.charter || '',
        addedAt: Date.now()
      });
      imported++;
      setStatus(`Restaurando ${imported}/${chartEntries.length}...`);
    } catch (err) {
      console.warn('Error restaurando chart (formato autostepper):', err);
      if (err && err.name === 'QuotaExceededError') {
        setStatus(`<span style="color:var(--color-warning)">⚠️ Almacenamiento lleno tras restaurar ${imported} charts. Libera espacio y reintenta.</span>`);
        if (typeof refreshManageList === 'function') refreshManageList();
        if (typeof refreshLibraryList === 'function') refreshLibraryList();
        return;
      }
    }
  }
  const skipMsg = skipped ? ` · ${skipped} sin audio omitido${skipped === 1 ? '' : 's'}` : '';
  setStatus(`<span style="color:var(--color-success)">✓ ${imported} chart${imported === 1 ? '' : 's'} restaurado${imported === 1 ? '' : 's'} (formato Clone Hero / autostepper)${skipMsg}</span>`);
  if (typeof refreshManageList === 'function') refreshManageList();
  if (typeof refreshLibraryList === 'function') refreshLibraryList();
}

// ----- Import ----------------------------------------------------------------
// Valida la forma del metadata.json de una copia de seguridad de guitarra. Es
// una función pura a propósito: el metadata.json lo elige la usuaria y su
// forma se comprueba ANTES de tocar nada (calibración, biblioteca).
function validateGhBackupMeta(meta) {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) {
    return { ok: false, message: '✗ metadata.json malformado' };
  }
  if (!Array.isArray(meta.songs)) {
    return { ok: false, message: '✗ metadata.json malformado: la lista de partituras no es válida.' };
  }
  return { ok: true, meta };
}

// Roles que el calibrador de test-pad.html escribe en 'guitar-mapping'.
// La lista es cerrada a propósito: un rol inventado rompe la tabla de
// calibración (FRET_META[role] no existe) y un rol con HTML se colaría en el
// atributo data-role que luego se usa como selector.
const GH_GUITAR_BUTTON_ROLES = [
  'fretGreen', 'fretRed', 'fretYellow', 'fretBlue', 'fretOrange',
  'strumDown', 'strumUp', 'tilt', 'starPower', 'select', 'start'
];
// Rol con forma propia: índice del eje de la palanca (entero 0-15).
const GH_GUITAR_AXIS_ROLE = 'whammyAxis';
// Lecturas crudas de la palanca: reposo y "a fondo". Son flotantes con
// signo (en la guitarra de Elena, GH PS2 por receptor Sony, ≈ 0.012 y
// -0.983) y el motor las necesita para normalizar el eje
// (gh-play.html → normalizeWhammy). Si se pierden, la palanca vuelve al
// normalizador legacy y la calibración guardada deja de valer.
const GH_GUITAR_WHAMMY_KEYS = ['whammyRest', 'whammyActive'];

// Filtra la calibración de la guitarra que llega del metadata.json. Solo se
// aceptan los valores que el propio calibrador escribe (test-pad.html):
// un índice de botón (entero 0-255), una spec de eje ({axis, dir}) o una
// lectura de la palanca (flotante en [-1, 1]). Cualquier otra cosa se
// descarta. Sin este filtro, el valor acababa pintado sin escapar en la
// tabla de calibración de test-pad.html y un ZIP manipulado inyectaba HTML
// ahí: un XSS almacenado que sobrevivía a borrar la biblioteca.
function _ghSanitizeGuitarMapping(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [role, v] of Object.entries(raw)) {
    if (GH_GUITAR_WHAMMY_KEYS.includes(role)) {
      // Lectura de eje: número finito dentro del rango del Gamepad API.
      if (typeof v === 'number' && Number.isFinite(v) && v >= -1.01 && v <= 1.01) out[role] = v;
      continue;
    }
    if (role === GH_GUITAR_AXIS_ROLE) {
      if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 15) out[role] = v;
      continue;
    }
    if (!GH_GUITAR_BUTTON_ROLES.includes(role)) continue;
    if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 255) {
      out[role] = v;
      continue;
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const axis = Number(v.axis);
      const dir = Number(v.dir);
      if (Number.isInteger(axis) && axis >= 0 && axis <= 15 && (dir === 1 || dir === -1)) {
        out[role] = { axis, dir };
      }
    }
  }
  return out;
}

// Devuelve la calibración filtrada, o null si no hay nada válido que
// escribir. La calibración vigente de la usuaria solo se sobrescribe si el
// backup trae una calibración utilizable: si el backup llega manipulado (o
// corrupto), un `guitarMapping` sin valores válidos no puede borrar la
// calibración que ya tenía.
function _ghCleanGuitarMapping(raw) {
  const clean = _ghSanitizeGuitarMapping(raw);
  return Object.keys(clean).length ? clean : null;
}

async function importGHBackupZip(file) {
  const status = document.getElementById('ghBackupStatus');
  const setStatus = (html) => { if (status) status.innerHTML = html; };
  setStatus('Leyendo ZIP...');
  // Todo el cuerpo va protegido: nada de lo que haga el ZIP elegido por la
  // usuaria puede dejar la importación a medias con el estado congelado en
  // "Leyendo ZIP...". El catch final pinta el motivo y deja el estado claro.
  try {
    await _importGHBackupZip(file, setStatus);
  } catch (e) {
    console.error('importGHBackupZip:', e);
    setStatus(`<span style="color:var(--color-error)">✗ No se pudo restaurar la copia de seguridad. ${escHtml(e.message || String(e))}</span>`);
  }
}

async function _importGHBackupZip(file, setStatus) {
  if (!window.GHLibrary) {
    setStatus('<span style="color:var(--color-error)">✗ GHLibrary no disponible</span>');
    return;
  }
  let entries;
  try {
    const buf = new Uint8Array(await file.arrayBuffer());
    entries = ghReadZip(buf);
  } catch (e) {
    // escapeHtml en el mensaje: el error de lectura puede llevar texto del
    // archivo que eligió la usuaria y este texto se pinta en la interfaz.
    setStatus(`<span style="color:var(--color-error)">✗ ${escHtml(e.message || String(e))}</span>`);
    return;
  }
  const dec = new TextDecoder();
  const metaEntry = entries.find(e => e.name === 'metadata.json');
  // Fallback: si no hay metadata.json, podría ser un ZIP del autostepper
  // (formato Clone Hero) o un backup viejo previo a v1. Reintentamos por
  // estructura — toda la info está embebida en notes.chart + song.ini.
  if (!metaEntry) {
    return _ghImportAutostepperLayout(entries, setStatus);
  }
  let meta;
  try { meta = JSON.parse(dec.decode(metaEntry.data)); }
  catch (e) {
    setStatus('<span style="color:var(--color-error)">✗ metadata.json malformado</span>');
    return;
  }
  // El metadata.json lo elige la usuaria: se comprueba su forma antes de tocar
  // nada (ver validateGhBackupMeta). Un `songs` que no fuese un array reventaba
  // el for...of fuera del try/catch por chart y dejaba la importación
  // congelada en "Leyendo ZIP...".
  const check = validateGhBackupMeta(meta);
  if (!check.ok) {
    setStatus(`<span style="color:var(--color-error)">${check.message}</span>`);
    return;
  }
  if (meta.kind && meta.kind !== 'gh-backup') {
    // El `kind` viene del ZIP que eligió la usuaria: se escapa antes de
    // pintarse. Además el mensaje no lo intercala, para que el dato no forme
    // parte del texto de la interfaz.
    setStatus(`<span style="color:var(--color-warning)">⚠️ Este ZIP no es una copia de seguridad de Sincro Guitar Hero (kind: ${escHtml(String(meta.kind))}). Importación cancelada.</span>`);
    return;
  }
  // Restaurar la calibración de la guitarra. El valor se filtra antes de
  // guardarlo: lo escribe en localStorage y test-pad.html lo pinta en la
  // tabla de calibración. Si el backup no trae una calibración utilizable, la
  // calibración vigente no se toca (un backup manipulado no puede borrarla).
  const guitarMapping = _ghCleanGuitarMapping(meta.guitarMapping);
  if (guitarMapping) {
    try { localStorage.setItem('guitar-mapping', JSON.stringify(guitarMapping)); }
    catch (e) { /* quota o storage off → seguimos sin bloquear charts */ }
  }
  let imported = 0;
  let runsSkipped = 0;
  let songsSkipped = 0;
  for (const songMeta of meta.songs) {
    try {
      // Una entrada inválida no puede tumbar la importación entera. Antes,
      // `songMeta.audioPath` se leía FUERA del try/catch, así que un `null` en
      // el array abortaba el bucle: se perdían las partituras siguientes y el
      // mensaje final decía que no se pudo restaurar nada.
      if (!songMeta || typeof songMeta !== 'object') { songsSkipped++; continue; }
      const audioEntry = entries.find(e => e.name === songMeta.audioPath);
      const chartEntry = entries.find(e => e.name === songMeta.chartPath);
      // Si al ZIP le faltan los archivos de la partitura, esta no se puede
      // restaurar. Se cuenta para que el mensaje final no prometa una
      // restauración completa que no lo es (mismo criterio que la ruta de baile).
      if (!audioEntry || !chartEntry) { songsSkipped++; continue; }
      // MIME del blob: si el nombre acaba en .ogg/.wav lo respetamos, si no
      // dejamos audio/mpeg como sensato default (mismo criterio que el
      // autostepper al guardar en biblioteca).
      const ext = _ghGetExt(songMeta.audioName || songMeta.audioPath);
      const mime = ext === '.wav' ? 'audio/wav'
                : ext === '.ogg' ? 'audio/ogg'
                : ext === '.flac' ? 'audio/flac'
                : ext === '.opus' ? 'audio/ogg'
                : 'audio/mpeg';
      const audioBlob = new Blob([audioEntry.data], { type: mime });
      const chartText = dec.decode(chartEntry.data);
      const newId = await window.GHLibrary.add({
        ...window.GhChart.normalizeTiming(songMeta),
        // El título, el artista y el nombre del audio llegan de un fichero que
        // elige la usuaria: se normalizan a texto acotado. Sin esto, un
        // `title` que fuese un objeto se guardaba tal cual en IndexedDB y
        // reventaba el render de la biblioteca, dejando la partitura sin
        // poder borrar desde la interfaz.
        title: normalizeImportedText(songMeta.title),
        artist: normalizeImportedText(songMeta.artist, 80),
        bpm: Number.isFinite(+songMeta.bpm) ? +songMeta.bpm : 120,
        duration: Number.isFinite(+songMeta.duration) ? +songMeta.duration : 0,
        chartText, audioBlob, audioName: normalizeImportedText(songMeta.audioName, 120),
        diffs: Array.isArray(songMeta.diffs) ? songMeta.diffs : [],
        totalNotes: Number.isFinite(+songMeta.totalNotes) ? +songMeta.totalNotes : 0,
        genre: normalizeImportedText(songMeta.genre, 60),
        charter: normalizeImportedText(songMeta.charter, 60),
        addedAt: songMeta.addedAt || Date.now()
      });
      // Restaurar puntuaciones GH bajo el nuevo songId (autoincrement). Solo
      // backups v2+ traen `runs`; v1 los omite.
      if (Array.isArray(songMeta.runs)) {
        for (const run of songMeta.runs) {
          // Cada run va protegido: un run con datos inválidos no puede dejar sin
          // puntuaciones al resto ni abortar la importación.
          try {
            // El `id` del backup se descarta. El store de runs usa autoincrement,
            // así que un id repetido hace fallar `add` con ConstraintError.
            const { id: _discardedRunId, ...runData } = run;
            const playerName = sanitizePlayerName(runData.playerName);
            await dbRunAdd({
              ...runData,
              grade: normalizeImportedGrade(runData.grade),
              score:    Number.isFinite(+runData.score)    ? Math.round(+runData.score)    : 0,
              accuracy: Number.isFinite(+runData.accuracy) ? +runData.accuracy             : 0,
              maxCombo: Number.isFinite(+runData.maxCombo) ? Math.round(+runData.maxCombo) : 0,
              gameType: 'gh',
              songId: newId,
              chartId: chartIdOf(newId, runData.chartKey),
              playerName,
              playerLower: playerName.toLowerCase()
            });
          } catch (runErr) {
            runsSkipped++;
            console.warn('Puntuación no restaurada de "' + (songMeta.title || '?') + '":', runErr);
          }
        }
      }
      imported++;
      setStatus(`Restaurando ${imported}/${meta.songs.length}...`);
    } catch (err) {
      console.warn('Error restaurando chart:', err);
      if (err && err.name === 'QuotaExceededError') {
        setStatus(`<span style="color:var(--color-warning)">⚠️ Almacenamiento lleno tras restaurar ${imported} charts. Libera espacio y reintenta.</span>`);
        break;
      }
      songsSkipped++;
    }
  }
  // Las partituras y las puntuaciones que no se pudieron restaurar se avisan,
  // igual que en la ruta de backup de baile: si no, la usuaria cree que su
  // histórico está completo cuando falta alguna partida o algún chart.
  const avisoSongs = songsSkipped
    ? ` · ${songsSkipped} chart${songsSkipped === 1 ? '' : 's'} sin restaurar`
    : '';
  const avisoRuns = runsSkipped
    ? ` · ${runsSkipped} puntuación${runsSkipped === 1 ? '' : 'es'} sin restaurar`
    : '';
  const avisos = avisoSongs + avisoRuns;
  setStatus(`<span style="color:${avisos ? 'var(--color-warning)' : 'var(--color-success)'}">✓ ${imported} chart${imported === 1 ? '' : 's'} restaurado${imported === 1 ? '' : 's'}${avisos}</span>`);
  // Refresh UI si estamos viéndolo
  if (typeof refreshManageList === 'function') refreshManageList();
  if (typeof refreshLibraryList === 'function') refreshLibraryList();
}

// Bind del input restore (vive en gh-library-screen) + drag-and-drop sobre
// la drop-zone. Patrón equivalente a wireDropZone() de library.js.
// El guard `typeof document` deja el módulo importable desde Node (las
// pruebas de Vitest), donde no existe DOM. En el navegador se comporta igual
// que antes.
if (typeof document !== 'undefined') {
  (function wireGHRestoreDrop() {
    const drop = document.getElementById('ghRestoreDrop');
    const input = document.getElementById('ghBackupRestoreInput');
    if (!drop || !input) return;
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('dragover'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
    drop.addEventListener('drop', e => {
      e.preventDefault();
      drop.classList.remove('dragover');
      const f = e.dataTransfer?.files?.[0];
      if (!f) return;
      try {
        const dt = new DataTransfer();
        dt.items.add(f);
        input.files = dt.files;
        input.dispatchEvent(new Event('change'));
      } catch (err) {
        // Fallback si el browser no soporta DataTransfer.items.add — llamar directo.
        importGHBackupZip(f).catch(e => console.error('importGHBackupZip:', e));
      }
    });
    input.addEventListener('change', e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const name = document.getElementById('ghRestoreDropName');
      if (name) name.textContent = f.name;
      drop.classList.add('loaded');
      importGHBackupZip(f).catch(e => console.error('importGHBackupZip:', e));
      e.target.value = '';
    });
  })();
}

// ----- Doble export CJS para tests (Vitest) ---------------------------------
// Solo las funciones puras: la lectura del ZIP, los accesos a IndexedDB y el
// DOM no son testeables en Node.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    validateGhBackupMeta,
    _ghSanitizeGuitarMapping,
    _ghCleanGuitarMapping,
    ghMakeZip,
    ghReadZip
  };
}
