(function () {
// ============================================================================
//  LUCHAR — crear coreografías.
//
//  De un archivo de audio a una canción de la librería de Luchar: se lee el
//  ritmo, se generan los tres niveles y se guarda todo (audio incluido) en la
//  base de datos propia del modo. La coreografía guardada trae todos los
//  movimientos; al jugar se quitan los que la usuaria desactive.
//
//  Todo va dentro de una función para no pisar nombres globales de Sincro.
// ============================================================================
const { DURACION_POR_DEFECTO, duracionAnalizada, semillaDeArchivo, esDuplicada, esAudio, resumenCoreografia, leerTempo } = window.LucharGenerador;
const { detectarPulso, crearCancion, crearCoreografia, empaquetarCoreografia } = window.LucharMusica;
const { NIVELES } = window.LucharDB;
const { Aviso } = window.LucharAvisos;
const { guardarAjuste } = window.LucharAjustes;
const TODO = { patadas: true, esquivar: true, agacharse: true, saltar: true, trampas: true };
const NOMBRE_NIVEL = { suave: 'Suave', normal: 'Normal', intenso: 'Intenso' };
const NOMBRE_DENSIDAD = { suave: 'pocos golpes', normal: 'golpes normales', intenso: 'muchos golpes' };

const $ = (id) => document.getElementById(id);
// Cada archivo de la cola: { file, nombre, tamano, estado, titulo, artista,
// duplicada, leida, detalle, tempo (escrito a mano), id (ya guardada), densidad, bpm, seg, total, recortada, resumen, audioFlags }.
let cola = [], biblioteca = [], creando = false, cancelar = false;

const avisar = (t) => { $('estado').textContent = t; };
const duracionElegida = () => (document.querySelector('[name=duracion]:checked') || {}).value || DURACION_POR_DEFECTO;
const densidadElegida = () => (document.querySelector('[name=densidad]:checked') || {}).value || 'normal';
const sinExtension = (nombre) => nombre.replace(/\.[^.]+$/, '').trim() || 'Sin título';
const megas = (bytes) => `${(bytes / 1048576).toFixed(1)} MB`;

// Vista de la parte del audio que se va a jugar, sin copiar muestras: el
// detector de saltos de volumen solo usa la frecuencia, el número de canales
// y getChannelData. Así el aviso no señala saltos que el juego nunca reproduce.
function recorte(buffer, seg) {
  const n = Math.min(buffer.length, Math.round(seg * buffer.sampleRate));
  return { sampleRate: buffer.sampleRate, numberOfChannels: buffer.numberOfChannels, getChannelData: (c) => buffer.getChannelData(c).subarray(0, n) };
}

function motivo(e) {
  if (e instanceof Aviso) return e.message;
  if (e && e.name === 'QuotaExceededError') return 'No hay sitio suficiente en el navegador para guardar esta canción.';
  return 'No he podido crear la coreografía de este archivo. Prueba con otro o vuelve a intentarlo.';
}

function textoDetalle(f) {
  if (f.estado === 'error') return f.detalle;
  if (f.estado === 'creando') return 'Creando la coreografía…';
  if (f.estado === 'hecha') {
    const golpes = NIVELES.map((n) => `${NOMBRE_NIVEL[n]} ${f.resumen[n].notas} golpes`).join(', ');
    const parte = f.recortada ? `${formatTime(f.seg)} de ${formatTime(f.total)}` : formatTime(f.seg);
    const salto = f.audioFlags && f.audioFlags.hasLevelJump ? ' · ⚠️ salto de volumen' : '';
    return `Guardada: ${f.titulo}${f.artista ? ' — ' + f.artista : ''} · ${Math.round(f.bpm)} pulsos por minuto · ${parte} · ${NOMBRE_DENSIDAD[f.densidad]} · ${golpes}${salto}`;
  }
  const quien = f.titulo ? ` · ${f.titulo}${f.artista ? ' — ' + f.artista : ''}` : '';
  const repetida = f.duplicada ? ' · ⚠️ Ya tienes esta canción en tu librería' : '';
  return `Pendiente · ${megas(f.tamano)}${quien}${repetida}`;
}

function fila(f) {
  const li = document.createElement('li');
  li.dataset.estado = f.estado;
  const nombre = document.createElement('span');
  nombre.textContent = f.nombre;
  const botones = document.createElement('span');
  botones.className = 'botones';
  if (f.estado === 'pendiente') {
    // Va en cada fila porque cada canción tiene el suyo.
    const etiqueta = document.createElement('label'), tempo = document.createElement('input');
    tempo.type = 'text'; tempo.inputMode = 'decimal'; tempo.maxLength = 6; tempo.placeholder = 'Automático';
    tempo.value = f.tempo; tempo.disabled = creando; tempo.className = 'tempo';
    tempo.title = 'Déjalo vacío para que Sincro lo detecte. Admite de 40 a 240 pulsos por minuto.';
    if (!leerTempo(f.tempo).valido) tempo.setAttribute('aria-invalid', 'true');
    tempo.addEventListener('input', () => { f.tempo = tempo.value; tempo.removeAttribute('aria-invalid'); });
    etiqueta.append('Tempo ', tempo);
    etiqueta.className = 'etiqueta-tempo';
    botones.append(etiqueta);
  }
  if (f.estado === 'hecha') {
    const jugar = document.createElement('button');
    jugar.type = 'button'; jugar.className = 'action-btn';
    jugar.textContent = '🥊 Jugar';
    jugar.disabled = creando;
    jugar.setAttribute('aria-label', `Jugar ${f.titulo}`);
    jugar.addEventListener('click', () => { guardarAjuste('cancionId', f.id); window.location.href = 'luchar.html'; });
    botones.append(jugar);
  }
  const quitar = document.createElement('button');
  quitar.type = 'button';
  quitar.className = 'action-btn secondary';
  quitar.textContent = 'Quitar';
  quitar.disabled = creando;
  quitar.setAttribute('aria-label', `Quitar ${f.nombre}`);
  quitar.addEventListener('click', () => { cola = cola.filter((x) => x !== f); pintar(); });
  const detalle = document.createElement('span');
  detalle.className = 'detalle';
  detalle.textContent = textoDetalle(f);
  botones.append(quitar);
  li.append(nombre, botones, detalle);
  return li;
}

function pintar() {
  $('cola').replaceChildren(...cola.map(fila));
  $('sinArchivos').hidden = cola.length > 0;
  $('archivos').disabled = creando;
  document.querySelectorAll('[name=densidad], [name=duracion]').forEach((r) => { r.disabled = creando; });
  $('crear').disabled = creando || !cola.some((f) => f.estado === 'pendiente');
  $('cancelar').hidden = !creando; $('vaciar').hidden = creando;
  // Cada paso aparece cuando hace falta: elegir al añadir música y jugar al terminar.
  $('pasoGolpes').hidden = !cola.some((f) => f.estado === 'pendiente' || f.estado === 'creando');
  $('listo').hidden = creando || !cola.some((f) => f.estado === 'hecha');
}

// Los metadatos se leen al añadir el archivo, sin decodificar el audio: así
// el título y el artista se ven antes de crear nada y se puede avisar de las
// repetidas con tiempo de quitar el archivo de la cola.
async function leerMetadatos() {
  for (const f of cola) {
    if (f.estado !== 'pendiente' || f.leida) continue;
    f.leida = true;
    try {
      const meta = await AudioMetadata.extractMetadata(f.file);
      f.titulo = (meta.title || '').trim() || sinExtension(f.nombre);
      f.artista = (meta.artist || '').trim();
    } catch (e) {
      console.warn('No se han podido leer los metadatos:', e);
      f.titulo = sinExtension(f.nombre);
    }
    f.duplicada = esDuplicada(biblioteca, f.titulo, f.artista);
    pintar();
  }
}

function anadir(lista) {
  if (creando) return;
  for (const file of lista) {
    const f = { file, nombre: file.name, tamano: file.size, estado: 'pendiente', titulo: '', artista: '', tempo: '', duplicada: false, leida: false, detalle: '' };
    if (!esAudio(file.name, file.type)) { f.estado = 'error'; f.detalle = 'No parece un archivo de audio, así que no se ha añadido.'; }
    cola.push(f);
  }
  avisar('');
  pintar();
  leerMetadatos();
}

async function crearUna(f) {
  const meta = await AudioMetadata.extractMetadata(f.file);
  const titulo = (meta.title || '').trim() || sinExtension(f.nombre);
  const artista = (meta.artist || '').trim();
  let buffer;
  try { buffer = await AudioPipeline.decodeFile(f.file); }
  catch (e) { console.warn('decodeAudioData:', e); throw new Aviso('Tu navegador no puede reproducir este archivo de audio.'); }
  const { seg, recortada } = duracionAnalizada(buffer.duration, duracionElegida());
  if (!(seg > 0)) throw new Aviso('No he podido leer la duración de este archivo.');
  const densidad = densidadElegida(), pulso = detectarPulso(buffer, seg, leerTempo(f.tempo).bpm);
  const cancion = crearCancion({ id: semillaDeArchivo(f.nombre, f.tamano), nombre: titulo, buffer, bpm: pulso.bpm, inicio: pulso.inicio, dur: seg, densidad });
  const coreos = {}, resumen = {};
  for (const nivel of NIVELES) {
    coreos[nivel] = empaquetarCoreografia(crearCoreografia(cancion, nivel, TODO, 'guardada'));
    resumen[nivel] = resumenCoreografia(coreos[nivel]);
  }
  if (!NIVELES.some((n) => resumen[n].notas > 0)) throw new Aviso('Esta canción es demasiado corta o no se le nota el ritmo, así que no hay golpes que poner.');
  let audioFlags = null;
  try { audioFlags = AudioPipeline.detectLevelJump(recorte(buffer, seg)); }
  catch (e) { console.warn('detectLevelJump (no bloqueante):', e); }
  const id = await LucharDB.guardarCancion({
    densidad, title: titulo, artist: artista, bpm: pulso.bpm, offsetSec: pulso.inicio, duration: seg,
    audioName: f.nombre, audioFlags,
    // Se guarda el archivo tal cual, sin volver a codificarlo. El juego solo
    // reproduce los primeros `seg` segundos.
    audioBlob: f.file.slice(0, f.tamano, f.file.type || 'audio/mpeg'),
    coreos,
  });
  Object.assign(f, { id, densidad, titulo, artista, bpm: pulso.bpm, seg, total: buffer.duration, recortada, resumen, audioFlags });
}

async function crear() {
  if (creando) return;
  const pendientes = cola.filter((f) => f.estado === 'pendiente');
  if (!pendientes.length) { avisar(cola.length ? 'No hay canciones pendientes de crear.' : 'Añade al menos una canción.'); return; }
  const malo = pendientes.find((f) => !leerTempo(f.tempo).valido);
  if (malo) {
    pintar();
    avisar(`El tempo de «${malo.nombre}» tiene que estar entre 40 y 240 pulsos por minuto. Corrígelo o déjalo vacío para que Sincro lo detecte.`);
    document.querySelector('.tempo[aria-invalid]').focus();
    return;
  }
  creando = true; cancelar = false;
  avisar('Creando coreografías…');
  pintar();
  let hechas = 0, fallos = 0;
  $('progreso').max = pendientes.length; $('progreso').value = 0; $('progreso').hidden = false;
  for (const f of pendientes) {
    if (cancelar) break;
    f.estado = 'creando';
    pintar();
    try {
      await crearUna(f);
      f.estado = 'hecha';
      hechas++;
      biblioteca.push({ title: f.titulo, artist: f.artista });
    } catch (e) {
      console.error(e);
      f.estado = 'error';
      f.detalle = `No se ha podido crear: ${motivo(e)}`;
      fallos++;
    }
    // El AudioBuffer decodificado vive en el hilo de audio y el recolector de
    // basura de JavaScript no lo libera: se cierra el contexto para que el
    // navegador lo suelte antes de la siguiente canción.
    try { await AudioPipeline.resetAudioContext(); } catch (e) { console.warn('resetAudioContext:', e); }
    $('progreso').value = hechas + fallos;
    pintar();
    await yieldUI();
  }
  creando = false; $('progreso').hidden = true;
  for (const f of cola) if (f.estado === 'pendiente') f.duplicada = esDuplicada(biblioteca, f.titulo, f.artista);
  pintar();
  const guardadas = hechas ? `${hechas} ${hechas === 1 ? 'canción guardada' : 'canciones guardadas'} en tu librería de Luchar` : 'No se ha guardado ninguna canción';
  const sinCrear = fallos ? `; ${fallos} sin crear` : '';
  avisar(`${cancelar ? 'Creación cancelada. ' : ''}${guardadas}${sinCrear}.`);
}

$('archivos').addEventListener('change', (e) => { anadir([...e.target.files]); e.target.value = ''; });
const zona = $('zona');
zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('encima'); });
zona.addEventListener('dragleave', () => zona.classList.remove('encima'));
zona.addEventListener('drop', (e) => { e.preventDefault(); zona.classList.remove('encima'); anadir([...(e.dataTransfer ? e.dataTransfer.files : [])]); });
$('crear').addEventListener('click', crear);
$('vaciar').addEventListener('click', () => { cola = []; avisar(''); pintar(); $('archivos').focus(); });
$('cancelar').addEventListener('click', () => { cancelar = true; avisar('Cancelando… se terminarán las canciones que ya están en marcha.'); });
// La barra superior no puede usar atributos onclick: la CSP de la página no los permite.
document.querySelector('#topbar .logo').addEventListener('click', () => { window.location.href = 'play.html'; });
$('homeBtn').addEventListener('click', () => { window.location.href = 'play.html'; });
// El aviso de doble clic solo se oculta cuando la página se sirve por http(s).
if (location.protocol === 'http:' || location.protocol === 'https:') $('avisoProtocolo').hidden = true;
pintar();
LucharDB.canciones()
  .then((l) => { biblioteca = l; return leerMetadatos(); })
  .catch((e) => { console.error(e); avisar('No puedo leer tu librería de Luchar. Las canciones repetidas no se avisarán.'); });
if (location.hostname === 'localhost') window.__generador = () => ({ cola: cola.map((f) => ({ nombre: f.nombre, estado: f.estado, titulo: f.titulo, artista: f.artista, duplicada: f.duplicada, detalle: textoDetalle(f) })), biblioteca: biblioteca.map((c) => ({ title: c.title, artist: c.artist, bpm: c.bpm, duration: c.duration })) });
})();
