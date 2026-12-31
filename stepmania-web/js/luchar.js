(function () {
// ============================================================================
//  LUCHAR — motor del modo: cámara, detector, flujo, dibujo y puntuación.
//  Portado del juego de cámara del Oráculo (solo lectura) a script clásico.
//  Todo va dentro de una función para no pisar nombres globales de Sincro
//  (core.js, scores.js) ni de los demás scripts de Luchar.
// ============================================================================
const { VENTANAS, MARGEN, ventanasDe, margenDe, juzgar, crearGolpeadorManos, crearDetectorPie, crearDetectorLateral, crearArbitroPatadas, lineaPie, elegirNota, ajustarRetraso } = window.LucharReglas;
const { cancionDeBiblioteca, coreografiaParaJugar, crearCancion, crearCoreografia, coreosAntiguas, ligeraDePonerAlDia, empaquetarCoreografia, desempaquetarCoreografia } = window.LucharMusica;
const { NIVELES, nivelesConCoreografia } = window.LucharDB;
const { ETIQUETAS: ETIQUETAS_RADAR, calcularRadar, valoresDe } = window.LucharRadar;
const { ORDENES, ORDEN_POR_DEFECTO, cancionesVisibles, elegirAlAzar, mejoresMarcas } = window.LucharSelector;
const { crearSesion } = window.LucharSesion;
const NOMBRE_NIVEL = { suave: 'Suave', normal: 'Normal', intenso: 'Intenso' };
const NOMBRE_CALIDAD = { alta: 'Alta', media: 'Media', rapida: 'Rápida' };
const TODOS_LOS_MOVIMIENTOS = { patadas: true, esquivar: true, agacharse: true, saltar: true, trampas: true };
const { W, H, COLOR, CALMA, MEDIDA, halo, golpe: piezaGolpe, golpeGris: piezaGris, impacto: piezaImpacto, diana: piezaDiana, mina: piezaMina, barril: piezaBarril, poner, ponerPixel, flecha, rayo, colorCarril, oir, rutaImagen, cargarPiezas, cargarEscenario, pintarEscenario } = window.LucharEscenario;
const { energiaTras, calcularPrecision, letraDe } = window.LucharPuntuacion;
const { calidad, siguienteCalidad } = window.LucharCalidad;
const { descargarDetector } = window.LucharDescarga;
const { crearVigia, crearGestoPausa, crearLatido } = window.LucharVigia;
const { ESCENARIOS, SORPRESA, siguienteEscenario } = window.LucharEscenarios;
const { calcularVista, FIGURA, ENTERA, encuadreDe, colocarCamara, techoDianas } = window.LucharVista;
const { leerAjustes, guardarAjuste } = window.LucharAjustes;
const Luchador = window.LucharLuchador;
const { Aviso, textoDeError, estadoCamara } = window.LucharAvisos;
const VERSION = new URL(document.currentScript.src, location.href).searchParams.get('v') || '';
const URL_WORKER = new URL(`luchar-detector.worker.js?v=${VERSION}`, document.currentScript.src).href;

const $ = (id) => document.getElementById(id);
const lienzo = $('lienzo'), g = lienzo.getContext('2d'), video = $('video');
const RADIO = 74;
// Segundos que dura el cierre después de la canción.
const CIERRE = 1.4;
// Segundos que tarda un objeto en aparecer antes de llegar a su sitio: es un ajuste del modo.
let aproximacion = 1.8;
// Los modos de prueba, sin cámara o con un vídeo, solo existen en el equipo de desarrollo.
const EN_PRUEBAS = location.hostname === 'localhost';
const params = new URLSearchParams(EN_PRUEBAS ? location.search : '');
const DEMO = params.has('demo'), VIDEO_PRUEBA = params.get('video'), ESCENARIO_PRUEBA = params.get('escenario');

let ctx, worker, delegado = '', ocupado = false, bucleVivo = false, arranque = 0;
let cancion, fuente, partida = null, fase = 'menu', inicioAudio = 0;
let cuerpo = null, manos = [null, null], dianas = null, lineaBarra = 0, anchoFijo = 0, altoFijo = 0, lineasPie = [0, 0];
let tPrevio = 0, sujetando = 0, efectos = [], chispas = [], letreros = [], juicio = null, sacudida = 0, empuje = 0, saltoCombo = 0, sombra = null, energiaVista = 100, nombreJugador = '', costes = [], fotogramas = [];
let msDibujo = 0, puntosVistos = null, haySilueta = false, imagenSilueta = null, recorte = null, cuadro = null, ecos = [], estelas = [[], []], puntosVistosMarcador = 0, huella = null, alturas = [];
let listaCanciones = [], cancionId = null;
// Partida con varias canciones. Las marcadas se juegan en el orden en que se marcan.
let sesion = null, cuentaAtras = null, marcas = new Map();
const marcadas = new Set();
const enJuego = () => (sesion ? sesion.actual() : cancionId);
// El golpe de mano y la patada salen de las reglas puras, que se prueban aparte.
const golpeadorManos = crearGolpeadorManos({ radio: RADIO });
const detectoresPie = [0, 1].map(() => ({ frontal: crearDetectorPie(), lateral: crearDetectorLateral(), arbitro: crearArbitroPatadas() }));
const reiniciarPies = () => detectoresPie.forEach((x) => Object.values(x).forEach((d) => d.reiniciar()));
const vigia = crearVigia(), gesto = crearGestoPausa(), latidoCamara = crearLatido();
// Quién ha puesto la pausa y, si se está reanudando, en qué momento se sigue.
let pausa = false, motivoPausa = '', sigueEn = 0, ocupadoDesde = 0, preparando = false;
// Calidad con la que se analiza la cámara. Sin máscara no hay recorte del cuerpo
// y la figura se dibuja con los puntos, como en la demo.
// Cómo se coloca la imagen de la cámara. Se ajusta mientras te colocas y durante
// la canción no cambia, para que se vea lo que saltas y lo que te agachas.
let encuadre = ENTERA, pendiente = null;
let activa = calidad(), conMascara = null, probadas = [], calidadLista = false;
// Quién sale en pantalla. Con un luchador el recorte de la cámara no hace falta y
// el detector va más ligero. Los golpes se miden igual, con los puntos de quien juega.
let figura = Luchador.SIN_FIGURA, talla = null, postura = null;
const conLuchador = () => Luchador.cargado(figura);
// Lo que mide en pantalla quien juega, de la coronilla a los pies.
const altoFigura = () => (conLuchador() ? FIGURA.altoLuchador : FIGURA.alto);
const pideMascara = (c) => c.mascara && !conLuchador();
const sinMascara = () => DEMO || !pideMascara(activa);
const nuevaCapa = () => { const l = document.createElement('canvas'); l.width = W / 2; l.height = H / 2; const x = l.getContext('2d'); x.scale(0.5, 0.5); return x; };
const relleno = nuevaCapa(), contorno = nuevaCapa();
// Qué parte se ve, en medidas del juego. El juego ocupa 1280 × 720 en el centro
// y el escenario llena lo que sobra a los lados, arriba o abajo.
let vista = calcularVista({ ancho: W, alto: H });
const fondoVisible = () => vista.arriba + vista.visibleH;
// Hasta dónde llega la imagen de la cámara. Se apoya en el borde de abajo para
// que el cuerpo no quede cortado en el aire en pantallas más altas que 16:9.
const suelo = () => (sinMascara() ? H : fondoVisible());
let retraso = Math.min(0.3, Math.max(0, Number(leerAjustes().retraso) || 0.09));
// Lo que cambia cómo se juzga: desfase global, ventanas de precisión y anticipación.
let desfase = 0, ventanas = VENTANAS, margenAcierto = MARGEN, volumenGolpes = 0.4;
function aplicarAjustes() {
  const a = leerAjustes();
  desfase = (Number(a.desfase) || 0) / 1000;
  ventanas = ventanasDe(a.juez);
  margenAcierto = margenDe(a.juez);
  aproximacion = Number(a.anticipacion) || 1.8;
  volumenGolpes = a.sonidoGolpes / 100;
}

const tiempo = () => ctx.currentTime - inicioAudio - (ctx.outputLatency || 0);
const mult = () => Math.min(4, 1 + Math.floor(partida.combo / 10));
const conPatadas = () => $('patadas').checked, conSaltos = () => $('saltar').checked, conObjetos = () => $('esquivar').checked;
const conAgacharse = () => $('agacharse').checked, conTrampas = () => $('trampas').checked;
const opciones = () => ({ patadas: conPatadas(), esquivar: conObjetos(), agacharse: conAgacharse(), saltar: conSaltos(), trampas: conTrampas(), espejo: $('espejo').checked });
const avisar = (t) => { document.querySelectorAll('.aviso').forEach((p) => { p.textContent = t; }); };
const rehabilitar = () => { $('otra').disabled = false; $('jugar').disabled = cancionId === null; pintarBarra(); };

// ---------- Cámara y detector ----------
// La cámara se ha desenchufado o el navegador le ha quitado el permiso.
const faltaCamara = () => !DEMO && !VIDEO_PRUEBA && !video.srcObject?.active;
// Cada petición lleva un número: si el permiso se contesta tarde y ya se ha pedido otra vez, la vieja se descarta.
let peticionCamara = 0;
async function prepararCamara(sigue) {
  if (DEMO || (VIDEO_PRUEBA ? video.src : !faltaCamara())) return;
  if (VIDEO_PRUEBA) { video.src = URL.createObjectURL(await (await fetch(VIDEO_PRUEBA)).blob()); video.loop = true; }
  else {
    const peticion = ++peticionCamara;
    const camara = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } } });
    // Si se ha salido o se ha ocultado la pestaña mientras se encendía, se apaga sin llegar a usarla.
    if (!sigue() || peticion !== peticionCamara || document.hidden) { camara.getTracks().forEach((p) => p.stop()); return; }
    video.srcObject = camara; camaraEnEspera = false;
    // Al apagarla mientras el vídeo arranca, play() falla. No es un error: ya se ha atendido.
    try { await video.play(); } catch (e) { if (video.srcObject === camara) throw e; }
    // Si se ha cancelado mientras el vídeo arrancaba, se apaga la cámara, salvo que ya sea la de otro intento.
    if (!sigue() && video.srcObject === camara) apagarCamara();
    return;
  }
  await video.play();
}
const olvidarCuerpo = () => { cuerpo = null; puntosVistos = null; manos = [null, null]; };
// La falta de cámara ya se ha atendido: se ha avisado o se ha apagado a propósito.
let camaraEnEspera = false;
function dormirCamara() {
  if (DEMO || VIDEO_PRUEBA) return;
  apagarCamara(); olvidarCuerpo(); camaraEnEspera = true;
}
function camaraPerdida() {
  dormirCamara();
  if (fase === 'jugando') { pausar('camara'); return; }
  alMenu(); avisar('Se ha desconectado la cámara. Conéctala y vuelve a pulsar Jugar.');
}
// Se vuelve a pedir la cámara y, si aparece, se hace `luego`. Si no, la partida sigue en pausa.
let buscandoCamara = false, alRecuperar = null;
async function recuperarCamara(luego = null) {
  alRecuperar = luego || alRecuperar;
  if (buscandoCamara) return;
  const intento = arranque, sigue = () => intento === arranque && (fase === 'jugando' || fase === 'colocar');
  buscandoCamara = true; $('pausaTexto').textContent = 'Buscando la cámara…';
  try { await conLimite(prepararCamara(sigue), 60000, 'La cámara tarda demasiado en responder.'); }
  catch (e) { console.error(e); }
  buscandoCamara = false;
  const hacer = alRecuperar; alRecuperar = null;
  if (!sigue()) return;
  if (document.hidden) { dormirCamara(); return; }
  if (faltaCamara() && fase === 'colocar') camaraPerdida();
  else if (faltaCamara()) $('pausaTexto').textContent = 'No encuentro la cámara. Comprueba que está conectada y que tiene permiso, y pulsa Reanudar.';
  else {
    pausaDesde = performance.now();
    if (pausa) $('pausaTexto').textContent = TEXTO_PAUSA[motivoPausa][1];
    hacer?.();
  }
}
function crearDetector(preferido, mascara = pideMascara(activa)) {
  return new Promise((ok, mal) => {
    const w = new Worker(URL_WORKER);
    const fallar = (m) => {
      console.error(m); w.terminate(); mal(new Error(m));
      if (worker === w) { worker = null; ocupado = false; detectorCaido(); }
    };
    w.onerror = (e) => fallar(e.message);
    w.onmessage = ({ data }) => {
      if (data.tipo === 'listo') ok({ w, delegado: data.delegado, mascara });
      else if (data.tipo === 'error') fallar(data.mensaje);
      else if (w === worker) recibirPostura(data);
      else { data.silueta?.close(); data.recorte?.close(); data.imagen?.close(); }
    };
    w.postMessage({ tipo: 'preparar', delegado: preferido, conMascara: mascara });
  });
}
function usar({ w, delegado: d, mascara }) { worker?.terminate(); worker = w; delegado = d; conMascara = mascara; ocupado = false; costes = []; fotogramas = []; }
// El detector puede fallar ya en marcha, por ejemplo si se pierde la gráfica. Se sigue con el procesador.
async function detectorCaido() {
  const intento = arranque, sigue = () => intento === arranque && (fase === 'colocar' || fase === 'jugando');
  if (!sigue()) return;
  cuerpo = null; puntosVistos = null; manos = [null, null];
  try {
    if (delegado === 'CPU') throw new Error('El detector falla también con el procesador');
    guardarAjuste('delegado', 'CPU');
    if (!pausa || sigueEn) pausar('detector');
    const nuevo = await crearDetector('CPU');
    if (!sigue()) { nuevo.w.terminate(); return; }
    usar(nuevo); if (motivoPausa === 'detector') reanudar();
  } catch (e) {
    console.error(e);
    if (!sigue()) return;
    alMenu(); avisar('El detector de movimiento ha dejado de funcionar. Vuelve a intentarlo y, si se repite, recarga la página.');
  }
}
async function prepararDetector(sigue) {
  if (DEMO) return;
  const { calidad: elegida, calidadAuto } = leerAjustes();
  activa = calidad(elegida === 'auto' ? calidadAuto : elegida); probadas = []; calidadLista = elegida !== 'auto';
  if (worker && conMascara === pideMascara(activa)) return;
  const nuevo = await crearDetector(leerAjustes().delegado || 'GPU');
  // Si se ha cancelado mientras arrancaba, se tira el detector recién creado.
  if (sigue && !sigue()) { nuevo.w.terminate(); return; }
  usar(nuevo);
}
function recibirPostura(data) {
  ocupado = false;
  data.imagen?.close();
  const grande = pendiente; pendiente = null;
  // Ya fuera de la partida (menú o pantalla final) no se guarda la imagen: las que
  // llegan se cierran. Si no, un fotograma en vuelo al salir al menú se quedaba en
  // memoria hasta la siguiente partida.
  if ((fase !== 'colocar' && fase !== 'jugando')) { data.silueta?.close(); data.recorte?.close(); grande?.close(); return; }
  costes.push(data.coste); if (costes.length > 120) costes.shift();
  fotogramas.push(performance.now()); if (fotogramas.length > 60) fotogramas.shift();
  // El fotograma vuelve con su recorte, para que el cuerpo que se ve coincida con el borde.
  if (data.silueta) siluetaDeCamara(data.silueta, data.recorte, grande); else grande?.close();
  if (fase === 'colocar' && data.puntos) encuadrar(data.puntos);
  huella = data.puntos ? data.huella : null;
  const puntos = data.puntos?.map(aLienzo);
  if (sinMascara()) { if (puntos) siluetaDePuntos(puntos); else haySilueta = false; }
  // Va antes de mirar los hombros, porque de perfil uno de ellos deja de verse bien.
  if (fase === 'jugando' && !pausa) mirarObjetos(data.cancion);
  if (puntos) recibir(puntos, data.cancion); else { cuerpo = null; puntosVistos = null; manos = [null, null]; }
  if (fase === 'colocar' && costes.length >= 25) medirEquipo();
}
// Se mide con el juego en marcha, mientras te colocas. Primero se decide entre la
// gráfica y el procesador y después la calidad. Durante la canción no cambia nada.
let medidas = {}, comparando = false;
async function medirEquipo() {
  if (comparando) return;
  const ms = mediana(costes.slice(5)); costes = [];
  comparando = true;
  try {
    if (!leerAjustes().delegado) await elegirDelegado(ms);
    else if (!calidadLista) await ajustarCalidad(ms);
  } finally { comparando = false; }
}
async function ajustarCalidad(ms) {
  probadas.push(activa.id);
  const id = siguienteCalidad(activa.id, ms, probadas), intento = arranque;
  // Sin recorte todo va más rápido, así que lo que se mide con un luchador no sirve para la imagen de la cámara.
  const recordar = () => { if (!conLuchador()) guardarAjuste('calidadAuto', id); };
  if (id === activa.id) { calidadLista = true; recordar(); return; }
  const nueva = calidad(id);
  if (pideMascara(nueva) !== conMascara) {
    let nuevo;
    try { nuevo = await crearDetector(delegado, pideMascara(nueva)); } catch { calidadLista = true; return; /* se sigue con la que ya funciona */ }
    // Si ya ha empezado la canción no se cambia, para no cortar la partida.
    if (fase !== 'colocar' || intento !== arranque) { nuevo.w.terminate(); return; }
    usar(nuevo); olvidarSilueta();
  }
  activa = nueva; recordar();
}
async function elegirDelegado(ms) {
  medidas[delegado] = ms;
  const otro = delegado === 'GPU' ? 'CPU' : 'GPU';
  let siguiente = otro;
  if (medidas[otro] !== undefined) {
    siguiente = medidas[otro] < medidas[delegado] ? otro : delegado;
    guardarAjuste('delegado', siguiente);
  }
  if (siguiente === delegado) return;
  const intento = arranque;
  try {
    const nuevo = await crearDetector(siguiente);
    // Un equipo sin gráfica devuelve otra vez el procesador: no hay nada que comparar.
    if (nuevo.delegado !== siguiente) { medidas[siguiente] = Infinity; nuevo.w.terminate(); return; }
    if (fase === 'colocar' && intento === arranque) usar(nuevo); else nuevo.w.terminate();
  } catch { medidas[siguiente] = Infinity; /* se sigue con el que ya funciona */ }
}
const tamañoVideo = () => ({ ancho: video.videoWidth, alto: video.videoHeight });
const encaje = () => colocarCamara(tamañoVideo(), encuadre, suelo());
// Se acerca poco a poco al encuadre bueno. Sin cuerpo entero vuelve a la imagen completa.
function encuadrar(puntos) {
  const meta = encuadreDe(puntos, tamañoVideo(), altoFigura()) || ENTERA, paso = (c) => encuadre[c] + (meta[c] - encuadre[c]) * 0.2;
  encuadre = { k: paso('k'), cx: paso('cx'), pie: paso('pie'), lejos: meta.lejos };
}
// Hasta dónde llega la cámara. Más allá, el detector se inventa los puntos.
const bordeCamara = () => { if (DEMO) return { izq: 0, der: W, arriba: 0, abajo: H }; const r = encaje(); return { izq: W - r.x - r.w, der: W - r.x, arriba: r.y, abajo: r.y + r.h }; };
const aLienzo = (p) => { const r = encaje(); return { x: W - (r.x + p.x * r.w), y: r.y + p.y * r.h, v: p.visibility ?? 1 }; };

