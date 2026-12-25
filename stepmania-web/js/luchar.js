(function () {
// ============================================================================
//  LUCHAR — motor del modo: cámara, detector, flujo, dibujo y puntuación.
//  Portado del juego de cámara del Oráculo (solo lectura) a script clásico.
//  Todo va dentro de una función para no pisar nombres globales de Sincro
//  (core.js, scores.js) ni de los demás scripts de Luchar.
// ============================================================================
const { limitar, juzgar, crearGolpeadorManos, crearDetectorPie, lineaPie, elegirNota, calcularNota } = window.LucharReglas;
const { cancionDeBiblioteca, crearCoreografia } = window.LucharMusica;
const { W, H, COLOR, halo, golpe: piezaGolpe, diana: piezaDiana, mina: piezaMina, bola: piezaBola, poner, rayo, colorCarril, oir, pintarEscenario } = window.LucharEscenario;
const { leerAjustes, guardarAjuste } = window.LucharAjustes;
const { Aviso, textoDeError } = window.LucharAvisos;
const VERSION = new URL(document.currentScript.src, location.href).searchParams.get('v') || '';
const URL_WORKER = new URL(`luchar-detector.worker.js?v=${VERSION}`, document.currentScript.src).href;

const $ = (id) => document.getElementById(id);
const lienzo = $('lienzo'), g = lienzo.getContext('2d'), video = $('video');
const APROX = 1.8, RADIO = 74;
// Los modos de prueba, sin cámara o con un vídeo, solo existen en el equipo de desarrollo.
const EN_PRUEBAS = location.hostname === 'localhost';
const params = new URLSearchParams(EN_PRUEBAS ? location.search : '');
const DEMO = params.has('demo'), VIDEO_PRUEBA = params.get('video');

let ctx, worker, delegado = '', ocupado = false, bucleVivo = false, arranque = 0;
let cancion, fuente, partida = null, fase = 'menu', inicioAudio = 0;
let cuerpo = null, manos = [null, null], dianas = null, lineaBarra = 0, anchoFijo = 0, altoFijo = 0, lineasPie = [0, 0];
let tPrevio = 0, sujetando = 0, efectos = [], chispas = [], letreros = [], juicio = null, sacudida = 0, costes = [], fotogramas = [];
let msDibujo = 0, puntosVistos = null, haySilueta = false, imagenSilueta = null, recorte = null, cuadro = null, ecos = [], estelas = [[], []], puntosVistosMarcador = 0, huella = null, alturas = [];
let listaCanciones = [], cancionId = null;
// El golpe de mano y la patada salen de las reglas puras, que se prueban aparte.
const golpeadorManos = crearGolpeadorManos({ radio: RADIO });
const detectoresPie = [crearDetectorPie(), crearDetectorPie()];
let pausa = false, ocupadoDesde = 0, preparando = false;
const nuevaCapa = () => { const l = document.createElement('canvas'); l.width = W / 2; l.height = H / 2; const x = l.getContext('2d'); x.scale(0.5, 0.5); return x; };
const relleno = nuevaCapa(), contorno = nuevaCapa();
let retraso = Math.min(0.3, Math.max(0, Number(leerAjustes().retraso) || 0.09));

const tiempo = () => ctx.currentTime - inicioAudio - (ctx.outputLatency || 0);
const mult = () => Math.min(4, 1 + Math.floor(partida.combo / 10));
const conPatadas = () => $('patadas').checked, conSaltos = () => $('saltar').checked, conObjetos = () => $('esquivar').checked;
const conAgacharse = () => $('agacharse').checked, conTrampas = () => $('trampas').checked;
const opciones = () => ({ patadas: conPatadas(), esquivar: conObjetos(), agacharse: conAgacharse(), saltar: conSaltos(), trampas: conTrampas() });
const CALMA = matchMedia('(prefers-reduced-motion: reduce)').matches;
const avisar = (t) => { document.querySelectorAll('.aviso').forEach((p) => { p.textContent = t; }); };
const rehabilitar = () => { [$('jugar'), $('otra')].forEach((b) => { b.disabled = false; }); };

// ---------- Cámara y detector ----------
async function prepararCamara(sigue) {
  if (DEMO || video.srcObject || (VIDEO_PRUEBA && video.src)) return;
  if (VIDEO_PRUEBA) { video.src = URL.createObjectURL(await (await fetch(VIDEO_PRUEBA)).blob()); video.loop = true; }
  else {
    const camara = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } } });
    // Si se ha salido mientras se encendía, se apaga sin llegar a usarla.
    if (!sigue()) { camara.getTracks().forEach((p) => p.stop()); return; }
    video.srcObject = camara;
  }
  await video.play();
  // Si se ha cancelado mientras el vídeo arrancaba, se apaga la cámara.
  if (!sigue()) apagarCamara();
}
function crearDetector(preferido) {
  return new Promise((ok, mal) => {
    const w = new Worker(URL_WORKER);
    const fallar = (m) => {
      console.error(m); w.terminate(); mal(new Error(m));
      if (worker === w) { worker = null; ocupado = false; detectorCaido(); }
    };
    w.onerror = (e) => fallar(e.message);
    w.onmessage = ({ data }) => {
      if (data.tipo === 'listo') ok({ w, delegado: data.delegado });
      else if (data.tipo === 'error') fallar(data.mensaje);
      else if (w === worker) recibirPostura(data);
      else { data.silueta?.close(); data.recorte?.close(); data.imagen?.close(); }
    };
    w.postMessage({ tipo: 'preparar', delegado: preferido });
  });
}
function usar({ w, delegado: d }) { worker?.terminate(); worker = w; delegado = d; ocupado = false; costes = []; }
// El detector puede fallar ya en marcha, por ejemplo si se pierde la gráfica. Se sigue con el procesador.
async function detectorCaido() {
  const intento = arranque, sigue = () => intento === arranque && (fase === 'colocar' || fase === 'jugando');
  if (!sigue()) return;
  cuerpo = null; puntosVistos = null; manos = [null, null];
  try {
    if (delegado === 'CPU') throw new Error('El detector falla también con el procesador');
    guardarAjuste('delegado', 'CPU');
    pausar(true);
    const nuevo = await crearDetector('CPU');
    if (!sigue()) { nuevo.w.terminate(); return; }
    usar(nuevo); pausar(false);
  } catch (e) {
    console.error(e);
    if (!sigue()) return;
    alMenu(); avisar('El detector de movimiento ha dejado de funcionar. Vuelve a intentarlo y, si se repite, recarga la página.');
  }
}
async function prepararDetector(sigue) {
  if (DEMO || worker) return;
  const nuevo = await crearDetector(leerAjustes().delegado || 'GPU');
  // Si se ha cancelado mientras arrancaba, se tira el detector recién creado.
  if (sigue && !sigue()) { nuevo.w.terminate(); return; }
  usar(nuevo);
}
function recibirPostura(data) {
  ocupado = false;
  // En pausa no se juzga nada y las imágenes que llegan se cierran.
  if (pausa) { data.silueta?.close(); data.recorte?.close(); data.imagen?.close(); return; }
  costes.push(data.coste); if (costes.length > 120) costes.shift();
  fotogramas.push(performance.now()); if (fotogramas.length > 60) fotogramas.shift();
  // El fotograma vuelve con su recorte, para que el cuerpo que se ve coincida con el borde.
  if (data.silueta) siluetaDeCamara(data.silueta, data.recorte, data.imagen); else data.imagen?.close();
  huella = data.puntos ? data.huella : null;
  // Va antes de mirar los hombros, porque de perfil uno de ellos deja de verse bien.
  if (fase === 'jugando') mirarObjetos(data.cancion);
  if (data.puntos) recibir(data.puntos.map(aLienzo), data.cancion); else { cuerpo = null; puntosVistos = null; manos = [null, null]; }
  if (fase === 'colocar' && costes.length === 25) elegirDelegado();
}
// Según el equipo gana la gráfica o el procesador. Se mide con el juego en marcha, mientras te colocas.
let medidas = {}, comparando = false;
async function elegirDelegado() {
  if (leerAjustes().delegado || comparando) return;
  medidas[delegado] = mediana(costes.slice(5));
  const otro = delegado === 'GPU' ? 'CPU' : 'GPU';
  let siguiente = otro;
  if (medidas[otro] !== undefined) {
    siguiente = medidas[otro] < medidas[delegado] ? otro : delegado;
    guardarAjuste('delegado', siguiente);
  }
  if (siguiente === delegado) return;
  comparando = true;
  try {
    const nuevo = await crearDetector(siguiente);
    // Si ya ha empezado la canción no se cambia, para no cortar la partida.
    if (fase === 'colocar') usar(nuevo); else nuevo.w.terminate();
  } catch { /* se sigue con el que ya funciona */ } finally { comparando = false; }
}
function encaje() {
  const e = Math.max(W / video.videoWidth, H / video.videoHeight);
  const w = video.videoWidth * e, h = video.videoHeight * e;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}
