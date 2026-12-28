// ============================================================================
//  BACKUP / RESTORE — export full library (songs + scores + settings) as a
//  single ZIP, and import it back. El codificador y el lector ZIP viven en
//  "zip.js" (modo "store", sin compresión), con los nombres marcados como
//  UTF-8 para que los títulos con tilde o ñ se restauren igual. Los
//  autosteppers standalone (autostepper.html, gh-autostepper.html) siguen
//  con su codificador propio: mantenerlos alineados si se tocan headers o
//  end-of-central-directory.
// ============================================================================

async function exportBackupZip() {
  const status = document.getElementById('backupStatus');
  status.textContent = 'Empaquetando biblioteca...';
  try {
    const songs = await dbAll();
    const enc = new TextEncoder();
    const files = [];
    // Per-song dump: audio + ssc + runs (puntuaciones arcade).
    // version=2 introduce el array `runs` (reemplaza al antiguo `scores` que
    // tenía 1 entry por chart sin nombre de jugador). Backups v1 siguen
    // importables — el reader ignora `scores` y deja la canción sin ranking.
    const meta = {
      version: 2,
      exportedAt: new Date().toISOString(),
      settings: { ...settings },
      songs: []
    };
    for (const s of songs) {
      const folder = safeFn(s.title) + '_' + s.id;
      const audioName = folder + '/' + safeFn(s.title) + getExt(s.audioName || s.title + '.mp3');
      const sscName = folder + '/chart.ssc';
      const audioBytes = new Uint8Array(await s.audioBlob.arrayBuffer());
      files.push({ name: audioName, data: audioBytes });
      files.push({ name: sscName,  data: enc.encode(s.sscText) });
      // Solo los runs de baile. La DB es compartida con GH; si exportamos sin
      // filtrar metemos runs de guitarra en el backup de stepmania. Los de
      // Luchar tampoco van: tienen su propia base y su propia copia.
      const runs = filterRunsByGame(await dbRunsForSong(s.id), 'sm');
      // Strip campos regenerables al importar (id viene del autoincrement nuevo,
      // chartId y playerLower se recalculan en función del nuevo songId).
      meta.songs.push({
        id: s.id, title: s.title, artist: s.artist,
        audioPath: audioName, sscPath: sscName, audioName: s.audioName,
        bpm: s.bpm, offsetSec: s.offsetSec, duration: s.duration,
        sampleStart: s.sampleStart, charts: s.charts, addedAt: s.addedAt,
        runs: runs.map(({ id, songId, chartId, playerLower, ...rest }) => rest)
      });
    }
    files.push({ name: 'metadata.json', data: enc.encode(JSON.stringify(meta, null, 2)) });
    const zipBytes = makeZip(files);
    const blob = new Blob([zipBytes], { type: 'application/zip' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `stepmania-web-backup-${new Date().toISOString().slice(0,10)}.zip`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    status.innerHTML = `<span style="color:var(--color-success)">✓ Backup descargado (${(blob.size/1024/1024).toFixed(1)} MB · ${songs.length} canciones)</span>`;
  } catch (e) {
    console.error('exportBackupZip:', e);
    status.innerHTML = '<span style="color:var(--color-error)">No se pudo crear la copia de seguridad. ' + escapeHtml(e.message || String(e)) + '</span>';
  }
}

// Normaliza los campos de una canción importada. El metadata.json es un
// fichero que elige la usuaria, así que sus valores llegan sin validar: un
// `bpm` no numérico o un `charts` que no es array rompen el render de la
// Biblioteca de forma persistente (la canción queda ya en IndexedDB y no se
// puede borrar desde la interfaz). Además, la clave de dificultad se filtra a
// caracteres seguros porque se intercala dentro de un atributo `onclick`.
function normalizeImportedCharts(charts) {
  if (!Array.isArray(charts)) return [];
  return charts.map((c) => {
    const src = (c && typeof c === 'object') ? c : {};
    const rating = Number(src.rating);
    const count = Number(src.count);
    const numLanes = Number(src.numLanes);
    const name = typeof src.name === 'string' ? src.name : 'Edit';
    const key = typeof src.key === 'string' ? src.key : 'edit';
    return {
      name,
      key: key.replace(/[^a-z0-9_-]/gi, ''),
      rating: Number.isFinite(rating) ? Math.max(0, Math.min(15, rating)) : 1,
      count: Number.isFinite(count) ? Math.max(0, count) : 0,
      stepType: typeof src.stepType === 'string' ? src.stepType : 'dance-single',
      numLanes: Number.isFinite(numLanes) && numLanes > 0 ? Math.round(numLanes) : 4
    };
  });
}

// El grade de un run se pinta dentro de un atributo `class`. La normalización
// vive en scores.js (normalizeImportedGrade) y la comparten las tres rutas de
// importación: copia de seguridad de baile, copia de seguridad de guitarra y
// JSON de puntuaciones.

// Los helpers de puntuación (sanitizePlayerName, chartIdOf y
// normalizeImportedGrade) son globales en el navegador: scores.js se carga
// antes que este fichero. En Node, donde las pruebas importan este módulo
// suelto, no existen; se cargan con require para que runImportado siga siendo
// una función pura y testeable sin DOM.
function _helpersPuntuacion() {
  if (typeof sanitizePlayerName === 'function') return { sanitizePlayerName, chartIdOf, normalizeImportedGrade, normalizeImportedText };
  return require('./scores.js');
}

// Copia de un objeto de un run (judgments, mods) con lista blanca: solo claves
// propias con valores primitivos y acotados. Un ZIP manipulado no puede meter
// objetos anidados, arrays ni cadenas enormes en la base de datos local.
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

// Normaliza un run que viene de una copia de seguridad y lo recoloca en la canción
// recién insertada. Esta es la copia de baile: cualquier otro juego (o un ZIP
// manipulado) se guarda como 'sm'. Los runs de Luchar de copias antiguas se
// descartan (devuelve null): Luchar tiene su propia base y su propia copia, y
// guardarlos como baile los metería en el ranking de una dificultad que no
// existe. El run se reconstruye con lista blanca: no se arrastra nada más del
// fichero.
function runImportado(runData, newId) {
  if (runData && runData.gameType === 'luchar') return null;
  const { sanitizePlayerName, chartIdOf, normalizeImportedGrade, normalizeImportedText } = _helpersPuntuacion();
  const playerName = sanitizePlayerName(runData.playerName);
  const chartKey = normalizeImportedText(runData.chartKey, 32);
  return {
    songId: newId,
    chartKey,
    chartId: chartIdOf(newId, chartKey),
    playerName,
    playerLower: playerName.toLowerCase(),
    grade: normalizeImportedGrade(runData.grade),
    score:    Number.isFinite(+runData.score)    ? Math.round(+runData.score)    : 0,
    accuracy: Number.isFinite(+runData.accuracy) ? +runData.accuracy             : 0,
    maxCombo: Number.isFinite(+runData.maxCombo) ? Math.round(+runData.maxCombo) : 0,
    judgments: _objetoDeRun(runData.judgments),
    mods: _objetoDeRun(runData.mods),
    playedAt: Number.isFinite(+runData.playedAt) ? +runData.playedAt : Date.now(),
    gameType: 'sm'
  };
}

// ----- Minimal ZIP reader (store mode only) ---------------------------------
// La función readZip vive ahora en "zip.js" (módulo propio y testeable).
// Aquí se sigue usando como global: zip.js se carga antes que backup.js.

// Restauración de ZIPs sin metadata.json — formato pack StepMania / autostepper:
// cada canción en su carpeta con un .ssc (preferido) o .sm + un audio. Misma
// heurística que el import de packs (`library.js`): agrupar por carpeta, .ssc
// gana al .sm, audio más grande dentro de la carpeta es el de la canción
// (banners/preview suelen ser KB, el audio MB). Cubre:
//   - Export del autostepper SM (`<slug>/<slug>.ssc` + `<slug>/<slug>.sm` + audio)
//   - Packs StepMania nativos bajados de internet (`Pack/Song/song.ssc` + audio)
//   - Backups viejos sin metadata.json (si alguna vez los hubo en disco)
async function _smImportSscPackLayout(entries, status) {
  const dec = new TextDecoder();
  // Agrupar por carpeta padre. Soportar archivos en la raíz también (folder='').
  const folders = new Map();
  for (const e of entries) {
    if (e.name === 'metadata.json') continue;
    const lastSlash = e.name.lastIndexOf('/');
    const folder = lastSlash >= 0 ? e.name.slice(0, lastSlash) : '';
    const lower = e.name.toLowerCase();
    if (!folders.has(folder)) folders.set(folder, { sscs: [], audios: [] });
    const bucket = folders.get(folder);
    if (lower.endsWith('.ssc') || lower.endsWith('.sm')) bucket.sscs.push(e);
    else if (/\.(mp3|ogg|oga|wav|flac|m4a|aac|opus)$/i.test(lower)) bucket.audios.push(e);
  }
  // Empareja cada carpeta válida; .ssc gana al .sm, audio más grande gana.
  const toProcess = [];
  for (const [folder, b] of folders) {
    if (!b.sscs.length || !b.audios.length) continue;
    const ssc = b.sscs.find(e => /\.ssc$/i.test(e.name)) || b.sscs[0];
    const audio = b.audios.slice().sort((x, y) => y.data.length - x.data.length)[0];
    toProcess.push({ ssc, audio, folder });
  }
  if (!toProcess.length) {
    status.innerHTML = '<span style="color:var(--rosa-500)">✗ ZIP sin metadata.json y sin carpetas con .ssc/.sm + audio — no parece un backup ni un pack de StepMania.</span>';
    return;
  }

  let imported = 0, skipped = 0, quotaHit = false;
  for (const { ssc, audio, folder } of toProcess) {
    if (quotaHit) { skipped++; continue; }
    try {
      const sscText = dec.decode(ssc.data);
      const parsed = parseSscOrSm(sscText);
      const baseName = ssc.name.split('/').pop().replace(/\.[^.]+$/, '');
      const bpm = parseFloat((parsed.header.BPMS || '0=120').split('=')[1]) || 120;
      const offsetSec = -parseFloat(parsed.header.OFFSET || '0');
      const sampleStart = parseFloat(parsed.header.SAMPLESTART || '30');
      // decodeAudioData necesita un ArrayBuffer detachable: copia explícita
      // del Uint8Array del ZIP para no romper su buffer subyacente.
      const audioBytes = new Uint8Array(audio.data);
      const audioBlob = new Blob([audioBytes], { type: 'audio/mpeg' });
      const ctx2 = ensureAudioCtx();
      const decoded = await ctx2.decodeAudioData(audioBytes.buffer.slice(audioBytes.byteOffset, audioBytes.byteOffset + audioBytes.byteLength));
      const audioName = audio.name.split('/').pop();
      await dbAdd({
        title: parsed.header.TITLE || baseName,
        artist: parsed.header.ARTIST || folder.split('/').pop() || 'Unknown',
        audioBlob,
        audioName,
        sscText,
        bpm, offsetSec,
        duration: decoded.duration,
        sampleStart,
        charts: parsed.charts.map(c => {
          const stepType = (c.STEPSTYPE || 'dance-single');
          const numLanes = (typeof lanesFromStepType === 'function') ? lanesFromStepType(stepType) : 4;
          const emptyRow = '0'.repeat(numLanes);
          return {
            name: c.DIFFICULTY || 'Edit',
            key: (c.DIFFICULTY || 'edit').toLowerCase(),
            rating: parseInt(c.METER || '1') || 1,
            count: (c.NOTES || '').split('\n').filter(r => r.length >= numLanes && r !== emptyRow).length,
            stepType, numLanes
          };
        }),
        tags: [],
        addedAt: Date.now()
      });
      imported++;
      status.textContent = `Restaurando ${imported}/${toProcess.length}...`;
    } catch (err) {
      skipped++;
      if (err && err.name === 'QuotaExceededError') quotaHit = true;
      console.warn('Error restaurando carpeta (formato pack):', folder, err);
    }
  }
  if (quotaHit) {
    status.innerHTML = `<span style="color:var(--color-warning)">⚠️ Almacenamiento lleno tras restaurar ${imported} canciones. Libera espacio y reintenta.</span>`;
  } else {
    const skipMsg = skipped ? ` · ${skipped} omitida${skipped === 1 ? '' : 's'}` : '';
    status.innerHTML = `<span style="color:var(--color-success)">✓ ${imported} canción${imported === 1 ? '' : 'es'} restaurada${imported === 1 ? '' : 's'} (formato pack StepMania / autostepper)${skipMsg}</span>`;
  }
  if (typeof refreshLibrary === 'function' && typeof currentScreen !== 'undefined' && currentScreen === 'library') refreshLibrary();
}

// Valida la forma del metadata.json de una copia de seguridad. Es una función
// pura a propósito: el metadata.json lo elige la usuaria y su forma se
// comprueba ANTES de tocar nada (ajustes, biblioteca). Un `songs` que no fuese
// un array (5, {}, null) reventaba el for...of fuera del try/catch por
// canción, dejaba el estado congelado en "Leyendo ZIP..." y, como los ajustes
// se restauraban antes del bucle, los ajustes de la usuaria ya había quedado
// sustituidos por los del fichero manipulado.
function validateBackupMeta(meta) {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) {
    return { ok: false, message: '✗ metadata.json malformado' };
  }
  if (!Array.isArray(meta.songs)) {
    return { ok: false, message: '✗ metadata.json malformado: la lista de canciones no es válida.' };
  }
  return { ok: true, meta };
}

async function importBackupZip(file) {
  const status = document.getElementById('backupStatus');
  status.textContent = 'Leyendo ZIP...';
  // Todo el cuerpo va protegido: nada de lo que haga el fichero elegido por
  // la usuaria puede dejar la importación a medias con el estado congelado en
  // "Leyendo ZIP...". El catch final pinta el motivo y deja el estado claro.
  try {
    await _importBackupZip(file, status);
  } catch (e) {
    console.error('importBackupZip:', e);
    status.innerHTML = '<span style="color:var(--rosa-500)">✗ No se pudo restaurar la copia de seguridad. ' + escapeHtml(e.message || String(e)) + '</span>';
  }
}

async function _importBackupZip(file, status) {
  const buf = new Uint8Array(await file.arrayBuffer());
  let entries;
  try { entries = readZip(buf); }
  // Dos capas sobre el mensaje de error. Una, readZip ya no intercala el
  // nombre de la entrada del ZIP (viene del archivo que elige la usuaria), así
  // que el texto es fijo. Dos, por si algún lector futuro vuelve a incluirlo,
  // el mensaje pasa por escapeHtml antes de pintarse en la página: sin esto,
  // un ZIP manipulado inyectaba HTML y con él script.
  catch (e) { status.innerHTML = `<span style="color:var(--rosa-500)">✗ ${escapeHtml(e.message || String(e))}</span>`; return; }
  const dec = new TextDecoder();
  const metaEntry = entries.find(e => e.name === 'metadata.json');
  // Fallback: si no hay metadata.json, podría ser un ZIP del autostepper, un
  // pack StepMania nativo, o un backup viejo. Reintentamos por estructura.
  if (!metaEntry) return _smImportSscPackLayout(entries, status);
  let meta;
  try { meta = JSON.parse(dec.decode(metaEntry.data)); }
  catch (e) { status.innerHTML = '<span style="color:var(--rosa-500)">✗ metadata.json malformado</span>'; return; }
  // El metadata.json lo elige la usuaria, así que se comprueba su forma ANTES
  // de tocar nada (ver validateBackupMeta).
  const check = validateBackupMeta(meta);
  if (!check.ok) {
    status.innerHTML = `<span style="color:var(--rosa-500)">${check.message}</span>`;
    return;
  }
  // Restore settings (overwrite — backup is source of truth). Solo se copian
  // las claves y valores que el motor sabe usar: un `settings` manipulado
  // dejaba los ajustes corruptos en localStorage y rompía el cuadro de
  // Ajustes (un string donde el motor espera un número).
  const importedSettings = sanitizeImportedSettings(meta.settings);
  if (Object.keys(importedSettings).length) {
    Object.assign(settings, importedSettings);
    saveSettings();
  }
  let imported = 0;
  let runsSkipped = 0;
  let runsLuchar = 0;
  let songsSkipped = 0;
  for (const songMeta of meta.songs) {
    // Una canción corrupta no puede tumbar la importación entera: el error se
    // anota y se sigue con la siguiente. Antes, una excepción salía del
    // `importBackupZip` sin que nadie la capturara (el listener del input no
    // hace await ni catch), dejando la biblioteca a medias y el estado
    // congelado en "Leyendo ZIP...".
    try {
      const audioEntry = entries.find(e => e.name === songMeta.audioPath);
      const sscEntry   = entries.find(e => e.name === songMeta.sscPath);
      // Si al ZIP le faltan los archivos de la canción, esta no se puede
      // restaurar. Se cuenta para que el mensaje final no prometa una
      // restauración completa que no lo es.
      if (!audioEntry || !sscEntry) { songsSkipped++; continue; }
      const audioBlob = new Blob([audioEntry.data]);
      const sscText = dec.decode(sscEntry.data);
      // Insert as new row (autoIncrement); ignore the original id to avoid
      // collisions. New id is what dbAdd returns.
      const newId = await dbAdd({
        // El título, el artista y el nombre del audio llegan de un fichero que
        // elige la usuaria: se normalizan a texto acotado. Sin esto, un
        // `title` que fuese un objeto se guardaba tal cual en IndexedDB y
        // reventaba el render de la biblioteca, dejando la canción sin poder
        // borrar desde la interfaz.
        title: normalizeImportedText(songMeta.title),
        artist: normalizeImportedText(songMeta.artist, 80),
        audioBlob, audioName: normalizeImportedText(songMeta.audioName, 120),
        sscText,
        bpm: Number.isFinite(+songMeta.bpm) ? +songMeta.bpm : 120,
        offsetSec: Number.isFinite(+songMeta.offsetSec) ? +songMeta.offsetSec : 0,
        duration: Number.isFinite(+songMeta.duration) ? +songMeta.duration : 0,
        sampleStart: Number.isFinite(+songMeta.sampleStart) ? +songMeta.sampleStart : 30,
        charts: normalizeImportedCharts(songMeta.charts),
        addedAt: songMeta.addedAt || Date.now()
      });
      // Restaurar puntuaciones — formato v2 usa `runs[]`. Backups v1 traen
      // `scores[]` (sin nombre de jugador): los ignoramos por decisión del
      // producto (wipe limpio en la migración a v4). Si en el futuro se quiere
      // revivirlos, aquí va el loop convirtiendo cada score a un run con
      // playerName='Anónimo'.
      if (Array.isArray(songMeta.runs)) {
        for (const run of songMeta.runs) {
          // Cada run va protegido: un run con datos inválidos no puede dejar sin
          // puntuaciones al resto ni abortar la importación.
          try {
            // El `id` del backup se descarta. El store de runs usa autoincrement,
            // así que un id repetido hace fallar `add` con ConstraintError.
            const { id: _discardedRunId, ...runData } = run;
            // Los numéricos se coaccionan y el juego se valida dentro de
            // runImportado: llegan de un fichero que elige la usuaria y se
            // pintan sin escapar en la Biblioteca y los rankings.
            const normalizado = runImportado(runData, newId);
            if (!normalizado) { runsLuchar++; continue; }
            await dbRunAdd(normalizado);
          } catch (runErr) {
            runsSkipped++;
            console.warn('Puntuación no restaurada de "' + (songMeta.title || '?') + '":', runErr);
          }
        }
      } else if (Array.isArray(songMeta.scores) && songMeta.scores.length) {
        console.info(`backup v1: descartando ${songMeta.scores.length} scores antiguos de "${songMeta.title}" (sin nombre de jugador, ya no compatibles)`);
      }
      imported++;
      status.textContent = `Restaurando ${imported}/${meta.songs.length}...`;
    } catch (songErr) {
      songsSkipped++;
      console.warn('Canción no restaurada de la copia de seguridad:', songErr);
    }
  }
  const avisos = [];
  if (songsSkipped) avisos.push(`${songsSkipped} canción${songsSkipped === 1 ? '' : 'es'} no restaurada${songsSkipped === 1 ? '' : 's'}`);
  if (runsSkipped) avisos.push(`${runsSkipped} puntuación${runsSkipped === 1 ? '' : 'es'} sin restaurar`);
  if (runsLuchar) avisos.push(`${runsLuchar} puntuación${runsLuchar === 1 ? '' : 'es'} de Luchar sin restaurar (van en la copia de Luchar)`);
  const avisoTxt = avisos.length ? ` · ${avisos.join(' · ')}` : '';
  status.innerHTML = `<span style="color:${avisos.length ? 'var(--color-warning)' : 'var(--color-success)'}">✓ ${imported} canciones restauradas${avisoTxt}</span>`;
  // Refresh UI if we're on library
  if (typeof refreshLibrary === 'function' && currentScreen === 'library') refreshLibrary();
}

// Bind hidden file input for import
// El guard `typeof document` deja el módulo importable desde Node (las
// pruebas de Vitest), donde no existe DOM. En el navegador se comporta igual
// que antes.
if (typeof document !== 'undefined') {
  document.getElementById('backupRestoreInput')?.addEventListener('change', e => {
    const f = e.target.files[0];
    // `importBackupZip` ya captura sus propios errores, pero el .catch evita
    // que una promesa rechazada quede sin manejar.
    if (f) importBackupZip(f).catch(err => console.error('importBackupZip:', err));
    e.target.value = '';
  });
}

// ----- Doble export CJS para tests (Vitest) ---------------------------------
// Solo las funciones puras: la lectura del ZIP, los accesos a IndexedDB y el
// DOM no son testeables en Node.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    normalizeImportedCharts,
    validateBackupMeta,
    runImportado
  };
}
