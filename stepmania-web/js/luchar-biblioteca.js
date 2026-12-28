(function () {
// ============================================================================
//  LUCHAR — Mis canciones: la librería propia del modo y su copia de seguridad.
//
//  Lista lo que hay en la base de datos de Luchar, deja borrar (la canción y
//  sus partidas, en la misma transacción) y exporta o importa la copia de
//  seguridad propia del modo.
// ============================================================================
const { nivelesConCoreografia } = window.LucharDB;
const { empaquetarCopia, leerCopia } = window.LucharBackup;
const { filtrarCanciones, lideres } = window.LucharSelector;
const { guardarAjuste } = window.LucharAjustes;
const NOMBRE_NIVEL = { suave: 'Suave', normal: 'Normal', intenso: 'Intenso' };

const $ = (id) => document.getElementById(id);
const marcadas = new Set();
let canciones = [], visibles = [], partidasPorCancion = new Map(), lider = new Map(), importando = false;

const avisar = (t) => { $('estado').textContent = t; };
const plural = (n, singular, plural) => `${n} ${n === 1 ? singular : plural}`;
const niveles = (c) => {
  const lista = nivelesConCoreografia(c.coreos);
  return lista.length ? lista.map((n) => NOMBRE_NIVEL[n]).join(', ') : 'sin coreografía guardada';
};

function fila(c) {
  const li = document.createElement('li');
  const marca = document.createElement('input');
  marca.type = 'checkbox';
  marca.checked = marcadas.has(c.id);
  marca.setAttribute('aria-label', `Seleccionar ${c.title || 'esta canción'}`);
  marca.addEventListener('change', () => { if (marca.checked) marcadas.add(c.id); else marcadas.delete(c.id); pintarSeleccion(); });
  const titulo = document.createElement('span');
  titulo.className = 'nombre';
  const nombre = document.createElement('span');
  nombre.textContent = c.title || 'Sin título';
  const insignia = document.createElement('span');
  // Cadena ya escapada por core.js: solo marca el salto de volumen.
  insignia.innerHTML = audioFlagBadge(c.audioFlags);
  titulo.append(nombre, insignia);
  const borrar = document.createElement('button');
  borrar.type = 'button';
  borrar.className = 'action-btn secondary borrar';
  borrar.textContent = '🗑';
  borrar.title = 'Borrar';
  borrar.setAttribute('aria-label', `Borrar ${c.title || 'esta canción'}`);
  borrar.addEventListener('click', () => borrarCancion(c, borrar));
  const detalle = document.createElement('span');
  detalle.className = 'detalle';
  const bpm = Number.isFinite(+c.bpm) ? `${Math.round(+c.bpm)} pulsos por minuto` : 'sin tempo';
  const dur = c.duration ? formatTime(c.duration) : 'sin duración';
  const n = partidasPorCancion.get(c.id) || 0;
  detalle.textContent = `${displayArtist(c.artist)} · ${bpm} · ${dur} · ${niveles(c)} · ${plural(n, 'partida', 'partidas')}`;
  const mejor = document.createElement('span'), p = lider.get(c.id);
  mejor.className = p ? 'lider' : 'lider vacio';
  if (p) {
    const quien = document.createElement('b'), letra = document.createElement('span');
    quien.textContent = p.playerName || 'Anónimo';
    letra.className = `grade-pill grade-${p.grade}`; letra.textContent = p.grade || '—';
    mejor.append('👑 ', quien, letra);
    mejor.title = `Mejor marca, ${p.score.toLocaleString('es-ES')} puntos en ${NOMBRE_NIVEL[String(p.chartKey).replace(/^luchar-/, '')] || 'Luchar'}`;
  } else mejor.textContent = 'Sin jugar';
  const jugar = document.createElement('button');
  jugar.type = 'button';
  jugar.className = 'action-btn jugar';
  jugar.textContent = '🥊 Jugar';
  jugar.setAttribute('aria-label', `Jugar ${c.title || 'esta canción'}`);
  jugar.addEventListener('click', () => { guardarAjuste('cancionId', c.id); window.location.href = 'luchar.html'; });
  li.append(marca, titulo, detalle, mejor, jugar, borrar);
  return li;
}

function pintarSeleccion() {
  const n = marcadas.size;
  $('cuantas').textContent = n ? plural(n, 'seleccionada', 'seleccionadas') : '';
  $('limpiar').disabled = $('borrarMarcadas').disabled = !n;
  $('marcarVisibles').disabled = visibles.every((c) => marcadas.has(c.id));
}

function pintar() {
  visibles = filtrarCanciones(canciones, { titulo: $('filtro').value, artista: $('filtroArtista').value });
  $('canciones').replaceChildren(...visibles.map(fila));
  $('sinCanciones').hidden = canciones.length > 0;
  $('total').textContent = canciones.length ? `(${canciones.length})` : '';
  $('herramientas').hidden = $('marcarVisibles').hidden = $('limpiar').hidden = $('borrarMarcadas').hidden = $('cifras').hidden = !canciones.length;
  $('exportar').disabled = !canciones.length;
  pintarCifras();
  $('sinResultados').hidden = !canciones.length || visibles.length > 0;
  pintarSeleccion();
}

// Lo que hay en la biblioteca, de un vistazo.
function pintarCifras() {
  const suma = (valor) => canciones.reduce((n, c) => n + (valor(c) || 0), 0);
  const minutos = Math.round(suma((c) => +c.duration) / 60), megas = suma((c) => c.audioBlob && c.audioBlob.size) / 1048576;
  $('cifraCanciones').textContent = canciones.length;
  $('cifraTiempo').textContent = minutos < 60 ? `${minutos} min` : `${Math.floor(minutos / 60)} h ${minutos % 60} min`;
  $('cifraPartidas').textContent = suma((c) => partidasPorCancion.get(c.id));
  $('cifraEspacio').textContent = `${megas.toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB`;
}

async function cargar() {
  const [lista, partidas] = await Promise.all([LucharDB.canciones(), LucharDB.partidas()]);
  canciones = lista.sort(compareByTitleArtist);
  for (const id of marcadas) if (!canciones.some((c) => c.id === id)) marcadas.delete(id);
  partidasPorCancion = new Map();
  for (const p of partidas) partidasPorCancion.set(p.songId, (partidasPorCancion.get(p.songId) || 0) + 1);
  lider = lideres(partidas);
  pintar();
}

async function borrarCancion(c, boton) {
  const titulo = normalizeImportedText(c.title) || 'Sin título';
  if (!confirm(`¿Eliminar «${titulo}» de la biblioteca de Luchar? También se borrarán sus puntuaciones. Esta acción no se puede deshacer.`)) return;
  boton.disabled = true;
  try {
    await LucharDB.borrarCancion(c.id);
    await cargar();
    avisar(`Se ha borrado «${titulo}».`);
  } catch (e) {
    console.error(e);
    boton.disabled = false;
    avisar('No se ha podido borrar la canción. Vuelve a intentarlo.');
  }
}

async function borrarMarcadas() {
  const ids = [...marcadas], n = ids.length;
  if (!n) return;
  // Con un filtro puesto puede haber marcadas que no se ven, y hay que decirlo.
  const ocultas = ids.filter((id) => !visibles.some((c) => c.id === id)).length;
  const aviso = n === 1 ? '¿Eliminar 1 canción de la biblioteca de Luchar? También se borrarán sus puntuaciones.' : `¿Eliminar ${n} canciones de la biblioteca de Luchar? También se borrarán todas sus puntuaciones.`;
  if (!confirm(`${aviso}${ocultas ? ` ${plural(ocultas, 'no se ve', 'no se ven')} ahora por la búsqueda.` : ''} Esta acción no se puede deshacer.`)) return;
  $('borrarMarcadas').disabled = true;
  try {
    await LucharDB.borrarCanciones(ids);
    await cargar();
    avisar(`${plural(n, 'canción borrada', 'canciones borradas')}.`);
  } catch (e) {
    console.error(e);
    pintarSeleccion();
    avisar('No se han podido borrar las canciones. Vuelve a intentarlo.');
  }
}

async function exportar() {
  const boton = $('exportar');
  boton.disabled = true;
  avisar('Preparando la copia…');
  try {
    const [lista, partidas] = await Promise.all([LucharDB.canciones(), LucharDB.partidas()]);
    const { archivos, omitidas } = await empaquetarCopia({ canciones: lista, partidas });
    const enlace = document.createElement('a');
    enlace.href = URL.createObjectURL(new Blob([makeZip(archivos)], { type: 'application/zip' }));
    enlace.download = `sincro-luchar-backup-${new Date().toISOString().slice(0, 10)}.zip`;
    document.body.append(enlace);
    enlace.click();
    enlace.remove();
    setTimeout(() => URL.revokeObjectURL(enlace.href), 1000);
    const fuera = omitidas.length ? ` ${plural(omitidas.length, 'canción no ha podido', 'canciones no han podido')} incluirse.` : '';
    avisar(`Copia exportada con ${plural(lista.length, 'canción', 'canciones')}.${fuera}`);
  } catch (e) {
    console.error(e);
    avisar('No se ha podido exportar la copia. Vuelve a intentarlo.');
  } finally {
    boton.disabled = !canciones.length;
  }
}

async function importar(file) {
  if (importando) return;
  importando = true;
  avisar('Leyendo la copia…');
  try {
    const copia = leerCopia(readZip(new Uint8Array(await file.arrayBuffer())));
    const porCancion = new Map();
    for (const p of copia.partidas) {
      if (!porCancion.has(p.songId)) porCancion.set(p.songId, []);
      porCancion.get(p.songId).push(p.datos);
    }
    let nuevas = 0, partidas = 0, corte = '';
    for (const { idOriginal, cancion, audio } of copia.canciones) {
      try {
        const id = await LucharDB.guardarCancion({ ...cancion, audioBlob: new Blob([audio.bytes], { type: audio.tipo }) });
        nuevas++;
        for (const datos of porCancion.get(idOriginal) || []) { await LucharDB.guardarPartida(datos, id); partidas++; }
      } catch (e) {
        // Si se corta a medias se cuenta lo importado, para no repetirlo y duplicarlo.
        const sinSitio = e && e.name === 'QuotaExceededError';
        if (!sinSitio && !nuevas) throw e;
        if (!sinSitio) console.error(e);
        corte = `${sinSitio ? 'No hay sitio suficiente en el navegador.' : 'La importación se ha cortado.'} ${nuevas === 1 ? 'Se ha importado' : 'Se han importado'} `;
        break;
      }
    }
    await cargar();
    const partes = [corte ? plural(nuevas, 'canción', 'canciones') : plural(nuevas, 'canción importada', 'canciones importadas')];
    if (partidas) partes.push(plural(partidas, 'partida', 'partidas'));
    if (copia.omitidas.length) partes.push(plural(copia.omitidas.length, 'canción omitida', 'canciones omitidas'));
    avisar(`${corte || 'Copia importada: '}${partes.join(' · ')}.`);
  } catch (e) {
    console.error(e);
    avisar(`No se ha podido importar: ${e && e.message ? e.message : 'el archivo no se puede leer.'}`);
  } finally {
    importando = false;
  }
}

$('borrarMarcadas').addEventListener('click', borrarMarcadas);
$('limpiar').addEventListener('click', () => { marcadas.clear(); pintar(); });
$('marcarVisibles').addEventListener('click', () => { visibles.forEach((c) => marcadas.add(c.id)); pintar(); });
$('exportar').addEventListener('click', exportar);
$('importar').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importar(f); });
for (const id of ['filtro', 'filtroArtista']) $(id).addEventListener('input', pintar);
const zona = $('zonaCopia');
zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('encima'); });
zona.addEventListener('dragleave', () => zona.classList.remove('encima'));
zona.addEventListener('drop', (e) => { e.preventDefault(); zona.classList.remove('encima'); const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) importar(f); });
// La barra superior no puede usar atributos onclick: la CSP de la página no los permite.
document.querySelector('#topbar .logo').addEventListener('click', () => { window.location.href = 'play.html'; });
$('homeBtn').addEventListener('click', () => { window.location.href = 'play.html'; });
// El aviso de doble clic solo se oculta cuando la página se sirve por http(s).
if (location.protocol === 'http:' || location.protocol === 'https:') $('avisoProtocolo').hidden = true;
cargar().catch((e) => { console.error(e); avisar('No puedo leer tu biblioteca de Luchar. Recarga la página y vuelve a intentarlo.'); });
})();