const aLienzo = (p) => { const r = encaje(); return { x: W - (r.x + p.x * r.w), y: r.y + p.y * r.h, v: p.visibility ?? 1 }; };

let ultimoVideo = -1;
async function enviarFotograma() {
  if (ocupado || !worker || video.readyState < 2 || video.currentTime === ultimoVideo) return;
  ocupado = true; ocupadoDesde = performance.now(); ultimoVideo = video.currentTime;
  const cancionT = fase === 'jugando' ? tiempo() : 0, ms = performance.now();
  try {
    const ancho = 640;
    const imagen = await createImageBitmap(video, { resizeWidth: ancho, resizeHeight: Math.round(ancho * video.videoHeight / video.videoWidth) });
    worker.postMessage({ tipo: 'imagen', imagen, ms, color: fase === 'jugando' && mult() === 4 ? COLOR.alto : COLOR.lado, cancion: cancionT }, [imagen]);
  } catch (e) { ocupado = false; console.error(e); }
}

// ---------- Postura ----------
function colocarDianas(c) {
  const lim = (x) => Math.min(W - RADIO - 10, Math.max(RADIO + 10, x));
  const alto = Math.max(RADIO + 64, c.y - 1.35 * c.w), lado = Math.max(alto + 120, c.y - 0.1 * c.w);
  // Con patadas se separan las dianas de arriba para dejarles sitio en el centro.
  const dentroX = Math.max(conPatadas() ? 140 : RADIO + 12, 0.72 * c.w), fueraX = Math.max(dentroX + (conPatadas() ? 110 : 2 * RADIO + 12), 1.65 * c.w);
  dianas = [[-fueraX, lado], [-dentroX, alto], [dentroX, alto], [fueraX, lado]].map(([x, y]) => ({ x: lim(c.x + x), y }));
  if (conPatadas() && c.tobillos && c.rodillas) {
    // Línea del pie: media espinilla de cada pierna, con las medidas tomadas al colocarse.
    lineasPie = [0, 1].map((i) => lineaPie(c.tobillos[i], c.rodillas[i]));
    const y = Math.min(H - 90, c.cadera + 0.2 * (c.cadera - c.y));
    dianas.push({ x: c.x - 48, y }, { x: c.x + 48, y });
  }
  anchoFijo = c.w; altoFijo = c.y; lineaBarra = c.nariz + 0.55 * c.w;
}
function recibir(p, t) {
  puntosVistos = p;
  if (p[11].v < 0.5 || p[12].v < 0.5) { cuerpo = null; manos = [null, null]; return; }
  const pies = [25, 26, 27, 28].every((i) => p[i].v > 0.5 && p[i].y < H);
  cuerpo = { x: (p[11].x + p[12].x) / 2, y: (p[11].y + p[12].y) / 2, w: Math.hypot(p[11].x - p[12].x, p[11].y - p[12].y), nariz: p[0].y,
    pelvis: p[23].v > 0.5 && p[24].v > 0.5 && Math.max(p[23].y, p[24].y) < H ? (p[23].y + p[24].y) / 2 : null,
    cadera: [23, 24, 25, 26].every((i) => p[i].v > 0.5 && p[i].y < H) ? (p[23].y + p[24].y) / 2 : null,
    tobillos: pies ? [p[27].y, p[28].y] : null,
    rodillas: pies ? [p[25].y, p[26].y] : null };
  const previasManos = manos;
  // Centro de la mano, entre la muñeca y la base del índice.
  manos = [[15, 19], [16, 20]].map(([m, i]) => (p[m].v < 0.4 ? null : { x: (p[m].x + p[i].x) / 2, y: (p[m].y + p[i].y) / 2 }));
  if (fase === 'colocar') { colocarDianas(cuerpo); return; }
  if (fase !== 'jugando') return;
  mirarMinas(t);
  for (const golpe of golpeadorManos.golpear(manos, previasManos, dianas.slice(0, 4), t, tPrevio)) golpear(golpe.carril, golpe.t);
  tPrevio = t;
  // Patada: el tobillo de ese lado cruza hacia arriba la línea del pie. Una rodillada también la cruza.
  if (conPatadas()) [27, 28].forEach((k, i) => {
    if (p[k].v <= 0.4) return;
    if (detectoresPie[i].sube(p[k].y, lineasPie[i])) golpear(4 + i, t);
  });
  const enElAire = estaSaltando(t);
  for (const b of partida.barras) {
    if (b.tipo !== 'objeto' && b.estado === 'viva' && Math.abs(t - retraso - b.t) < 0.3 && (b.tipo === 'salto' ? enElAire : cuerpo.nariz > lineaBarra)) b.ok = true;
  }
}
// Salto: nariz y caderas suben a la vez respecto a su altura habitual de los últimos 2 segundos.
// Si solo sube la nariz, es que se ha estirado.
const mediana = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];
function estaSaltando(t) {
  if (cuerpo.pelvis === null) return false;
  const base = alturas.filter((a) => a.t < t - 0.2);
  alturas = alturas.filter((a) => a.t > t - 2); alturas.push({ t, nariz: cuerpo.nariz, pelvis: cuerpo.pelvis });
  if (base.length < 5) return false;
  const minimo = 0.25 * anchoFijo;
  return mediana(base.map((a) => a.nariz)) - cuerpo.nariz > minimo && mediana(base.map((a) => a.pelvis)) - cuerpo.pelvis > minimo;
}

