// ============================================================================
//  LUCHAR — precisión y nota de la partida. Sin DOM, se prueba en Node.
//
//  Cuentan los golpes, los obstáculos superados, las trampas que se tocan y
//  los golpes al aire. Sin estos últimos se aprobaba agitando las manos.
// ============================================================================
(function () {
// Cada golpe al aire pesa un cuarto de una nota fallada: agitar las manos no
// aprueba y a quien juega bien apenas le afecta un roce de paso.
const PESO_AIRE = 0.25;
const n = (v) => (Number.isFinite(+v) && +v > 0 ? +v : 0);

// De 0 a 100. `barras` son los obstáculos que tenía la coreografía y
// `superadas` los que se han esquivado, saltado o pasado agachándose.
function calcularPrecision({ cuenta, notas, barras, superadas, trampasTocadas, aire } = {}) {
  const c = cuenta || {};
  const logrado = n(c.Perfecto) + 0.7 * n(c.Bien) + 0.4 * n(c.Vale) + Math.min(n(superadas), n(barras));
  const total = n(notas) + n(barras) + n(trampasTocadas) + PESO_AIRE * n(aire);
  return total ? Math.min(100, 100 * logrado / total) : 0;
}

const letraDe = (p) => (p >= 95 ? 'S' : p >= 85 ? 'A' : p >= 70 ? 'B' : p >= 50 ? 'C' : 'D');

// Barra de energía del marcador, de 0 a 100. Solo se ve, no acaba la partida.
const CAMBIO_ENERGIA = { Perfecto: 2, Bien: 1, Vale: 0, Fallo: -4, superada: 2, golpeada: -8, trampa: -8 };
const energiaTras = (energia, suceso) => Math.min(100, Math.max(0, energia + (CAMBIO_ENERGIA[suceso] || 0)));

const api = { PESO_AIRE, calcularPrecision, letraDe, energiaTras };
if (typeof window !== 'undefined') window.LucharPuntuacion = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
