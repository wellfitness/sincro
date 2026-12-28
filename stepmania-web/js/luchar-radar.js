// ============================================================================
//  LUCHAR — radar de la coreografía.
//
//  Cinco ejes propios del modo, calculados al vuelo desde la coreografía
//  guardada (no se persiste nada): densidad de golpes, intensidad (pico en
//  una ventana de ocho pulsos, como en Bailar), patadas, barreras y trampas.
//  El dibujo lo pone `radar.js` con `Radar.renderRadarSVG`; aquí solo están
//  las cuentas, que se prueban en Node.
// ============================================================================
(function () {
const ETIQUETAS = ['Densidad', 'Intensidad', 'Patadas', 'Barreras', 'Trampas'];
const CLAVES = ['densidad', 'intensidad', 'patadas', 'barreras', 'trampas'];
// Topes con los que cada eje llega a 1. Son una decisión de normalización
// propia de Luchar: están por encima de lo que genera el modo (el hueco
// mínimo entre golpes es de 0,2 s y entre patadas de 0,8 s), así que una
// coreografía normal no satura ninguno.
const TOPES = { notasSeg: 6, patadasSeg: 3, barrerasMin: 40, trampasSeg: 2 };
const CERO = { densidad: 0, intensidad: 0, patadas: 0, barreras: 0, trampas: 0 };

const limitar = (v) => Math.min(1, Math.max(0, v));
const lista = (v) => (Array.isArray(v) ? v : []);

// Una misma nota (mismo tiempo y mismo carril) no se cuenta dos veces.
function golpes(coreo) {
  const vistos = new Set(), salida = [];
  for (const n of lista(coreo.notas)) {
    if (!n || !Number.isFinite(+n.t)) continue;
    const carril = Number.isInteger(n.carril) ? n.carril : -1;
    const clave = `${+n.t}|${carril}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    salida.push({ t: +n.t, carril });
  }
  return salida;
}

function calcularRadar(coreo, duracion, bpm) {
  const dur = Number.isFinite(+duracion) ? +duracion : 0;
  const tempo = Number.isFinite(+bpm) ? +bpm : 0;
  if (!coreo || typeof coreo !== 'object' || dur <= 0 || tempo <= 0) return { ...CERO };
  const notas = golpes(coreo);
  const tiempos = notas.map((n) => n.t).sort((a, b) => a - b);
  // Pico de golpes en una ventana de ocho pulsos, con los dos extremos dentro.
  const ventana = 8 * 60 / tempo;
  let pico = 0, j = 0;
  for (let i = 0; i < tiempos.length; i++) {
    while (tiempos[i] - tiempos[j] > ventana) j++;
    if (i - j + 1 > pico) pico = i - j + 1;
  }
  const patadas = notas.filter((n) => n.carril >= 4).length;
  return {
    densidad: limitar(notas.length / dur / TOPES.notasSeg),
    intensidad: limitar(pico / ventana / TOPES.notasSeg),
    patadas: limitar(patadas / dur / TOPES.patadasSeg),
    barreras: limitar(lista(coreo.barras).length / (dur / 60) / TOPES.barrerasMin),
    trampas: limitar(lista(coreo.minas).length / dur / TOPES.trampasSeg),
  };
}

// Los cinco valores en el orden de las etiquetas, listos para el dibujo.
function valoresDe(radar) {
  const r = radar && typeof radar === 'object' ? radar : {};
  return CLAVES.map((k) => limitar(Number.isFinite(+r[k]) ? +r[k] : 0));
}

const api = { ETIQUETAS, TOPES, calcularRadar, valoresDe };
if (typeof window !== 'undefined') window.LucharRadar = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
