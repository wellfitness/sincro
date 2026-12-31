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

// ---------- Encuadre ----------
// La figura se ve siempre del mismo tamaño, entera y centrada, se ponga donde se
// ponga delante de la cámara. Como el cuerpo va recortado sobre el escenario, se
// puede ampliar y mover la imagen de la cámara sin que se noten sus bordes.
// `alto` es lo que mide de la coronilla a los pies y `pie`, lo que queda debajo,
// donde van los avisos para que no tapen los pies.
// Los luchadores se ven más pequeños que tu imagen, para que no tapen las dianas.
const FIGURA = { alto: 500, altoLuchador: 410, pie: 110, zoomMin: 0.5, zoomMax: 1.8 };
// `cx` es lo que queda centrado y `pie` lo que se apoya en el suelo, en la
// imagen que llena la zona de juego. `k` es cuánto se amplía.
const ENTERA = { k: 1, cx: W / 2, pie: H };

function llenar({ ancho, alto }) {
  const e = Math.max(W / ancho, H / alto), w = ancho * e, h = alto * e;
  return { x: (W - w) / 2, y: H - h, w, h };
}
// `p` son los puntos del detector, de 0 a 1. Sin cuerpo entero devuelve null.
function encuadreDe(p, video, altura = FIGURA.alto) {
  const seVe = (i) => (p[i].visibility ?? 1) > 0.5;
  if (![11, 12, 23, 24, 25, 26, 27, 28].every(seVe) || Math.max(p[27].y, p[28].y) >= 1) return null;
  const r = llenar(video), y = (v) => r.y + v * r.h;
  const hombros = (p[11].y + p[12].y) / 2, coronilla = p[0].y - 0.65 * (hombros - p[0].y);
  const pies = Math.min(1, Math.max(...[27, 28, 29, 30, 31, 32].filter(seVe).map((i) => p[i].y)));
  const alto = y(pies) - y(coronilla);
  if (!(alto > 0)) return null;
  const justo = altura / alto, k = Math.min(FIGURA.zoomMax, Math.max(FIGURA.zoomMin, justo));
  return { k, cx: r.x + (p[11].x + p[12].x) / 2 * r.w, pie: y(pies) + FIGURA.pie / k, lejos: justo > FIGURA.zoomMax };
}
// Dónde va la imagen de la cámara, sin espejo, con el suelo a la altura `suelo`.
function colocarCamara(video, { k, cx, pie }, suelo) {
  const r = llenar(video);
  return { x: W / 2 + (r.x - cx) * k, y: suelo + (r.y - pie) * k, w: r.w * k, h: r.h * k };
}

// Lo más alto que puede ir el centro de una diana. Baja con la figura, para que las de
// arriba queden siempre a la misma altura del cuerpo, en cualquier ventana, y dentro de lo que ve la cámara.
const TECHO = 138;
const techoDianas = (altura = FIGURA.alto, suelo = H) => suelo - FIGURA.pie - (H - FIGURA.pie - TECHO) * altura / FIGURA.alto;

const api = { W, H, MAX_PIXELES, calcularVista, FIGURA, ENTERA, encuadreDe, colocarCamara, techoDianas };
if (typeof window !== 'undefined') window.LucharVista = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
