// ============================================================================
//  LUCHAR — escenario de concierto detrás de quien juega, y piezas con brillo
//  que se pintan una vez y se reutilizan.
//  Portado del juego de cámara del Oráculo (solo lectura) a script clásico.
// ============================================================================
(function () {
const W = 1280, H = 720;
const COLOR = { lado: '#33cbd3', alto: '#eec239', barra: '#fb7185', claro: '#f9fafb', oscuro: '#111827' };
const CALMA = matchMedia('(prefers-reduced-motion: reduce)').matches;
const HORIZONTE = H * 0.6;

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
const capa = lamina(W / 2, H / 2), e = capa.getContext('2d', { alpha: false });
e.scale(0.5, 0.5);
const haces = new Map();
function haz(color) {
  if (!haces.has(color)) {
    const l = lamina(200, 500), x = l.getContext('2d'), d = x.createLinearGradient(0, 0, 0, 500);
    d.addColorStop(0, conAlfa(color, 0.75)); d.addColorStop(0.5, conAlfa(color, 0.2)); d.addColorStop(1, conAlfa(color, 0));
    x.fillStyle = d; x.filter = 'blur(7px)'; // borde suave, calculado una sola vez
    for (const m of [1, 0.6, 0.25]) { x.globalAlpha = 0.45; x.beginPath(); x.moveTo(100 - 6 * m, 0); x.lineTo(100 + 6 * m, 0); x.lineTo(100 + 100 * m, 500); x.lineTo(100 - 100 * m, 500); x.fill(); }
    haces.set(color, l);
  }
  return haces.get(color);
}
const BARRAS = 40, alturas = new Float32Array(BARRAS), motas = Array.from({ length: 46 }, () => ({ x: Math.random() * W, y: Math.random(), v: 0.3 + Math.random(), r: 1.5 + Math.random() * 3 }));

// Nivel de cada banda en este instante, con caída suave.
function oir(sonido, t) {
  if (!sonido || t < 0) return null;
  const i = Math.floor(t / 0.01), cae = (l, pasos, k) => { let v = 0; for (let j = 0; j < pasos; j++) v = Math.max(v, (l[i - j] || 0) * k ** j); return Math.min(1, v); };
  return { nivel: sonido.nivel.map((n) => cae(n, 12, 0.9)), golpe: cae(sonido.ataques[0], 30, 0.9), chispa: cae(sonido.ataques[1], 30, 0.9) };
}
// `pulso` es la posición en pulsos de la canción y `mult`, de 1 a 4, enciende más luces.
function pintarEscenario({ pulso, oido, mult }) {
  const { nivel, golpe, chispa } = oido ?? { nivel: [0.35, 0.3, 0.25], golpe: 0, chispa: 0 };
  const principal = mult === 4 ? COLOR.alto : COLOR.lado, gira = CALMA ? 0 : pulso;
  e.globalAlpha = 1; e.globalCompositeOperation = 'source-over';
  e.fillStyle = '#080c15'; e.fillRect(0, 0, W, H);
  e.globalCompositeOperation = 'lighter';
  // Resplandor del fondo.
  e.globalAlpha = 0.22 + 0.16 * nivel[0]; e.drawImage(halo(principal), W / 2 - 800, HORIZONTE - 420, 1600, 840);
  // Focos.
  const focos = 3 + mult, colores = [COLOR.lado, mult >= 3 ? COLOR.barra : '#007278', mult === 4 ? COLOR.alto : COLOR.lado];
  for (let i = 0; i < focos; i++) {
    const u = focos === 1 ? 0.5 : i / (focos - 1), x = 90 + u * (W - 180);
    const ang = (0.5 - u) * 0.7 + 0.32 * Math.sin(gira * Math.PI / 4 + i * 1.9);
    e.save(); e.translate(x, -30); e.rotate(ang); e.globalAlpha = 0.3 + 0.3 * nivel[1] + 0.2 * chispa * (i % 2 ? 1 : 0.4);
    e.drawImage(haz(colores[i % 3]), -170, 0, 340, 900); e.restore();
  }
  // Ecualizador en el horizonte, con reflejo en el suelo.
  for (let i = 0; i < BARRAS; i++) {
    const u = Math.abs(i - (BARRAS - 1) / 2) / (BARRAS / 2), banda = nivel[u < 0.33 ? 0 : u < 0.68 ? 1 : 2];
    const meta = 20 + 300 * banda * (0.45 + 0.55 * Math.abs(Math.sin(i * 2.7 + Math.floor(gira * 2) * 1.3))) * (1 - 0.35 * u);
    alturas[i] += (meta - alturas[i]) * (meta > alturas[i] ? 0.5 : 0.12);
    const ancho = W / BARRAS, x = i * ancho + 4, h = alturas[i];
    e.fillStyle = mult === 4 && i % 2 ? COLOR.barra : principal;
    e.globalAlpha = 0.5; e.fillRect(x, HORIZONTE - h, ancho - 8, h);
    e.globalAlpha = 0.9; e.fillRect(x, HORIZONTE - h, ancho - 8, 4);
    e.globalAlpha = 0.12; e.fillRect(x, HORIZONTE, ancho - 8, h * 0.6);
  }
  // Suelo en perspectiva que avanza con la canción.
  e.strokeStyle = principal; e.lineWidth = 3; e.globalAlpha = 0.24 + 0.14 * golpe;
  e.beginPath();
  for (let i = -14; i <= 14; i++) { e.moveTo(W / 2 + i * 46, HORIZONTE); e.lineTo(W / 2 + i * 230, H); }
  e.stroke();
  const avance = ((gira % 1) + 1) % 1;
  for (let i = 0; i < 9; i++) {
    const z = (i + avance) / 9, y = HORIZONTE + (H - HORIZONTE) * z ** 2.4;
    e.globalAlpha = (0.12 + 0.4 * z) * (0.7 + 0.3 * golpe); e.lineWidth = 1 + 4 * z; e.beginPath(); e.moveTo(0, y); e.lineTo(W, y); e.stroke();
  }
  e.globalAlpha = 0.8; e.fillStyle = principal; e.fillRect(0, HORIZONTE - 2, W, 3);
  // Motas de luz que suben, más cuanto mejor vas.
  const cuantas = CALMA ? 0 : 10 + 12 * (mult - 1), s = performance.now() / 1000;
  for (let i = 0; i < cuantas; i++) {
    const m = motas[i], y = 1 - ((m.y + s * 0.07 * m.v) % 1);
    e.globalAlpha = 0.65 * Math.sin(Math.PI * y); e.fillStyle = colores[i % 3];
    e.beginPath(); e.arc(m.x + 24 * Math.sin(s * m.v + i), y * H, m.r, 0, 7); e.fill();
  }
  e.globalCompositeOperation = 'source-over'; e.globalAlpha = 1;
  return capa;
}

window.LucharEscenario = { W, H, COLOR, halo, golpe, diana, mina, bola, poner, rayo, colorCarril, oir, pintarEscenario };
})();
