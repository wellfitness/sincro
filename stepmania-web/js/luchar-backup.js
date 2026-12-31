// ============================================================================
//  LUCHAR — copia de seguridad propia.
//
//  Luchar tiene su propia base de datos, así que su copia también es suya: un
//  ZIP con el índice de canciones, su audio, sus coreografías y sus partidas.
//  No comparte formato con las copias de baile ni de guitarra, para que
//  importar una de ellas aquí no meta datos que no son del modo.
//
//  Lo que se puede comprobar sin navegador (empaquetar y leer) vive aquí y se
//  prueba en Node; el guardado en la base de datos lo hace la página de «Mis
//  canciones».
// ============================================================================
(function () {
const APP = 'sincro-luchar';
const VERSION_COPIA = 1;
const MAX_CANCIONES = 5000, MAX_PARTIDAS = 200000;
const NIVELES = ['suave', 'normal', 'intenso'];
const TIPOS = {
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.flac': 'audio/flac',
  '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.opus': 'audio/opus', '.webm': 'audio/webm',
};
const codificar = (valor) => new TextEncoder().encode(JSON.stringify(valor));
const decodificar = (datos) => JSON.parse(new TextDecoder().decode(datos));

// En el navegador los módulos de Luchar se cargan antes y dejan sus objetos
// en window; en Node se cargan con require. El guard comprueba que estoy en
// Node, igual que en luchar-db.js.
function _dependencias() {
  if (typeof window !== 'undefined' && window.LucharMusica && window.LucharDB) return { musica: window.LucharMusica, db: window.LucharDB };
  if (typeof require === 'function' && typeof module !== 'undefined') return { musica: require('./luchar-musica.js'), db: require('./luchar-db.js') };
  throw new Error('luchar-backup.js necesita luchar-musica.js y luchar-db.js');
}

// Extensión del archivo de audio, solo con letras y números: el nombre que
// acaba dentro del ZIP sale de aquí y no puede llevar rutas ni caracteres
// raros. Lo que no encaje va como '.bin'.
function extension(nombre) {
  const m = /\.[a-z0-9]{1,6}$/.exec(String(nombre == null ? '' : nombre).toLowerCase());
  return m ? m[0] : '.bin';
}

// Prepara los archivos del ZIP. Las canciones sin audio guardado no pueden
// jugar, así que no viajan, y sus partidas tampoco.
async function empaquetarCopia({ canciones = [], partidas = [], ahora = Date.now() } = {}) {
  const archivos = [], indice = [], omitidas = [], ids = new Set();
  for (const c of Array.isArray(canciones) ? canciones : []) {
    const titulo = (c && c.title) || 'Sin título';
    if (!c || !Number.isInteger(c.id)) { omitidas.push({ titulo, motivo: 'No se puede identificar la canción.' }); continue; }
    if (!c.audioBlob || typeof c.audioBlob.arrayBuffer !== 'function') { omitidas.push({ titulo, motivo: 'No tiene audio guardado.' }); continue; }
    const bytes = new Uint8Array(await c.audioBlob.arrayBuffer());
    if (!bytes.length) { omitidas.push({ titulo, motivo: 'El audio guardado está vacío.' }); continue; }
    const { id, audioBlob, ...meta } = c;
    const nombre = `audio/${id}${extension(c.audioName)}`;
    indice.push({ ...meta, id, audio: nombre });
    archivos.push({ name: nombre, data: bytes });
    ids.add(id);
  }
  const runs = (Array.isArray(partidas) ? partidas : []).filter((p) => p && ids.has(p.songId));
  return {
    archivos: [
      { name: 'meta.json', data: codificar({ app: APP, version: VERSION_COPIA, exportedAt: ahora, canciones: indice.length, partidas: runs.length }) },
      { name: 'canciones.json', data: codificar(indice) },
      ...archivos,
      { name: 'partidas.json', data: codificar(runs) },
    ],
    omitidas,
  };
}

// Lee los archivos de un ZIP y devuelve lo que se puede importar. Lo que no
// es una copia de Luchar, o no se puede leer, lanza un error con un texto
// para quien lo está usando; lo que es una canción suelta que no cuadra se
// omite con su motivo y el resto se importa igual.
function leerCopia(archivos) {
  const { musica, db } = _dependencias();
  const porNombre = new Map((Array.isArray(archivos) ? archivos : []).map((a) => [a && a.name, a && a.data]));
  const leer = (nombre) => { try { return decodificar(porNombre.get(nombre)); } catch (e) { return null; } };
  const meta = leer('meta.json');
  if (!meta || meta.app !== APP) throw new Error('Este archivo no es una copia de Luchar.');
  if (!(+meta.version <= VERSION_COPIA)) throw new Error('Esta copia es de una versión más nueva de Sincro. Actualiza la página y vuelve a intentarlo.');
  const indice = leer('canciones.json');
  if (!Array.isArray(indice)) throw new Error('La copia no trae la lista de canciones.');
  if (indice.length > MAX_CANCIONES) throw new Error('La copia trae demasiadas canciones.');
  const runs = leer('partidas.json');
  if (runs !== null && !Array.isArray(runs)) throw new Error('La copia no trae bien las partidas.');
  if (runs && runs.length > MAX_PARTIDAS) throw new Error('La copia trae demasiadas partidas.');

  const canciones = [], omitidas = [], ids = new Set(), audios = new Set();
  for (const item of indice) {
    const titulo = item && typeof item.title === 'string' && item.title ? item.title : 'Sin título';
    if (!item || typeof item !== 'object' || Array.isArray(item) || !Number.isInteger(item.id)) { omitidas.push({ titulo, motivo: 'No se puede identificar la canción.' }); continue; }
    const bytes = typeof item.audio === 'string' && item.audio.startsWith('audio/') ? porNombre.get(item.audio) : null;
    if (!(bytes instanceof Uint8Array) || !bytes.length) { omitidas.push({ titulo, motivo: 'Falta su audio en la copia.' }); continue; }
    // Cada canción trae su identificador y su audio. Si se repiten, el archivo está
    // manipulado y un solo audio podría llenar el navegador de copias.
    if (ids.has(item.id) || audios.has(item.audio)) { omitidas.push({ titulo, motivo: 'Está repetida en la copia.' }); continue; }
    // Las coreografías se validan enteras: la que no cuadre se descarta y el
    // juego la generará al vuelo, como con una canción sin coreografía.
    const coreos = {};
    for (const nivel of NIVELES) {
      const coreo = musica.desempaquetarCoreografia(item.coreos && item.coreos[nivel]);
      // Conserva si es de un reparto anterior, para que el juego la vuelva a crear.
      if (coreo) coreos[nivel] = musica.empaquetarCoreografia(coreo, item.coreos[nivel].version === musica.VERSION_COREO ? musica.VERSION_COREO : 1);
    }
    const cancion = db.normalizarCancion({ ...item, coreos });
    canciones.push({ idOriginal: item.id, cancion, audio: { nombre: item.audio, bytes, tipo: TIPOS[extension(item.audio)] || 'application/octet-stream' } });
    ids.add(item.id); audios.add(item.audio);
  }
  const partidas = (runs || []).filter((p) => p && typeof p === 'object' && !Array.isArray(p) && ids.has(p.songId)).map((p) => ({ songId: p.songId, datos: p }));
  return { meta, canciones, partidas, omitidas };
}

const api = { APP, VERSION_COPIA, MAX_CANCIONES, MAX_PARTIDAS, empaquetarCopia, leerCopia };
if (typeof window !== 'undefined') window.LucharBackup = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
