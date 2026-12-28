// El generador de coreografías (luchar-autostepper.js) no se puede probar en un
// navegador desde Node, pero su lógica sí: se carga el script real de la página
// en un contexto con un DOM mínimo, el pipeline de audio de verdad y una base
// de datos de mentira que solo apunta lo que se le pide guardar. Así se
// comprueba el recorrido completo —cola, duración elegida, análisis, guardado,
// avisos y cancelación— sin depender del navegador.
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const AudioPipeline = require('../stepmania-web/js/audio-pipeline.js');
const AudioMetadata = require('../stepmania-web/js/audio-metadata.js');
const LucharMusica = require('../stepmania-web/js/luchar-musica.js');
const LucharAvisos = require('../stepmania-web/js/luchar-avisos.js');
const LucharGenerador = require('../stepmania-web/js/luchar-generador.js');
const { normalizarCancion } = require('../stepmania-web/js/luchar-db.js');
const NUCLEO = readFileSync('stepmania-web/js/core.js', 'utf8');
const PAGINA = readFileSync('stepmania-web/js/luchar-autostepper.js', 'utf8');

const SR = 16000;
/** Audio de prueba: un chasquido en cada pulso, sobre silencio. */
function audioCon(bpm, dur) {
  const datos = new Float32Array(Math.round(dur * SR));
  for (let t = 0; t < dur; t += 60 / bpm) {
    for (let k = 0; k < SR * 0.04; k++) datos[Math.round(t * SR) + k] += Math.sin(k * 0.9) * Math.exp(-k / 60) * 0.6;
  }
  return { sampleRate: SR, length: datos.length, duration: datos.length / SR, numberOfChannels: 1, getChannelData: () => datos };
}

/** Archivo de mentira: el lector de metadatos solo usa name, size y slice(). */
function archivo(nombre, tipo = 'audio/mpeg') {
  const vacio = new ArrayBuffer(16);
  return { name: nombre, size: 4096, type: tipo, slice: (inicio, fin, mime) => ({ type: mime, arrayBuffer: async () => vacio }) };
}

function crearElemento(etiqueta) {
  const oyentes = {};
  return {
    etiqueta, dataset: {}, hidden: false, disabled: false, value: '', textContent: '', type: '', className: '', hijos: [], atributos: {},
    classList: { add() {}, remove() {} },
    addEventListener(tipo, fn) { (oyentes[tipo] ||= []).push(fn); },
    emitir(tipo, extra = {}) { for (const fn of oyentes[tipo] || []) fn({ target: this, preventDefault() {}, ...extra }); },
    setAttribute(nombre, valor) { this.atributos[nombre] = valor; },
    removeAttribute(nombre) { delete this.atributos[nombre]; },
    focus() { this.enfocado = true; },
    append(...nodos) { this.hijos.push(...nodos); },
    replaceChildren(...nodos) { this.hijos = nodos; },
  };
}

// Cada fila lleva el nombre, sus botones (el tempo dentro de su etiqueta) y el detalle.
const botonesDe = (fila) => fila.hijos[1].hijos;
const botonDe = (fila, texto) => botonesDe(fila).find((b) => b.etiqueta === 'button' && b.textContent.includes(texto));
const tempoDe = (fila) => botonesDe(fila).find((b) => b.etiqueta === 'label')?.hijos[1];

function montar({ decodificar, alCerrarContexto } = {}) {
  const ids = {};
  const radios = ['corta', 'media', 'larga', 'completa'].map((valor) => { const r = crearElemento('input'); r.value = valor; r.checked = valor === 'media'; return r; });
  const densidades = ['suave', 'normal', 'intenso'].map((valor) => { const r = crearElemento('input'); r.value = valor; r.checked = valor === 'normal'; return r; });
  const logo = crearElemento('div'), ajustes = {};
  const documento = {
    getElementById: (id) => (ids[id] ||= crearElemento('div')),
    createElement: crearElemento,
    querySelector: (sel) => (sel === '[name=duracion]:checked' ? radios.find((r) => r.checked) || null
      : sel === '[name=densidad]:checked' ? densidades.find((r) => r.checked) || null
      : sel === '.tempo[aria-invalid]' ? ids.cola.hijos.map(tempoDe).find((t) => t && t.atributos['aria-invalid']) || null
      : sel === '#topbar .logo' ? logo : null),
    querySelectorAll: () => [...densidades, ...radios],
    addEventListener() {},
  };
  const guardadas = [];
  const LucharDB = {
    NIVELES: ['suave', 'normal', 'intenso'],
    canciones: async () => guardadas.map((g) => g.cancion),
    guardarCancion: async (datos) => { const cancion = normalizarCancion(datos); guardadas.push({ datos, cancion }); return guardadas.length; },
  };
  const entorno = {
    console: { log() {}, warn() {}, error() {} },
    setTimeout, clearTimeout, URL,
    document: documento,
    location: { protocol: 'http:', hostname: 'localhost', href: '' },
    AudioMetadata, LucharDB, LucharMusica, LucharAvisos, LucharGenerador,
    LucharAjustes: { guardarAjuste: (nombre, valor) => { ajustes[nombre] = valor; } },
  };
  entorno.window = entorno;
  entorno.AudioPipeline = {
    ...AudioPipeline,
    decodeFile: decodificar || (async () => audioCon(120, 200)),
    resetAudioContext: alCerrarContexto || (async () => {}),
  };
  // luchar-musica.js busca el pipeline y los avisos en window cuando detecta el pulso.
  globalThis.window = { AudioPipeline: entorno.AudioPipeline, LucharAvisos };
  vm.createContext(entorno);
  vm.runInContext(NUCLEO, entorno);
  vm.runInContext(PAGINA, entorno);
  return { entorno, ids, radios, densidades, ajustes, guardadas, cola: () => entorno.__generador().cola };
}

