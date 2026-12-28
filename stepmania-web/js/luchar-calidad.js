// ============================================================================
//  LUCHAR — calidad del detector según lo rápido que vaya el equipo.
//  `ancho` es el del fotograma que se analiza, no el del cuerpo que se ve.
// ============================================================================
(function () {
const CALIDADES = [
  { id: 'alta', ancho: 640, mascara: true },
  { id: 'media', ancho: 384, mascara: true },
  // Sin máscara no hay recorte: el cuerpo se dibuja con los puntos detectados.
  { id: 'rapida', ancho: 384, mascara: false },
];
const POR_DEFECTO = 'media';
const LENTO = 50, RAPIDO = 22; // milisegundos por fotograma

const calidad = (id) => CALIDADES.find((c) => c.id === id) || CALIDADES.find((c) => c.id === POR_DEFECTO);

// `probadas` son las que ya se han medido, para no ir y volver entre dos.
function siguienteCalidad(id, ms, probadas = []) {
  const i = CALIDADES.indexOf(calidad(id));
  if (!Number.isFinite(ms) || ms <= 0) return CALIDADES[i].id;
  if (ms > LENTO && i < CALIDADES.length - 1) return CALIDADES[i + 1].id;
  if (ms < RAPIDO && i > 0 && !probadas.includes(CALIDADES[i - 1].id)) return CALIDADES[i - 1].id;
  return CALIDADES[i].id;
}

const api = { CALIDADES, POR_DEFECTO, calidad, siguienteCalidad };
if (typeof window !== 'undefined') window.LucharCalidad = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