let ultimoVideo = -1;
async function enviarFotograma() {
  if (ocupado || !worker || video.readyState < 2 || video.currentTime === ultimoVideo) return;
  ocupado = true; ocupadoDesde = performance.now(); ultimoVideo = video.currentTime;
  const cancionT = fase === 'jugando' ? tiempo() : 0, ms = performance.now();
  try {
    const { ancho } = activa;
    // Al detector le basta una imagen pequeña. Para verte se guarda la misma en grande.
    const [imagen, grande] = await Promise.all([
      createImageBitmap(video, { resizeWidth: ancho, resizeHeight: Math.round(ancho * video.videoHeight / video.videoWidth) }),
      sinMascara() ? null : createImageBitmap(video)]);
    pendiente?.close(); pendiente = grande;
    worker.postMessage({ tipo: 'imagen', imagen, ms, color: fase === 'jugando' && mult() === 4 ? COLOR.alto : COLOR.lado, cancion: cancionT }, [imagen]);
  } catch (e) { ocupado = false; console.error(e); }
}

// ---------- Postura ----------
function colocarDianas(c) {
  const lim = (x) => Math.min(W - RADIO - 10, Math.max(RADIO + 10, x));
  const alto = Math.max(techoDianas(altoFigura(), suelo()), c.y - 1.35 * c.w), lado = Math.max(alto + 120, c.y - 0.1 * c.w);
  // Con patadas se separan las dianas de arriba para ver bien las botas. Con un cuerpo más pequeño, todo se acerca.
  const e = altoFigura() / FIGURA.alto, dentroX = Math.max(RADIO + 12, (conPatadas() ? 140 : 0) * e, 0.72 * c.w), fueraX = Math.max(dentroX + (conPatadas() ? 110 : 2 * RADIO + 12) * e, 1.65 * c.w);
  dianas = [[-fueraX, lado], [-dentroX, alto], [dentroX, alto], [fueraX, lado]].map(([x, y]) => ({ x: lim(c.x + x), y }));
  if (conPatadas() && c.tobillos && c.rodillas) {
    // Línea del pie: media espinilla de cada pierna, con las medidas tomadas al colocarse.
    lineasPie = [0, 1].map((i) => lineaPie(c.tobillos[i], c.rodillas[i]));
    // Las botas van a los lados de las piernas, y las laterales, más afuera y más altas.
    const y = Math.min(suelo() - FIGURA.pie - RADIO - 20, c.cadera + 0.9 * (c.cadera - c.y));
    dianas.push(...[[-120, y], [120, y], [-335, y - 82], [335, y - 82]].map(([x, alto]) => ({ x: lim(c.x + x), y: alto })));
  }
  anchoFijo = c.w; altoFijo = c.y; lineaBarra = c.nariz + 0.55 * c.w;
}
function recibir(p, t) {
  puntosVistos = p;
  if (p[11].v < 0.5 || p[12].v < 0.5) { cuerpo = null; manos = [null, null]; return; }
  const { abajo } = bordeCamara(), pies = [25, 26, 27, 28].every((i) => p[i].v > 0.5 && p[i].y < abajo);
  cuerpo = { x: (p[11].x + p[12].x) / 2, y: (p[11].y + p[12].y) / 2, w: Math.hypot(p[11].x - p[12].x, p[11].y - p[12].y), nariz: p[0].y,
    pelvis: p[23].v > 0.5 && p[24].v > 0.5 && Math.max(p[23].y, p[24].y) < abajo ? (p[23].y + p[24].y) / 2 : null,
    cadera: [23, 24, 25, 26].every((i) => p[i].v > 0.5 && p[i].y < abajo) ? (p[23].y + p[24].y) / 2 : null,
    tobillos: pies ? [p[27].y, p[28].y] : null,
    rodillas: pies ? [p[25].y, p[26].y] : null };
  const previasManos = manos;
  // Centro de la mano, entre la muñeca y la base del índice.
  manos = [[15, 19], [16, 20]].map(([m, i]) => (p[m].v < 0.4 ? null : { x: (p[m].x + p[i].x) / 2, y: (p[m].y + p[i].y) / 2 }));
  if (fase === 'colocar') { colocarDianas(cuerpo); return; }
  if (fase !== 'jugando' || pausa) return;
  mirarMinas(t);
  for (const golpe of golpeadorManos.golpear(manos, previasManos, dianas.slice(0, 4), t, tPrevio)) golpear(golpe.carril, golpe.t);
  tPrevio = t;
  // Patada: el tobillo de ese lado cruza hacia arriba la línea del pie. Una rodillada también la cruza.
  if (conPatadas()) [27, 28].forEach((k, i) => {
    if (p[k].v <= 0.4) return;
    if (detectoresPie[i].frontal.sube(p[k].y, lineasPie[i])) patear('frontal', i, t);
    // Lateral: el tobillo se aleja de su cadera hacia fuera, más alto que el otro.
    const otro = p[55 - k], cadera = p[23 + i];
    if (otro.v > 0.4 && cadera.v > 0.4 && detectoresPie[i].lateral.abre({ fuera: (i ? 1 : -1) * (p[k].x - cadera.x) / anchoFijo, alza: (otro.y - p[k].y) / anchoFijo })) patear('lateral', i, t);
  });
  const enElAire = estaSaltando(t);
  for (const b of partida.barras) {
    if (b.tipo !== 'objeto' && b.estado === 'viva' && Math.abs(t - retraso - desfase - b.t) < 0.3 && (b.tipo === 'salto' ? enElAire : cuerpo.nariz > lineaBarra)) b.ok = true;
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
  if (sinMascara()) return x >= 0 && y >= 0 && x < W && y < H && relleno.getImageData(x / 2, y / 2, 1, 1).data[3] > 0;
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
    if (b.tipo !== 'objeto' || b.estado !== 'viva' || !b.bolas || Math.abs(t - retraso - desfase - b.t) > 0.15) continue;
    if (sinMascara() ? !haySilueta : (!huella || huella.datos.reduce((a, v) => a + v, 0) < huella.datos.length * 0.03)) continue;
    b.tocado = Math.min(b.tocado ?? 1, Math.max(...b.bolas.map(parteTocada)));
    // Se perdona un roce.
    if (b.tocado < 0.15) b.ok = true;
  }
}

// ---------- Puntuación ----------
function patear(tipo, pierna, t) {
  const toca = (carril) => !!elegirNota(partida.notas, carril, t - retraso - desfase, margenAcierto);
  if (detectoresPie[pierna].arbitro.cuenta(tipo, { frontal: toca(4 + pierna), lateral: toca(6 + pierna) }, t)) golpear((tipo === 'lateral' ? 6 : 4) + pierna, t);
}
function golpear(carril, t) {
  const real = t - retraso - desfase;
  const nota = elegirNota(partida.notas, carril, real, margenAcierto);
  const error = nota ? real - nota.t : 0, veredicto = nota && juzgar(error, ventanas);
  if (!veredicto) {
    // Golpe al aire. Antes de empezar y en el cierre no cuenta.
    if (t > 0 && t < cancion.dur) partida.aire++;
    return;
  }
  const { nombre, valor } = veredicto;
  nota.estado = 'dada';
  retraso = ajustarRetraso(retraso, error, desfase);
  partida.cuenta[nombre]++; sumar(valor); gastar(nombre);
  impactar(carril, nombre); sonarGolpe(carril, nombre);
  letrero(nombre.toUpperCase(), carril, nombre === 'Perfecto' ? COLOR.alto : COLOR.claro, nombre === 'Perfecto' ? 36 : 30);
}
const gastar = (suceso) => { partida.energia = energiaTras(partida.energia, suceso); };
// El guante se queda clavado en la diana sobre un destello, más grande cuanto mejor es el golpe.
const DESTELLO = { Perfecto: [290, 12], Bien: [220, 9], Vale: [160, 6] };
let ultimoDestello = -Infinity;
function impactar(carril, nombre) {
  const t = performance.now(), [lado, cuantos] = DESTELLO[nombre], d = dianas[carril];
  // Como mucho tres destellos por segundo en toda la pantalla. El guante y los trozos salen siempre.
  const destello = t - ultimoDestello >= 334;
  if (destello) ultimoDestello = t;
  efectos.push({ tipo: 'golpe', x: d.x, y: d.y, t, carril, lado, destello });
  if (nombre === 'Perfecto') empuje = t;
  trozos(d, [colorCarril(carril), COLOR.alto, '#ffffff'], cuantos);
}
function trozos(d, colores, cuantos) {
  if (CALMA) return;
  const t = performance.now();
  for (let i = 0; i < cuantos; i++) {
    const a = (i + Math.random()) / cuantos * 2 * Math.PI, v = 260 + Math.random() * 480;
    chispas.push({ x: d.x, y: d.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 180, t, color: colores[i % colores.length], lado: MEDIDA * (2 + Math.floor(Math.random() * 3)) });
  }
}
function letrero(txt, carril, color, tam) {
  const d = dianas[carril];
  letreros.push({ txt, x: Math.min(vista.izq + vista.visibleW - 130, Math.max(vista.izq + 130, d.x)), y: d.y + RADIO + 44, t: performance.now(), color, tam });
}
// Golpe seco hecho en el momento: un soplo de ruido y un tono que cae. Las
// patadas suenan más graves y los perfectos llevan un brillo agudo.
let ruido = null;
function sonarGolpe(carril, nombre) {
  if (!volumenGolpes) return;
  const t = ctx.currentTime, pie = carril >= 4, salida = ctx.createGain();
  salida.gain.value = volumenGolpes; salida.connect(ctx.destination);
  const tono = (forma, de, a, largo, nivel) => {
    const o = ctx.createOscillator(), v = ctx.createGain();
    o.type = forma; o.frequency.setValueAtTime(de, t); o.frequency.exponentialRampToValueAtTime(a, t + largo);
    v.gain.setValueAtTime(nivel, t); v.gain.exponentialRampToValueAtTime(0.001, t + largo);
    o.connect(v).connect(salida); o.start(t); o.stop(t + largo);
  };
  if (ruido?.sampleRate !== ctx.sampleRate) {
    ruido = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.06), ctx.sampleRate);
    const l = ruido.getChannelData(0); for (let i = 0; i < l.length; i++) l[i] = (Math.random() * 2 - 1) * (1 - i / l.length) ** 2;
  }
  const soplo = ctx.createBufferSource(), filtro = ctx.createBiquadFilter(), nivel = ctx.createGain();
  soplo.buffer = ruido; filtro.type = 'bandpass'; filtro.frequency.value = pie ? 700 : 1500; filtro.Q.value = 0.8; nivel.gain.value = 0.9;
  soplo.connect(filtro).connect(nivel).connect(salida); soplo.start(t);
  tono('sine', pie ? 110 : 150, pie ? 38 : 50, pie ? 0.16 : 0.12, 0.9);
  if (nombre === 'Perfecto') tono('triangle', 2100, 1600, 0.07, 0.18);
}
function sonar(tipo) {
  const o = ctx.createOscillator(), v = ctx.createGain(), t = ctx.currentTime;
  const [forma, de, a, largo, nivel] = tipo === 'mina' ? ['sawtooth', 160, 35, 0.45, 0.35] : ['triangle', 660, 1320, 0.25, 0.2];
  o.type = forma; o.frequency.setValueAtTime(de, t); o.frequency.exponentialRampToValueAtTime(a, t + largo);
  v.gain.setValueAtTime(nivel, t); v.gain.exponentialRampToValueAtTime(0.001, t + largo);
  o.connect(v).connect(ctx.destination); o.start(t); o.stop(t + largo);
}
function mirarMinas(t) {
  for (const m of partida.minas) {
    if (m.estado !== 'viva' || Math.abs(t - retraso - desfase - m.t) > 0.12) continue;
    const d = dianas[m.carril];
    if (!manos.some((x) => x && Math.hypot(x.x - d.x, x.y - d.y) < RADIO * 0.9)) continue;
    m.estado = 'pisada'; partida.minasTocadas++; partida.combo = 0; partida.puntos = Math.max(0, partida.puntos - 250);
    gastar('trampa'); reventar(d); letrero('TRAMPA −250', m.carril, COLOR.peligro, 34); sonar('mina'); sacudida = performance.now();
  }
}
function sumar(valor) {
  saltoCombo = performance.now();
  partida.combo++; partida.mejorCombo = Math.max(partida.mejorCombo, partida.combo);
  partida.puntos += valor * mult();
  if (partida.combo % 25 === 0) { mostrar(`${partida.combo} seguidas`); sonar('racha'); dianas.forEach((d) => trozos(d, [COLOR.alto, '#ffffff'], 6)); }
}
function mostrar(texto, color = COLOR.alto) { juicio = { texto, color, t: performance.now() }; }
// Algo que había que evitar te ha dado.
function reventar(d) { efectos.push({ tipo: 'explosion', x: d.x, y: d.y, t: performance.now() }); trozos(d, [COLOR.peligro, COLOR.oscuro, '#ffd9a0'], 12); }
function repasar(t) {
  const margen = margenAcierto + retraso + 0.12;
  for (const n of partida.notas) if (n.estado === 'viva' && t > n.t + margen) { n.estado = 'fallada'; partida.cuenta.Fallo++; partida.combo = 0; gastar('Fallo'); efectos.push({ tipo: 'fallo', ...dianas[n.carril], t: performance.now(), carril: n.carril }); letrero('Fallo', n.carril, '#d1d5db', 24); }
  for (const b of partida.barras) if (b.tipo === 'objeto' && !b.bolas && b.t - t < aproximacion) apuntar(b);
  for (const b of partida.barras) if (b.estado === 'viva' && t > b.t + (b.tipo === 'objeto' ? 0.15 : 0.3) + retraso + 0.12) {
    b.estado = 'hecha';
    if (b.ok) { partida.superadas[b.tipo]++; sumar(150); gastar('superada'); mostrar(b.tipo === 'salto' ? '¡Buen salto!' : '¡Esquivado!'); } else {
      partida.combo = 0; gastar('golpeada'); mostrar('Te ha dado', COLOR.peligro);
      if (b.tipo === 'objeto') { b.bolas.forEach(reventar); sonar('mina'); sacudida = performance.now(); }
    }
  }
}

