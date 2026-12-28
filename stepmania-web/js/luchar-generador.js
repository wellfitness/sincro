// ============================================================================
//  LUCHAR — piezas puras del generador de coreografías.
//
//  Lo que se puede comprobar sin navegador vive aquí y se prueba en Node: qué
//  parte del audio se analiza, qué archivos se admiten, cuándo una canción ya
//  está en la librería y cuántos movimientos trae una coreografía. Lo demás
//  (decodificar, analizar, guardar y pintar) está en luchar-autostepper.js.
// ============================================================================
(function () {
// Tope absoluto: el juego y la base de datos no aceptan canciones de más de
// una hora, así que «canción completa» también se queda ahí.
const MAX_SEGUNDOS = 3600;
const DURACIONES = [
  { id: 'corta', etiqueta: '1:30', seg: 90 },
  { id: 'media', etiqueta: '2:30', seg: 150 },
  { id: 'larga', etiqueta: '4:00', seg: 240 },
  { id: 'completa', etiqueta: 'Canción completa', seg: MAX_SEGUNDOS },
];
const DURACION_POR_DEFECTO = 'media';
const EXTENSIONES = ['.mp3', '.wav', '.ogg', '.oga', '.flac', '.m4a', '.aac', '.opus', '.webm'];

// Segundos que se analizan (y que luego reproduce el juego) y si el audio
// original dura más. Una duración de audio que no es válida devuelve 0: quien
// llama decide qué hacer, que es avisar en la fila del archivo.
function duracionAnalizada(duracionAudio, id) {
  const audio = Number.isFinite(+duracionAudio) && +duracionAudio > 0 ? +duracionAudio : 0;
  const elegida = DURACIONES.find((d) => d.id === id) || DURACIONES.find((d) => d.id === DURACION_POR_DEFECTO);
  const seg = Math.min(audio, elegida.seg, MAX_SEGUNDOS);
  return { seg, recortada: audio > seg };
}

// Semilla de la coreografía: el mismo archivo da siempre la misma, así que
// volver a crearla no cambia la partida.
function semillaDeArchivo(nombre, tamano) {
  return `archivo:${String(nombre == null ? '' : nombre)}:${Number.isFinite(+tamano) ? +tamano : 0}`;
}

// En el navegador scores.js se carga antes y deja sus helpers como globales;
// en Node se carga con require. El guard comprueba que estoy en Node, igual
// que en luchar-db.js.
function _normalizar() {
  if (typeof normalizeSearchText === 'function') return normalizeSearchText;
  if (typeof require === 'function' && typeof module !== 'undefined') return require('./scores.js').normalizeSearchText;
  throw new Error('luchar-generador.js necesita scores.js para comparar canciones');
}

// ¿Ya hay en la librería una canción con este título y este artista? Se
// comparan sin tildes ni mayúsculas. El artista que falta y la marca
// 'Unknown' cuentan como el mismo. Sin título no hay duplicado: todas las
// canciones sin título se parecerían entre sí.
function esDuplicada(canciones, titulo, artista) {
  if (!Array.isArray(canciones)) return false;
  const normalizar = _normalizar();
  const marca = (a) => { const s = normalizar(a); return s === 'unknown' ? '' : s; };
  const t = normalizar(titulo), a = marca(artista);
  if (!t) return false;
  return canciones.some((c) => c && normalizar(c.title) === t && marca(c.artist) === a);
}

// El selector de archivos ya filtra por tipo, pero arrastrar o «todos los
// archivos» pueden colar cualquier cosa: esto decide qué se acepta.
function esAudio(nombre, tipo) {
  if (typeof tipo === 'string' && /^audio\//i.test(tipo.trim())) return true;
  const m = String(nombre == null ? '' : nombre).match(/\.[^.]+$/);
  return !!m && EXTENSIONES.includes(m[0].toLowerCase());
}

function resumenCoreografia(coreo) {
  const lista = (v) => (Array.isArray(v) ? v : []);
  return { notas: lista(coreo && coreo.notas).length, barras: lista(coreo && coreo.barras).length, minas: lista(coreo && coreo.minas).length };
}

// Tempo escrito a mano. Vacío es detectarlo; fuera de 40 a 240 no vale, como en
// el generador de Bailar.
const TEMPO_MIN = 40, TEMPO_MAX = 240;
function leerTempo(valor) {
  const s = String(valor == null ? '' : valor).trim().replace(',', '.');
  if (!s) return { valido: true, bpm: null };
  const bpm = Number(s), valido = bpm >= TEMPO_MIN && bpm <= TEMPO_MAX;
  return { valido, bpm: valido ? bpm : null };
}

const api = { MAX_SEGUNDOS, DURACIONES, DURACION_POR_DEFECTO, EXTENSIONES, duracionAnalizada, semillaDeArchivo, esDuplicada, esAudio, resumenCoreografia, leerTempo };
if (typeof window !== 'undefined') window.LucharGenerador = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
