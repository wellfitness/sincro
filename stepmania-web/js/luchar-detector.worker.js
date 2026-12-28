// ============================================================================
//  LUCHAR — worker clásico del detector: MediaPipe no carga su WASM en un
//  worker de módulo. Portado del juego de cámara del Oráculo (solo lectura).
// ============================================================================

// MediaPipe manda estadísticas de uso a Google cada minuto y no deja desactivarlo.
// Sincro no envía nada, así que aquí solo se puede pedir a su propio origen.
const pedir = self.fetch.bind(self);
self.fetch = (recurso, opciones) => {
  const destino = new URL(recurso.url ?? recurso, self.location.href);
  return destino.origin === self.location.origin ? pedir(recurso, opciones) : Promise.reject(new TypeError('Petición externa bloqueada'));
};

// El pegamento de Emscripten también puede usar XMLHttpRequest, que no pasa por
// el envoltorio de fetch: se bloquea igual cualquier destino fuera del origen.
const abrir = XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open = function (metodo, url, ...resto) {
  const destino = new URL(url, self.location.href);
  if (destino.origin !== self.location.origin) throw new TypeError('Petición externa bloqueada');
  return abrir.call(this, metodo, url, ...resto);
};

var exports = {};
var module = { exports };
importScripts('luchar-lib/vision_bundle.js');
const { FilesetResolver, PoseLandmarker } = module.exports;
let detector = null;

// Convierte la máscara (0 a 1 por píxel) en el contorno del cuerpo, con un halo alrededor y el interior vacío.
// Todo va por procesador, para no pelearse con el detector por la gráfica.
let formas = null;
function pintar(datos, w, h, color) {
  if (formas?.[0].canvas.width !== w || formas[0].canvas.height !== h) {
    formas = [0, 1].map(() => new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true }));
  }
  const [forma, final] = formas;
  forma.putImageData(datos, 0, 0);
  final.globalCompositeOperation = 'source-over'; final.clearRect(0, 0, w, h);
  // De fuera adentro: dos anillos tenues para el halo y el contorno.
  for (const [grosor, alfa] of [[w / 90, 0.07], [w / 140, 0.12], [w / 210, 1]]) {
    final.globalAlpha = alfa;
    for (let k = 0; k < 8; k++) final.drawImage(forma.canvas, Math.cos(k * Math.PI / 4) * grosor, Math.sin(k * Math.PI / 4) * grosor);
  }
  final.globalAlpha = 1;
  final.globalCompositeOperation = 'destination-out'; final.drawImage(forma.canvas, 0, 0);
  final.globalCompositeOperation = 'source-in'; final.fillStyle = color; final.fillRect(0, 0, w, h);
  return createImageBitmap(final.getImageData(0, 0, w, h));
}
// Versión reducida de la máscara, para saber si un objeto toca el cuerpo.
function reducir(valores, w, h, paso = 5) {
  const ancho = Math.floor(w / paso), alto = Math.floor(h / paso), datos = new Uint8Array(ancho * alto);
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) datos[y * ancho + x] = valores[(y * paso + 2) * w + x * paso + 2] > 0.5 ? 1 : 0;
  return { ancho, alto, datos };
}
// Lo que valía cada píxel en el fotograma anterior. Mezclar un poco evita que el
// borde tiemble, y con este reparto no deja rastro al moverse.
let anterior = null;
async function recortar(mascara, color) {
  const { width: w, height: h } = mascara, valores = mascara.getAsFloat32Array();
  const datos = new ImageData(w, h), px = new Uint32Array(datos.data.buffer);
  if (anterior?.length !== valores.length) anterior = Float32Array.from(valores);
  for (let i = 0; i < valores.length; i++) {
    const a = Math.max(0, Math.min(1, (0.7 * valores[i] + 0.3 * anterior[i] - 0.35) / 0.4));
    px[i] = ((a * 255) << 24) | 0xffffff;
  }
  anterior.set(valores);
  // El recorte sirve para poner el escenario detrás del cuerpo.
  const [imagen, recorte] = await Promise.all([pintar(datos, w, h, color), createImageBitmap(datos)]);
  return { imagen, recorte, huella: reducir(valores, w, h) };
}

async function preparar(preferido = 'GPU', conMascara = true) {
  const base = new URL('luchar-lib/', self.location.href).href;
  const vision = await FilesetResolver.forVisionTasks(base + 'wasm');
  const crear = (delegate) => PoseLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: base + 'pose_landmarker_lite.task', delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
    outputSegmentationMasks: conMascara,
  });
  let delegado = preferido;
  try { detector = await crear(preferido); } catch { delegado = 'CPU'; detector = await crear('CPU'); }
  postMessage({ tipo: 'listo', delegado });
}

onmessage = async ({ data }) => {
  if (data.tipo === 'preparar') {
    preparar(data.delegado, data.conMascara).catch((e) => postMessage({ tipo: 'error', mensaje: String(e?.message ?? e) }));
    return;
  }
  let puntos = null, silueta = null, recorte = null, huella = null;
  const t0 = performance.now();
  try {
    const r = detector.detectForVideo(data.imagen, data.ms);
    puntos = r.landmarks[0] ?? null;
    if (r.segmentationMasks?.[0]) ({ imagen: silueta, recorte, huella } = await recortar(r.segmentationMasks[0], data.color));
    r.close?.();
  } catch (e) {
    postMessage({ tipo: 'error', mensaje: String(e?.message ?? e) });
  }
  postMessage({ tipo: 'postura', imagen: data.imagen, puntos, silueta, recorte, huella, coste: performance.now() - t0, cancion: data.cancion }, silueta ? [data.imagen, silueta, recorte] : [data.imagen]);
};