// ---------- Demo sin cámara, para probar el juego ----------
function simular() {
  const t = tiempo(), visto = t - 0.08;
  const p = Array.from({ length: 33 }, () => ({ x: 640, y: 200, v: 1 }));
  const barra = fase === 'jugando' && partida.barras.some((b) => b.tipo === 'agacharse' && Math.abs(visto - b.t) < 0.3);
  // Al agacharse baja todo de cintura para arriba y se doblan las rodillas.
  const baja = barra ? 110 : 0;
  p[0] = { x: 640, y: 147 + baja, v: 1 };
  [11, 12].forEach((k, i) => { p[k] = { x: i ? 690 : 590, y: 200 + baja, v: 1 }; });
  const toca = (i) => fase === 'jugando' && partida.notas.some((n) => n.carril === 4 + i && Math.abs(n.t - visto) < 0.12);
  const abre = (i) => fase === 'jugando' && partida.notas.some((n) => n.carril === 6 + i && Math.abs(n.t - visto) < 0.15);
  // La rodilla queda por encima del tobillo, como en un cuerpo real: así la línea del pie cae a media espinilla
  // y el detector vuelve a armarse después de cada patada.
  [23, 24].forEach((k, i) => { const s = i ? 1 : -1; p[k] = { x: 640 + 28 * s, y: 352 + baja, v: 1 }; p[k + 2] = { x: 640 + (abre(i) ? 100 : toca(i) ? 72 : barra ? 76 : 34) * s, y: abre(i) ? 440 : toca(i) ? 420 : 472, v: 1 }; });
  // Con un luchador el cuerpo se encuadra más pequeño, con los pies en el mismo sitio.
  const e = altoFigura() / FIGURA.alto, encoger = (q) => ({ ...q, x: 640 + (q.x - 640) * e, y: 606 + (q.y - 606) * e });
  p.forEach((q, i) => { p[i] = encoger(q); });
  [[0, 1], [3, 2]].forEach((carriles, i) => {
    let pos = encoger({ x: i ? 718 : 562, y: 345 + baja });
    if (fase === 'colocar' && dianas) pos = dianas[carriles[1]];
    if (fase === 'jugando') {
      const n = partida.notas.filter((x) => carriles.includes(x.carril)).sort((a, b) => Math.abs(a.t - visto) - Math.abs(b.t - visto))[0];
      if (n) { const k = Math.min(1, Math.abs(n.t - visto) / 0.2), d = dianas[n.carril]; pos = { x: d.x + (pos.x - d.x) * k, y: d.y + (pos.y - d.y) * k }; }
    }
    p[7 + i] = { x: p[0].x + (i ? 20 : -20) * e, y: p[0].y - 5, v: 1 };
    p[13 + i] = { x: (p[11 + i].x + pos.x) / 2 + (i ? 22 : -22), y: (p[11 + i].y + pos.y) / 2 + 12, v: 1 };
    // El tobillo sube cuando toca una patada, para que la demo ejercite la detección.
    const s = i ? 1 : -1, pie = encoger({ x: 640 + (abre(i) ? 175 : toca(i) ? 46 : 38) * s, y: abre(i) ? 500 : toca(i) ? 386 : 586 });
    p[27 + i] = { ...pie, v: 1 }; p[31 + i] = { x: pie.x + 14 * s, y: pie.y + 20 * e, v: 1 };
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
// Con cámara, la silueta llega pintada desde el worker. Esta versión es para la calidad rápida y la demo.
const GROSOR = 6;
function prepararSilueta(pintarForma) {
  relleno.globalCompositeOperation = contorno.globalCompositeOperation = 'source-over';
  relleno.clearRect(0, 0, W, H); contorno.clearRect(0, 0, W, H);
  pintarForma(relleno);
  // Con un luchador esta forma no se ve, solo dice si un objeto te toca.
  if (conLuchador()) { haySilueta = true; return; }
  for (const [grosor, alfa] of [[GROSOR + 8, 0.06], [GROSOR + 4, 0.1], [GROSOR, 1]]) {
    contorno.globalAlpha = alfa;
    for (let k = 0; k < 12; k++) contorno.drawImage(relleno.canvas, Math.cos(k * Math.PI / 6) * grosor, Math.sin(k * Math.PI / 6) * grosor, W, H);
  }
  contorno.globalAlpha = 1;
  contorno.globalCompositeOperation = 'destination-out'; contorno.drawImage(relleno.canvas, 0, 0, W, H);
  contorno.globalCompositeOperation = 'source-in'; contorno.fillStyle = fase === 'jugando' && mult() === 4 ? COLOR.alto : COLOR.lado; contorno.fillRect(0, 0, W, H);
  relleno.globalCompositeOperation = 'source-in'; relleno.fillStyle = '#0a1a2a'; relleno.fillRect(0, 0, W, H);
  haySilueta = true;
}
// Las dos siluetas anteriores se guardan para dejar estela cuando vas encadenando.
function siluetaDeCamara(imagen, nuevoRecorte, nuevoCuadro) {
  if (imagenSilueta) ecos.unshift(imagenSilueta);
  while (ecos.length > 2) ecos.pop().close();
  recorte?.close(); cuadro?.close(); imagenSilueta = imagen; recorte = nuevoRecorte; cuadro = nuevoCuadro;
}
function olvidarSilueta() { [imagenSilueta, recorte, cuadro, ...ecos].forEach((i) => i?.close()); imagenSilueta = recorte = cuadro = null; ecos = []; haySilueta = false; postura = null; pasos = 0; }
// Figura de una persona hecha con los puntos del cuerpo. La usan la calidad
// rápida y la demo, que no tienen recorte, y la guía para colocarse. Las medidas
// van en anchos de hombros, `u`, que en un cuerpo de pie son un quinto de su altura.
function trazarFigura(x, p, u) {
  x.fillStyle = '#fff';
  const bola = (c, r) => { x.beginPath(); x.arc(c.x, c.y, r * u, 0, 7); x.fill(); };
  // Tramo que se estrecha, con los extremos redondos. Lo que no se ve, el detector se lo inventa.
  const tramo = (a, b, ra, rb) => {
    if (!a || !b || a.v < 0.3 || b.v < 0.3) return;
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l * u, ny = dx / l * u;
    x.beginPath(); x.moveTo(a.x + nx * ra, a.y + ny * ra); x.lineTo(b.x + nx * rb, b.y + ny * rb); x.lineTo(b.x - nx * rb, b.y - ny * rb); x.lineTo(a.x - nx * ra, a.y - ny * ra); x.fill();
    bola(a, ra); bola(b, rb);
  };
  [0, 1].forEach((i) => {
    tramo(p[11 + i], p[13 + i], 0.19, 0.14); tramo(p[13 + i], p[15 + i], 0.14, 0.09);
    if (p[15 + i].v >= 0.3 || p[15 + i].v === undefined) bola(p[15 + i], 0.15);
    tramo(p[23 + i], p[25 + i], 0.28, 0.18); tramo(p[25 + i], p[27 + i], 0.19, 0.1);
    tramo(p[27 + i], p[31 + i], 0.11, 0.09);
  });
  // Tronco con cintura. El ancho no baja de un mínimo, para que de perfil siga teniendo cuerpo.
  const medio = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), S = medio(p[11], p[12]), C = medio(p[23], p[24]);
  const largo = Math.hypot(C.x - S.x, C.y - S.y) || 1, nx = (C.y - S.y) / largo, ny = -(C.x - S.x) / largo;
  const hombros = Math.max(Math.hypot(p[11].x - p[12].x, p[11].y - p[12].y) / 2, 0.22 * u) + 0.12 * u;
  const cadera = Math.max(Math.hypot(p[23].x - p[24].x, p[23].y - p[24].y) / 2, 0.16 * u) + 0.2 * u, cintura = 0.8 * Math.min(hombros, cadera);
  const en = (k, a) => [S.x + (C.x - S.x) * k + nx * a, S.y + (C.y - S.y) * k + ny * a];
  x.beginPath(); x.moveTo(...en(-0.09, hombros));
  x.quadraticCurveTo(...en(0.3, hombros * 0.95), ...en(0.58, cintura)); x.quadraticCurveTo(...en(0.8, cadera), ...en(1.08, cadera));
  x.lineTo(...en(1.08, -cadera)); x.quadraticCurveTo(...en(0.8, -cadera), ...en(0.58, -cintura));
  x.quadraticCurveTo(...en(0.3, -hombros * 0.95), ...en(-0.09, -hombros)); x.quadraticCurveTo(...en(-0.3, 0), ...en(-0.09, hombros)); x.fill();
  tramo(S, { x: p[0].x, y: p[0].y }, 0.2, 0.15);
  x.beginPath(); x.ellipse(p[0].x, p[0].y - 0.05 * u, 0.25 * u, 0.33 * u, 0, 0, 7); x.fill();
}
// De perfil los hombros se juntan, así que en la partida manda el ancho medido al colocarse.
function siluetaDePuntos(p) {
  siluetaDeForma(p);
  if (conLuchador()) moverLuchador(p);
}
const siluetaDeForma = (p) => prepararSilueta((x) => trazarFigura(x, p, Math.min(300, Math.max(60, fase === 'jugando' ? anchoFijo : Math.hypot(p[11].x - p[12].x, p[11].y - p[12].y)))));
// El luchador se pinta una vez por postura, en capas que se turnan para que las dos
// anteriores hagan la estela cuando vas encadenando.
const capasLuchador = [nuevaCapa(), nuevaCapa(), nuevaCapa()], tintaLuchador = nuevaCapa();
let pasos = 0;
const capaLuchador = (atras) => capasLuchador[(pasos - 1 - atras) % 3];
const FILO = '#10081a', PIXEL = 2; // lo que mide un píxel de la capa en medidas del juego
function moverLuchador(p) {
  if (fase === 'colocar') talla = Luchador.medirTalla(p, talla);
  if (!talla) talla = 1;
  postura = Luchador.suavizar(postura, p, talla);
  const x = capasLuchador[pasos++ % 3], z = tintaLuchador;
  z.globalCompositeOperation = x.globalCompositeOperation = 'source-over';
  z.clearRect(0, 0, W, H); x.clearRect(0, 0, W, H);
  Luchador.pintar(z, figura, postura, talla * Luchador.porteDe(figura));
  // Un filo oscuro alrededor y, con el multiplicador al máximo, otro dorado por fuera.
  const orla = (grosor, color) => {
    for (let k = 0; k < 8; k++) x.drawImage(z.canvas, Math.sign(Math.round(Math.cos(k * Math.PI / 4) * 2)) * grosor, Math.sign(Math.round(Math.sin(k * Math.PI / 4) * 2)) * grosor, W, H);
    x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'source-over';
  };
  if (fase === 'jugando' && mult() === 4) {
    orla(2 * PIXEL, COLOR.alto);
    x.drawImage(tintar(z.canvas, FILO), 0, 0, W, H);
  } else orla(PIXEL, FILO);
  // La luz del escenario también le da a él.
  if (escena?.tinte) { z.globalCompositeOperation = 'source-atop'; z.globalAlpha = 0.14; z.fillStyle = escena.tinte; z.fillRect(0, 0, W, H); z.globalAlpha = 1; }
  x.drawImage(z.canvas, 0, 0, W, H);
}
const tinta = nuevaCapa();
function tintar(original, color) {
  tinta.globalCompositeOperation = 'source-over'; tinta.clearRect(0, 0, W, H);
  for (const [a, b] of [[PIXEL, 0], [-PIXEL, 0], [0, PIXEL], [0, -PIXEL]]) tinta.drawImage(original, a, b, W, H);
  tinta.globalCompositeOperation = 'source-in'; tinta.fillStyle = color; tinta.fillRect(0, 0, W, H);
  return tinta.canvas;
}
function dibujarLuchador(m) {
  if (!pasos) return;
  g.imageSmoothingEnabled = false;
  if (!CALMA && m >= 2) for (let i = Math.min(2, pasos - 1); i > 0; i--) { g.globalAlpha = (0.4 - 0.14 * i) * (m - 1) / 3; g.drawImage(capaLuchador(i).canvas, 0, 0, W, H); }
  g.globalAlpha = 1; g.drawImage(capaLuchador(0).canvas, 0, 0, W, H);
  g.imageSmoothingEnabled = true;
}
// Contorno de una persona de pie con los brazos arriba, del tamaño y en el sitio
// en los que luego te vas a ver.
let guia = null, altoGuia = 0;
const GUIA_PX = 240, GUIA_ARRIBA = 14; // píxeles de la guía y dónde queda la coronilla
function pintarGuia() {
  if (!guia || altoGuia !== altoFigura()) {
    altoGuia = altoFigura();
    const capas = [0, 1].map(() => { const l = document.createElement('canvas'); l.width = l.height = GUIA_PX; return l.getContext('2d'); }), [forma, borde] = capas;
    const p = { 0: [0, 37] }, par = { 11: [50, 90], 13: [122, 66], 15: [112, 0], 23: [28, 242], 25: [34, 362], 27: [38, 476], 31: [50, 490] };
    for (const k in par) { const [x, y] = par[k]; p[k] = [-x, y]; p[+k + 1] = [x, y]; }
    for (const k in p) p[k] = { x: p[k][0], y: p[k][1] };
    const e = altoGuia / 500 / MEDIDA;
    forma.setTransform(e, 0, 0, e, GUIA_PX / 2, GUIA_ARRIBA); trazarFigura(forma, p, 100);
    for (let k = 0; k < 8; k++) borde.drawImage(forma.canvas, Math.round(1.5 * Math.cos(k * Math.PI / 4)), Math.round(1.5 * Math.sin(k * Math.PI / 4)));
    borde.globalCompositeOperation = 'destination-out'; borde.drawImage(forma.canvas, 0, 0);
    guia = borde.canvas;
  }
  g.globalAlpha = 0.75; ponerPixel(g, guia, W / 2, suelo() - FIGURA.pie - altoGuia + (GUIA_PX / 2 - GUIA_ARRIBA) * MEDIDA, GUIA_PX * MEDIDA); g.globalAlpha = 1;
}
let escena = null, turno = false;
const latido = (t) => (cancion ? (((t - cancion.inicio) * cancion.bpm / 60) % 1 + 1) % 1 : 0);
function camara(imagen, alfa = 1) {
  const r = encaje();
  g.save(); g.globalAlpha = alfa; g.translate(W, 0); g.scale(-1, 1); g.drawImage(imagen, r.x, r.y, r.w, r.h); g.restore();
}
// El escenario se amplía sin suavizar, para que se vea el píxel.
function ponerEscena() {
  g.imageSmoothingEnabled = false; g.drawImage(escena.capa, escena.x, escena.y, escena.w, escena.h); g.imageSmoothingEnabled = true;
}
// El escenario se pinta en todo menos en el hueco del cuerpo, donde va el fotograma que se analizó.
function fondo(t) {
  const m = fase === 'jugando' ? (t > cancion.dur ? 4 : mult()) : 1;
  // El escenario se repinta la mitad de las veces, para dejar gráfica libre al detector.
  if (!escena || (turno = !turno)) escena = pintarEscenario({ vista, pulso: fase === 'jugando' ? (t - cancion.inicio) * cancion.bpm / 60 : performance.now() / 900, oido: fase === 'jugando' ? oir(cancion.sonido, t) : null, mult: m });
  const conCuerpo = puntosVistos && (sinMascara() ? haySilueta : imagenSilueta);
  if (!conCuerpo) { sombra = null; ponerEscena(); carriles(t); return; }
  if (conLuchador()) { ponerEscena(); carriles(t); sombraCuerpo(); dibujarLuchador(m); return; }
  if (sinMascara()) g.drawImage(relleno.canvas, 0, 0, W, H); else camara(recorte);
  g.globalCompositeOperation = 'source-out'; ponerEscena();
  // Lo que se pinta así solo cae sobre el escenario, así que queda detrás del cuerpo.
  g.globalCompositeOperation = 'source-atop'; carriles(t); sombraCuerpo();
  if (sinMascara()) { g.globalCompositeOperation = 'source-over'; g.drawImage(relleno.canvas, 0, 0, W, H); g.drawImage(contorno.canvas, 0, 0, W, H); return; }
  // Y esto, solo en el hueco. Primero un velo con la luz del escenario y debajo la cámara.
  g.globalCompositeOperation = 'destination-over';
  if (cuadro) { if (escena.tinte) { g.globalAlpha = 0.14; g.fillStyle = escena.tinte; g.fillRect(vista.izq, vista.arriba, vista.visibleW, vista.visibleH); g.globalAlpha = 1; } camara(cuadro); }
  g.globalCompositeOperation = 'lighter';
  if (!CALMA && m >= 2) ecos.forEach((im, i) => camara(im, (0.34 - 0.14 * i) * (m - 1) / 3));
  g.globalCompositeOperation = 'source-over';
  camara(imagenSilueta);
}
// Sombra ovalada en el suelo. Al saltar se queda abajo y se encoge.
function sombraCuerpo() {
  const p = puntosVistos, pies = [27, 28, 29, 30, 31, 32].filter((k) => p[k].v > 0.5 && p[k].y < suelo());
  if (!pies.length || !cuerpo) { sombra = null; return; }
  const x = pies.reduce((a, k) => a + p[k].x, 0) / pies.length, y = Math.max(...pies.map((k) => p[k].y)) + 6;
  const ancho = Math.max(1.1 * cuerpo.w, Math.abs(p[27].x - p[28].x) + 0.5 * cuerpo.w) * (conLuchador() ? 1.5 : 1);
  if (!sombra) sombra = { y };
  sombra.y += (y - sombra.y) * (y > sombra.y ? 0.5 : 0.03);
  const k = Math.max(0.5, 1 - (sombra.y - y) / 300), rx = ancho * 0.62 * k;
  g.fillStyle = '#04060f'; g.globalAlpha = 0.6; g.beginPath(); g.ellipse(x, sombra.y, rx, rx * 0.17, 0, 0, 7); g.fill(); g.globalAlpha = 1;
}
// Por dónde viaja cada golpe: una banda estrecha al fondo y ancha en su diana,
// que se enciende cuando llega algo por ella.
const FUGA = { x: W / 2, y: H * 0.4 };
function carriles(t) {
  if (fase !== 'jugando' || !dianas) return;
  dianas.forEach((d, i) => {
    const viene = partida.notas.some((n) => n.carril === i && n.estado === 'viva' && n.t - t < aproximacion && n.t > t);
    const color = colorCarril(i), r = RADIO * 0.7, dx = d.x - FUGA.x, dy = d.y - FUGA.y, largo = Math.hypot(dx, dy) || 1, nx = -dy / largo, ny = dx / largo;
    const luz = g.createLinearGradient(FUGA.x, FUGA.y, d.x, d.y);
    luz.addColorStop(0, color + '0d'); luz.addColorStop(1, color + '73');
    g.globalAlpha = viene ? 1 : 0.3; g.fillStyle = luz; g.beginPath();
    g.moveTo(FUGA.x + nx * 5, FUGA.y + ny * 5); g.lineTo(d.x + nx * r, d.y + ny * r); g.lineTo(d.x - nx * r, d.y - ny * r); g.lineTo(FUGA.x - nx * 5, FUGA.y - ny * 5); g.fill();
  });
  g.globalAlpha = 1;
}
function dibujarDiana(d, i, t) {
  const r = RADIO, pieza = piezaDiana(i, r);
  const golpe = fase === 'jugando' && !CALMA ? Math.max(0, 1 - latido(t) * 3) : 0;
  g.globalAlpha = fase === 'colocar' && i !== 1 && i !== 2 ? 0.3 : 1;
  ponerPixel(g, pieza, d.x, d.y, pieza.width * MEDIDA * (1 + 0.05 * golpe)); g.globalAlpha = 1;
  if (fase !== 'jugando') return;
  // Un aro se cierra sobre la diana y coincide con ella en el momento del golpe.
  const n = partida.notas.find((x) => x.carril === i && x.estado === 'viva' && x.t > t - 0.05);
  if (n && n.t - t < 0.6) {
    const k = Math.max(0, (n.t - t) / 0.6);
    g.globalAlpha = 0.9 * (1 - k); g.lineWidth = 4; g.strokeStyle = COLOR.claro; g.beginPath(); g.arc(d.x, d.y, r * (1 + 0.75 * k), 0, 7); g.stroke(); g.globalAlpha = 1;
  }
}
// Cuánto se ha acercado algo que llega en `falta` segundos, de 0 a 1.
const cerca = (falta) => Math.min(1, 1 - falta / aproximacion) ** 2;
const enCamino = (d, q) => ({ x: FUGA.x + (d.x - FUGA.x) * q, y: FUGA.y + (d.y - FUGA.y) * q });
const LADO_GOLPE = RADIO * 1.8;
// El objeto sale del fondo y crece hasta su diana, a la que llega en el tiempo de la nota.
function dibujarGolpe(d, carril, falta) {
  const k = cerca(falta), lado = LADO_GOLPE, entra = Math.min(1, k * 6);
  [[0.86, 0.12], [0.93, 0.25], [1, 1]].forEach(([q, alfa]) => {
    if (q < 1 && CALMA) return;
    const p = enCamino(d, k * q);
    g.globalAlpha = alfa * entra; ponerPixel(g, piezaGolpe(carril), p.x, p.y, lado * (0.25 + 0.75 * k * q));
  });
  g.globalAlpha = 1;
}
function dibujarObjeto(b, falta) {
  if (!b.bolas) return;
  const k = cerca(falta), se_va = Math.max(0, 1 - Math.max(0, -falta) * 3), giro = CALMA ? 0 : performance.now() / 220;
  for (const d of b.bolas) {
    // Marca fija de dónde va a dar, para saber de qué sitio quitarse.
    g.globalAlpha = se_va; g.beginPath(); g.arc(d.x, d.y, d.r, 0, 7); g.fillStyle = COLOR.peligro + '33'; g.fill();
    g.setLineDash([d.r * 0.5, d.r * 0.285]); g.lineWidth = 10; g.strokeStyle = COLOR.oscuro; g.stroke(); g.lineWidth = 5; g.strokeStyle = COLOR.peligro; g.stroke(); g.setLineDash([]);
    [[0.86, 0.12], [0.93, 0.25], [1, 1]].forEach(([q, alfa]) => {
      const p = enCamino(d, k * q);
      g.globalAlpha = alfa * se_va; ponerPixel(g, piezaBarril(), p.x, p.y, d.r * 2.3 * (0.1 + 0.9 * k * q), giro);
    });
    g.globalAlpha = 1;
  }
}

// ---------- Avisos ----------
// Placa con el texto importante, siempre en el mismo sitio para no buscarlo.
// `giros` son las flechas que lleva delante y `parte`, de 0 a 1, llena su borde de abajo.
function placa(txt, color, { giros = [], parte = 0, crece = 1 } = {}) {
  g.save(); g.font = '44px Righteous, sans-serif';
  const hueco = giros.length * 48, ancho = g.measureText(txt).width + hueco + 72, escala = Math.min(1, (vista.visibleW - 40) / ancho) * crece;
  g.translate(W / 2, fondoVisible() - 60); g.scale(escala, escala);
  const caja = (a, b, c) => { g.fillStyle = c; g.fillRect(-a / 2, -b / 2 + 8, a, b - 16); g.fillRect(-a / 2 + 8, -b / 2, a - 16, b); };
  caja(ancho + 12, 84, color); caja(ancho, 72, COLOR.oscuro);
  if (parte) { g.fillStyle = COLOR.alto; g.fillRect(-ancho / 2 + 8, 26, (ancho - 16) * Math.min(1, parte), 8); }
  giros.forEach((a, i) => flecha(g, -ancho / 2 + 54 + i * 48, 0, 20, a, color));
  g.textAlign = 'center'; g.fillStyle = COLOR.claro; g.fillText(txt, hueco / 2, 15); g.restore();
}
const ARRIBA = 0, DERECHA = Math.PI / 2, ABAJO = Math.PI, IZQUIERDA = -Math.PI / 2;
const AVISO = {
  agacharse: ['Agáchate', [ABAJO]], salto: ['Salta', [ARRIBA]],
  izquierda: ['Apártate', [DERECHA]], derecha: ['Apártate', [IZQUIERDA]], puerta: ['Ponte de perfil', [DERECHA, IZQUIERDA]],
};
// Un solo aviso cada vez, el del obstáculo más próximo. Si no hay, cómo fue el anterior.
function avisarObstaculo(t, ahora) {
  let b = null;
  for (const x of partida.barras) if (x.estado === 'viva' && x.t - t < 1.2 && x.t - t > -0.15 && (!b || x.t < b.t)) b = x;
  if (b) { const [txt, giros] = AVISO[b.tipo === 'objeto' ? b.lado : b.tipo]; placa(txt, COLOR.peligro, { giros }); return; }
  if (!juicio || ahora - juicio.t > 800) return;
  const k = (ahora - juicio.t) / 800;
  g.globalAlpha = 1 - k ** 4; placa(juicio.texto, juicio.color, { crece: CALMA ? 1 : 1 + 0.3 * Math.max(0, 1 - k * 7) }); g.globalAlpha = 1;
}
const reloj = (s) => { const n = Math.max(0, Math.ceil(s)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
// Barra de energía. Se vacía hacia el centro de la pantalla y deja ver un
// momento lo que se acaba de perder.
function barraEnergia(x, ancho, parte, previa, izquierda) {
  const y = vista.arriba + 26, alto = 24;
  const tramo = (p) => { const w = ancho * Math.max(0, Math.min(1, p)); return [izquierda ? x + ancho - w : x, w]; };
  g.fillStyle = COLOR.oscuro; g.fillRect(x - 6, y - 6, ancho + 12, alto + 12);
  g.fillStyle = COLOR.claro; g.fillRect(x - 3, y - 3, ancho + 6, alto + 6);
  g.fillStyle = '#781228'; g.fillRect(x, y, ancho, alto);
  const [xp, wp] = tramo(previa); g.fillStyle = '#ffd9a0'; g.fillRect(xp, y, wp, alto);
  const [xe, we] = tramo(parte);
  g.fillStyle = parte < 0.25 ? COLOR.peligro : COLOR.alto; g.fillRect(xe, y, we, alto);
  g.fillStyle = '#ffffff73'; g.fillRect(xe, y, we, 6); g.fillStyle = '#00000033'; g.fillRect(xe, y + alto - 5, we, 5);
}
function marcador(t, ahora) {
  // Los puntos corren hasta su valor en vez de saltar.
  puntosVistosMarcador += (partida.puntos - puntosVistosMarcador) * 0.2;
  if (Math.abs(partida.puntos - puntosVistosMarcador) < 1) puntosVistosMarcador = partida.puntos;
  energiaVista += (partida.energia - energiaVista) * (partida.energia > energiaVista ? 1 : 0.05);
  const izq = vista.izq + 40, der = vista.izq + vista.visibleW - 40, y = vista.arriba, ancho = vista.visibleW / 2 - 140;
  barraEnergia(izq, ancho, partida.energia / 100, energiaVista / 100, true);
  const queda = 1 - Math.max(0, t) / cancion.dur;
  barraEnergia(der - ancho, ancho, queda, queda, false);
  texto(reloj(cancion.dur - Math.max(0, t)), W / 2, y + 54, 44, COLOR.alto);
  texto(nombreJugador, izq, y + 84, 26, COLOR.claro, 'left'); texto('LA CANCIÓN', der, y + 84, 26, COLOR.claro, 'right');
  texto(Math.round(puntosVistosMarcador).toLocaleString('es-ES'), izq, y + 126, 40, COLOR.claro, 'left');
  const salto = CALMA ? 0 : Math.max(0, 1 - (ahora - saltoCombo) / 160);
  if (partida.combo > 1) { texto(String(partida.combo), izq, y + 258, 84 * (1 + 0.22 * salto), COLOR.alto, 'left'); texto('GOLPES', izq, y + 298, 32, COLOR.claro, 'left'); }
  const m = mult();
  if (m > 1) texto(`x${m}`, der, y + 258, 72 * (1 + (partida.combo % 10 === 0 ? 0.3 * salto : 0)), COLOR.alto, 'right');
  // Diez cuadros que se llenan hasta el siguiente multiplicador.
  const llenos = m === 4 ? 10 : partida.combo % 10;
  if (partida.combo) for (let i = 0; i < 10; i++) {
    const x = der - 146 + i * 15;
    g.fillStyle = COLOR.oscuro; g.fillRect(x - 3, y + 275, 17, 18); g.fillStyle = i < llenos ? COLOR.alto : '#4b5563'; g.fillRect(x, y + 278, 11, 12);
  }
}
function dibujarManos(ahora) {
  const medio = dianas ? (dianas[1].x + dianas[2].x) / 2 : W / 2;
  manos.forEach((m, i) => {
    const e = estelas[i], u = e.at(-1), color = (m || u || { x: 0 }).x < medio ? COLOR.lado : COLOR.rosa;
    if (m && (!u || u.x !== m.x || u.y !== m.y)) e.push({ x: m.x, y: m.y, t: ahora });
    while (e.length && ahora - e[0].t > 280) e.shift();
    g.globalCompositeOperation = 'lighter'; g.lineCap = 'round'; g.strokeStyle = color;
    if (!CALMA) for (let k = 1; k < e.length; k++) {
      const v = Math.max(0, 1 - (ahora - e[k].t) / 280);
      g.globalAlpha = 0.55 * v; g.lineWidth = 4 + 26 * v; g.beginPath(); g.moveTo(e[k - 1].x, e[k - 1].y); g.lineTo(e[k].x, e[k].y); g.stroke();
    }
    g.lineCap = 'butt';
    if (m) { g.globalAlpha = 0.9; poner(g, halo(color), m.x, m.y, 0.5); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; if (conLuchador()) return; /* ya se ven sus puños */ g.beginPath(); g.arc(m.x, m.y, 15, 0, 7); g.fillStyle = COLOR.claro; g.fill(); g.lineWidth = 4; g.strokeStyle = COLOR.oscuro; g.stroke(); }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  });
}
// Aro que se llena junto al pecho mientras se mantienen los brazos en cruz.
function dibujarGesto(ahora) {
  const k = fase === 'jugando' && !pausa && cuerpo ? gesto.progreso(ahora / 1000) : 0;
  if (k < 0.2) return;
  const r = 0.35 * cuerpo.w, y = cuerpo.y + 0.45 * cuerpo.w;
  g.lineWidth = 20; g.strokeStyle = COLOR.oscuro; g.beginPath(); g.arc(cuerpo.x, y, r, 0, 7); g.stroke();
  g.lineWidth = 10; g.strokeStyle = COLOR.alto; g.beginPath(); g.arc(cuerpo.x, y, r, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * k); g.stroke();
}
const VIDA = { golpe: 250, explosion: 300, fallo: 450 };
function dibujarEfectos(ahora) {
  efectos = efectos.filter((e) => ahora - e.t < VIDA[e.tipo]);
  efectos.forEach((e) => {
    const ms = ahora - e.t;
    if (e.tipo === 'fallo') {
      // El que se escapa pierde el color y cae.
      const s = ms / 1000;
      g.globalAlpha = 1 - ms / VIDA.fallo; ponerPixel(g, piezaGris(e.carril), e.x, e.y + (CALMA ? 0 : 900 * s * s), LADO_GOLPE, CALMA ? 0 : s * 1.5); g.globalAlpha = 1;
      return;
    }
    // Clavado 70 ms y fuera en 180.
    const sale = Math.max(0, (ms - 70) / 180);
    g.globalAlpha = Math.max(0, 1 - sale);
    if (e.tipo === 'explosion') { ponerPixel(g, piezaMina(), e.x, e.y, 130 * (CALMA ? 1 : 1 + 0.6 * sale)); g.globalAlpha = 1; return; }
    if (e.destello) ponerPixel(g, piezaImpacto(), e.x, e.y, e.lado * (CALMA ? 1 : Math.min(1, 0.6 + ms / 100)));
    ponerPixel(g, piezaGolpe(e.carril), e.x, e.y, LADO_GOLPE * (CALMA ? 1 : 1.12 + 0.25 * sale)); g.globalAlpha = 1;
  });
  chispas = chispas.filter((p) => ahora - p.t < 600);
  chispas.forEach((p) => {
    const s = (ahora - p.t) / 1000;
    g.globalAlpha = Math.max(0, 1 - s / 0.6); g.fillStyle = p.color;
    g.fillRect(p.x + p.vx * s - p.lado / 2, p.y + p.vy * s + 900 * s * s - p.lado / 2, p.lado, p.lado);
  });
  letreros = letreros.filter((l) => ahora - l.t < 650);
  letreros.forEach((l) => { const k = (ahora - l.t) / 650, crece = CALMA ? 1 : 1 + 0.4 * Math.max(0, 1 - k * 6); g.globalAlpha = 1 - k ** 3; texto(l.txt, l.x, l.y - (CALMA ? 0 : k * 16), l.tam * crece, l.color); });
  g.globalAlpha = 1;
}
// Letras grandes del principio y del final, con el destello detrás.
function rotulo(txt, tam, k) {
  const crece = CALMA ? 1 : 1 + 0.35 * Math.max(0, 1 - k * 5);
  ponerPixel(g, piezaImpacto(), W / 2, H / 2 - tam * 0.35, tam * 2.6);
  const limite = (vista.visibleW - 80) / Math.max(1, (g.font = `${tam}px Righteous, sans-serif`, g.measureText(txt).width));
  texto(txt, W / 2, H / 2, tam * Math.min(crece, limite), COLOR.alto);
}
function dibujar() {
  const ahora = performance.now(), t = fase === 'jugando' ? tiempo() : 0;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, lienzo.width, lienzo.height);
  g.setTransform(vista.escala, 0, 0, vista.escala, vista.dx, vista.dy); // a partir de aquí, en medidas del juego
  // Empujón de cámara en los perfectos, que vuelve en 120 ms.
  const golpe = CALMA ? 0 : 0.015 * Math.max(0, 1 - (ahora - empuje) / 120);
  if (golpe) { g.translate(W / 2, H / 2); g.scale(1 + golpe, 1 + golpe); g.translate(-W / 2, -H / 2); }
  fondo(t); // antes de la sacudida, para que no asome el borde por los lados
  g.save(); g.translate(Math.sin(ahora / 12) * 14 * (CALMA ? 0 : Math.max(0, 1 - (ahora - sacudida) / 300)), 0);
  dianas?.forEach((d, i) => dibujarDiana(d, i, t));
  if (fase === 'jugando') {
    for (const n of partida.notas) if (n.estado === 'viva' && n.t - t <= aproximacion && n.t - t >= -0.35) dibujarGolpe(dianas[n.carril], n.carril, n.t - t);
    for (const m of partida.minas) {
      const falta = m.t - t;
      if (m.estado !== 'viva' || falta > aproximacion || falta < -0.15) continue;
      const d = dianas[m.carril];
      g.save(); g.translate(d.x, d.y + falta / aproximacion * (fondoVisible() + 70 - d.y)); g.rotate(CALMA ? 0 : 0.25 * Math.sin(ahora / 160)); ponerPixel(g, piezaMina(), 0, 0, 122); g.restore();
    }
    for (const b of partida.barras) {
      const falta = b.t - t;
      if (b.estado !== 'viva' || falta > aproximacion) continue;
      if (b.tipo === 'objeto') { dibujarObjeto(b, falta); continue; }
      if (b.tipo === 'salto') {
        // Rayo que se acerca por el suelo, en perspectiva.
        const k = (1 - Math.max(0, falta) / aproximacion) ** 2, ancho = vista.visibleW * (0.12 + 0.88 * k), y0 = H * 0.6 + (suelo() - FIGURA.pie - H * 0.6) * k;
        rayo(g, (W - ancho) / 2, y0, ancho, 8 + 22 * k);
        continue;
      }
      const y = lineaBarra - Math.max(0, falta) / aproximacion * (lineaBarra + 40 - vista.arriba);
      rayo(g, vista.izq, y, vista.visibleW, 26);
    }
  } else if (fase === 'colocar') {
    const falta = consejo();
    if (sesion) texto(`Canción ${sesion.indice + 1} de ${sesion.total} · Le toca a ${sesion.jugador}`, W / 2, vista.arriba + 44, 28, COLOR.alto);
    if (!cuerpo?.tobillos) pintarGuia();
    placa(falta || 'Toca las dos dianas de arriba para empezar', falta ? COLOR.lado : COLOR.alto, { parte: sujetando ? (ahora - sujetando) / 700 : 0 });
    // Aviso de rendimiento: por debajo de 8 detecciones por segundo el modo se juega pastoso.
    const fps = fotogramas.length > 8 ? (fotogramas.length - 1) * 1000 / (fotogramas.at(-1) - fotogramas[0]) : 0;
    if (fps > 0 && fps < 8 && activa.id !== 'rapida') texto('Tu equipo va justo. En Ajustes, prueba la calidad Rápida.', W / 2, fondoVisible() - 122, 26, COLOR.alto);
  }
  dibujarManos(ahora); dibujarGesto(ahora); dibujarEfectos(ahora);
  if (fase === 'jugando') {
    marcador(t, ahora);
    if (sigueEn) { const falta = Math.max(0.001, (sigueEn - ahora) / 1000); rotulo(String(Math.ceil(falta)), 200, 1 - (falta % 1)); }
    else if (t < 0) rotulo(String(Math.min(3, Math.ceil(-t))), 200, 1 - (-t % 1));
    else if (t < 0.9) { g.globalAlpha = Math.min(1, (0.9 - t) * 5); rotulo('¡A luchar!', 130, t); g.globalAlpha = 1; }
    else if (t > cancion.dur) rotulo('¡Fin del combate!', 110, t - cancion.dur);
    else avisarObstaculo(t, ahora);
  }
  g.restore();
}

// ---------- Pantalla ----------
// Ajusta el lienzo al tamaño real. Reasignar el ancho o el alto lo borra, así
// que solo se hace si cambian y se repinta antes de que se vea en blanco.
function ajustarLienzo() {
  const { clientWidth: ancho, clientHeight: alto } = $('escena');
  if (!ancho || !alto) return;
  const nueva = calcularVista({ ancho, alto, dpr: devicePixelRatio }), sueloPrevio = suelo();
  if (nueva.w === lienzo.width && nueva.h === lienzo.height && nueva.escala === vista.escala) return;
  vista = nueva; bajarMedidas(suelo() - sueloPrevio); sombra = null;
  // Los botones van en la página y crecen con el marcador.
  $('escena').style.setProperty('--medida', `${Math.min(ancho / W, alto / H)}px`);
  lienzo.width = vista.w; lienzo.height = vista.h; escena = null;
  if (fase === 'colocar' || fase === 'jugando') dibujar();
}
// Si a mitad de partida cambia la forma de la pantalla, el cuerpo se mueve con
// el borde de abajo y lo que se midió al colocarse tiene que moverse igual.
function bajarMedidas(d) {
  if (!d || !dianas) return;
  dianas.forEach((x) => { x.y += d; });
  lineasPie = lineasPie.map((y) => y + d); lineaBarra += d; altoFijo += d;
  alturas.forEach((a) => { a.nariz += d; a.pelvis += d; });
  if (fase === 'jugando') partida.barras.forEach((b) => b.bolas?.forEach((o) => { o.y += d; }));
}
// Si el navegador no deja, se sigue jugando en la ventana.
function pantallaCompleta() {
  const cambio = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
  cambio?.catch((e) => console.warn('[Luchar] Sin pantalla completa:', e));
}

// El menú y los resultados llevan de fondo el escenario de la partida.
function fondoDePagina(id) { document.body.style.setProperty('--fondo', `url("${rutaImagen(`luchar-fondo-${id}`)}")`); }

// ---------- Flujo ----------
// Qué te falta para poder empezar, o null si ya estás bien colocada. Hay que
// caber de cuerpo entero, con sitio para levantar las manos hasta las dianas.
function consejo() {
  if (!cuerpo) return 'Ponte de pie delante de la cámara';
  if (!cuerpo.tobillos || cuerpo.pelvis === null) return 'Aléjate hasta que se te vea de cuerpo entero';
  if (DEMO) return null;
  if (encuadre.lejos) return 'Acércate un poco';
  const b = bordeCamara();
  if (b.arriba > dianas[1].y - 20) return 'Aléjate un poco';
  return b.izq > dianas[0].x - 30 || b.der < dianas[3].x + 30 ? 'Ponte más al centro' : null;
}
function bucle() {
  if (fase !== 'colocar' && fase !== 'jugando') { bucleVivo = false; return; }
  // En una pausa larga la cámara se apaga. Al reanudar se vuelve a encender.
  if (pausa && !sigueEn && !faltaCamara() && !buscandoCamara && performance.now() - pausaDesde > PAUSA_LARGA) {
    dormirCamara();
    if (camaraEnEspera) $('pausaTexto').textContent = 'He apagado la cámara mientras descansas. Pulsa Reanudar para seguir.';
  }
  if (faltaCamara() && !camaraEnEspera) {
    camaraPerdida();
    if (fase !== 'jugando') { bucleVivo = false; return; }
  }
  // Con la imagen congelada no se te ve, aunque la cámara siga conectada.
  if (!DEMO && latidoCamara.parada(performance.now() / 1000, video.currentTime)) olvidarCuerpo();
  // Si el detector no devuelve el fotograma en 1,5 s, se da por caído y se releva al procesador.
  if (ocupado && performance.now() - ocupadoDesde > 1500) {
    console.error('El detector no responde');
    worker?.terminate(); worker = null; ocupado = false; detectorCaido();
  }
  // En pausa la cámara sigue mirando, para poder reanudar con un gesto.
  if (!DEMO) enviarFotograma(); else if (!pausa) simular();
  if (fase === 'jugando') vigilar();
  if (fase === 'colocar') {
    const listas = dianas && !consejo() && [1, 2].every((c) => manos.some((m) => m && Math.hypot(m.x - dianas[c].x, m.y - dianas[c].y) < RADIO * 1.3));
    if (!listas) sujetando = 0;
    else if (!sujetando) sujetando = performance.now();
    else if (performance.now() - sujetando > 700) empezar();
  } else if (!pausa) {
    repasar(tiempo() - desfase);
    // Queda un momento para el cierre, con el público celebrándolo.
    if (tiempo() > cancion.dur + CIERRE) { terminar(); return; }
  }
  const t0 = performance.now(); dibujar(); msDibujo = msDibujo * 0.95 + (performance.now() - t0) * 0.05;
  requestAnimationFrame(bucle);
}
// Pausa sin teclado: brazos en cruz para parar y para seguir, y pausa sola si la
// cámara deja de verte.
function vigilar() {
  const ahora = performance.now() / 1000;
  if (gesto.mirar(ahora, manos, cuerpo)) { if (pausa && !sigueEn) reanudar(); else pausar(); }
  if (pausa) $('pausaReanudar').style.setProperty('--gesto', gesto.progreso(ahora).toFixed(2));
  if (!DEMO && (!pausa || motivoPausa === 'vigia') && tiempo() < cancion.dur) {
    // Al esquivar de perfil se pierde un hombro, y es lo correcto.
    const t = tiempo(), exento = partida.barras.some((b) => b.estado === 'viva' && Math.abs(b.t - t) < 1.2);
    const cambio = vigia.mirar(ahora, cuerpo !== null, exento);
    if (cambio === 'perdida') pausar('vigia'); else if (cambio === 'vuelta') reanudar();
  }
  if (sigueEn && performance.now() >= sigueEn) seguir();
}
function empezar() {
  aplicarAjustes();
  sujetando = 0; golpeadorManos.reiniciar(); reiniciarPies();
  pausa = false; motivoPausa = ''; sigueEn = 0; tPrevio = -Infinity; vigia.reiniciar(); gesto.reiniciar();
  // El nivel y los modificadores se guardan con la partida: son los que se
  // han usado para generarla y para juzgarla.
  partida = { ...coreografiaParaJugar(cancion, nivel(), opciones(), 'guardada'), nivel: nivel(), mods: { ...opciones(), juez: leerAjustes().juez, calidad: activa.id }, puntos: 0, combo: 0, mejorCombo: 0, superadas: { agacharse: 0, salto: 0, objeto: 0 }, minasTocadas: 0, aire: 0, energia: 100, cuenta: { Perfecto: 0, Bien: 0, Vale: 0, Fallo: 0 } };
  fuente = ctx.createBufferSource(); fuente.buffer = cancion.buffer;
  const vol = ctx.createGain(); fuente.connect(vol).connect(ctx.destination);
  inicioAudio = ctx.currentTime + 3;
  vol.gain.setValueAtTime(1, inicioAudio + cancion.dur - 1.5); vol.gain.linearRampToValueAtTime(0, inicioAudio + cancion.dur);
  fuente.start(inicioAudio, 0, cancion.dur);
  energiaVista = 100; nombreJugador = (sesion?.jugador || leerAjustes().nombre || getLastPlayerName() || 'Tú').toUpperCase();
  fase = 'jugando'; $('pausaBtn').hidden = false;
}
const nivel = () => document.querySelector('[name=nivel]:checked').value;
function ver(id) { ['menu', 'escena', 'final'].forEach((x) => { $(x).hidden = x !== id; }); document.body.classList.toggle('playing', id === 'escena'); if (id === 'escena') ajustarLienzo(); else scrollTo(0, 0); }
function parar() { try { fuente?.stop(); } catch { /* aún no había empezado */ } fuente = null; }
function apagarCamara() { video.srcObject?.getTracks().forEach((p) => p.stop()); video.srcObject = null; }

function terminar() {
  fase = 'final'; parar(); olvidarSilueta();
  // Entre canciones de una partida la cámara sigue encendida.
  if (!sesion || sesion.esUltima()) apagarCamara();
  // El bucle no pide otro frame al terminar: se apaga su bandera para que
  // «Otra más» pueda volver a arrancarlo.
  bucleVivo = false;
  if (!DEMO && !VIDEO_PRUEBA) guardarAjuste('retraso', retraso);
  const { cuenta } = partida, media = costes.reduce((a, b) => a + b, 0) / (costes.length || 1);
  const fps = fotogramas.length > 1 ? (fotogramas.length - 1) * 1000 / (fotogramas.at(-1) - fotogramas[0]) : 0;
  const precision = calcularPrecision({
    cuenta, notas: partida.notas.length, barras: partida.barras.length,
    superadas: Object.values(partida.superadas).reduce((a, b) => a + b, 0),
    trampasTocadas: partida.minasTocadas, aire: partida.aire,
  });
  partida.precision = Math.round(precision * 100) / 100;
  partida.letra = letraDe(precision);
  const letra = partida.letra, total = partida.notas.length || 1;
  // Resumen como el de Bailar: letra grande, puntos, precisión y combo
  // máximo arriba, y una fila por juicio con su barra sobre el total.
  const filaJuicio = (clave, nombre, clase) => {
    const n = cuenta[clave], p = (n / total) * 100;
    return `<div class="judgment-row ${clase}"><span class="jname">${nombre}</span><span class="jbar"><i style="width:${p.toFixed(1)}%"></i></span><span class="jcount">${n}</span></div>`;
  };
  const guardable = !DEMO && !VIDEO_PRUEBA;
  const nombre = escapeHtml(leerAjustes().nombre || getLastPlayerName());
  $('titular').textContent = 'Fin de la canción';
  $('cancionFinal').textContent = `${cancion.nombre} · ${NOMBRE_NIVEL[partida.nivel]}${partida.mods.espejo ? ' · en espejo' : ''}`;
  const previa = guardable ? marcas.get(`${cancion.id}:${partida.nivel}`) : null, puntosPrevios = previa && `${(previa.playerName || 'Anónimo')}, con ${previa.score.toLocaleString('es-ES')} puntos`;
  $('marcaFinal').textContent = !previa ? '' : partida.puntos > previa.score ? `👑 ¡Has superado la mejor marca! Era de ${puntosPrevios}.` : `Mejor marca: ${puntosPrevios}.`;
  $('resumen').hidden = $('siguiente').hidden = true; $('acciones').hidden = Boolean(sesion); $('otra').hidden = false;
  $('resultados').innerHTML = `
    <div class="results-header">
      <div class="results-grade g-${letra.toLowerCase()}" role="img" aria-label="Nota ${letra}">${letra}</div>
      <div class="results-summary">
        <div class="cell"><div class="lbl">Puntos</div><div class="val" style="color:#ffbe0b">${partida.puntos.toLocaleString('es-ES')}</div></div>
        <div class="cell"><div class="lbl">Precisión</div><div class="val">${partida.precision.toFixed(2)}%</div></div>
        <div class="cell"><div class="lbl">Combo máximo</div><div class="val" style="color:#00ff64">${partida.mejorCombo}</div></div>
      </div>
    </div>
    <div class="results-judgments">
      ${filaJuicio('Perfecto', 'Perfecto', 'j-perfect')}${filaJuicio('Bien', 'Bien', 'j-great')}${filaJuicio('Vale', 'Vale', 'j-good')}${filaJuicio('Fallo', 'Falladas', 'j-miss')}
    </div>
    ${guardable && sesion ? '<p class="score-saved-notice" id="avisoGuardado" role="status">Guardando la puntuación…</p>' : guardable ? `<div id="resultsScoreSave" class="score-save-form">
      <label for="playerNameInput">Tu nombre</label>
      <input id="playerNameInput" type="text" maxlength="12" value="${nombre}" placeholder="Tu nombre" autocomplete="off">
      <button type="button" id="saveRunBtn" class="action-btn primary">Guardar puntuación</button>
    </div>` : '<p class="nota">En modo de pruebas la puntuación no se guarda.</p>'}`;
  const filas = [
    ...[['Agachadas', 'agacharse'], ['Saltos', 'salto'], ['Objetos esquivados', 'objeto']].map(([a, tipo]) => [a, `${partida.superadas[tipo]} de ${partida.barras.filter((b) => b.tipo === tipo).length}`]),
    ['Trampas tocadas', `${partida.minasTocadas} de ${partida.minas.length}`], ['Golpes al aire', partida.aire], ['Mejor racha', partida.mejorCombo]];
  const tecnicas = [['Retraso compensado', `${Math.round(retraso * 1000)} ms`]];
  if (!DEMO) tecnicas.push(['Detección', `${fps.toFixed(0)} por segundo, ${media.toFixed(0)} ms, ${delegado}, calidad ${NOMBRE_CALIDAD[activa.id].toLowerCase()}`]);
  const lista = (l) => l.flatMap(([a, b]) => { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = a; dd.textContent = b; return [dt, dd]; });
  $('datos').replaceChildren(...lista(filas)); $('tecnicos').replaceChildren(...lista(tecnicas));
  ver('final');
  if (sesion) { seguirPartida(guardable); return; }
  $('otra').focus();
  // En los modos de prueba (sin cámara o con vídeo) la partida no se guarda: no
  // es una marca real y no debe entrar en Puntuaciones ni en la copia de
  // seguridad. En una partida normal el guardado es explícito, con el nombre
  // que se escribe aquí, igual que en Bailar.
  if (guardable) {
    const boton = $('saveRunBtn'), entrada = $('playerNameInput');
    boton.addEventListener('click', () => { guardarPuntuacion().catch((e) => console.error('guardarPuntuacion:', e)); });
    entrada.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); boton.click(); } });
    if (!getLastPlayerName()) entrada.focus();
  }
}
// Guarda la partida terminada en la base de datos propia de Luchar, para que
// aparezca en Puntuaciones y viaje en la copia de seguridad de Luchar. El
// nombre se escribe en la pantalla final y el guardado es explícito.
async function guardarPartida(nombre) {
  const playerName = sanitizePlayerName(nombre);
  setLastPlayerName(playerName);
  guardarAjuste('nombre', playerName);
  const id = await LucharDB.guardarPartida({
    chartKey: LucharDB.chartKeyDeNivel(partida.nivel),
    playerName,
    score: partida.puntos, grade: partida.letra, accuracy: partida.precision,
    maxCombo: partida.mejorCombo,
    judgments: { ...partida.cuenta },
    mods: { ...partida.mods },
    playedAt: Date.now(),
  }, cancion.id);
  cargarMarcas();
  return id;
}