// ---------- Objetos que se esquivan ----------
function esCuerpo(x, y) {
  if (DEMO) return x >= 0 && y >= 0 && x < W && y < H && relleno.getImageData(x / 2, y / 2, 1, 1).data[3] > 0;
  const r = encaje(), u = Math.floor((W - x - r.x) / r.w * huella.ancho), v = Math.floor((y - r.y) / r.h * huella.alto);
  return u >= 0 && v >= 0 && u < huella.ancho && v < huella.alto && huella.datos[v * huella.ancho + u] === 1;
}
// Cada objeto apunta a donde estás cuando aparece. Son uno o dos círculos a la altura de los hombros.
function apuntar(b) {
  const w = anchoFijo, x = cuerpo?.x ?? (dianas[1].x + dianas[2].x) / 2, y = (cuerpo?.y ?? altoFijo) + 0.35 * w, r = 0.3 * w;
  b.bolas = b.lado === 'puerta' ? [{ x: x - 0.72 * w, y, r }, { x: x + 0.72 * w, y, r }] : [{ x: x + (b.lado === 'izquierda' ? -0.55 : 0.55) * w, y, r }];
}
function parteTocada({ x, y, r }) {
  let toca = 0, total = 0;
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
    if (i * i + j * j > 16) continue;
    total++; if (esCuerpo(x + i * r / 4, y + j * r / 4)) toca++;
  }
  return toca / total;
}
function mirarObjetos(t) {
  for (const b of partida.barras) {
    if (b.tipo !== 'objeto' || b.estado !== 'viva' || !b.bolas || Math.abs(t - retraso - b.t) > 0.15) continue;
    if (!DEMO && (!huella || huella.datos.reduce((a, v) => a + v, 0) < huella.datos.length * 0.03)) continue;
    b.tocado = Math.min(b.tocado ?? 1, Math.max(...b.bolas.map(parteTocada)));
    // Se perdona un roce.
    if (b.tocado < 0.15) b.ok = true;
  }
}

// ---------- Puntuación ----------
function golpear(carril, t) {
  const real = t - retraso;
  const nota = elegirNota(partida.notas, carril, real);
  if (!nota) return;
  const error = real - nota.t, veredicto = juzgar(error);
  if (!veredicto) return;
  const { nombre, valor } = veredicto;
  nota.estado = 'dada';
  retraso = limitar(retraso + error * 0.08, 0, 0.3);
  partida.cuenta[nombre]++; sumar(valor);
  estallar(dianas[carril], nombre === 'Perfecto' ? COLOR.alto : COLOR.lado, nombre === 'Perfecto' ? 22 : 10);
  letrero(`${nombre} +${valor * mult()}`, dianas[carril], nombre === 'Perfecto' ? COLOR.alto : COLOR.claro);
}
function estallar(d, color, cuantas) {
  const t = performance.now();
  efectos.push({ x: d.x, y: d.y, t, color, fuerte: cuantas > 20 });
  if (CALMA) return;
  for (let i = 0; i < cuantas; i++) {
    const a = Math.random() * 7, v = 200 + Math.random() * 650;
    chispas.push({ x: d.x, y: d.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 150, t, color, r: 3 + Math.random() * 6 });
  }
}
function letrero(txt, d, color) { letreros.push({ txt, x: Math.min(W - 130, Math.max(130, d.x)), y: d.y, t: performance.now(), color }); }
function sonar(tipo) {
  const o = ctx.createOscillator(), v = ctx.createGain(), t = ctx.currentTime;
  const [forma, de, a, largo, nivel] = tipo === 'mina' ? ['sawtooth', 160, 35, 0.45, 0.35] : ['triangle', 660, 1320, 0.25, 0.2];
  o.type = forma; o.frequency.setValueAtTime(de, t); o.frequency.exponentialRampToValueAtTime(a, t + largo);
  v.gain.setValueAtTime(nivel, t); v.gain.exponentialRampToValueAtTime(0.001, t + largo);
  o.connect(v).connect(ctx.destination); o.start(t); o.stop(t + largo);
}
function mirarMinas(t) {
  for (const m of partida.minas) {
    if (m.estado !== 'viva' || Math.abs(t - retraso - m.t) > 0.12) continue;
    const d = dianas[m.carril];
    if (!manos.some((x) => x && Math.hypot(x.x - d.x, x.y - d.y) < RADIO * 0.9)) continue;
    m.estado = 'pisada'; partida.minasTocadas++; partida.combo = 0; partida.puntos = Math.max(0, partida.puntos - 250);
    estallar(d, COLOR.barra, 40); letrero('Trampa -250', d, COLOR.barra); sonar('mina'); sacudida = performance.now();
  }
}
function sumar(valor) {
  partida.combo++; partida.mejorCombo = Math.max(partida.mejorCombo, partida.combo);
  partida.puntos += valor * mult();
  if (partida.combo % 25 === 0) { mostrar(`${partida.combo} seguidas`); sonar('racha'); dianas.forEach((d) => estallar(d, COLOR.alto, 14)); }
}
function mostrar(texto) { juicio = { texto, t: performance.now() }; }
function repasar(t) {
  const margen = 0.26 + retraso + 0.12;
  for (const n of partida.notas) if (n.estado === 'viva' && t > n.t + margen) { n.estado = 'fallada'; partida.cuenta.Fallo++; partida.combo = 0; letrero('Fallo', dianas[n.carril], COLOR.barra); }
  for (const b of partida.barras) if (b.tipo === 'objeto' && !b.bolas && b.t - t < APROX) apuntar(b);
  for (const b of partida.barras) if (b.estado === 'viva' && t > b.t + (b.tipo === 'objeto' ? 0.15 : 0.3) + retraso + 0.12) {
    b.estado = 'hecha';
    if (b.ok) { partida.superadas[b.tipo]++; sumar(150); mostrar(b.tipo === 'salto' ? 'Buen salto' : 'Esquivada'); } else {
      partida.combo = 0; mostrar('Te ha dado');
      if (b.tipo === 'objeto') { b.bolas.forEach((d) => estallar(d, COLOR.barra, 25)); sonar('mina'); sacudida = performance.now(); }
    }
  }
}

