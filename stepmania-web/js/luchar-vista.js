// ============================================================================
//  LUCHAR — del tamaño real de la pantalla a las medidas del juego.
//  El juego se piensa en 1280 × 720. Esa zona se centra y cabe entera; lo que
//  sobra a los lados o arriba lo llena el escenario.
// ============================================================================
(function () {
const W = 1280, H = 720, MAX_PIXELES = 2560 * 1440;

// `w` y `h` son los píxeles del lienzo. Para dibujar en medidas del juego,
// setTransform(escala, 0, 0, escala, dx, dy). `izq`, `arriba`, `visibleW` y
// `visibleH` dicen, en esas medidas, qué parte se ve.
function calcularVista({ ancho, alto, dpr = 1, maxPixeles = MAX_PIXELES }) {
  const a = Math.max(1, ancho || 0), b = Math.max(1, alto || 0);
  const k = Math.min(dpr > 0 ? dpr : 1, Math.sqrt(maxPixeles / (a * b)));
  const w = Math.max(1, Math.round(a * k)), h = Math.max(1, Math.round(b * k));
  const escala = Math.min(w / W, h / H), dx = (w - W * escala) / 2, dy = (h - H * escala) / 2;
  return { w, h, escala, dx, dy, izq: 0 - dx / escala, arriba: 0 - dy / escala, visibleW: w / escala, visibleH: h / escala };
}

const api = { W, H, MAX_PIXELES, calcularVista };
if (typeof window !== 'undefined') window.LucharVista = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