// ---------- Partida con varias canciones ----------
// Cada canción se guarda sola con el nombre de quien la ha jugado, porque en
// casa se alternan los turnos dentro de la misma partida.
function seguirPartida(guardable) {
  const quien = sesion.jugador, nota = $('avisoGuardado');
  sesion.registrar({ titulo: cancion.nombre, puntos: partida.puntos, precision: partida.precision, letra: partida.letra });
  if (guardable) guardarPartida(quien).then(
    () => { nota.textContent = `💾 Guardada a nombre de ${quien}.`; },
    (e) => { console.error('guardarPartida:', e); nota.textContent = 'No se ha podido guardar esta puntuación. La partida sigue.'; });
  if (sesion.esUltima()) { acabarPartida(); return; }
  const siguiente = listaCanciones.find((c) => c.id === sesion.proxima());
  $('siguienteTitulo').textContent = siguiente?.title || 'Sin título';
  $('siguienteDatos').textContent = `Canción ${sesion.indice + 2} de ${sesion.total} · Nivel ${NOMBRE_NIVEL[sesion.nivel].toLowerCase()}`;
  $('siguiente').hidden = false; $('continuar').disabled = $('jugadorChip').disabled = false;
  cerrarCambioJugador();
  $('continuar').focus({ preventScroll: true });
}
function pararCuenta() { clearInterval(cuentaAtras); cuentaAtras = null; }
function contar() {
  let s = 5;
  pararCuenta(); $('cuentaSiguiente').textContent = s;
  cuentaAtras = setInterval(() => { if (document.hidden) return; $('cuentaSiguiente').textContent = --s; if (s <= 0) continuar(); }, 1000);
}
function continuar() {
  if (!sesion || $('continuar').disabled) return;
  // Si se estaba escribiendo otro nombre, vale lo escrito.
  if (!$('jugadorEdicion').hidden) cerrarCambioJugador($('jugadorNombre').value);
  pararCuenta(); $('continuar').disabled = $('jugadorChip').disabled = true;
  sesion.avanzar(); jugar();
}
// La cuenta se para mientras se escribe y vuelve a empezar al terminar.
function abrirCambioJugador() {
  pararCuenta();
  $('jugadorChip').hidden = true; $('jugadorEdicion').hidden = false;
  $('jugadorNombre').value = sesion.jugador; $('jugadorNombre').focus(); $('jugadorNombre').select();
}
function cerrarCambioJugador(nombre) {
  if (nombre !== undefined) sesion.cambiarJugador(sanitizePlayerName(nombre));
  $('jugadorActual').textContent = sesion.jugador;
  $('jugadorEdicion').hidden = true; $('jugadorChip').hidden = false;
  contar();
}
function saltarCancion() {
  const intento = arranque, quedan = sesion.avanzar();
  const nota = quedan ? 'No se puede abrir esta canción, pasamos a la siguiente.' : 'No se puede abrir la última canción de la partida.';
  avisar(nota); $('siguienteDatos').textContent = nota; $('cuentaSiguiente').textContent = '⚠️';
  setTimeout(() => { if (intento !== arranque || !sesion) return; if (quedan) jugar(); else acabarPartida(); }, 2500);
}
function cerrarSesion() { sesion = null; pararCuenta(); $('siguiente').hidden = true; }
function acabarPartida() {
  const { resultados, puntos, precision, porJugador } = sesion.resumen();
  marcadas.clear(); pintarCanciones();
  if (!resultados.length) { alMenu(); avisar('No se ha podido abrir ninguna canción de la partida.'); return; }
  cerrarSesion(); apagarCamara(); soltarBotones(); avisar('');
  const n = (v) => v.toLocaleString('es-ES'), cuantas = (v) => `${v} ${v === 1 ? 'canción' : 'canciones'}`, varios = porJugador.length > 1;
  $('resumen').innerHTML = `
    <h2>🏁 Partida completa, ${cuantas(resultados.length)}</h2>
    ${varios ? `<div class="players-breakdown">${porJugador.map((j) => `<strong>${escapeHtml(j.jugador)}</strong> ${n(j.puntos)} puntos en ${cuantas(j.canciones)}`).join(' · ')}</div>` : ''}
    ${resultados.map((r) => `<div class="row"><span>${escapeHtml(r.titulo)}<span class="player-tag">${escapeHtml(r.jugador)}</span></span><span><span class="grade-pill grade-${escapeHtml(r.letra)}">${escapeHtml(r.letra)}</span> ${n(r.puntos)}</span></div>`).join('')}
    <div class="row"><strong>Total</strong><strong>${n(puntos)} puntos, precisión media ${precision.toFixed(1).replace('.', ',')} %</strong></div>`;
  // «Otra más» repetiría la canción del menú, que no es la que se acaba de jugar.
  $('resumen').hidden = false; $('acciones').hidden = false; $('otra').hidden = true; $('volver').focus({ preventScroll: true });
}
// Pide el nombre una vez al empezar. Devuelve null si se cancela.
let cerrarNombre = null;
function pedirNombre() {
  const cuadro = $('nombreModal'), entrada = $('nombrePartida');
  entrada.value = leerAjustes().nombre || getLastPlayerName();
  cuadro.hidden = false; entrada.focus(); entrada.select();
  return new Promise((ok) => { cerrarNombre = (valor) => { cuadro.hidden = true; cerrarNombre = null; ok(valor); }; });
}
async function crearPartida() {
  if (!marcadas.size || preparando) return;
  const nombre = await pedirNombre();
  if (nombre === null) { $('crearPartida').focus(); return; }
  sesion = crearSesion({ ids: [...marcadas], nivel: nivel(), jugador: sanitizePlayerName(nombre) });
  jugar();
}