// ---------- Demo sin cámara, para probar el juego ----------
function simular() {
  const t = tiempo(), visto = t - 0.08;
  const base = { x: 640, y: 440, w: 230, nariz: 300 };
  const p = Array.from({ length: 33 }, () => ({ x: 640, y: 440, v: 1 }));
  p[11] = { x: 525, y: 440, v: 1 }; p[12] = { x: 755, y: 440, v: 1 };
  const barra = fase === 'jugando' && partida.barras.some((b) => b.tipo === 'agacharse' && Math.abs(visto - b.t) < 0.3);
  p[0] = { x: 640, y: barra ? 450 : base.nariz, v: 1 };
  const toca = (i) => fase === 'jugando' && partida.notas.some((n) => n.carril === 4 + i && Math.abs(n.t - visto) < 0.12);
  // La rodilla queda por encima del tobillo, como en un cuerpo real: así la línea del pie cae a media espinilla
  // y el detector vuelve a armarse después de cada patada.
  [23, 24].forEach((k, i) => { p[k] = { x: i ? 700 : 580, y: 560, v: 1 }; p[k + 2] = { x: i ? 700 : 580, y: toca(i) ? 570 : 620, v: 1 }; });
  [[0, 1], [3, 2]].forEach((carriles, i) => {
    let pos = { x: i ? 800 : 480, y: 640 };
    if (fase === 'colocar' && dianas) pos = dianas[carriles[1]];
    if (fase === 'jugando') {
      const n = partida.notas.filter((x) => carriles.includes(x.carril)).sort((a, b) => Math.abs(a.t - visto) - Math.abs(b.t - visto))[0];
      if (n) { const k = Math.min(1, Math.abs(n.t - visto) / 0.2), d = dianas[n.carril]; pos = { x: d.x + (pos.x - d.x) * k, y: d.y + (pos.y - d.y) * k }; }
    }
    p[7 + i] = { x: i ? 670 : 610, y: p[0].y - 5, v: 1 };
    p[13 + i] = { x: (p[11 + i].x + pos.x) / 2 + (i ? 30 : -30), y: (p[11 + i].y + pos.y) / 2, v: 1 };
    // El tobillo sube cuando toca una patada, para que la demo ejercite la detección.
    p[27 + i] = { x: i ? 700 : 580, y: toca(i) ? 560 : 690, v: 1 };
    const a = i ? 16 : 15; p[a] = { ...pos, v: 1 }; p[a + 4] = { ...pos, v: 1 };
  });
  if (fase === 'jugando' && partida.barras.some((b) => b.tipo === 'salto' && Math.abs(visto - b.t) < 0.2)) p.forEach((q) => { q.y -= 90; });
  const o = fase === 'jugando' && params.get('demo') !== 'quieta' && partida.barras.find((b) => b.tipo === 'objeto' && Math.abs(visto - b.t) < 0.3);
  if (o) p.forEach((q) => { if (o.lado === 'puerta') q.x = 640 + (q.x - 640) * 0.15; else q.x += o.lado === 'izquierda' ? 190 : -190; });
  siluetaDePuntos(p);
  if (fase === 'jugando') mirarObjetos(t);
  recibir(p, t);
}

