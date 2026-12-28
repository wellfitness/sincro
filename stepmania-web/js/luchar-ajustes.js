// ============================================================================
//  LUCHAR — ajustes propios, en una sola clave para que no se mezclen con los
//  del resto de Sincro.
// ============================================================================
(function () {
const CLAVE = 'sincro-luchar';
const POR_DEFECTO = {
  retraso: 0.09, delegado: '', nombre: '', nivel: 'normal', cancionId: null,
  opciones: { patadas: true, esquivar: true, agacharse: true, saltar: true, trampas: true },
  // Desfase global en milisegundos (se suma al retraso aprendido), juez de
  // precisión (j4–j7), segundos de anticipación con los que aparecen los
  // objetos, espejo, y cómo se ve la lista de canciones.
  desfase: 0, juez: 'j5', anticipacion: 1.8, espejo: false, orden: 'titulo-asc', filtroNivel: '',
  // Escenario fijo o 'sorpresa', y los que quedan por salir antes de repetir.
  escenario: 'sorpresa', barajaEscenarios: { quedan: [], ultimo: '' },
  // Volumen del sonido de los golpes, de 0 a 100.
  sonidoGolpes: 40,
  // Calidad de la cámara elegida y la que mejor le ha ido al equipo en automático.
  calidad: 'auto', calidadAuto: 'media',
  // Quién sale en pantalla: un luchador que copia tus movimientos o la imagen de la cámara.
  figura: 'luchador',
};
const JUECES = ['j4', 'j5', 'j6', 'j7'];
const NIVELES = ['suave', 'normal', 'intenso'];
// Los mismos de luchar-escenarios.js, que no se carga en todas las páginas.
const ESCENARIOS = ['puerto', 'dojo', 'gimnasio', 'mercado', 'feria', 'volcan'];
// Las mismas de luchar-calidad.js.
const CALIDADES = ['alta', 'media', 'rapida'];
// Las mismas de luchar-luchador.js.
const FIGURAS = ['luchador', 'luchadora', 'camara'];
const esObjeto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

function leerAjustes() {
  let datos = null;
  try { datos = JSON.parse(localStorage.getItem(CLAVE)); } catch (e) { /* dañado o sin acceso */ }
  const d = esObjeto(datos) ? datos : {};
  const num = (v, def, min = 0, max = 0.3) => (Number.isFinite(+v) && +v >= min && +v <= max ? +v : def);
  const texto = (v, def, max) => (typeof v === 'string' && v.length <= max ? v : def);
  const baraja = esObjeto(d.barajaEscenarios) ? d.barajaEscenarios : {};
  return {
    retraso: num(d.retraso, POR_DEFECTO.retraso),
    delegado: typeof d.delegado === 'string' ? d.delegado : '',
    nombre: typeof d.nombre === 'string' ? d.nombre.slice(0, 12) : '',
    nivel: NIVELES.includes(d.nivel) ? d.nivel : POR_DEFECTO.nivel,
    cancionId: Number.isInteger(d.cancionId) ? d.cancionId : null,
    opciones: { ...POR_DEFECTO.opciones, ...(esObjeto(d.opciones) ? d.opciones : {}) },
    desfase: num(d.desfase, POR_DEFECTO.desfase, -200, 200),
    juez: JUECES.includes(d.juez) ? d.juez : POR_DEFECTO.juez,
    anticipacion: num(d.anticipacion, POR_DEFECTO.anticipacion, 1, 3),
    espejo: d.espejo === true,
    orden: texto(d.orden, POR_DEFECTO.orden, 24),
    filtroNivel: NIVELES.includes(d.filtroNivel) ? d.filtroNivel : POR_DEFECTO.filtroNivel,
    escenario: ESCENARIOS.includes(d.escenario) ? d.escenario : POR_DEFECTO.escenario,
    sonidoGolpes: num(d.sonidoGolpes, POR_DEFECTO.sonidoGolpes, 0, 100),
    calidad: CALIDADES.includes(d.calidad) ? d.calidad : POR_DEFECTO.calidad,
    calidadAuto: CALIDADES.includes(d.calidadAuto) ? d.calidadAuto : POR_DEFECTO.calidadAuto,
    figura: FIGURAS.includes(d.figura) ? d.figura : POR_DEFECTO.figura,
    barajaEscenarios: {
      quedan: Array.isArray(baraja.quedan) ? [...new Set(baraja.quedan)].filter((id) => ESCENARIOS.includes(id)) : [],
      ultimo: ESCENARIOS.includes(baraja.ultimo) ? baraja.ultimo : '',
    },
  };
}

function guardarAjuste(nombre, valor) {
  // Sin espacio o sin permiso se puede jugar igual, solo que no se recuerda.
  try { localStorage.setItem(CLAVE, JSON.stringify({ ...leerAjustes(), [nombre]: valor })); }
  catch (e) { console.warn('[Luchar] No se ha podido guardar el ajuste:', e); }
}

const api = { CLAVE, leerAjustes, guardarAjuste };
if (typeof window !== 'undefined') window.LucharAjustes = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
