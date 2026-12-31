// ============================================================================
//  LUCHAR — escenarios de recreativa detrás de quien juega, y piezas con
//  brillo que se pintan una vez y se reutilizan.
//  Portado del juego de cámara del Oráculo (solo lectura) a script clásico.
// ============================================================================
(function () {
const W = 1280, H = 720;
const { escenario } = window.LucharEscenarios;
const RAIZ = new URL(document.currentScript.src, location.href), VERSION = RAIZ.searchParams.get('v') || '';
const rutaImagen = (nombre) => new URL(`../img/${nombre}.webp?v=${VERSION}`, RAIZ).href;
// `lado` es la izquierda, `rosa` la derecha, `alto` lo que sale bien y `peligro` lo que hay que evitar.
const COLOR = { lado: '#33cbd3', rosa: '#ff6fb5', alto: '#eec239', peligro: '#ff5e3a', claro: '#f9fafb', oscuro: '#111827' };
const CALMA = matchMedia('(prefers-reduced-motion: reduce)').matches;

const lamina = (w, h) => { const l = document.createElement('canvas'); l.width = w; l.height = h; return l; };
const conAlfa = (hex, a) => hex + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0');

// ---------- Piezas ----------
const guardadas = new Map();
function pieza(clave, lado, pintar) {
  if (!guardadas.has(clave)) {
    const l = lamina(lado, lado), x = l.getContext('2d');
    x.translate(lado / 2, lado / 2); pintar(x); guardadas.set(clave, l);
  }
  return guardadas.get(clave);
}
function poner(g, l, x, y, escala = 1) { const a = l.width * escala; g.drawImage(l, x - a / 2, y - a / 2, a, a); }

const halo = (color) => pieza('halo' + color, 256, (x) => {
  const d = x.createRadialGradient(0, 0, 0, 0, 0, 128);
  d.addColorStop(0, conAlfa(color, 0.85)); d.addColorStop(0.3, conAlfa(color, 0.35)); d.addColorStop(1, conAlfa(color, 0));
  x.fillStyle = d; x.fillRect(-128, -128, 256, 256);
});
// Pinta una pieza con `lado` medidas de ancho, sin suavizar, para que se vea el píxel.
function ponerPixel(g, l, x, y, lado, giro = 0) {
  g.imageSmoothingEnabled = false;
  if (giro) { g.save(); g.translate(x, y); g.rotate(giro); g.drawImage(l, -lado / 2, -lado / 2, lado, lado); g.restore(); }
  else g.drawImage(l, x - lado / 2, y - lado / 2, lado, lado);
  g.imageSmoothingEnabled = true;
}
// Flecha de los avisos. `giro` 0 apunta hacia arriba.
function flecha(g, x, y, r, giro, color) {
  g.save(); g.translate(x, y); g.rotate(giro); g.fillStyle = color;
  g.beginPath(); g.moveTo(0, -r); g.lineTo(r, 0); g.lineTo(r * 0.4, 0); g.lineTo(r * 0.4, r); g.lineTo(-r * 0.4, r); g.lineTo(-r * 0.4, 0); g.lineTo(-r, 0);
  g.closePath(); g.fill(); g.restore();
}
// El color dice de qué lado es la diana. Vale cualquier mano.
const colorCarril = (c) => (c === 0 || c === 1 || c === 4 || c === 6 ? COLOR.lado : COLOR.rosa);

// Celda de la hoja de piezas con un borde de un píxel, para que se distinga en
// cualquier escenario.
const GRANDE = 104;
const recortada = (columna, borde) => pieza(`recortada${columna}`, GRANDE, (x) => {
  const c = celda(columna, 0), b = tenir(c, borde);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) x.drawImage(b, i - CELDA / 2, j - CELDA / 2);
  x.drawImage(c, -CELDA / 2, -CELDA / 2);
});
// La forma de una pieza rellena de un solo color.
function tenir(original, color) {
  const l = lamina(original.width, original.height), x = l.getContext('2d');
  x.drawImage(original, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, l.width, l.height);
  return l;
}
// Guante (carriles 0 a 3) o bota (4 a 7) del color de su lado. Si la hoja de
// piezas no se ha podido descargar, un círculo con el mismo color.
const golpe = (carril) => (piezas ? recortada([0, 0, 1, 1, 2, 3, 2, 3][carril], COLOR.oscuro) : pieza('reserva' + carril, GRANDE, (x) => {
  x.beginPath(); x.arc(0, 0, 44, 0, 7); x.fillStyle = colorCarril(carril); x.fill(); x.lineWidth = 6; x.strokeStyle = COLOR.oscuro; x.stroke();
}));
// El mismo, sin color, para los que se escapan.
const golpeGris = (carril) => pieza(`gris${carril}|${!!piezas}`, GRANDE, (x) => {
  const l = golpe(carril), m = -GRANDE / 2;
  x.drawImage(l, m, m); x.globalCompositeOperation = 'saturation'; x.fillStyle = '#808080'; x.fillRect(m, m, GRANDE, GRANDE);
  x.globalCompositeOperation = 'destination-in'; x.drawImage(l, m, m);
});
// Destello de los aciertos.
const impacto = () => (piezas ? celda(4, 0) : pieza('impacto', CELDA, (x) => {
  x.beginPath(); for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, r = i % 2 ? 22 : 46; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  x.closePath(); x.fillStyle = '#ffffff'; x.fill(); x.lineWidth = 5; x.strokeStyle = COLOR.alto; x.stroke();
}));
// Diana redonda, a tamaño de píxel de recreativa, con el guante o la
// bota que le toca, apagado.
const diana = (carril, r) => pieza(`diana${carril}|${r}|${!!piezas}`, 2 * Math.ceil((r + 12) / MEDIDA), (x) => {
  const color = colorCarril(carril);
  x.scale(1 / MEDIDA, 1 / MEDIDA);
  x.beginPath(); x.arc(0, 0, r, 0, 7); x.fillStyle = conAlfa(COLOR.oscuro, 0.47); x.fill();
  x.globalAlpha = 0.3; x.drawImage(golpe(carril), -r * 0.62, -r * 0.62, r * 1.24, r * 1.24); x.globalAlpha = 1;
  x.lineWidth = 13; x.strokeStyle = COLOR.oscuro; x.stroke();
  x.lineWidth = 6; x.strokeStyle = color; x.stroke();
});
const mina = () => (piezas ? recortada(5, COLOR.peligro) : pieza('mina', GRANDE, (x) => {
  x.beginPath(); for (let i = 0; i < 20; i++) { const a = i * Math.PI / 10, r = i % 2 ? 32 : 48; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  x.closePath(); x.fillStyle = COLOR.oscuro; x.fill(); x.lineWidth = 6; x.strokeStyle = COLOR.peligro; x.stroke();
}));
const barril = () => (piezas ? recortada(6, COLOR.peligro) : pieza('barril', GRANDE, (x) => {
  x.beginPath(); x.arc(0, 0, 44, 0, 7); x.fillStyle = '#9a4a1c'; x.fill(); x.lineWidth = 6; x.strokeStyle = COLOR.peligro; x.stroke();
}));
// Rayo de lado a lado, para agacharse o saltar. Los dientes corren hacia un
// lado, sin parpadear.
const RAYO_W = 480, RAYO_H = 18;
const tiraRayo = () => {
  if (!guardadas.has('rayo')) {
    const l = lamina(RAYO_W * 2, RAYO_H), x = l.getContext('2d');
    for (let i = 0; i < RAYO_W * 2; i += 3) {
      const n = (i % RAYO_W) / 3, a = Math.round(3 * azar(n + 900)), b = Math.round(3 * azar(n + 1700));
      x.fillStyle = conAlfa(COLOR.peligro, 0.35); x.fillRect(i, 1 + a, 3, RAYO_H - 2 - a - b);
      x.fillStyle = COLOR.peligro; x.fillRect(i, 4 + (a >> 1), 3, RAYO_H - 8 - (a >> 1) - (b >> 1));
      x.fillStyle = '#ffd9a0'; x.fillRect(i, 7, 3, 4); x.fillStyle = '#ffffff'; x.fillRect(i, 8, 3, 2);
    }
    guardadas.set('rayo', l);
  }
  return guardadas.get('rayo');
};
function rayo(g, x, y, ancho, alto) {
  const pixel = alto / 10, trozo = Math.min(RAYO_W, ancho / pixel), corre = CALMA ? 0 : Math.floor(performance.now() / 25) % RAYO_W;
  g.imageSmoothingEnabled = false; g.drawImage(tiraRayo(), corre, 0, trozo, RAYO_H, x, y - pixel * RAYO_H / 2, ancho, pixel * RAYO_H); g.imageSmoothingEnabled = true;
}

// ---------- Escenario ----------
// Todo se compone a tamaño de píxel de recreativa, en un lienzo pequeño que
// luego se amplía sin suavizar. Así el público, los efectos y el fondo
// comparten la misma rejilla y repintarlo cuesta muy poco.
const FONDO_W = 640, FONDO_H = 270, MEDIDA = H / FONDO_H, CELDA = 96;
const PIES = [[126, 0], [158, 3], [192, 1], [222, 5], [418, 2], [450, 4], [482, 6], [514, 7]];
const capa = lamina(480, FONDO_H), e = capa.getContext('2d', { alpha: false });
let decorado = null, piezas = null, pedido = 0;

function leerImagen(nombre) {
  return new Promise((ok, mal) => {
    const im = new Image();
    im.onload = () => ok(im); im.onerror = () => mal(new Error(`No se ha podido cargar ${nombre}`));
    im.src = rutaImagen(nombre);
  });
}
// La hoja con los guantes, los obstáculos y el público. No falla nunca.
async function cargarPiezas() { piezas = piezas || await leerImagen('luchar-piezas').catch(() => null); }
// Celda de 96 × 96 de la hoja de piezas. Si la hoja no ha cargado, sale vacía.
const celda = (columna, fila) => {
  if (!piezas) return lamina(CELDA, CELDA);
  return pieza(`celda${columna}|${fila}`, CELDA, (x) => x.drawImage(piezas, columna * CELDA, fila * CELDA, CELDA, CELDA, -CELDA / 2, -CELDA / 2, CELDA, CELDA));
};
// Copia de una persona del público con la luz del escenario.
function entintar(original, tinte) {
  const l = lamina(CELDA, CELDA), x = l.getContext('2d');
  x.drawImage(original, 0, 0);
  x.globalCompositeOperation = 'multiply'; x.fillStyle = tinte; x.fillRect(0, 0, CELDA, CELDA);
  x.globalCompositeOperation = 'destination-in'; x.drawImage(original, 0, 0);
  return l;
}
// Se queda solo con los píxeles del fondo que cumplen la condición.
function filtrar(fondo, cumple) {
  const l = lamina(FONDO_W, FONDO_H), x = l.getContext('2d', { willReadFrequently: true });
  x.drawImage(fondo, 0, 0);
  const datos = x.getImageData(0, 0, FONDO_W, FONDO_H), p = datos.data;
  for (let i = 0; i < p.length; i += 4) if (!cumple(p[i], p[i + 1], p[i + 2])) p[i + 3] = 0;
  x.putImageData(datos, 0, 0);
  return l;
}
// Fondo de reserva, por si no se puede descargar ninguno.
function fondoLiso() {
  const l = lamina(FONDO_W, FONDO_H), x = l.getContext('2d'), d = x.createLinearGradient(0, 0, 0, 200);
  d.addColorStop(0, '#0b1030'); d.addColorStop(1, '#3a1d4d');
  x.fillStyle = d; x.fillRect(0, 0, FONDO_W, 200); x.fillStyle = '#140d22'; x.fillRect(0, 200, FONDO_W, 70);
  return l;
}
// Deja listo un escenario. Nunca falla, porque sin imágenes también se juega.
async function cargarEscenario(id) {
  const turno = ++pedido;
  const conFondo = async (cual) => ({ datos: escenario(cual), imagen: await leerImagen(`luchar-fondo-${cual}`) });
  const [fondo] = await Promise.all([
    conFondo(id).catch(() => conFondo('puerto')).catch(() => ({ datos: { ...escenario('puerto'), efecto: '' }, imagen: null })),
    cargarPiezas(),
  ]);
  if (turno !== pedido) return; // mientras cargaba se ha pedido otro
  const { datos } = fondo, imagen = fondo.imagen || fondoLiso();
  decorado = {
    ...datos, imagen,
    publico: PIES.map(([x, columna]) => ({ x, persona: entintar(celda(columna, 1), datos.tinte) })),
    // En el gimnasio el público está detrás de las cuerdas del ring.
    delante: datos.id === 'gimnasio' && fondo.imagen ? filtrar(imagen, (r, v) => r > 95 && r > 1.5 * v) : null,
    faroles: datos.efecto === 'vapor' ? filtrar(imagen, (r, v, a) => r > 170 && r > 1.5 * v && a < 110) : null,
  };
}

// Números al azar que no cambian entre fotogramas.
const azar = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const punto = (x, y, lado, color, alfa) => { e.globalAlpha = Math.max(0, Math.min(1, alfa)); e.fillStyle = color; e.fillRect(Math.round(x), Math.round(y), lado, lado); };
const vaiven = (pulso) => 0.5 + 0.5 * Math.cos(pulso * 2 * Math.PI); // 1 en el pulso, 0 a contratiempo

// Lo que se mueve en cada escenario. `fuerza` va de 0,5 a 1 y `s` son segundos.
const EFECTOS = {
  agua(pulso, s, fuerza) {
    const paso = Math.floor(pulso * 2);
    for (let i = 0; i < 20 * fuerza; i++) {
      const y = 165 + azar(i + paso * 31) * 51, largo = 3 + azar(i * 3 + paso) * (y - 158) / 5;
      e.globalAlpha = 0.55; e.fillStyle = i % 4 ? '#8fdcd8' : '#ffe9b0';
      e.fillRect(Math.round(185 + azar(i * 7 + paso * 13) * (185 - largo)), Math.round(y), Math.round(largo), 1);
    }
  },
  petalos(pulso, s, fuerza) {
    for (let i = 0; i < 25 * fuerza; i++) {
      const baja = (azar(i) + s * (0.05 + 0.05 * azar(i + 40))) % 1;
      const x = (azar(i + 80) * FONDO_W + baja * 150 + 7 * Math.sin(s * 1.7 + i)) % FONDO_W;
      punto(x, baja * 262, 2, i % 3 ? '#ffb7cf' : '#ff86ab', 0.9);
    }
  },
  polvo(pulso, s, fuerza) {
    e.fillStyle = '#d8f5e4';
    [70, 190, 320, 450, 570].forEach((x) => {
      e.globalAlpha = 0.03 + 0.035 * fuerza * vaiven(pulso);
      e.beginPath(); e.moveTo(x - 26, 0); e.lineTo(x + 26, 0); e.lineTo(x + 44, 180); e.lineTo(x - 44, 180); e.fill();
    });
    for (let i = 0; i < 45 * fuerza; i++) {
      const baja = (azar(i) + s * 0.025 * (0.4 + azar(i + 9))) % 1, x = [70, 190, 320, 450, 570][i % 5] + (azar(i + 50) - 0.5) * 74 + 5 * Math.sin(s * 0.6 + i);
      punto(x, baja * 175, 1, '#fff3cf', 0.75 * Math.sin(Math.PI * baja));
    }
  },
  vapor(pulso, s, fuerza) {
    if (decorado.faroles) { e.globalCompositeOperation = 'lighter'; e.globalAlpha = 0.2 * fuerza * vaiven(pulso); e.drawImage(decorado.faroles, 0, 0); e.globalCompositeOperation = 'source-over'; }
    for (let i = 0; i < 24 * fuerza; i++) {
      const sube = (azar(i) + s * (0.09 + 0.05 * azar(i + 20))) % 1, r = 5 + 15 * sube;
      const x = [238, 400, 344][i % 3] + (azar(i + 60) - 0.5) * 46 + 12 * Math.sin(s * 0.7 + i) * sube;
      e.globalAlpha = 0.15 * Math.sin(Math.PI * sube); e.fillStyle = '#d6f2ea';
      e.beginPath(); e.arc(Math.round(x), Math.round(222 - 95 * sube), r, 0, 7); e.fill();
    }
  },
  fuegos(pulso, s, fuerza) {
    const ciclo = Math.floor(pulso / 8), k = pulso / 8 - ciclo; // un cohete cada ocho pulsos
    const x = [215, 270, 335, 250][((ciclo % 4) + 4) % 4], y = 38 + 26 * azar(ciclo), color = ['#ffd36b', '#ff8fb3', '#8fe9ef'][((ciclo % 3) + 3) % 3];
    if (k < 0.22) { for (let i = 0; i < 6; i++) punto(x, 150 + (y - 150) * (k / 0.22) + i * 3, 1, '#ffe9b0', 0.9 - i * 0.15); return; }
    const v = (k - 0.22) / 0.5;
    if (v >= 1) return;
    const abre = 30 * (1 - (1 - v) ** 3);
    for (let i = 0; i < 18; i++) for (let j = 0; j < 3; j++) {
      const a = i * Math.PI / 9, r = abre * (1 - j * 0.17);
      punto(x + Math.cos(a) * r, y + Math.sin(a) * r + 14 * v * v, 1, color, (1 - v) * (1 - j * 0.25) * fuerza);
    }
  },
  ascuas(pulso, s, fuerza) {
    const fuegos = [[161, 172, 34], [483, 198, 22], [625, 222, 46]];
    for (let i = 0; i < 25 * fuerza; i++) {
      const [fx, fy, ancho] = fuegos[i % 3], sube = (azar(i) + s * (0.12 + 0.12 * azar(i + 30))) % 1;
      punto(fx + (azar(i + 70) - 0.5) * ancho + 16 * Math.sin(s * 1.3 + i) * sube, fy - 120 * sube, i % 4 ? 1 : 2, i % 2 ? '#ffb13d' : '#ff6a2b', (1 - sube) * 1.3);
    }
  },
};
// Focos, confeti y líneas de velocidad, según el multiplicador.
function pintarAnimo(pulso, s, mult, nivel, izq, ancho, alto) {
  if (mult < 3) return;
  const giro = CALMA ? 0 : pulso, abajo = FONDO_H, tope = FONDO_H - alto;
  e.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    const x = izq + ancho * (0.14 + 0.24 * i), hacia = x + (1.5 - i) * 26 + 34 * Math.sin(giro * Math.PI / 8 + i * 1.7);
    e.globalAlpha = 0.08 + 0.04 * nivel; e.fillStyle = mult === 4 ? COLOR.alto : i % 2 ? '#ff9ec2' : COLOR.lado;
    e.beginPath(); e.moveTo(x - 4, tope); e.lineTo(x + 4, tope); e.lineTo(hacia + 34, abajo); e.lineTo(hacia - 34, abajo); e.fill();
  }
  e.globalCompositeOperation = 'source-over';
  if (CALMA) return;
  const colores = mult === 4 ? ['#ffe38a', COLOR.alto, '#fff6d6'] : [COLOR.lado, COLOR.rosa, COLOR.alto];
  for (let i = 0; i < (mult === 4 ? 46 : 16); i++) {
    const baja = (azar(i + 200) + s * (0.13 + 0.12 * azar(i + 300))) % 1;
    e.globalAlpha = 0.95; e.fillStyle = colores[i % 3];
    // Cada papelito gira, así que se ve de canto a ratos.
    e.fillRect(Math.round(izq + azar(i + 400) * ancho + 8 * Math.sin(s * 2 + i)), Math.round(tope + baja * alto), 2, Math.sin(s * 7 + i * 2) > 0 ? 3 : 1);
  }
  if (mult < 4) return;
  e.fillStyle = '#fff6d6';
  for (let i = 0; i < 18; i++) {
    const lado = i % 2, corre = (azar(i + 500) + s * (0.9 + azar(i + 600))) % 1, largo = 14 + 26 * azar(i + 700), x = corre * ancho * 0.17;
    e.globalAlpha = 0.5 * (1 - corre);
    e.fillRect(Math.round(lado ? izq + ancho - x - largo : izq + x), Math.round(tope + azar(i + 800) * alto), Math.round(largo * (1 - corre)), 1);
  }
}

// Nivel de cada banda en este instante, con caída suave.
function oir(sonido, t) {
  if (!sonido || t < 0) return null;
  const i = Math.floor(t / 0.01), cae = (l, pasos, k) => { let v = 0; for (let j = 0; j < pasos; j++) v = Math.max(v, (l[i - j] || 0) * k ** j); return Math.min(1, v); };
  return { nivel: sonido.nivel.map((n) => cae(n, 12, 0.9)), golpe: cae(sonido.ataques[0], 30, 0.9), chispa: cae(sonido.ataques[1], 30, 0.9) };
}
// `vista` sale de LucharVista, `pulso` es la posición en pulsos de la canción y
// `mult`, de 1 a 4, anima el escenario. Devuelve el lienzo y dónde ponerlo, en
// medidas del juego, para que cubra toda la pantalla con el suelo abajo.
function pintarEscenario({ vista, pulso, oido, mult }) {
  // En pantallas más anchas o más altas que el fondo, el píxel se hace mayor.
  const u = MEDIDA * Math.max(1, vista.visibleW / (FONDO_W * MEDIDA), vista.visibleH / H);
  const ancho = Math.min(FONDO_W, 2 * Math.ceil(vista.visibleW / u / 2)), alto = Math.min(FONDO_H, Math.ceil(vista.visibleH / u - 0.001));
  if (capa.width !== ancho || capa.height !== alto) { capa.width = ancho; capa.height = alto; }
  const izq = (FONDO_W - ancho) / 2, arriba = FONDO_H - alto, s = CALMA ? 0 : performance.now() / 1000;
  const sitio = { capa, x: W / 2 - ancho * u / 2, y: vista.arriba + vista.visibleH - alto * u, w: ancho * u, h: alto * u };
  e.setTransform(1, 0, 0, 1, -izq, -arriba); // a partir de aquí, en píxeles del fondo
  e.imageSmoothingEnabled = false; e.globalAlpha = 1; e.globalCompositeOperation = 'source-over';
  sitio.tinte = decorado?.tinte;
  if (!decorado) { e.fillStyle = '#0b1030'; e.fillRect(0, 0, FONDO_W, FONDO_H); return sitio; }
  e.drawImage(decorado.imagen, 0, 0, FONDO_W, FONDO_H);
  EFECTOS[decorado.efecto]?.(CALMA ? 0.5 : pulso, s, mult > 1 ? 1 : 0.5);
  e.globalAlpha = 1;
  decorado.publico.forEach(({ x, persona }, i) => {
    const salto = CALMA ? 0 : Math.round((mult > 1 ? 3 : 1) * Math.max(0, Math.cos((pulso + (i % 2) / 2) * 2 * Math.PI)));
    e.drawImage(persona, x - CELDA / 2, decorado.pie - CELDA - salto);
  });
  if (decorado.delante) e.drawImage(decorado.delante, 0, 0);
  // Velo para que destaquen el cuerpo y los guantes.
  e.globalAlpha = 0.25; e.fillStyle = '#060818'; e.fillRect(0, 0, FONDO_W, FONDO_H);
  pintarAnimo(pulso, s, mult, oido ? oido.nivel[1] : 0.3, izq, ancho, alto);
  e.globalAlpha = 1;
  return sitio;
}

window.LucharEscenario = { W, H, COLOR, CALMA, MEDIDA, halo, golpe, golpeGris, impacto, diana, mina, barril, poner, ponerPixel, flecha, rayo, colorCarril, oir, rutaImagen, cargarPiezas, cargarEscenario, pintarEscenario };
})();