// ---------- Dibujo ----------
function texto(t, x, y, tam, color = COLOR.claro, alinear = 'center') {
  g.font = `${tam}px Righteous, sans-serif`; g.textAlign = alinear; g.lineWidth = tam / 6; g.lineJoin = 'round';
  g.strokeStyle = COLOR.oscuro; g.strokeText(t, x, y); g.fillStyle = color; g.fillText(t, x, y);
}
// Con cámara, la silueta llega pintada desde el worker. Esta versión es solo para la demo.
const GROSOR = 7;
function prepararSilueta(pintarForma) {
  relleno.globalCompositeOperation = contorno.globalCompositeOperation = 'source-over';
  relleno.clearRect(0, 0, W, H); contorno.clearRect(0, 0, W, H);
  pintarForma(relleno);
  for (let k = 0; k < 12; k++) contorno.drawImage(relleno.canvas, Math.cos(k * Math.PI / 6) * GROSOR, Math.sin(k * Math.PI / 6) * GROSOR, W, H);
  contorno.globalCompositeOperation = 'destination-out'; contorno.drawImage(relleno.canvas, 0, 0, W, H);
  contorno.globalCompositeOperation = 'source-in'; contorno.fillStyle = fase === 'jugando' && mult() === 4 ? COLOR.alto : COLOR.lado; contorno.fillRect(0, 0, W, H);
  relleno.globalCompositeOperation = 'source-in'; relleno.fillStyle = '#007278'; relleno.fillRect(0, 0, W, H);
  haySilueta = true;
}
// Las dos siluetas anteriores se guardan para dejar estela cuando vas encadenando.
function siluetaDeCamara(imagen, nuevoRecorte, nuevoCuadro) {
  if (imagenSilueta) ecos.unshift(imagenSilueta);
  while (ecos.length > 2) ecos.pop().close();
  recorte?.close(); cuadro?.close(); imagenSilueta = imagen; recorte = nuevoRecorte; cuadro = nuevoCuadro;
}
function olvidarSilueta() { [imagenSilueta, recorte, cuadro, ...ecos].forEach((i) => i?.close()); imagenSilueta = recorte = cuadro = null; ecos = []; haySilueta = false; }
// Solo para la demo, que no tiene cámara de la que recortar.
function siluetaDePuntos(p) {
  prepararSilueta((x) => {
    x.strokeStyle = x.fillStyle = '#fff'; x.lineCap = x.lineJoin = 'round';
    [[11, 13, 62], [13, 15, 48], [12, 14, 62], [14, 16, 48], [23, 25, 88], [24, 26, 88], [25, 27, 66], [26, 28, 66]].forEach(([a, b, g]) => {
      x.lineWidth = g; x.beginPath(); x.moveTo(p[a].x, p[a].y); x.lineTo(p[b].x, p[b].y); x.stroke();
    });
    x.lineWidth = 60; x.beginPath(); [11, 12, 24, 23].forEach((k) => x.lineTo(p[k].x, p[k].y)); x.closePath(); x.fill(); x.stroke();
    x.beginPath(); x.moveTo(p[0].x, p[0].y); x.lineTo(p[0].x, p[11].y); x.stroke();
    x.beginPath(); x.ellipse(p[0].x, p[0].y - 10, 58, 76, 0, 0, 7); x.fill();
  });
}
let escena = null, turno = false;
const avisos = []; // se pintan al final, para que las manos no los tapen
const latido = (t) => (cancion ? (((t - cancion.inicio) * cancion.bpm / 60) % 1 + 1) % 1 : 0);
function camara(imagen, alfa = 1) {
  const r = encaje();
  g.save(); g.globalAlpha = alfa; g.translate(W, 0); g.scale(-1, 1); g.drawImage(imagen, r.x, r.y, r.w, r.h); g.restore();
}
// El escenario se pinta en todo menos en el hueco del cuerpo, donde va el fotograma que se analizó.
function fondo(t) {
  const m = fase === 'jugando' ? mult() : 1;
  // El escenario se repinta la mitad de las veces, para dejar gráfica libre al detector.
  if (!escena || (turno = !turno)) escena = pintarEscenario({ pulso: fase === 'jugando' ? (t - cancion.inicio) * cancion.bpm / 60 : performance.now() / 900, oido: fase === 'jugando' ? oir(cancion.sonido, t) : null, mult: m });
  const conCuerpo = puntosVistos && (DEMO ? haySilueta : imagenSilueta);
  if (!conCuerpo) { g.globalAlpha = DEMO ? 1 : 0.7; g.drawImage(escena, 0, 0, W, H); g.globalAlpha = 1; return; }
  if (DEMO) g.drawImage(relleno.canvas, 0, 0, W, H); else camara(recorte);
  g.globalCompositeOperation = 'source-out'; g.drawImage(escena, 0, 0, W, H); g.globalCompositeOperation = 'source-over';
  if (!DEMO && cuadro) { g.globalCompositeOperation = 'destination-over'; camara(cuadro); g.globalCompositeOperation = 'source-over'; }
  if (DEMO) { g.globalAlpha = 0.55; g.drawImage(relleno.canvas, 0, 0, W, H); g.globalAlpha = 1; g.drawImage(contorno.canvas, 0, 0, W, H); return; }
  g.globalCompositeOperation = 'lighter';
  if (!CALMA && m >= 2) ecos.forEach((im, i) => camara(im, (0.34 - 0.14 * i) * (m - 1) / 3));
  g.globalCompositeOperation = 'source-over';
  camara(imagenSilueta);
}
function dibujarDiana(d, i, t) {
  const color = colorCarril(i), r = i >= 4 ? 52 : RADIO;
  if (fase === 'jugando') {
    // Carril de luz por el que sube el objeto.
    const luz = g.createLinearGradient(0, d.y + r, 0, H);
    luz.addColorStop(0, color + '4d'); luz.addColorStop(1, color + '0d');
    g.fillStyle = luz; g.fillRect(d.x - 4, d.y + r, 8, H - d.y - r);
  }
  const apagada = fase === 'colocar' && i !== 1 && i !== 2;
  g.globalAlpha = apagada ? 0.3 : 1;
  const golpe = fase === 'jugando' && !CALMA ? Math.max(0, 1 - latido(t) * 3) : 0;
  poner(g, piezaDiana(i, r), d.x, d.y, 1 + 0.05 * golpe); g.globalAlpha = 1;
  if (fase !== 'jugando') return;
  // Un aro se cierra sobre la diana y coincide con ella en el momento del golpe.
  const n = partida.notas.find((x) => x.carril === i && x.estado === 'viva' && x.t > t - 0.05);
  if (n && n.t - t < 0.6) {
    const k = Math.max(0, (n.t - t) / 0.6);
    g.globalAlpha = 0.9 * (1 - k); g.lineWidth = 4; g.strokeStyle = COLOR.claro; g.beginPath(); g.arc(d.x, d.y, r * (1 + 0.75 * k), 0, 7); g.stroke(); g.globalAlpha = 1;
  }
}
// El objeto sale del fondo y crece hasta su diana, a la que llega en el tiempo de la nota.
function dibujarGolpe(d, carril, falta) {
  const k = Math.min(1, 1 - falta / APROX) ** 2, color = colorCarril(carril);
  // Marca fija de dónde va a caer.
  g.globalAlpha = 0.35; g.lineWidth = 3; g.strokeStyle = color; g.beginPath(); g.arc(d.x, d.y, 34, 0, 7); g.stroke();
  const p = (q) => ({ x: W / 2 + (d.x - W / 2) * q, y: H * 0.4 + (d.y - H * 0.4) * q, s: 0.08 + 0.92 * q });
  [0.72, 0.84, 0.93].forEach((q, i) => { const e = p(k * q); g.globalAlpha = (0.12 + 0.1 * i) * Math.min(1, k * 3); poner(g, halo(color), e.x, e.y, e.s * 0.6); });
  const e = p(k);
  g.globalAlpha = Math.min(1, k * 4); poner(g, piezaGolpe(carril), e.x, e.y, e.s); g.globalAlpha = 1;
}
function dibujarObjeto(b, falta) {
  if (!b.bolas) return;
  const k = Math.min(1, 1 - falta / APROX) ** 2, despues = Math.max(0, -falta), ahora = performance.now();
  for (const d of b.bolas) {
    // Marca fija de dónde va a dar, para saber de qué sitio quitarse.
    g.save(); g.translate(d.x, d.y); g.rotate(CALMA ? 0 : ahora / 900);
    g.lineWidth = 6; g.strokeStyle = COLOR.barra; g.globalAlpha = 0.9;
    for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(0, 0, d.r, i * Math.PI / 2 + 0.2, i * Math.PI / 2 + 1.2); g.stroke(); }
    g.fillStyle = COLOR.barra + '26'; g.beginPath(); g.arc(0, 0, d.r, 0, 7); g.fill(); g.restore();
    const punto = (q) => ({ x: W / 2 + (d.x - W / 2) * q, y: H * 0.4 + (d.y - H * 0.4) * q, r: d.r * (0.08 + 0.92 * q) });
    // Estela hacia el fondo, de donde viene.
    [0.72, 0.84, 0.93].forEach((q, i) => { const p = punto(k * q); g.globalAlpha = (0.12 + 0.1 * i) * Math.max(0, 1 - despues * 3); poner(g, halo(COLOR.barra), p.x, p.y, p.r / 70); });
    const p = punto(k);
    g.globalAlpha = Math.max(0, 1 - despues * 3); poner(g, piezaBola(), p.x, p.y, p.r * (1 + despues * 2) / 100); g.globalAlpha = 1;
  }
  avisos.push([b.lado === 'puerta' ? 'Ponte de perfil' : 'Apártate', W / 2, H - 56, 52, COLOR.barra]);
}
function marcador(t) {
  // Los puntos corren hasta su valor en vez de saltar.
  puntosVistosMarcador += (partida.puntos - puntosVistosMarcador) * 0.2;
  if (Math.abs(partida.puntos - puntosVistosMarcador) < 1) puntosVistosMarcador = partida.puntos;
  texto(Math.round(puntosVistosMarcador).toLocaleString('es-ES'), 34, 78, 58, COLOR.claro, 'left');
  const m = mult(), color = m === 4 ? COLOR.alto : m > 1 ? COLOR.lado : COLOR.claro, x = W - 78, y = 82;
  g.globalAlpha = m > 1 ? 0.6 : 0.2; poner(g, halo(color), x, y, 0.8); g.globalAlpha = 1;
  g.beginPath(); g.arc(x, y, 46, 0, 7); g.fillStyle = COLOR.oscuro + 'e6'; g.fill(); g.lineWidth = 9; g.strokeStyle = '#374151'; g.stroke();
  // El aro se llena hasta el siguiente multiplicador.
  g.beginPath(); g.arc(x, y, 46, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (m === 4 ? 1 : (partida.combo % 10) / 10)); g.lineCap = 'round'; g.strokeStyle = color; g.stroke(); g.lineCap = 'butt';
  texto(`x${m}`, x, y + 15, 42, color);
  if (partida.combo > 1) texto(`${partida.combo} seguidas`, x - 66, y + 11, 30, color, 'right');
  g.fillStyle = '#37415199'; g.fillRect(0, 0, W, 8); g.fillStyle = color; g.fillRect(0, 0, W * Math.max(0, t) / cancion.dur, 8);
}
function dibujarManos(ahora) {
  const color = fase === 'jugando' && mult() === 4 ? COLOR.alto : COLOR.lado;
  manos.forEach((m, i) => {
    const e = estelas[i], u = e.at(-1);
    if (m && (!u || u.x !== m.x || u.y !== m.y)) e.push({ x: m.x, y: m.y, t: ahora });
    while (e.length && ahora - e[0].t > 280) e.shift();
    g.globalCompositeOperation = 'lighter'; g.lineCap = 'round'; g.strokeStyle = color;
    if (!CALMA) for (let k = 1; k < e.length; k++) {
      const v = Math.max(0, 1 - (ahora - e[k].t) / 280);
      g.globalAlpha = 0.55 * v; g.lineWidth = 4 + 26 * v; g.beginPath(); g.moveTo(e[k - 1].x, e[k - 1].y); g.lineTo(e[k].x, e[k].y); g.stroke();
    }
    g.lineCap = 'butt';
    if (m) { g.globalAlpha = 0.9; poner(g, halo(color), m.x, m.y, 0.5); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.beginPath(); g.arc(m.x, m.y, 15, 0, 7); g.fillStyle = COLOR.claro; g.fill(); g.lineWidth = 4; g.strokeStyle = COLOR.oscuro; g.stroke(); }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  });
}
function dibujarEfectos(ahora) {
  g.globalCompositeOperation = 'lighter';
  efectos = efectos.filter((e) => ahora - e.t < 450);
  efectos.forEach((e) => {
    const k = (ahora - e.t) / 450, sale = 1 - (1 - k) ** 3;
    g.globalAlpha = (1 - k) ** 2; poner(g, halo(e.color), e.x, e.y, (e.fuerte ? 1.5 : 1) * (0.8 + 0.5 * sale));
    g.strokeStyle = e.color; g.lineWidth = 16 * (1 - k) + 1; g.beginPath(); g.arc(e.x, e.y, RADIO * (1 + 0.9 * sale), 0, 7); g.stroke();
    if (!e.fuerte || CALMA) return;
    // Destello en cruz solo en los golpes perfectos.
    g.fillStyle = COLOR.claro; const l = 190 * sale, a = 9 * (1 - k);
    g.beginPath(); g.moveTo(e.x - l, e.y); g.lineTo(e.x, e.y - a); g.lineTo(e.x + l, e.y); g.lineTo(e.x, e.y + a); g.fill();
    g.beginPath(); g.moveTo(e.x, e.y - l); g.lineTo(e.x + a, e.y); g.lineTo(e.x, e.y + l); g.lineTo(e.x - a, e.y); g.fill();
  });
  chispas = chispas.filter((p) => ahora - p.t < 600);
  g.lineCap = 'round';
  chispas.forEach((p) => {
    const s = (ahora - p.t) / 1000, a = Math.max(0, s - 0.045), en = (q) => [p.x + p.vx * q, p.y + p.vy * q + 700 * q * q];
    g.globalAlpha = Math.max(0, 1 - s / 0.6); g.strokeStyle = p.color; g.lineWidth = p.r * 0.8; g.beginPath(); g.moveTo(...en(a)); g.lineTo(...en(s)); g.stroke();
  });
  g.lineCap = 'butt'; g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  letreros = letreros.filter((l) => ahora - l.t < 650);
  letreros.forEach((l) => { const k = (ahora - l.t) / 650, crece = CALMA ? 1 : 1 + 0.5 * Math.max(0, 1 - k * 6); g.globalAlpha = 1 - k ** 3; texto(l.txt, l.x, l.y + RADIO + 46 - k * 30, 34 * crece, l.color); });
  g.globalAlpha = 1;
  if (juicio && ahora - juicio.t < 900) {
    const k = (ahora - juicio.t) / 900, crece = CALMA ? 1 : 1 + 0.8 * Math.max(0, 1 - k * 7);
    g.globalAlpha = 1 - k ** 4; texto(juicio.texto, W / 2, H / 2 + 40, 72 * crece, juicio.texto === 'Te ha dado' ? COLOR.barra : COLOR.alto); g.globalAlpha = 1;
  }
}
function dibujar() {
  const ahora = performance.now(), t = fase === 'jugando' ? tiempo() : 0;
  g.clearRect(0, 0, W, H);
  fondo(t); // antes de la sacudida, para que no asome el vídeo por los lados
  g.save(); g.translate(Math.sin(ahora / 12) * 14 * (CALMA ? 0 : Math.max(0, 1 - (ahora - sacudida) / 300)), 0);
  dianas?.forEach((d, i) => dibujarDiana(d, i, t));
  if (fase === 'jugando') {
    for (const n of partida.notas) if (n.estado === 'viva' && n.t - t <= APROX && n.t - t >= -0.35) dibujarGolpe(dianas[n.carril], n.carril, n.t - t);
    for (const m of partida.minas) {
      const falta = m.t - t;
      if (m.estado !== 'viva' || falta > APROX || falta < -0.15) continue;
      const d = dianas[m.carril];
      g.save(); g.translate(d.x, d.y + falta / APROX * (H + 70 - d.y)); g.rotate(CALMA ? 0 : ahora / 500); poner(g, piezaMina(), 0, 0); g.restore();
    }
    for (const b of partida.barras) {
      const falta = b.t - t;
      if (b.estado !== 'viva' || falta > APROX) continue;
      if (b.tipo === 'objeto') { dibujarObjeto(b, falta); continue; }
      if (b.tipo === 'salto') {
        // Rayo que se acerca por el suelo, en perspectiva.
        const k = (1 - Math.max(0, falta) / APROX) ** 2, ancho = W * (0.12 + 0.88 * k), y0 = H * 0.6 + (H * 0.4 - 30) * k;
        rayo(g, (W - ancho) / 2, y0, ancho, 8 + 22 * k, '#99e5e9');
        avisos.push(['Salta', W / 2, y0 - 30, 30 + 34 * k, '#99e5e9']);
        continue;
      }
      const y = lineaBarra - Math.max(0, falta) / APROX * (lineaBarra + 40);
      rayo(g, 0, y - 13, W, 26, COLOR.barra);
      avisos.push(['Agáchate', W / 2, y - 54, 52, COLOR.barra]);
    }
    marcador(t);
    if (t < 0) { const k = CALMA ? 0 : 1 - (-t % 1); poner(g, halo(COLOR.lado), W / 2, H / 2 - 50, 1.8); texto(String(Math.ceil(-t)), W / 2, H / 2, 170 * (1.25 - 0.25 * Math.min(1, k * 4))); }
  } else if (fase === 'colocar') {
    const lejos = cuerpo && cuerpo.w > 330;
    texto(!cuerpo ? 'Ponte de pie, que se te vean los hombros' : faltanPies() ? 'Aléjate hasta que se te vean los pies' : faltanCaderas() ? 'Aléjate hasta que se te vean las caderas' : lejos ? 'Aléjate un poco' : cuerpo.w < 100 ? 'Acércate un poco' : 'Toca las dos dianas de arriba para empezar', W / 2, H - 48, 40);
    // Aviso de rendimiento: por debajo de 8 detecciones por segundo el modo se juega pastoso.
    const fps = fotogramas.length > 1 ? (fotogramas.length - 1) * 1000 / (fotogramas.at(-1) - fotogramas[0]) : 0;
    if (fps > 0 && fps < 8) texto(`Tu equipo va lento: el detector funciona a ${fps.toFixed(0)} por segundo. Prueba el nivel Suave.`, W / 2, H - 100, 26, COLOR.alto);
    if (sujetando) { g.fillStyle = COLOR.alto; g.fillRect(W / 2 - 200, H - 28, 400 * Math.min(1, (ahora - sujetando) / 700), 10); }
  }
  dibujarManos(ahora); dibujarEfectos(ahora);
  avisos.splice(0).forEach((a) => texto(...a));
  g.restore();
  if (fase === 'jugando' && pausa) { g.fillStyle = COLOR.oscuro + 'cc'; g.fillRect(0, 0, W, H); texto('En pausa. Espacio para seguir', W / 2, H / 2, 52); }
}

