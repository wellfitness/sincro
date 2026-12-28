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
const COLOR = { lado: '#33cbd3', alto: '#eec239', barra: '#fb7185', claro: '#f9fafb', oscuro: '#111827' };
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
function trazoFlecha(x, r) {
  x.beginPath(); x.moveTo(0, -r * 0.56); x.lineTo(r * 0.52, r * 0.02); x.lineTo(r * 0.2, r * 0.02); x.lineTo(r * 0.2, r * 0.5);
  x.lineTo(-r * 0.2, r * 0.5); x.lineTo(-r * 0.2, r * 0.02); x.lineTo(-r * 0.52, r * 0.02); x.closePath();
}
const GIRO = [-Math.PI / 2, 0, 0, Math.PI / 2];
const colorCarril = (c) => (c >= 4 ? COLOR.claro : c === 0 || c === 3 ? COLOR.lado : COLOR.alto);
function forma(x, r, carril) { x.beginPath(); if (carril >= 4) x.roundRect(-r * 0.82, -r * 0.82, r * 1.64, r * 1.64, r * 0.3); else x.arc(0, 0, r, 0, 7); }
function simbolo(x, r, carril, color) {
  x.save(); x.fillStyle = color;
  if (carril >= 4) { x.font = r * 1.05 + 'px Righteous, sans-serif'; x.textAlign = 'center'; x.fillText(carril === 4 ? 'I' : 'D', 0, r * 0.38); }
  else { x.rotate(GIRO[carril]); trazoFlecha(x, r); x.lineJoin = 'round'; x.lineWidth = r * 0.1; x.strokeStyle = color; x.stroke(); x.fill(); }
  x.restore();
}
// Objeto de golpeo: un guante (carriles 0-3) o una bota (carriles 4 y 5) con el color del carril.
const golpe = (carril) => pieza('golpe' + carril, 220, (x) => {
  const color = colorCarril(carril), r = 52;
  x.globalAlpha = 0.75; x.drawImage(halo(color), -110, -110, 220, 220); x.globalAlpha = 1;
  x.beginPath(); x.arc(0, 0, r + 5, 0, 7); x.fillStyle = COLOR.oscuro; x.fill();
  x.beginPath(); x.arc(0, 0, r, 0, 7); x.fillStyle = color; x.fill();
  const luz = x.createLinearGradient(0, -r, 0, r); luz.addColorStop(0, '#ffffff99'); luz.addColorStop(0.45, '#ffffff00'); luz.addColorStop(1, '#00000059');
  x.fillStyle = luz; x.fill();
  x.fillStyle = conAlfa(COLOR.oscuro, 0.88);
  if (carril >= 4) {
    // Bota: caña y puntera.
    x.beginPath(); x.roundRect(-16, -30, 26, 44, 8); x.fill();
    x.beginPath(); x.roundRect(-16, 6, 44, 20, 9); x.fill();
  } else {
    // Puño: cuatro nudillos y el pulgar.
    x.beginPath(); x.roundRect(-28, -20, 56, 40, 12); x.fill();
    x.lineWidth = 4; x.strokeStyle = conAlfa(color, 0.7); x.lineCap = 'round';
    for (const k of [-14, 0, 14]) { x.beginPath(); x.moveTo(k, -20); x.lineTo(k, -6); x.stroke(); }
    x.beginPath(); x.roundRect(-36, -6, 14, 22, 7); x.fill();
  }
});
const diana = (carril, r) => pieza('diana' + carril + '|' + r, Math.ceil(r * 3.4), (x) => {
  const color = colorCarril(carril);
  forma(x, r, carril); x.fillStyle = conAlfa(COLOR.oscuro, 0.62); x.fill();
  x.shadowColor = color; x.shadowBlur = 18; x.lineWidth = 6; x.strokeStyle = color; x.stroke(); x.stroke(); x.shadowBlur = 0;
  forma(x, r * 0.82, carril); x.lineWidth = 2; x.strokeStyle = conAlfa(color, 0.45); x.stroke();
  x.globalAlpha = 0.5; simbolo(x, r * 0.62, carril, color);
});
const mina = () => pieza('mina', 220, (x) => {
  x.globalAlpha = 0.8; x.drawImage(halo(COLOR.barra), -110, -110, 220, 220); x.globalAlpha = 1;
  x.beginPath(); for (let i = 0; i < 20; i++) { const a = i * Math.PI / 10, r = i % 2 ? 40 : 62; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  x.closePath(); x.lineJoin = 'round'; x.lineWidth = 8; x.strokeStyle = COLOR.oscuro; x.stroke(); x.fillStyle = COLOR.barra; x.fill();
  x.beginPath(); x.arc(0, 0, 33, 0, 7); x.fillStyle = COLOR.oscuro; x.fill();
  x.lineWidth = 9; x.lineCap = 'round'; x.strokeStyle = COLOR.barra;
  x.beginPath(); x.moveTo(-13, -13); x.lineTo(13, 13); x.moveTo(13, -13); x.lineTo(-13, 13); x.stroke();
});
const bola = () => pieza('bola', 300, (x) => {
  x.globalAlpha = 0.9; x.drawImage(halo(COLOR.barra), -150, -150, 300, 300); x.globalAlpha = 1;
  const d = x.createRadialGradient(-34, -38, 6, 0, 0, 100);
  d.addColorStop(0, '#fff1f2'); d.addColorStop(0.25, '#fb7185'); d.addColorStop(0.75, '#be123c'); d.addColorStop(1, '#111827');
  x.beginPath(); x.arc(0, 0, 100, 0, 7); x.fillStyle = d; x.fill(); x.lineWidth = 4; x.strokeStyle = '#fecdd3'; x.stroke();
});
// Rayo de lado a lado, para agacharse o saltar.
function rayo(g, x, y, ancho, alto, color) {
  const d = g.createLinearGradient(0, y - alto * 2.2, 0, y + alto * 2.2);
  d.addColorStop(0, conAlfa(color, 0)); d.addColorStop(0.5, conAlfa(color, 0.75)); d.addColorStop(1, conAlfa(color, 0));
  g.fillStyle = d; g.fillRect(x, y - alto * 2.2, ancho, alto * 4.4);
  g.fillStyle = color; g.fillRect(x, y - alto / 2, ancho, alto);
  g.fillStyle = '#ffffffd9'; g.fillRect(x, y - alto / 7, ancho, alto / 3.5);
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
  const [fondo, hoja] = await Promise.all([
    conFondo(id).catch(() => conFondo('puerto')).catch(() => ({ datos: { ...escenario('puerto'), efecto: '' }, imagen: null })),
    piezas || leerImagen('luchar-piezas').catch(() => null),
  ]);
  if (turno !== pedido) return; // mientras cargaba se ha pedido otro
  piezas = hoja;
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
  const colores = mult === 4 ? ['#ffe38a', COLOR.alto, '#fff6d6'] : [COLOR.lado, COLOR.barra, COLOR.alto];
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

window.LucharEscenario = { W, H, COLOR, halo, golpe, diana, mina, bola, poner, rayo, colorCarril, oir, celda, cargarEscenario, pintarEscenario };
})();