afterEach(() => { delete globalThis.window; });

async function esperar(condicion, ms = 15000) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) {
    if (condicion()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('Se agotó la espera');
}
const anadir = (m, archivos) => { m.ids.archivos.files = archivos; m.ids.archivos.emitir('change'); };
const conTitulos = (m) => esperar(() => m.cola().every((f) => f.titulo !== ''));
const terminado = (m) => esperar(() => m.ids.cancelar.hidden && m.cola().every((f) => f.estado !== 'creando'));

describe('crear coreografías', () => {
  it('guarda la canción con sus tres niveles y la duración elegida', async () => {
    const m = montar();
    anadir(m, [archivo('Ana Ruiz - Café con leche.mp3')]);
    await conTitulos(m);
    expect(m.cola()[0]).toMatchObject({ estado: 'pendiente', titulo: 'Café con leche', artista: 'Ana Ruiz', duplicada: false });
    m.ids.crear.emitir('click');
    await terminado(m);
    expect(m.guardadas.length).toBe(1);
    const { cancion } = m.guardadas[0];
    expect(cancion.title).toBe('Café con leche');
    expect(cancion.artist).toBe('Ana Ruiz');
    expect(cancion.duration).toBe(150);
    expect(cancion.bpm).toBeGreaterThan(105);
    expect(cancion.bpm).toBeLessThan(135);
    expect(cancion.offsetSec).toBeGreaterThanOrEqual(0);
    expect(cancion.audioName).toBe('Ana Ruiz - Café con leche.mp3');
    expect(cancion.audioBlob).toEqual({ type: 'audio/mpeg', arrayBuffer: expect.any(Function) });
    expect(Object.keys(cancion.coreos)).toEqual(['suave', 'normal', 'intenso']);
    for (const nivel of ['suave', 'normal', 'intenso']) {
      // Lo que se guarda tiene que poder cargarse en el juego.
      const coreo = LucharMusica.desempaquetarCoreografia(JSON.parse(JSON.stringify(cancion.coreos[nivel])));
      expect(coreo).not.toBeNull();
      expect(coreo.notas.length).toBeGreaterThan(0);
    }
    expect(m.cola()[0].estado).toBe('hecha');
    expect(m.cola()[0].detalle).toContain('Guardada: Café con leche — Ana Ruiz');
    expect(m.cola()[0].detalle).toContain('2:30 de 3:20');
    expect(m.ids.estado.textContent).toBe('1 canción guardada en tu librería de Luchar.');
    // Cada canción creada se puede jugar desde su fila.
    botonDe(m.ids.cola.hijos[0], 'Jugar').emitir('click');
    expect(m.ajustes.cancionId).toBe(1);
    expect(m.entorno.location.href).toBe('luchar.html');
  });

  it('cada paso aparece cuando toca, y se puede vaciar la lista', async () => {
    const m = montar();
    expect([m.ids.pasoGolpes.hidden, m.ids.listo.hidden]).toEqual([true, true]);
    anadir(m, [archivo('Una.mp3')]);
    await conTitulos(m);
    expect([m.ids.pasoGolpes.hidden, m.ids.listo.hidden]).toEqual([false, true]);
    m.ids.crear.emitir('click');
    await terminado(m);
    expect([m.ids.pasoGolpes.hidden, m.ids.listo.hidden, m.ids.progreso.hidden]).toEqual([true, false, true]);
    anadir(m, [archivo('Otra.mp3')]);
    m.ids.vaciar.emitir('click');
    expect(m.cola()).toEqual([]);
    expect([m.ids.pasoGolpes.hidden, m.ids.listo.hidden]).toEqual([true, true]);
  });

  it('guarda la cantidad de golpes elegida, y con más intensidad hay más', async () => {
    const golpes = {};
    for (const densidad of ['suave', 'intenso']) {
      const m = montar();
      m.densidades.forEach((r) => { r.checked = r.value === densidad; });
      anadir(m, [archivo('Una.mp3')]);
      await conTitulos(m);
      m.ids.crear.emitir('click');
      await terminado(m);
      expect(m.guardadas[0].cancion.densidad).toBe(densidad);
      golpes[densidad] = m.guardadas[0].cancion.coreos.normal.notas.length;
    }
    expect(golpes.intenso).toBeGreaterThan(golpes.suave);
  });

  it('el tempo escrito a mano manda, y fuera de margen no se crea nada', async () => {
    const m = montar();
    anadir(m, [archivo('Una.mp3')]);
    await conTitulos(m);
    const escribir = (valor) => { const t = tempoDe(m.ids.cola.hijos[0]); t.value = valor; t.emitir('input'); };
    escribir('300');
    m.ids.crear.emitir('click');
    expect(m.ids.estado.textContent).toContain('entre 40 y 240');
    expect(tempoDe(m.ids.cola.hijos[0]).enfocado).toBe(true);
    expect(m.guardadas).toEqual([]);
    expect(m.cola()[0].estado).toBe('pendiente');
    escribir('97');
    m.ids.crear.emitir('click');
    await terminado(m);
    expect(m.guardadas[0].cancion.bpm).toBe(97);
  });

  it('con 1:30 analiza y guarda solo 90 s', async () => {
    const m = montar();
    m.radios.find((r) => r.value === 'corta').checked = true;
    anadir(m, [archivo('Corta.mp3')]);
    await conTitulos(m);
    m.ids.crear.emitir('click');
    await terminado(m);
    expect(m.guardadas[0].cancion.duration).toBe(90);
    expect(m.cola()[0].detalle).toContain('1:30 de 3:20');
  });

  it('un archivo que no es audio se queda con su motivo y no se crea', async () => {
    const m = montar();
    anadir(m, [archivo('notas.txt', 'text/plain')]);
    expect(m.cola()[0].estado).toBe('error');
    expect(m.cola()[0].detalle).toContain('No parece un archivo de audio');
    expect(m.ids.crear.disabled).toBe(true);
    m.ids.crear.emitir('click');
    await esperar(() => m.ids.estado.textContent !== '');
    expect(m.guardadas).toEqual([]);
    expect(m.ids.estado.textContent).toBe('No hay canciones pendientes de crear.');
  });

  it('avisa cuando la canción ya está en la librería', async () => {
    const m = montar();
    anadir(m, [archivo('Ana Ruiz - Café con leche.mp3')]);
    await conTitulos(m);
    m.ids.crear.emitir('click');
    await terminado(m);
    anadir(m, [archivo('ana ruiz - cafe con leche.mp3')]);
    await esperar(() => m.cola().length === 2 && m.cola()[1].titulo !== '');
    expect(m.cola()[1].duplicada).toBe(true);
    expect(m.cola()[1].detalle).toContain('Ya tienes esta canción');
  });

  it('si el audio no se puede decodificar, la fila dice por qué', async () => {
    const m = montar({ decodificar: async () => { throw new Error('EncodingError'); } });
    anadir(m, [archivo('Rota.mp3')]);
    await conTitulos(m);
    m.ids.crear.emitir('click');
    await terminado(m);
    expect(m.guardadas).toEqual([]);
    expect(m.cola()[0].estado).toBe('error');
    expect(m.cola()[0].detalle).toBe('No se ha podido crear: Tu navegador no puede reproducir este archivo de audio.');
    expect(m.ids.estado.textContent).toBe('No se ha guardado ninguna canción; 1 sin crear.');
  });

  it('una canción demasiado corta no se guarda', async () => {
    const m = montar({ decodificar: async () => audioCon(120, 3) });
    anadir(m, [archivo('Corta de verdad.mp3')]);
    await conTitulos(m);
    m.ids.crear.emitir('click');
    await terminado(m);
    expect(m.guardadas).toEqual([]);
    expect(m.cola()[0].detalle).toContain('no hay golpes que poner');
  });

  it('al cancelar se terminan las que están en marcha y el resto sigue pendiente', async () => {
    let m;
    m = montar({ alCerrarContexto: async () => { if (m.guardadas.length === 1) m.ids.cancelar.emitir('click'); } });
    anadir(m, [archivo('Una.mp3'), archivo('Otra.mp3')]);
    await conTitulos(m);
    m.ids.crear.emitir('click');
    await terminado(m);
    expect(m.guardadas.length).toBe(1);
    expect(m.cola().map((f) => f.estado)).toEqual(['hecha', 'pendiente']);
    expect(m.ids.estado.textContent).toBe('Creación cancelada. 1 canción guardada en tu librería de Luchar.');
  });

  it('se puede quitar un archivo de la cola y añadir arrastrando', async () => {
    const m = montar();
    anadir(m, [archivo('Una.mp3'), archivo('Otra.mp3')]);
    botonDe(m.ids.cola.hijos[0], 'Quitar').emitir('click');
    expect(m.cola().map((f) => f.nombre)).toEqual(['Otra.mp3']);
    m.ids.zona.emitir('drop', { dataTransfer: { files: [archivo('Arrastrada.mp3')] } });
    expect(m.cola().map((f) => f.nombre)).toEqual(['Otra.mp3', 'Arrastrada.mp3']);
    expect(m.ids.sinArchivos.hidden).toBe(true);
  });

  it('sin canciones avisa de que hay que añadir alguna', async () => {
    const m = montar();
    expect(m.ids.sinArchivos.hidden).toBe(false);
    m.ids.crear.emitir('click');
    await esperar(() => m.ids.estado.textContent !== '');
    expect(m.ids.estado.textContent).toBe('Añade al menos una canción.');
  });
});