// ---------- Flujo ----------
const faltanCaderas = () => conSaltos() && cuerpo && cuerpo.pelvis === null;
const faltanPies = () => conPatadas() && !cuerpo?.tobillos;
function bucle() {
  if (fase !== 'colocar' && fase !== 'jugando') { bucleVivo = false; return; }
  if (!pausa) {
    // Si el detector no devuelve el fotograma en 1,5 s, se da por caído y se releva al procesador.
    if (ocupado && performance.now() - ocupadoDesde > 1500) {
      console.error('El detector no responde');
      worker?.terminate(); worker = null; ocupado = false; detectorCaido();
    }
    if (DEMO) simular(); else enviarFotograma();
  }
  if (fase === 'colocar') {
    const listas = cuerpo && !faltanPies() && !faltanCaderas() && cuerpo.w <= 330 && dianas && [1, 2].every((c) => manos.some((m) => m && Math.hypot(m.x - dianas[c].x, m.y - dianas[c].y) < RADIO * 1.3));
    if (!listas) sujetando = 0;
    else if (!sujetando) sujetando = performance.now();
    else if (performance.now() - sujetando > 700) empezar();
  } else if (!pausa) {
    repasar(tiempo());
    if (tiempo() > cancion.dur) { terminar(); return; }
  }
  const t0 = performance.now(); dibujar(); msDibujo = msDibujo * 0.95 + (performance.now() - t0) * 0.05;
  requestAnimationFrame(bucle);
}
function empezar() {
  sujetando = 0; golpeadorManos.reiniciar(); detectoresPie.forEach((d) => d.reiniciar());
  pausa = false; tPrevio = -Infinity;
  const d = new Date(), dia = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  partida = { ...crearCoreografia(cancion, nivel(), opciones(), dia), puntos: 0, combo: 0, mejorCombo: 0, superadas: { agacharse: 0, salto: 0, objeto: 0 }, minasTocadas: 0, cuenta: { Perfecto: 0, Bien: 0, Vale: 0, Fallo: 0 } };
  fuente = ctx.createBufferSource(); fuente.buffer = cancion.buffer;
  const vol = ctx.createGain(); fuente.connect(vol).connect(ctx.destination);
  inicioAudio = ctx.currentTime + 3;
  vol.gain.setValueAtTime(1, inicioAudio + cancion.dur - 1.5); vol.gain.linearRampToValueAtTime(0, inicioAudio + cancion.dur);
  fuente.start(inicioAudio, 0, cancion.dur);
  fase = 'jugando';
}
const nivel = () => document.querySelector('[name=nivel]:checked').value;
function ver(id) { ['menu', 'escena', 'final'].forEach((x) => { $(x).hidden = x !== id; }); if (id !== 'escena') scrollTo(0, 0); }
function parar() { try { fuente?.stop(); } catch { /* aún no había empezado */ } fuente = null; }
function apagarCamara() { video.srcObject?.getTracks().forEach((p) => p.stop()); video.srcObject = null; }

