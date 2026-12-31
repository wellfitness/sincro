// ============================================================================
//  LUCHAR — los luchadores que copian tus movimientos.
//  Cada uno es una hoja con el cuerpo cortado en piezas. `articular` decide
//  dónde va cada pieza a partir de los puntos del detector y `pintar` las dibuja.
//  Solo es dibujo: los golpes se miden siempre con los puntos de quien juega.
// ============================================================================
(function () {
const SIN_FIGURA = 'camara';
const FIGURAS = [{ id: 'luchador', nombre: 'Luchador' }, { id: 'luchadora', nombre: 'Luchadora' }, { id: SIN_FIGURA, nombre: 'Mi imagen' }];
const esLuchador = (id) => Object.hasOwn(HOJAS, id);
// Medidas de referencia de una persona de pie, a talla 1: de hombro a hombro y de hombros a cadera.
const HOMBROS = 100, TRONCO = 152;
// Por pieza: `r` es su sitio en la hoja y `a` y `b`, sus dos articulaciones dentro de la pieza.
const HOJAS = {
  luchador: {
    torso: { r: [0, 0, 228, 258], a: [113.8, 62.8], b: [113.8, 214.8] },
    cabeza: { r: [230, 0, 109, 89], a: [27.7, 83.1], b: [27.7, 21.5] },
    brazo: { r: [0, 260, 73, 132], a: [36.9, 33.2], b: [29.5, 107.1] },
    antebrazo: { r: [75, 260, 66, 62], a: [44.3, 28.9], b: [-7.4, 43.7] },
    mano: { r: [143, 260, 70, 74], a: [59.1, 50.5], b: [12.3, 18.5] },
    muslo: { r: [215, 260, 80, 170], a: [38.8, 40.6], b: [20.3, 137.2] },
    espinilla: { r: [297, 260, 53, 157], a: [19.7, 33.2], b: [22.8, 130.5] },
    pie: { r: [0, 432, 87, 63], a: [70.2, 2.5], b: [14.8, 51.7] },
    medidas: { tronco: 152.0, hombro: 83.1, cadera: 44.9, cuello: -44.9 }, porte: 0.74,
  },
  luchadora: {
    torso: { r: [0, 0, 177, 252], a: [88.0, 48.5], b: [88.0, 200.5] },
    cabeza: { r: [179, 0, 147, 125], a: [36.9, 93.1], b: [36.9, 28.5] },
    brazo: { r: [0, 254, 87, 109], a: [62.1, 22.6], b: [28.5, 82.1] },
    antebrazo: { r: [89, 254, 81, 67], a: [52.4, 28.5], b: [-1.9, 53.0] },
    mano: { r: [172, 254, 76, 58], a: [64.7, 22.6], b: [16.8, 32.3] },
    muslo: { r: [0, 365, 177, 158], a: [133.9, 42.7], b: [33.6, 122.2] },
    espinilla: { r: [179, 365, 144, 167], a: [108.0, 32.3], b: [29.1, 141.0] },
    pie: { r: [325, 365, 72, 52], a: [61.4, 9.7], b: [7.8, 44.6] },
    medidas: { tronco: 152.0, hombro: 62.7, cadera: 49.8, cuello: -27.2 }, porte: 0.78,
  },
};

// Cuánto se estrecha el dibujo en la partida, para que no tape las dianas. Las manos y los pies siguen en su sitio.
const porteDe = (id) => (esLuchador(id) ? HOJAS[id].porte : 1);

const entre = (v, a, b) => Math.min(b, Math.max(a, v));
const medio = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const lejos = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

// Tamaño de quien juega en pantalla. Se mide mientras se coloca, de frente a la cámara.
function medirTalla(p, previa) {
  const nueva = entre((lejos(p[11], p[12]) / HOMBROS + lejos(medio(p[11], p[12]), medio(p[23], p[24])) / TRONCO) / 2, 0.5, 3);
  return previa ? previa + (nueva - previa) * 0.2 : nueva;
}

// De qué punto cuelga cada uno. Lo que el detector no ve se lo inventa, así que
// se deja como estaba respecto a ese punto.
const CUELGA = { 13: 11, 14: 12, 15: 13, 16: 14, 25: 23, 26: 24, 27: 25, 28: 26 };
function suavizar(antes, p, talla) {
  if (!antes) return p.map((q) => ({ ...q }));
  const s = [];
  p.forEach((q, i) => {
    const o = antes[i], de = CUELGA[i];
    if (de !== undefined && q.v < 0.3) { s[i] = { x: s[de].x + o.x - antes[de].x, y: s[de].y + o.y - antes[de].y, v: q.v }; return; }
    // Un temblor pequeño se amortigua y un movimiento rápido se sigue sin retraso.
    const k = entre(lejos(o, q) / (25 * talla), 0.35, 1);
    s[i] = { x: o.x + (q.x - o.x) * k, y: o.y + (q.y - o.y) * k, v: q.v };
  });
  return s;
}

// Lista de piezas en el orden en que se pintan. `x`, `y` es dónde va la primera
// articulación, `giro` hacia dónde apunta la segunda y `largo` y `ancho`, cuánto se estira.
function articular(p, hoja, talla) {
  const M = hoja.medidas, piezas = [], T = talla;
  const S = medio(p[11], p[12]), C = medio(p[23], p[24]), alto = lejos(S, C);
  const recto = alto > 1 ? Math.atan2(C.y - S.y, C.x - S.x) : Math.PI / 2;
  // De perfil los hombros se juntan y el cuerpo se estrecha con ellos.
  const giro = entre(lejos(p[11], p[12]) / (0.85 * HOMBROS * T), 0.45, 1);
  const dx = p[12].x - p[11].x, caida = Math.atan2(p[12].y - p[11].y, Math.max(Math.abs(dx), 0.5 * HOMBROS * T));
  const hx = { x: Math.cos(caida), y: Math.sin(caida) }, cx = { x: Math.sin(recto), y: -Math.cos(recto) };
  const lado = (o, eje, d) => ({ x: o.x + eje.x * d, y: o.y + eje.y * d });
  const abrir = (q, de, a, f) => ({ x: q.x + (a.x - de.x) * f, y: q.y + (a.y - de.y) * f });
  const poner = (pieza, i, A, giroA, { largo = T, ancho = T } = {}) => piezas.push({ pieza, lado: i, x: A.x, y: A.y, giro: giroA, largo, ancho });
  const tramo = (pieza, i, A, B, ancho = T) => {
    const { a, b } = hoja[pieza];
    poner(pieza, i, A, Math.atan2(B.y - A.y, B.x - A.x), { largo: Math.max(0.45 * T, lejos(A, B) / Math.hypot(b[0] - a[0], b[1] - a[1])), ancho });
  };
  // El luchador es más ancho que una persona. Codos y rodillas se abren con él, y las manos se quedan en su sitio.
  const [izq, der] = [0, 1].map((i) => {
    const s = i ? 1 : -1, hombro = lado(S, hx, s * M.hombro * T * giro), cadera = lado(C, cx, s * M.cadera * T * giro), mano = p[15 + i];
    let codo = abrir(p[13 + i], p[11 + i], hombro, 0.55);
    // Con el brazo doblado, el codo se acerca para que el antebrazo no se estire.
    const d = lejos(mano, codo), tope = 88 * T;
    if (d > tope) codo = { x: mano.x + (codo.x - mano.x) * tope / d, y: mano.y + (codo.y - mano.y) * tope / d };
    const rodilla = abrir(p[25 + i], p[23 + i], cadera, 0.6), tobillo = abrir(p[27 + i], p[23 + i], cadera, 0.35);
    return { i, hombro, cadera, codo, mano, rodilla, tobillo, enAlto: p[25 + i].y < p[23 + i].y + 60 * T, pieEnElAire: p[27 + i].y < p[28 - i].y - 40 * T };
  });
  const dos = [izq, der];
  for (const l of dos) {
    tramo('espinilla', l.i, l.rodilla, l.tobillo);
    const { a, b } = hoja.pie, base = Math.atan2(b[1] - a[1], (l.i ? -1 : 1) * (b[0] - a[0]));
    // El pie acompaña a la espinilla solo cuando se levanta.
    const vuelta = Math.atan2(l.tobillo.y - l.rodilla.y, l.tobillo.x - l.rodilla.x) - Math.PI / 2;
    poner('pie', l.i, l.tobillo, base + (l.pieEnElAire ? 0.6 * entre(Math.atan2(Math.sin(vuelta), Math.cos(vuelta)), -0.9, 0.9) : 0));
  }
  for (const l of dos) if (!l.enAlto) tramo('muslo', l.i, l.cadera, l.rodilla, 1.04 * T);
  poner('torso', undefined, S, recto, { largo: Math.max(0.45 * T, alto / M.tronco), ancho: 1.02 * T * giro });
  for (const l of dos) if (l.enAlto) tramo('muslo', l.i, l.cadera, l.rodilla, 1.04 * T);
  // La cabeza sigue a la nariz, sin separarse del cuello.
  const arriba = recto - Math.PI, haciaNariz = lejos(S, p[0]) > 1 ? Math.atan2(p[0].y - S.y, p[0].x - S.x) : arriba, ladea = haciaNariz - arriba;
  poner('cabeza', undefined, lado(S, { x: Math.cos(recto), y: Math.sin(recto) }, M.cuello * T), arriba + 0.6 * entre(Math.atan2(Math.sin(ladea), Math.cos(ladea)), -0.6, 0.6));
  for (const l of dos) {
    tramo('brazo', l.i, l.hombro, l.codo);
    tramo('antebrazo', l.i, l.codo, l.mano, 1.15 * T);
    // Cuanto más corto se ve el antebrazo, más cerca de la cámara está el puño.
    const k = (1.15 + 0.45 * entre(1 - lejos(p[13 + l.i], p[15 + l.i]) / (75 * T), 0, 1)) * T;
    poner('mano', l.i, l.mano, Math.atan2(l.mano.y - l.codo.y, l.mano.x - l.codo.x), { largo: k, ancho: k });
  }
  return piezas;
}

// ---------- Dibujo ----------
const hojas = {};
// Si la hoja no carga, el juego sigue con la figura de neón.
function cargarLuchador(id, ruta) {
  if (!esLuchador(id)) return Promise.resolve(false);
  hojas[id] ||= new Promise((ok) => {
    const im = new Image();
    im.onload = () => ok(im); im.onerror = () => { delete hojas[id]; ok(null); };
    im.src = ruta;
  });
  return hojas[id].then((im) => { if (im) hojas[id].lista = im; return !!im; });
}
const cargado = (id) => !!hojas[id]?.lista;
// `x` es un contexto que ya está en las medidas en las que vienen los puntos.
function pintar(x, id, p, talla) {
  const hoja = HOJAS[id], im = hojas[id]?.lista;
  if (!im) return;
  for (const q of articular(p, hoja, talla)) {
    const { r, a, b } = hoja[q.pieza], s = q.lado === 1 ? -1 : 1;
    x.save(); x.translate(q.x, q.y); x.rotate(q.giro); x.scale(q.largo, q.ancho); x.rotate(-Math.atan2(b[1] - a[1], s * (b[0] - a[0]))); x.scale(s, 1);
    x.drawImage(im, r[0], r[1], r[2], r[3], -a[0], -a[1], r[2], r[3]); x.restore();
  }
}
// En guardia, para la tarjeta del menú. Centro en 0 y hombros a la altura 0.
const GUARDIA = Array.from({ length: 33 }, () => ({ x: 0, y: -53, v: 1 }));
for (const [k, x, y] of [[11, -50, 0], [13, -92, 75], [15, -62, 38], [23, -28, 152], [25, -46, 272], [27, -58, 386]]) { GUARDIA[k] = { x, y, v: 1 }; GUARDIA[k + 1] = { x: -x, y, v: 1 }; }

const api = { SIN_FIGURA, FIGURAS, HOJAS, GUARDIA, esLuchador, porteDe, medirTalla, suavizar, articular, cargarLuchador, cargado, pintar };
if (typeof window !== 'undefined') window.LucharLuchador = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