// Sustituye el formulario por el panel de ranking. Si el guardado falla, el
// formulario se queda para poder reintentarlo.
async function guardarPuntuacion() {
  const formulario = $('resultsScoreSave');
  if (!formulario || formulario.dataset.guardando === 'si') return;
  formulario.dataset.guardando = 'si';
  const nombre = sanitizePlayerName($('playerNameInput').value);
  const chartKey = LucharDB.chartKeyDeNivel(partida.nivel);
  let nuevoId;
  try {
    nuevoId = await guardarPartida(nombre);
  } catch (e) {
    console.error('guardarPartida:', e);
    delete formulario.dataset.guardando;
    avisar('No se ha podido guardar la puntuación. Vuelve a intentarlo.');
    return;
  }
  const panel = document.createElement('div');
  panel.id = 'resultsRankingPanel';
  panel.className = 'ranking-panel';
  formulario.replaceWith(panel);
  await pintarRanking(panel, cancion.id, chartKey, nuevoId, nombre);
}

// Panel de ranking de la canción y el nivel jugados: el top por jugador y la
// progresión de quien acaba de guardar, con las mismas piezas que el de Bailar.
async function pintarRanking(panel, songId, chartKey, justSavedId, playerName) {
  const mio = playerName.toLowerCase();
  const todas = (await LucharDB.partidasDeCancion(songId)).filter((r) => r.chartKey === chartKey);
  const mejores = bestRunPerPlayer(todas);
  const mias = todas.filter((r) => r.playerLower === mio).sort((a, b) => (b.playedAt || 0) - (a.playedAt || 0));
  const miFila = mejores.find((r) => r.playerLower === mio);
  const posicion = miFila ? mejores.indexOf(miFila) + 1 : null;
  const nivel = NOMBRE_NIVEL[chartKey.replace(/^luchar-/, '')] || '';
  const delta = mias.length >= 2 ? mias[0].score - mias[1].score : null;
  const signo = (v) => (v >= 0 ? '+' : '−') + Math.abs(v).toLocaleString('es-ES');
  const claseDelta = (v) => (v > 0 ? 'delta-up' : v < 0 ? 'delta-down' : 'delta-zero');
  const top = mejores.slice(0, 5).map((r, i) => `
      <li class="ranking-row${r.playerLower === mio ? ' is-me' : ''}${r.id === justSavedId ? ' is-just-saved' : ''}">
        <span class="rank-num">#${i + 1}</span>
        <span class="rank-name">${escapeHtml(r.playerName || 'Anónimo')}</span>
        <span class="rank-grade g-${escapeHtml((r.grade || '').toLowerCase())}">${escapeHtml(r.grade || '—')}</span>
        <span class="rank-score">${escapeHtml((r.score || 0).toLocaleString('es-ES'))}</span>
      </li>`).join('');
  const progresion = mias.slice(0, 8).map((r, i, l) => {
    const d = l[i + 1] ? r.score - l[i + 1].score : null;
    const fecha = r.playedAt ? new Date(r.playedAt).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
    return `
      <li class="ranking-row${r.id === justSavedId ? ' is-just-saved' : ''}">
        <span class="rank-date">${escapeHtml(fecha)}</span>
        <span class="rank-grade g-${escapeHtml((r.grade || '').toLowerCase())}">${escapeHtml(r.grade || '—')}</span>
        <span class="rank-score">${escapeHtml((r.score || 0).toLocaleString('es-ES'))}</span>
        ${d === null ? '<span class="ranking-delta"></span>' : `<span class="ranking-delta ${claseDelta(d)}">${signo(d)}</span>`}
      </li>`;
  }).join('');
  panel.innerHTML = `
    ${posicion === 1 && miFila.id === justSavedId ? `<div class="position-pill is-top">¡Nuevo #1 en ${escapeHtml(nivel)}!</div>`
      : posicion ? `<div class="position-pill">Tu posición: #${posicion} de ${mejores.length} jugador${mejores.length === 1 ? '' : 'es'}</div>` : ''}
    ${delta === null ? '' : `<div class="ranking-delta-wrap"><span class="ranking-delta ${claseDelta(delta)}">${signo(delta)} vs partida anterior</span></div>`}
    <div class="ranking-tabs">
      <input type="radio" name="lucharRankingTab" id="lucharRkTabTop" checked>
      <label for="lucharRkTabTop" class="ranking-tab">Top de la canción</label>
      <input type="radio" name="lucharRankingTab" id="lucharRkTabMine"${mias.length < 2 ? ' disabled' : ''}>
      <label for="lucharRkTabMine" class="ranking-tab${mias.length < 2 ? ' disabled' : ''}">Mi progresión</label>
      <div class="ranking-pane ranking-pane-top"><ol class="ranking-list">${top || '<li class="ranking-empty">Sin puntuaciones todavía</li>'}</ol></div>
      <div class="ranking-pane ranking-pane-mine"><ol class="ranking-list">${progresion || '<li class="ranking-empty">Solo has jugado esta partida</li>'}</ol></div>
    </div>`;
}

function alMenu() { arranque++; cerrarSesion(); fase = 'menu'; pausa = false; sigueEn = 0; soltarBotones(); parar(); apagarCamara(); olvidarSilueta(); $('pausaOverlay').classList.remove('show'); if (ctx?.state === 'suspended') ctx.resume(); avisar(''); ver('menu'); $('jugar').focus(); }

// ---------- Canciones de la librería de Luchar ----------
let visibles = [];
const cacheRadar = new Map();
let enPanel = null;
const nivelesDe = (c) => {
  const lista = nivelesConCoreografia(c.coreos);
  return lista.length ? lista.map((n) => NOMBRE_NIVEL[n]).join(', ') : 'sin coreografía guardada';
};

// Las partidas se leen una sola vez para toda la lista.
async function cargarMarcas() {
  try { marcas = mejoresMarcas(await LucharDB.partidas()); }
  catch (e) { console.warn('[Luchar] No se pueden leer las mejores marcas:', e); return; }
  pintarCanciones();
}
async function cargarCanciones() {
  listaCanciones = await LucharDB.canciones();
  for (const id of marcadas) if (!listaCanciones.some((c) => c.id === id)) marcadas.delete(id);
  cacheRadar.clear(); sinRenovar.clear();
  $('sinCanciones').hidden = listaCanciones.length > 0;
  const guardada = leerAjustes().cancionId;
  cancionId = listaCanciones.some((c) => c.id === guardada) ? guardada : null;
  pintarCanciones();
  $('jugar').disabled = cancionId === null;
  pintarPanel(cancionId); pintarFranja();
  await cargarMarcas();
}

const filtroActual = () => ({ titulo: $('filtroTitulo').value, artista: $('filtroArtista').value, nivel: $('filtroNivel').value });

function pintarCanciones() {
  visibles = cancionesVisibles(listaCanciones, filtroActual(), $('orden').value);
  $('sinResultados').hidden = !listaCanciones.length || visibles.length > 0;
  $('alAzar').disabled = !visibles.length;
  $('canciones').replaceChildren(...visibles.map(filaCancion));
  pintarBarra();
}
function pintarBarra() {
  const n = marcadas.size;
  $('barraPartida').classList.toggle('has-selection', n > 0);
  $('cuantasMarcadas').textContent = n ? `${n} ${n === 1 ? 'canción marcada' : 'canciones marcadas'}` : 'Marca varias canciones para jugarlas seguidas';
  $('quitarTodas').hidden = !n; $('crearPartida').disabled = !n || preparando;
  const puestas = visibles.filter((c) => marcadas.has(c.id)).length, todas = $('marcarVisibles');
  todas.disabled = !visibles.length; todas.checked = puestas > 0 && puestas === visibles.length; todas.indeterminate = puestas > 0 && !todas.checked;
}

function filaCancion(c) {
  const li = document.createElement('li');
  li.dataset.id = c.id;
  const marca = document.createElement('input');
  marca.type = 'checkbox'; marca.checked = marcadas.has(c.id);
  marca.setAttribute('aria-label', `Añadir ${c.title || 'esta canción'} a la partida`);
  marca.addEventListener('change', () => { if (marca.checked) marcadas.add(c.id); else marcadas.delete(c.id); pintarBarra(); });
  const boton = document.createElement('button');
  boton.type = 'button'; boton.className = 'fila';
  boton.setAttribute('aria-pressed', String(c.id === cancionId));
  const titulo = document.createElement('span');
  titulo.className = 'titulo';
  titulo.textContent = c.title || 'Sin título';
  // Cadena ya escapada por core.js: solo marca el salto de volumen.
  const insignia = document.createElement('span');
  insignia.innerHTML = audioFlagBadge(c.audioFlags);
  titulo.append(insignia);
  const celda = (texto) => { const s = document.createElement('span'); s.textContent = texto; return s; };
  const tempo = Number.isFinite(+c.bpm) ? Math.round(+c.bpm) : null, dura = c.duration ? formatTime(c.duration) : null;
  const meta = document.createElement('span');
  meta.className = 'meta';
  meta.textContent = `${displayArtist(c.artist)} · ${nivelesDe(c)}`;
  const mejor = marcas.get(`${c.id}:${nivel()}`), lider = document.createElement('span');
  lider.className = 'lider';
  let marcaTexto = 'sin partidas en este nivel';
  if (mejor) {
    const nombre = document.createElement('b'), letra = document.createElement('span');
    nombre.textContent = mejor.playerName || 'Anónimo';
    letra.className = `grade-pill grade-${mejor.grade}`; letra.textContent = mejor.grade || '—';
    lider.append('👑', nombre, letra);
    marcaTexto = `lidera ${nombre.textContent} con ${mejor.score.toLocaleString('es-ES')} puntos`;
    lider.title = `Mejor marca en ${NOMBRE_NIVEL[nivel()]}: ${mejor.score.toLocaleString('es-ES')} puntos`;
  } else { lider.classList.add('vacio'); lider.textContent = 'Sin jugar'; }
  const cancion = document.createElement('span');
  cancion.append(titulo, meta);
  boton.append(cancion, celda(tempo ?? '—'), celda(dura ?? '—'), lider);
  boton.setAttribute('aria-label', `${c.title || 'Sin título'}, ${meta.textContent}, ${tempo === null ? 'sin tempo' : `${tempo} pulsos por minuto`}, ${dura ?? 'sin duración'}, ${marcaTexto}`);
  li.append(marca, boton);
  boton.addEventListener('click', () => elegirCancion(c.id));
  // Al pasar por encima suena un trozo y se ve su radar, como en Bailar.
  li.addEventListener('mouseenter', () => { programarPrevia(c.id); pintarPanel(c.id); });
  li.addEventListener('mouseleave', cancelarPrevia);
  boton.addEventListener('focus', () => pintarPanel(c.id));
  return li;
}

function elegirCancion(id) {
  cancionId = id;
  guardarAjuste('cancionId', id);
  $('jugar').disabled = false;
  for (const li of $('canciones').children) li.querySelector('.fila').setAttribute('aria-pressed', String(Number(li.dataset.id) === id));
  pintarPanel(id); pintarFranja();
}

// Lo que se va a jugar, siempre a la vista al lado del botón.
function pintarFranja() {
  const c = listaCanciones.find((x) => x.id === cancionId);
  $('franjaCancion').textContent = c ? c.title || 'Sin título' : 'Elige una canción';
  $('franjaNivel').textContent = c ? `Nivel ${NOMBRE_NIVEL[nivel()].toLowerCase()}` : '';
  // «Unos» porque al quitar movimientos la coreografía se rehace al empezar.
  document.querySelectorAll('[data-golpes]').forEach((s) => { const golpes = !porRenovar(c) && c?.coreos?.[s.dataset.golpes]?.notas?.length; s.textContent = golpes ? `Unos ${golpes} golpes en esta canción` : ''; });
}

// Panel lateral: radar de la coreografía del nivel elegido y datos de la canción.
function pintarPanel(id) {
  enPanel = id;
  const c = listaCanciones.find((x) => x.id === id) || null;
  const wrap = $('radarWrap');
  $('editarTempo').disabled = !c;
  if (!c) {
    wrap.classList.add('radar-empty');
    wrap.innerHTML = '<div class="radar-placeholder">Elige una canción para ver su gráfico.</div>';
    $('radarFootSong').textContent = '—'; $('radarFootDiff').textContent = '—';
    $('detalleCancion').replaceChildren();
    return;
  }
  const n = nivel(), clave = `${c.id}:${n}`;
  $('radarFootSong').textContent = c.title || 'Sin título';
  $('radarFootDiff').textContent = NOMBRE_NIVEL[n];
  const antigua = porRenovar(c), enLista = antigua && ligeraDePonerAlDia(c);
  if (enLista) renovar(c.id);
  else if (!antigua && !cacheRadar.has(clave)) {
    const coreo = desempaquetarCoreografia(c.coreos && c.coreos[n]);
    cacheRadar.set(clave, coreo ? calcularRadar(coreo, c.duration, c.bpm) : null);
  }
  const radar = cacheRadar.get(clave);
  if (antigua) {
    wrap.classList.add('radar-empty');
    wrap.innerHTML = `<div class="radar-placeholder">${enLista ? 'Poniendo al día la coreografía…' : 'La coreografía se pondrá al día al jugar esta canción.'}</div>`;
  } else if (!radar) {
    wrap.classList.add('radar-empty');
    wrap.innerHTML = `<div class="radar-placeholder">Esta canción no tiene coreografía guardada en ${NOMBRE_NIVEL[n]}.</div>`;
  } else {
    wrap.classList.remove('radar-empty');
    wrap.innerHTML = window.Radar.renderRadarSVG({ values: valoresDe(radar), labels: ETIQUETAS_RADAR, size: 220, accentColor: '#ff7dbb' });
  }
  const filas = [
    ['Artista', displayArtist(c.artist)],
    ['Tempo', Number.isFinite(+c.bpm) ? `${Math.round(+c.bpm)} pulsos por minuto` : 'sin tempo'],
    ['Desfase', Number.isFinite(+c.offsetSec) ? `${Math.round(+c.offsetSec * 1000)} ms` : 'sin desfase'],
    ['Duración', c.duration ? formatTime(c.duration) : 'sin duración'],
    ['Niveles', nivelesDe(c)],
  ];
  const lista = (l) => l.flatMap(([a, b]) => { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = a; dd.textContent = b; return [dt, dd]; });
  $('detalleCancion').replaceChildren(...lista(filas));
}

// ---------- Vista previa del audio ----------
// Suena un trozo de unos 12 segundos al pasar por encima de una canción, con
// un retardo de 250 ms para no montar ruido al recorrer la lista.
const cachePrevia = new Map();
let fuentePrevia = null, gananciaPrevia = null, temporizadorPrevia = null, peticionPrevia = 0;

async function sonarPrevia(id) {
  pararPrevia();
  const peticion = ++peticionPrevia;
  const song = listaCanciones.find((c) => c.id === id);
  if (!song || !song.audioBlob) return;
  const c = ensureAudioCtx();
  if (c.state === 'suspended') await c.resume();
  if (peticion !== peticionPrevia) return;
  let buffer = cachePrevia.get(id);
  if (!buffer) {
    try { buffer = await c.decodeAudioData((await song.audioBlob.arrayBuffer()).slice(0)); }
    catch (e) { return; }
    if (peticion !== peticionPrevia) return;
    // Una canción descomprimida ocupa decenas de megas: solo se guardan las dos últimas.
    cachePrevia.set(id, buffer);
    if (cachePrevia.size > 2) cachePrevia.delete(cachePrevia.keys().next().value);
  }
  const parte = song.duration > 0 ? song.duration : buffer.duration;
  const inicio = Math.min(Math.max(0, buffer.duration - 1), Math.min(30, parte * 0.3));
  const largo = Math.min(12, buffer.duration - inicio);
  if (!(largo > 0.6)) return;
  const fuente = c.createBufferSource(), ganancia = c.createGain(), t0 = c.currentTime;
  fuente.buffer = buffer;
  fuente.connect(ganancia).connect(c.destination);
  ganancia.gain.setValueAtTime(0, t0);
  ganancia.gain.linearRampToValueAtTime(0.55, t0 + 0.5);
  ganancia.gain.setValueAtTime(0.55, t0 + largo - 0.5);
  ganancia.gain.linearRampToValueAtTime(0, t0 + largo);
  fuente.start(t0, inicio);
  fuente.stop(t0 + largo + 0.05);
  fuentePrevia = fuente; gananciaPrevia = ganancia;
  fuente.onended = () => { if (fuentePrevia === fuente) { fuentePrevia = null; gananciaPrevia = null; } };
}

function pararPrevia() {
  peticionPrevia++;
  if (temporizadorPrevia) { clearTimeout(temporizadorPrevia); temporizadorPrevia = null; }
  if (!fuentePrevia || !gananciaPrevia) return;
  try {
    const t = ensureAudioCtx().currentTime;
    gananciaPrevia.gain.cancelScheduledValues(t);
    gananciaPrevia.gain.setValueAtTime(gananciaPrevia.gain.value, t);
    gananciaPrevia.gain.linearRampToValueAtTime(0, t + 0.15);
    fuentePrevia.stop(t + 0.16);
  } catch (e) { /* ya había terminado */ }
  fuentePrevia = null; gananciaPrevia = null;
}

const programarPrevia = (id) => { if (temporizadorPrevia) clearTimeout(temporizadorPrevia); temporizadorPrevia = setTimeout(() => sonarPrevia(id), 250); };
const cancelarPrevia = () => pararPrevia();

// ---------- Ajustes del modo ----------
const textoDesfase = (v) => `${v > 0 ? '+' : ''}${v} ms`;
const textoAnticipacion = (v) => `${v.toFixed(1).replace('.', ',')} s`;
const TEXTO_DETECTOR = { GPU: 'Usa la tarjeta gráfica.', CPU: 'Usa el procesador.' };
function pintarDetector(d) { $('detectorUso').textContent = TEXTO_DETECTOR[d] || 'Se medirá en la próxima partida, mientras te colocas.'; $('medirDetector').disabled = !d; }
function pintarAjustes(a) {
  $('desfase').value = a.desfase; $('desfaseVal').textContent = textoDesfase(a.desfase);
  $('juez').value = a.juez; $('juezVal').textContent = a.juez.toUpperCase();
  $('calidad').value = a.calidad; pintarDetector(a.delegado);
  $('sonidoGolpes').value = a.sonidoGolpes; $('sonidoGolpesVal').textContent = `${a.sonidoGolpes} %`;
  $('anticipacion').value = a.anticipacion; $('anticipacionVal').textContent = textoAnticipacion(a.anticipacion);
}
function abrirAjustes() {
  pintarAjustes(leerAjustes());
  $('ajustesAviso').textContent = '';
  $('ajustesModal').classList.add('show');
  $('desfase').focus();
}
function cerrarAjustes() { $('ajustesModal').classList.remove('show'); $('ajustesBtn').focus(); }

// ---------- Tempo y desfase de una canción ----------
function abrirTempo() {
  const c = listaCanciones.find((x) => x.id === cancionId);
  if (!c) return;
  $('tempoBpm').value = Number.isFinite(+c.bpm) ? (+c.bpm).toFixed(1) : '';
  $('tempoDesfase').value = Number.isFinite(+c.offsetSec) ? (+c.offsetSec).toFixed(3) : '0';
  $('tempoAviso').textContent = '';
  $('tempoModal').classList.add('show');
  $('tempoBpm').focus();
}
function cerrarTempo() { $('tempoModal').classList.remove('show'); $('editarTempo').focus(); }

const crearCoreos = (c) => Object.fromEntries(NIVELES.map((n) => [n, empaquetarCoreografia(crearCoreografia(c, n, TODOS_LOS_MOVIMIENTOS, 'guardada'))]));
const hayGolpes = (coreos) => NIVELES.some((n) => coreos[n].notas.length > 0);
// Una canción con el reparto de movimientos anterior se pone al día al verla en el panel
// o al jugarla, para que el radar y los golpes digan lo que se juega. Si no se puede,
// se queda como está y se juega igual. `sinRenovar` evita intentarlo una y otra vez.
const sinRenovar = new Set();
const porRenovar = (c) => !!c && !sinRenovar.has(c.id) && coreosAntiguas(c.coreos);
async function ponerAlDia(song, lista) {
  const coreos = crearCoreos(lista);
  let hecho = false;
  try {
    // Si en otra pestaña se ha borrado o se le ha cambiado el tempo, no se toca.
    hecho = hayGolpes(coreos) && await LucharDB.actualizarCancion(song.id, (c) => (c.bpm === song.bpm && c.offsetSec === song.offsetSec ? { ...c, coreos } : null));
  } catch (e) { console.warn('[Luchar] No he podido guardar la coreografía nueva:', e); }
  if (!hecho) { sinRenovar.add(song.id); return; }
  const enLista = listaCanciones.find((x) => x.id === song.id);
  if (enLista) enLista.coreos = coreos;
  NIVELES.forEach((n) => cacheRadar.delete(`${song.id}:${n}`));
}

// Desde el panel van de una en una y solo interesa la última que se ha mirado.
let renovando = false;
async function renovar(id) {
  if (renovando || preparando || fase !== 'menu') return;
  renovando = true;
  try {
    const song = await LucharDB.cancion(id);
    if (!song?.audioBlob) throw new Error('Sin audio');
    const buffer = await ensureAudioCtx().decodeAudioData(await song.audioBlob.arrayBuffer());
    await ponerAlDia(song, cancionDeBiblioteca(song, buffer));
  } catch (e) { console.warn('[Luchar] No he podido poner al día la canción:', e); sinRenovar.add(id); }
  renovando = false;
  if (enPanel !== null) pintarPanel(enPanel);
  pintarFranja();
}

// Al guardar se regeneran las tres coreografías desde el audio guardado, para
// que la lista siga correspondiendo al tempo y al desfase de la canción.
async function guardarTempo() {
  const c = listaCanciones.find((x) => x.id === cancionId);
  if (!c) return;
  const bpm = Number($('tempoBpm').value), inicio = Number($('tempoDesfase').value);
  if (!Number.isFinite(bpm) || bpm < 40 || bpm > 300) { $('tempoAviso').textContent = 'El tempo tiene que estar entre 40 y 300 pulsos por minuto.'; return; }
  if (!Number.isFinite(inicio) || inicio < -30 || inicio > 30) { $('tempoAviso').textContent = 'El desfase tiene que estar entre -30 y 30 segundos.'; return; }
  const boton = $('tempoGuardar');
  boton.disabled = true;
  $('tempoAviso').textContent = 'Volviendo a crear las coreografías…';
  try {
    const song = await LucharDB.cancion(c.id);
    if (!song || !song.audioBlob) throw new Aviso('No encuentro el audio de esta canción en tu librería de Luchar.');
    const buffer = await ensureAudioCtx().decodeAudioData((await song.audioBlob.arrayBuffer()).slice(0));
    const nueva = crearCancion({ id: song.id, nombre: song.title, buffer, bpm, inicio, dur: song.duration || undefined, densidad: song.densidad });
    const coreos = crearCoreos(nueva);
    if (!hayGolpes(coreos)) throw new Aviso('Con este tempo no sale ningún golpe. Prueba con otro.');
    if (!await LucharDB.actualizarCancion(song.id, (g) => ({ ...g, bpm, offsetSec: inicio, coreos }))) throw new Aviso('Esta canción ya no está en tu librería de Luchar.');
    cancion = null;
    await cargarCanciones();
    cerrarTempo();
    avisar('Tempo y desfase guardados. Las coreografías se han vuelto a crear.');
  } catch (e) {
    console.error(e);
    $('tempoAviso').textContent = textoDeError(e);
  } finally {
    boton.disabled = false;
  }
}

// Cada partida lleva un número. Si cambia mientras se prepara, es que se ha salido y no hay que abrirla.
const conLimite = (promesa, ms, mensaje) => Promise.race([
  promesa,
  new Promise((_, mal) => setTimeout(() => mal(new Aviso(mensaje)), ms))
]);
// La primera vez se bajan unos 20 MB. La barra solo sale si hay algo que bajar.
let bajada = null, bajado = 0;
async function bajarDetector(sigue) {
  if (!bajada) {
    bajado = 0;
    bajada = descargarDetector({ base: new URL('stepmania-web/js/luchar-lib/', location.href).href, alAvanzar: (v) => { bajado = v; $('descarga').value = v; } }).finally(() => { bajada = null; });
  }
  const mostrarBarra = setTimeout(() => { if (sigue()) { $('descarga').value = bajado; $('descarga').hidden = false; avisar('Descargando el detector, solo la primera vez'); } }, 400);
  try { await bajada; }
  catch (e) { console.error(e); throw new Aviso('No se ha podido descargar el detector. Comprueba la conexión y vuelve a intentarlo.'); }
  finally { clearTimeout(mostrarBarra); if (sigue()) $('descarga').hidden = true; }
}
function soltarBotones() { preparando = false; $('descarga').hidden = true; rehabilitar(); if (fase === 'menu' && enPanel !== null) { pintarPanel(enPanel); pintarFranja(); } }
async function jugar() {
  const id = enJuego();
  if (id === null) { avisar('Elige una canción de tu biblioteca.'); return; }
  pararPrevia();
  const botones = [$('jugar'), $('otra'), $('crearPartida')], intento = ++arranque, sigue = () => intento === arranque;
  botones.forEach((b) => { b.disabled = true; });
  preparando = true;
  // Cada canción sale con otro escenario, salvo que haya uno fijo en Ajustes.
  const { escenario: elegido, barajaEscenarios } = leerAjustes(), toca = siguienteEscenario({ ...barajaEscenarios, elegido: ESCENARIO_PRUEBA || elegido });
  const decorado = cargarEscenario(toca.id);
  const { figura: quien } = leerAjustes(), luchador = Luchador.cargarLuchador(quien, rutaImagen(`luchar-${quien}`));
  try {
    ctx = ensureAudioCtx(); if (ctx.state === 'suspended') await ctx.resume();
    avisar('Preparando la canción…');
    try {
      const song = await LucharDB.cancion(id);
      if (!song || !song.audioBlob) throw new Aviso('No encuentro el audio de esta canción en tu librería de Luchar.');
      const buffer = await ensureAudioCtx().decodeAudioData((await song.audioBlob.arrayBuffer()).slice(0));
      if (!sigue()) return;
      if (cancion?.id !== song.id || cancion.coreos !== song.coreos) cancion = cancionDeBiblioteca(song, buffer);
      if (coreosAntiguas(song.coreos)) { await ponerAlDia(song, cancion); if (!sigue()) return; }
    } catch (e) {
      // En una partida, una canción que no se puede abrir no corta las demás.
      if (!sesion || !sigue()) throw e;
      console.error(e); saltarCancion(); return;
    }
    await luchador; if (!sigue()) return;
    figura = quien; talla = null;
    avisar('Encendiendo la cámara…');
    if (!sigue()) return;
    await conLimite(prepararCamara(sigue), 60000, 'La cámara tarda demasiado en responder. Vuelve a intentarlo.');
    if (!sigue()) return;
    if (!worker && !DEMO) { await bajarDetector(sigue); if (!sigue()) return; avisar('Arrancando el detector…'); }
    await conLimite(prepararDetector(sigue), 45000, 'El detector de movimiento tarda demasiado en arrancar. Recarga la página y vuelve a intentarlo.');
    await decorado;
    if (!sigue()) return;
    // La baraja solo avanza si la partida llega a abrirse.
    if (!ESCENARIO_PRUEBA && elegido === SORPRESA) guardarAjuste('barajaEscenarios', { quedan: toca.quedan, ultimo: toca.ultimo });
    escena = null; avisar(''); cuerpo = null; puntosVistos = null; olvidarSilueta(); estelas = [[], []]; puntosVistosMarcador = 0; huella = null; alturas = []; dianas = null; manos = [null, null]; efectos = []; chispas = []; letreros = []; juicio = null; costes = []; fotogramas = []; pausa = false; encuadre = ENTERA;
    soltarBotones();
    fase = 'colocar'; $('pausaBtn').hidden = true; ver('escena'); fondoDePagina(toca.id);
    // Si se ha ocultado la pestaña mientras se preparaba, la cámara está apagada: se enciende ahora o al volver.
    if (document.hidden || faltaCamara()) dormirCamara();
    if (!document.hidden && faltaCamara()) recuperarCamara();
    if (!bucleVivo) { bucleVivo = true; requestAnimationFrame(bucle); }
  } catch (e) {
    console.error(e);
    if (!sigue()) return;
    alMenu();
    avisar(textoDeError(e));
  }
  // Un intento cancelado sale sin tocar nada: quien lo canceló ya apagó la cámara
  // y soltó los botones, y puede haber otro intento en marcha.
}
// Menú de pausa con las tres opciones de Bailar: reanudar, reiniciar la
// canción y salir al menú. El audio se congela con el contexto.
const TEXTO_PAUSA = {
  jugadora: ['Pausa', 'La canción está congelada. También puedes cruzar los brazos para seguir.'],
  vigia: ['No te veo', 'Vuelve a ponerte delante de la cámara.'],
  camara: ['Cámara desconectada', 'Conéctala otra vez y pulsa Reanudar. La canción te espera.'],
  detector: ['Un momento', 'Estoy recuperando el detector de movimiento. La canción seguirá sola.'],
};
const PAUSA_LARGA = 180000;
let pausaDesde = 0;
function pausar(motivo = 'jugadora') {
  if (fase !== 'jugando') return;
  pausaDesde = performance.now();
  pausa = true; motivoPausa = motivo; sigueEn = 0;
  [$('pausaTitulo').textContent, $('pausaTexto').textContent] = TEXTO_PAUSA[motivo];
  $('pausaOverlay').classList.add('show');
  ctx.suspend(); $('pausaReanudar').focus();
}
// Se cuenta 3, 2, 1 con el juego quieto, para que dé tiempo a volver a colocarse.
function reanudar() {
  if (fase !== 'jugando' || !pausa || sigueEn) return;
  if (faltaCamara()) { recuperarCamara(reanudar); return; }
  sigueEn = performance.now() + 3000;
  $('pausaOverlay').classList.remove('show'); document.activeElement?.blur();
}
function seguir() {
  pausa = false; motivoPausa = ''; sigueEn = 0;
  tPrevio = -Infinity; golpeadorManos.reiniciar(); reiniciarPies(); vigia.reiniciar();
  ctx.resume();
}
// Reiniciar la canción: se para el audio, se limpia lo pintado y se vuelve a
// empezar con la misma cámara y el mismo detector.
function reiniciar() {
  if (fase !== 'jugando') return;
  if (faltaCamara()) { recuperarCamara(reiniciar); return; }
  $('pausaOverlay').classList.remove('show');
  if (ctx.state === 'suspended') ctx.resume();
  parar();
  efectos = []; chispas = []; letreros = []; juicio = null; alturas = []; puntosVistosMarcador = 0;
  empezar();
}
$('jugar').onclick = jugar; $('otra').onclick = jugar; $('volver').onclick = alMenu;
$('continuar').onclick = continuar; $('salirPartida').onclick = alMenu;
// Con la pestaña oculta la cámara se apaga, y se enciende otra vez al volver.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { pausar(); if (fase !== 'menu' || preparando) dormirCamara(); }
  else if (faltaCamara() && (fase === 'jugando' || fase === 'colocar')) recuperarCamara();
});
document.addEventListener('keydown', (e) => {
  if (fase === 'menu' && preparando && e.code === 'Escape') { arranque++; cerrarSesion(); apagarCamara(); soltarBotones(); avisar('Cancelado'); return; }
  if (fase === 'final' && sesion && e.code === 'Escape') { alMenu(); return; }
  if (cerrarNombre) { trapTabKey(e, $('nombreModal')); if (e.code === 'Escape') { e.preventDefault(); cerrarNombre(null); } return; }
  // Con un cuadro abierto el foco no sale de él y Escape lo cierra.
  for (const [id, cerrar] of [['ajustesModal', cerrarAjustes], ['tempoModal', cerrarTempo]]) {
    if (fase !== 'menu' || !$(id).classList.contains('show')) continue;
    trapTabKey(e, $(id));
    if (e.code === 'Escape') { e.preventDefault(); cerrar(); }
    return;
  }
  if (fase !== 'jugando' && fase !== 'colocar') return;
  if (e.code === 'KeyF' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); pantallaCompleta(); return; }
  if (pausa && !sigueEn) { trapTabKey(e, $('pausaOverlay')); if (e.code === 'Escape' && !e.repeat) { e.preventDefault(); reanudar(); } return; }
  if (fase === 'colocar') { if (e.code === 'Escape') alMenu(); return; }
  if (e.code === 'Escape' || e.code === 'Space') { e.preventDefault(); if (!e.repeat) pausar(); }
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
aplicarAjustes();
for (const clave of ['patadas', 'esquivar', 'agacharse', 'saltar', 'trampas']) {
  $(clave).checked = ajustesIniciales.opciones[clave] !== false;
  $(clave).addEventListener('change', () => guardarAjuste('opciones', { ...leerAjustes().opciones, [clave]: $(clave).checked }));
}
$('espejo').checked = ajustesIniciales.espejo === true;
$('espejo').addEventListener('change', () => guardarAjuste('espejo', $('espejo').checked));
document.querySelectorAll('[name=nivel]').forEach((r) => {
  r.checked = r.value === ajustesIniciales.nivel;
  r.addEventListener('change', () => { if (r.checked) { guardarAjuste('nivel', r.value); pintarFranja(); pintarCanciones(); if (cancionId !== null) pintarPanel(cancionId); } });
});
// El desplegable de orden se llena con los órdenes del selector.
$('orden').replaceChildren(...ORDENES.map((o) => { const op = document.createElement('option'); op.value = o.valor; op.textContent = o.etiqueta; return op; }));
$('orden').value = ORDENES.some((o) => o.valor === ajustesIniciales.orden) ? ajustesIniciales.orden : ORDEN_POR_DEFECTO;
$('filtroNivel').value = ajustesIniciales.filtroNivel;
for (const id of ['filtroTitulo', 'filtroArtista']) $(id).addEventListener('input', pintarCanciones);
$('orden').addEventListener('change', () => { guardarAjuste('orden', $('orden').value); pintarCanciones(); });
$('filtroNivel').addEventListener('change', () => { guardarAjuste('filtroNivel', $('filtroNivel').value); pintarCanciones(); });
$('alAzar').addEventListener('click', () => {
  const c = elegirAlAzar(visibles); if (!c) return;
  elegirCancion(c.id);
  document.querySelector('.fila[aria-pressed=true]').scrollIntoView({ block: 'nearest' });
});
$('marcarVisibles').addEventListener('change', () => { const poner = $('marcarVisibles').checked; visibles.forEach((c) => (poner ? marcadas.add(c.id) : marcadas.delete(c.id))); pintarCanciones(); });
$('quitarTodas').addEventListener('click', () => { marcadas.clear(); pintarCanciones(); $('marcarVisibles').focus(); });
$('crearPartida').addEventListener('click', crearPartida);
$('nombreForm').addEventListener('submit', (e) => { e.preventDefault(); cerrarNombre?.($('nombrePartida').value); });
$('nombreCancelar').addEventListener('click', () => cerrarNombre?.(null));
$('jugadorChip').addEventListener('click', abrirCambioJugador);
$('jugadorEdicion').addEventListener('submit', (e) => { e.preventDefault(); cerrarCambioJugador($('jugadorNombre').value); $('continuar').focus(); });
$('jugadorCancelar').addEventListener('click', () => { cerrarCambioJugador(); $('jugadorChip').focus(); });
$('jugadorNombre').addEventListener('keydown', (e) => { if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrarCambioJugador(); $('jugadorChip').focus(); } });
$('ajustesBtn').addEventListener('click', abrirAjustes);
$('cerrarAjustes').addEventListener('click', cerrarAjustes);
$('desfase').addEventListener('input', () => { const v = Number($('desfase').value); guardarAjuste('desfase', v); $('desfaseVal').textContent = textoDesfase(v); aplicarAjustes(); });
$('juez').addEventListener('change', () => { guardarAjuste('juez', $('juez').value); $('juezVal').textContent = $('juez').value.toUpperCase(); aplicarAjustes(); });
$('anticipacion').addEventListener('input', () => { const v = Number($('anticipacion').value); guardarAjuste('anticipacion', v); $('anticipacionVal').textContent = textoAnticipacion(v); aplicarAjustes(); });
// Los luchadores se ven en guardia, con el mismo dibujo que en el juego.
$('figuras').replaceChildren(...Luchador.FIGURAS.map((x) => {
  const tarjeta = document.createElement('label'), radio = document.createElement('input'), nombre = document.createElement('b'), texto = document.createElement('span');
  tarjeta.className = 'opcion figura'; nombre.textContent = x.nombre; texto.textContent = Luchador.esLuchador(x.id) ? 'Copia tus movimientos.' : 'Te ves a ti sobre el escenario.';
  radio.type = 'radio'; radio.name = 'figura'; radio.value = x.id; radio.className = 'visually-hidden'; radio.checked = x.id === ajustesIniciales.figura;
  radio.addEventListener('change', () => guardarAjuste('figura', x.id));
  const foto = document.createElement(Luchador.esLuchador(x.id) ? 'canvas' : 'div'); foto.className = 'retrato'; foto.setAttribute('aria-hidden', 'true');
  if (foto.getContext) {
    foto.width = 400; foto.height = 300;
    Luchador.cargarLuchador(x.id, rutaImagen(`luchar-${x.id}`)).then(() => { const c = foto.getContext('2d'); c.translate(200, 162); c.scale(1.15, 1.15); Luchador.pintar(c, x.id, Luchador.GUARDIA, 1); });
  } else foto.textContent = '📷';
  tarjeta.append(radio, foto, nombre, texto);
  return tarjeta;
}));
// Los escenarios se eligen por su dibujo, y el del cartel cambia con ellos.
$('escenarios').replaceChildren(...[{ id: SORPRESA, nombre: 'Sorpresa' }, ...ESCENARIOS].map((x) => {
  const tarjeta = document.createElement('label'), radio = document.createElement('input'), foto = document.createElement('div'), nombre = document.createElement('b');
  tarjeta.className = 'opcion escenario'; foto.className = 'foto'; nombre.textContent = x.nombre;
  radio.type = 'radio'; radio.name = 'escenario'; radio.value = x.id; radio.className = 'visually-hidden'; radio.checked = x.id === ajustesIniciales.escenario;
  if (x.id === SORPRESA) { foto.classList.add('sorpresa'); foto.textContent = '?'; foto.setAttribute('aria-hidden', 'true'); tarjeta.title = 'Uno distinto en cada canción'; }
  else foto.style.setProperty('--foto', `url("${rutaImagen(`luchar-fondo-${x.id}`)}")`);
  radio.addEventListener('change', () => { guardarAjuste('escenario', x.id); if (x.id !== SORPRESA) fondoDePagina(x.id); });
  tarjeta.append(radio, foto, nombre);
  return tarjeta;
}));
fondoDePagina(ESCENARIOS.some((x) => x.id === ajustesIniciales.escenario) ? ajustesIniciales.escenario : ajustesIniciales.barajaEscenarios.ultimo || ESCENARIOS[0].id);
$('sonidoGolpes').addEventListener('input', () => { const v = Number($('sonidoGolpes').value); guardarAjuste('sonidoGolpes', v); $('sonidoGolpesVal').textContent = `${v} %`; aplicarAjustes(); });
$('medirDetector').addEventListener('click', () => { medidas = {}; guardarAjuste('delegado', ''); pintarDetector(''); $('calidad').focus(); });
$('calidad').addEventListener('change', () => guardarAjuste('calidad', $('calidad').value));
// Sin el foco, para que Espacio siga siendo la pausa.
$('pausaBtn').addEventListener('click', () => { if (!pausa || sigueEn) pausar(); });
$('pantallaCompleta').addEventListener('click', () => { $('pantallaCompleta').blur(); pantallaCompleta(); });
new ResizeObserver(ajustarLienzo).observe($('escena'));
addEventListener('resize', ajustarLienzo); // también avisa si cambia el zoom
// Quita lo puesto a mano y olvida lo aprendido, para que vuelva a aprender desde cero.
$('autoDesfase').addEventListener('click', () => {
  guardarAjuste('desfase', 0);
  retraso = 0.09; guardarAjuste('retraso', retraso);
  pintarAjustes(leerAjustes());
  aplicarAjustes();
  $('ajustesAviso').textContent = 'Sincro volverá a ajustarse sola.';
});
$('editarTempo').addEventListener('click', abrirTempo);
$('tempoCancelar').addEventListener('click', cerrarTempo);
$('tempoGuardar').addEventListener('click', () => { guardarTempo().catch((e) => console.error('guardarTempo:', e)); });
$('pausaReanudar').addEventListener('click', reanudar);
$('pausaReiniciar').addEventListener('click', reiniciar);
$('pausaSalir').addEventListener('click', alMenu);
// El estado de la cámara se mira sin encenderla.
async function pintarCamara() {
  const medios = navigator.mediaDevices, disponible = !!medios?.getUserMedia;
  let camaras = 0, permiso = null;
  try { if (disponible) camaras = (await medios.enumerateDevices()).filter((d) => d.kind === 'videoinput').length; } catch (e) { console.warn('[Luchar] enumerateDevices:', e); camaras = 1; }
  try { permiso = (permisoCamara ||= await navigator.permissions.query({ name: 'camera' })).state; permisoCamara.onchange = pintarCamara; } catch { /* este navegador no lo dice */ }
  const { estado, titulo, texto } = estadoCamara({ disponible, camaras, permiso });
  $('camara').dataset.estado = estado; $('camaraTitulo').textContent = titulo; $('camaraTexto').textContent = texto; $('camara').hidden = false;
}
let permisoCamara = null;
navigator.mediaDevices?.addEventListener?.('devicechange', pintarCamara);
pintarCamara();
$('jugar').disabled = $('crearPartida').disabled = true;
cargarCanciones().catch((e) => { console.error(e); avisar('No puedo leer tu biblioteca de canciones. Recarga la página y vuelve a intentarlo.'); });
// La leyenda del menú usa las mismas piezas que el juego. Se pinta con la letra ya cargada.
Promise.allSettled([document.fonts.load('40px Righteous'), cargarPiezas()]).then(() => {
  document.querySelectorAll('[data-pieza]').forEach((l) => {
    const x = l.getContext('2d'), p = l.dataset.pieza; x.translate(48, 48);
    if (p === 'agachate') { rayo(x, -48, -26, 96, 10); flecha(x, 0, 18, 20, ABAJO, COLOR.claro); }
    else if (p === 'salta') { rayo(x, -48, 28, 96, 10); flecha(x, 0, -16, 20, ARRIBA, COLOR.claro); }
    else ponerPixel(x, { golpe: () => piezaGolpe(1), patada: () => piezaGolpe(4), mina: piezaMina, barril: piezaBarril }[p](), 0, 0, 94);
  });
});
if (EN_PRUEBAS) window.__ritmo = () => ({ figura, talla, conMascara, fase, t: ctx && fase === 'jugando' ? tiempo() : null, partida, cuerpo, manos, dianas, retraso, huella, esCuerpo, msDibujo, medidas, costes, delegado, calidad: activa.id, pausa, motivoPausa, sigueEn, fps: fotogramas.length > 1 ? (fotogramas.length - 1) * 1000 / (fotogramas.at(-1) - fotogramas[0]) : 0 });
})();