function terminar() {
  fase = 'final'; parar(); apagarCamara(); olvidarSilueta();
  // El bucle no pide otro frame al terminar: se apaga su bandera para que
  // «Otra más» pueda volver a arrancarlo.
  bucleVivo = false;
  if (!DEMO && !VIDEO_PRUEBA) guardarAjuste('retraso', retraso);
  const { cuenta } = partida, media = costes.reduce((a, b) => a + b, 0) / (costes.length || 1);
  const fps = fotogramas.length > 1 ? (fotogramas.length - 1) * 1000 / (fotogramas.at(-1) - fotogramas[0]) : 0;
  const pct = (cuenta.Perfecto * 100 + cuenta.Bien * 70 + cuenta.Vale * 40) / (partida.notas.length || 1);
  partida.precision = Math.round(pct * 100) / 100;
  partida.letra = calcularNota(cuenta, partida.notas.length);
  const letra = partida.letra;
  $('letra').textContent = letra; $('letra').dataset.nota = letra; $('letra').setAttribute('aria-label', `Nota ${letra}`);
  $('titular').textContent = 'Fin de la canción';
  $('puntos').textContent = partida.puntos.toLocaleString('es-ES');
  const filas = [['Perfecto', cuenta.Perfecto], ['Bien', cuenta.Bien], ['Vale', cuenta.Vale], ['Falladas', cuenta.Fallo],
    ...[['Agachadas', 'agacharse'], ['Saltos', 'salto'], ['Objetos esquivados', 'objeto']].map(([a, tipo]) => [a, `${partida.superadas[tipo]} de ${partida.barras.filter((b) => b.tipo === tipo).length}`]),
    ['Trampas tocadas', `${partida.minasTocadas} de ${partida.minas.length}`], ['Mejor racha', partida.mejorCombo]];
  const tecnicas = [['Retraso compensado', `${Math.round(retraso * 1000)} ms`]];
  if (!DEMO) tecnicas.push(['Detección', `${fps.toFixed(0)} por segundo, ${media.toFixed(0)} ms, ${delegado}`]);
  const lista = (l) => l.flatMap(([a, b]) => { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = a; dd.textContent = b; return [dt, dd]; });
  $('datos').replaceChildren(...lista(filas)); $('tecnicos').replaceChildren(...lista(tecnicas));
  ver('final'); $('otra').focus();
  // En los modos de prueba (sin cámara o con vídeo) la partida no se guarda: no
  // es una marca real y no debe entrar en Puntuaciones ni en la copia de
  // seguridad. El guardado tampoco puede tapar el resultado: si falla, se avisa
  // y la pantalla final se queda tal cual.
  if (!DEMO && !VIDEO_PRUEBA) {
    guardarPartida().catch((e) => { console.error('guardarPartida:', e); avisar('No se ha podido guardar la puntuación'); });
  }
}
// Guarda la partida terminada en el store `runs` con gameType 'luchar', para
// que aparezca en Puntuaciones y viaje en la copia de seguridad de baile.
async function guardarPartida() {
  const chartKey = 'luchar-' + nivel();
  const playerName = sanitizePlayerName(leerAjustes().nombre || getLastPlayerName());
  setLastPlayerName(playerName);
  const cuenta = partida.cuenta;
  await dbRunAdd({
    songId: cancion.id, chartKey, chartId: chartIdOf(cancion.id, chartKey),
    playerName, playerLower: playerName.toLowerCase(),
    score: partida.puntos, grade: partida.letra, accuracy: partida.precision,
    maxCombo: partida.mejorCombo,
    judgments: { ...cuenta },
    mods: { ...opciones() },
    playedAt: Date.now(),
    gameType: 'luchar'
  });
}

function alMenu() { arranque++; fase = 'menu'; pausa = false; parar(); apagarCamara(); olvidarSilueta(); if (ctx?.state === 'suspended') ctx.resume(); avisar(''); ver('menu'); $('jugar').focus(); }

