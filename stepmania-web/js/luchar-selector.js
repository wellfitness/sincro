// ============================================================================
//  LUCHAR — selector de canciones: filtros, orden y «al azar».
//
//  Todo lo que decide qué canciones se ven y en qué orden vive aquí, sin DOM,
//  para poder probarlo en Node. La lista la pinta `luchar.js`.
// ============================================================================
(function () {
const ORDENES = [
  { valor: 'titulo-asc', etiqueta: 'Título (A-Z)' },
  { valor: 'titulo-desc', etiqueta: 'Título (Z-A)' },
  { valor: 'artista-asc', etiqueta: 'Artista (A-Z)' },
  { valor: 'artista-desc', etiqueta: 'Artista (Z-A)' },
  { valor: 'recientes', etiqueta: 'Añadidas hace poco' },
  { valor: 'antiguas', etiqueta: 'Añadidas primero' },
  { valor: 'bpm-asc', etiqueta: 'Tempo: de lento a rápido' },
  { valor: 'bpm-desc', etiqueta: 'Tempo: de rápido a lento' },
  { valor: 'duracion-asc', etiqueta: 'Duración: de corta a larga' },
  { valor: 'duracion-desc', etiqueta: 'Duración: de larga a corta' },
];
const ORDEN_POR_DEFECTO = 'titulo-asc';

// En el navegador scores.js se carga antes y deja sus helpers como globales;
// en Node se carga con require. El guard comprueba que estoy en Node, igual
// que en luchar-db.js y luchar-generador.js.
function _normalizar() {
  if (typeof normalizeSearchText === 'function') return normalizeSearchText;
  if (typeof require === 'function' && typeof module !== 'undefined') return require('./scores.js').normalizeSearchText;
  throw new Error('luchar-selector.js necesita scores.js para buscar canciones');
}

const texto = (v) => String(v == null ? '' : v);
const numero = (v) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : null);
const completa = (c) => numero(c && c.bpm) !== null && numero(c && c.duration) !== null;

// Título y artista se buscan sin tildes ni mayúsculas, y tienen que cumplirse
// los dos. El nivel solo deja pasar las canciones que tienen coreografía
// guardada para ese nivel.
function filtrarCanciones(canciones, filtro) {
  const lista = Array.isArray(canciones) ? canciones : [];
  const f = filtro && typeof filtro === 'object' ? filtro : {};
  const normalizar = _normalizar();
  const titulo = normalizar(f.titulo), artista = normalizar(f.artista), nivel = typeof f.nivel === 'string' ? f.nivel : '';
  return lista.filter((c) => {
    if (!c) return false;
    if (titulo && !normalizar(c.title).includes(titulo)) return false;
    if (artista && !normalizar(c.artist).includes(artista)) return false;
    if (nivel && !(c.coreos && c.coreos[nivel])) return false;
    return true;
  });
}

// Devuelve una lista nueva: la original no se toca. Las canciones a las que
// les falta el tempo o la duración van siempre al final, en el orden en el
// que venían, porque sin esos datos no se pueden ordenar por ellos.
function ordenarCanciones(canciones, orden) {
  const lista = (Array.isArray(canciones) ? canciones : []).filter((c) => !!c);
  const completas = lista.filter(completa), incompletas = lista.filter((c) => !completa(c));
  const porDefecto = ORDEN_POR_DEFECTO;
  const comparador = COMPARADORES[orden] || COMPARADORES[porDefecto];
  return completas.slice().sort(comparador).concat(incompletas);
}

const porTexto = (campo, descendente) => (a, b) => {
  const r = texto(a[campo]).localeCompare(texto(b[campo]), 'es');
  return descendente ? -r : r;
};
const porNumero = (campo, descendente) => (a, b) => {
  const r = (numero(a[campo]) || 0) - (numero(b[campo]) || 0);
  return descendente ? -r : r;
};
const COMPARADORES = {
  'titulo-asc': porTexto('title', false),
  'titulo-desc': porTexto('title', true),
  'artista-asc': porTexto('artist', false),
  'artista-desc': porTexto('artist', true),
  recientes: porNumero('addedAt', true),
  antiguas: porNumero('addedAt', false),
  'bpm-asc': porNumero('bpm', false),
  'bpm-desc': porNumero('bpm', true),
  'duracion-asc': porNumero('duration', false),
  'duracion-desc': porNumero('duration', true),
};

const cancionesVisibles = (canciones, filtro, orden) => ordenarCanciones(filtrarCanciones(canciones, filtro), orden);

// Una de las canciones, al azar. `rnd` se puede pasar para probar.
function elegirAlAzar(canciones, rnd = Math.random) {
  const lista = Array.isArray(canciones) ? canciones.filter((c) => !!c) : [];
  if (!lista.length) return null;
  return lista[Math.min(lista.length - 1, Math.max(0, Math.floor(rnd() * lista.length)))];
}

// La mejor partida de cada canción y nivel, con la clave `id:nivel`. En un
// empate manda quien la consiguió antes, como en los rankings.
const gana = (a, b) => a.score > b.score || (a.score === b.score && (a.playedAt || 0) < (b.playedAt || 0));
function mejoresMarcas(partidas) {
  const mejores = new Map();
  for (const p of Array.isArray(partidas) ? partidas : []) {
    const clave = `${p.songId}:${texto(p.chartKey).replace(/^luchar-/, '')}`, previa = mejores.get(clave);
    if (!previa || gana(p, previa)) mejores.set(clave, p);
  }
  return mejores;
}

// Quién lidera cada canción, con su mejor partida de cualquier nivel.
function lideres(partidas) {
  const mejores = new Map();
  for (const p of mejoresMarcas(partidas).values()) if (!mejores.has(p.songId) || gana(p, mejores.get(p.songId))) mejores.set(p.songId, p);
  return mejores;
}

const api = { ORDENES, ORDEN_POR_DEFECTO, filtrarCanciones, ordenarCanciones, cancionesVisibles, elegirAlAzar, mejoresMarcas, lideres };
if (typeof window !== 'undefined') window.LucharSelector = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
