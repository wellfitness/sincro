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
const NOMBRE_NIVEL = { suave: 'Suave', normal: 'Normal', intenso: 'Intenso' };

const $ = (id) => document.getElementById(id);
const marcadas = new Set();
let canciones = [], visibles = [], partidasPorCancion = new Map(), importando = false;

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
  const nombre = document.createElement('span');
  nombre.textContent = c.title || 'Sin título';
  const insignia = document.createElement('span');
  // Cadena ya escapada por core.js: solo marca el salto de volumen.
  insignia.innerHTML = audioFlagBadge(c.audioFlags);
  titulo.append(nombre, insignia);
  const borrar = document.createElement('button');
  borrar.type = 'button';
  borrar.className = 'sec';
  borrar.textContent = 'Borrar';
  borrar.setAttribute('aria-label', `Borrar ${c.title || 'esta canción'}`);
  borrar.addEventListener('click', () => borrarCancion(c, borrar));
  const detalle = document.createElement('span');
  detalle.className = 'detalle';
  const bpm = Number.isFinite(+c.bpm) ? `${Math.round(+c.bpm)} pulsos por minuto` : 'sin tempo';
  const dur = c.duration ? formatTime(c.duration) : 'sin duración';
  const n = partidasPorCancion.get(c.id) || 0;
  detalle.textContent = `${displayArtist(c.artist)} · ${bpm} · ${dur} · ${niveles(c)} · ${plural(n, 'partida', 'partidas')}`;
  li.append(marca, titulo, borrar, detalle);
  return li;
}

function pintarSeleccion() {
  const n = marcadas.size;
  $('cuantas').textContent = n ? plural(n, 'seleccionada', 'seleccionadas') : '';
  $('limpiar').disabled = $('borrarMarcadas').disabled = !n;
  $('marcarVisibles').disabled = visibles.every((c) => marcadas.has(c.id));
}

function pintar() {
  const filtro = normalizeSearchText($('filtro').value);
  visibles = canciones.filter((c) => normalizeSearchText(`${c.title} ${displayArtist(c.artist)}`).includes(filtro));
  $('canciones').replaceChildren(...visibles.map(fila));
  $('sinCanciones').hidden = canciones.length > 0;
  $('total').textContent = canciones.length ? `(${canciones.length})` : '';
  $('herramientas').hidden = !canciones.length;
  $('sinResultados').hidden = !canciones.length || visibles.length > 0;
  pintarSeleccion();
}

async function cargar() {
  const [lista, partidas] = await Promise.all([LucharDB.canciones(), LucharDB.partidas()]);
  canciones = lista.sort(compareByTitleArtist);
  for (const id of marcadas) if (!canciones.some((c) => c.id === id)) marcadas.delete(id);
  partidasPorCancion = new Map();
  for (const p of partidas) partidasPorCancion.set(p.songId, (partidasPorCancion.get(p.songId) || 0) + 1);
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
    boton.disabled = false;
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
    let nuevas = 0, partidas = 0, sinSitio = false;
    for (const { idOriginal, cancion, audio } of copia.canciones) {
      try {
        const id = await LucharDB.guardarCancion({ ...cancion, audioBlob: new Blob([audio.bytes], { type: audio.tipo }) });
        nuevas++;
        for (const datos of porCancion.get(idOriginal) || []) { await LucharDB.guardarPartida(datos, id); partidas++; }
      } catch (e) {
        // Sin sitio no se puede seguir: se cuenta lo importado y se dice.
        if (e && e.name === 'QuotaExceededError') { sinSitio = true; break; }
        throw e;
      }
    }
    await cargar();
    const partes = [plural(nuevas, 'canción importada', 'canciones importadas')];
    if (partidas) partes.push(plural(partidas, 'partida', 'partidas'));
    if (copia.omitidas.length) partes.push(plural(copia.omitidas.length, 'canción omitida', 'canciones omitidas'));
    avisar(`${sinSitio ? 'No hay sitio suficiente en el navegador. Se han importado ' : 'Copia importada: '}${partes.join(' · ')}.`);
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
$('filtro').addEventListener('input', pintar);
// La barra superior no puede usar atributos onclick: la CSP de la página no los permite.
document.querySelector('#topbar .logo').addEventListener('click', () => { window.location.href = 'play.html'; });
$('homeBtn').addEventListener('click', () => { window.location.href = 'play.html'; });
// El aviso de doble clic solo se oculta cuando la página se sirve por http(s).
if (location.protocol === 'http:' || location.protocol === 'https:') $('avisoProtocolo').hidden = true;
cargar().catch((e) => { console.error(e); avisar('No puedo leer tu biblioteca de Luchar. Recarga la página y vuelve a intentarlo.'); });
})();