// ---------- Canciones de la biblioteca ----------
async function cargarCanciones() {
  listaCanciones = (await dbAll()).sort(compareByTitleArtist);
  $('sinCanciones').hidden = listaCanciones.length > 0;
  const guardada = leerAjustes().cancionId;
  cancionId = listaCanciones.some((c) => c.id === guardada) ? guardada : null;
  pintarCanciones(listaCanciones);
  $('jugar').disabled = cancionId === null;
}
function pintarCanciones(canciones) {
  const filtro = normalizeSearchText($('filtro').value);
  $('canciones').replaceChildren(...canciones
    .filter((c) => normalizeSearchText(`${c.title} ${displayArtist(c.artist)}`).includes(filtro))
    .map((c) => {
      const li = document.createElement('li');
      li.setAttribute('role', 'option'); li.tabIndex = 0; li.dataset.id = c.id;
      li.setAttribute('aria-selected', String(c.id === cancionId));
      li.innerHTML = `${escapeHtml(c.title || 'Sin título')}${audioFlagBadge(c.audioFlags)} <span class="meta">· ${escapeHtml(displayArtist(c.artist))}</span>`;
      li.addEventListener('click', () => elegirCancion(c.id));
      li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); elegirCancion(c.id); } });
      return li;
    }));
}
function elegirCancion(id) {
  cancionId = id;
  guardarAjuste('cancionId', id);
  $('jugar').disabled = false;
  for (const li of $('canciones').children) li.setAttribute('aria-selected', String(Number(li.dataset.id) === id));
}

// Cada partida lleva un número. Si cambia mientras se prepara, es que se ha salido y no hay que abrirla.
const conLimite = (promesa, ms, mensaje) => Promise.race([
  promesa,
  new Promise((_, mal) => setTimeout(() => mal(new Aviso(mensaje)), ms))
]);
async function jugar() {
  if (cancionId === null) { avisar('Elige una canción de tu biblioteca.'); return; }
  const botones = [$('jugar'), $('otra')], intento = ++arranque, sigue = () => intento === arranque;
  botones.forEach((b) => { b.disabled = true; });
  preparando = true;
  try {
    ctx = ensureAudioCtx(); if (ctx.state === 'suspended') await ctx.resume();
    avisar('Preparando la canción…');
    const song = await dbGet(cancionId);
    if (!song || !song.audioBlob) throw new Aviso('No encuentro el audio de esta canción en tu biblioteca.');
    const buffer = await ensureAudioCtx().decodeAudioData((await song.audioBlob.arrayBuffer()).slice(0));
    if (!sigue()) return;
    if (cancion?.id !== song.id) cancion = cancionDeBiblioteca(song, buffer);
    avisar('Encendiendo la cámara y el detector…');
    if (!sigue()) return;
    await conLimite(prepararCamara(sigue), 60000, 'La cámara tarda demasiado en responder. Vuelve a intentarlo.');
    if (!sigue()) return;
    await conLimite(prepararDetector(sigue), 45000, 'El detector de movimiento tarda demasiado en arrancar. Recarga la página y vuelve a intentarlo.');
    if (!sigue()) return;
    avisar(''); cuerpo = null; puntosVistos = null; olvidarSilueta(); estelas = [[], []]; puntosVistosMarcador = 0; huella = null; alturas = []; dianas = null; manos = [null, null]; efectos = []; chispas = []; letreros = []; juicio = null; costes = []; fotogramas = []; pausa = false;
    fase = 'colocar'; ver('escena');
    if (!bucleVivo) { bucleVivo = true; requestAnimationFrame(bucle); }
  } catch (e) {
    console.error(e);
    if (!sigue()) return;
    alMenu();
    avisar(textoDeError(e));
  } finally {
    preparando = false; rehabilitar();
    // Un intento abandonado (cancelado o fallido) no puede dejar la cámara encendida.
    if (fase === 'menu') apagarCamara();
  }
}
const pausar = (si) => {
  if (fase !== 'jugando') return;
  pausa = si;
  if (si) ctx.suspend(); else ctx.resume();
};
$('jugar').onclick = jugar; $('otra').onclick = jugar; $('volver').onclick = alMenu;
document.addEventListener('visibilitychange', () => { if (document.hidden) pausar(true); });
document.addEventListener('keydown', (e) => {
  if (fase === 'menu' && preparando && e.code === 'Escape') { arranque++; apagarCamara(); rehabilitar(); avisar('Cancelado'); return; }
  if (fase !== 'jugando' && fase !== 'colocar') return;
  if (e.code === 'Escape') alMenu();
  if (e.code === 'Space') { e.preventDefault(); pausar(!pausa); }
});

// ---------- Arranque ----------
// La barra superior no puede usar atributos onclick: la CSP de la página no los permite.
document.querySelector('#topbar .logo').addEventListener('click', () => { window.location.href = 'play.html'; });
$('homeBtn').addEventListener('click', () => { window.location.href = 'play.html'; });
// El aviso de doble clic solo se oculta cuando la página se sirve por http(s):
// abierto como fichero local los scripts sí cargan, pero el worker y fetch no,
// así que la partida no puede empezar.
if (location.protocol === 'http:' || location.protocol === 'https:') $('avisoProtocolo').hidden = true;
const ajustesIniciales = leerAjustes();
$('nombre').value = ajustesIniciales.nombre || getLastPlayerName() || '';
$('nombre').addEventListener('change', () => guardarAjuste('nombre', $('nombre').value.trim().slice(0, 12)));
for (const clave of ['patadas', 'esquivar', 'agacharse', 'saltar', 'trampas']) {
  $(clave).checked = ajustesIniciales.opciones[clave] !== false;
  $(clave).addEventListener('change', () => guardarAjuste('opciones', { ...leerAjustes().opciones, [clave]: $(clave).checked }));
}
document.querySelectorAll('[name=nivel]').forEach((r) => {
  r.checked = r.value === ajustesIniciales.nivel;
  r.addEventListener('change', () => { if (r.checked) guardarAjuste('nivel', r.value); });
});
$('filtro').addEventListener('input', () => pintarCanciones(listaCanciones));
$('jugar').disabled = true;
cargarCanciones().catch((e) => { console.error(e); avisar('No puedo leer tu biblioteca de canciones. Recarga la página y vuelve a intentarlo.'); });
// La leyenda del menú usa las mismas piezas que el juego. Se pinta con la letra ya cargada.
document.fonts.load('40px Righteous').finally(() => {
  document.querySelectorAll('[data-pieza]').forEach((l) => {
    const x = l.getContext('2d'), p = l.dataset.pieza; x.translate(48, 48);
    if (p === 'agachate') rayo(x, -48, 0, 96, 12, COLOR.barra);
    else if (p === 'salta') rayo(x, -48, 0, 96, 12, '#99e5e9');
    else poner(x, { golpe: () => piezaGolpe(1), patada: () => piezaGolpe(4), mina: piezaMina, bola: piezaBola }[p](), 0, 0, p === 'bola' ? 0.36 : 0.62);
  });
});
if (EN_PRUEBAS) window.__ritmo = () => ({ fase, t: ctx && fase === 'jugando' ? tiempo() : null, partida, cuerpo, manos, dianas, retraso, huella, esCuerpo, msDibujo, medidas, costes, delegado, fps: fotogramas.length > 1 ? (fotogramas.length - 1) * 1000 / (fotogramas.at(-1) - fotogramas[0]) : 0 });
})();
