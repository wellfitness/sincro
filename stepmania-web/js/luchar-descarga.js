// ============================================================================
//  LUCHAR — descarga del detector con progreso.
//
//  Son unos 20 MB. Se guardan en una caché propia que no depende de la versión
//  de Sincro, así que solo se bajan una vez. Si se cambian los archivos de
//  luchar-lib hay que subir el número de CACHE, aquí y en sw.js.
// ============================================================================
(function () {
const CACHE = 'sincro-detector-v1';
const ARCHIVOS = [
  ['vision_bundle.js', 156449],
  ['wasm/vision_wasm_internal.js', 334128],
  ['wasm/vision_wasm_internal.wasm', 14466654],
  ['pose_landmarker_lite.task', 5777746],
];
const TIPOS = { js: 'text/javascript', wasm: 'application/wasm' };
const TOTAL = ARCHIVOS.reduce((a, [, bytes]) => a + bytes, 0);

// Falla solo si la descarga se queda parada `espera` ms, no por ser lenta.
function sinParones(promesa, espera, cortar) {
  let reloj;
  const parada = new Promise((_, mal) => { reloj = setTimeout(() => { cortar(); mal(new Error('Descarga parada')); }, espera); });
  return Promise.race([promesa, parada]).finally(() => clearTimeout(reloj));
}

// `alAvanzar` recibe un número de 0 a 1. Lo que ya estaba guardado no se pide.
async function descargarDetector({ base, alAvanzar = () => {}, pedir = fetch, almacen = globalThis.caches, espera = 20000 }) {
  // Sin almacén (ventana privada, sin permiso) se descarga igual, sin guardar.
  const cache = almacen ? await almacen.open(CACHE).catch(() => null) : null;
  let hecho = 0;
  const avanzar = (bytes) => { hecho += bytes; alAvanzar(Math.min(1, hecho / TOTAL)); };
  for (const [nombre, bytes] of ARCHIVOS) {
    const url = new URL(nombre, base).href;
    if (cache && await cache.match(url)) { avanzar(bytes); continue; }
    const control = new AbortController(), cortar = () => control.abort();
    const res = await sinParones(pedir(url, { signal: control.signal }), espera, cortar);
    if (!res.ok) throw new Error(`No se ha podido descargar ${nombre} (${res.status})`);
    const lector = res.body.getReader(), trozos = [];
    let recibido = 0;
    for (;;) {
      const { done, value } = await sinParones(lector.read(), espera, cortar);
      if (done) break;
      trozos.push(value); recibido += value.byteLength; avanzar(value.byteLength);
    }
    // La página de acceso de una wifi también responde bien. Guardarla dejaría
    // el detector roto para siempre.
    if (recibido !== bytes) throw new Error(`${nombre} no tiene el tamaño esperado (${recibido})`);
    if (!cache) continue;
    const tipo = TIPOS[nombre.split('.').pop()] || 'application/octet-stream';
    // Sin sitio en el navegador se juega igual, solo que se vuelve a bajar.
    try { await cache.put(url, new Response(new Blob(trozos), { headers: { 'Content-Type': tipo } })); }
    catch (e) { console.warn('[Luchar] No se ha podido guardar el detector:', e); }
  }
  alAvanzar(1);
}

const api = { CACHE, ARCHIVOS, TOTAL, descargarDetector };
if (typeof window !== 'undefined') window.LucharDescarga = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
