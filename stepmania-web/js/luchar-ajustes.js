// ============================================================================
//  LUCHAR — ajustes propios, en una sola clave para que no se mezclen con los
//  del resto de Sincro.
// ============================================================================
(function () {
const CLAVE = 'sincro-luchar';
const POR_DEFECTO = {
  retraso: 0.09, delegado: '', nombre: '', nivel: 'normal', cancionId: null,
  opciones: { patadas: true, esquivar: true, agacharse: true, saltar: true, trampas: true }
};
const esObjeto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

function leerAjustes() {
  let datos = null;
  try { datos = JSON.parse(localStorage.getItem(CLAVE)); } catch (e) { /* dañado o sin acceso */ }
  const d = esObjeto(datos) ? datos : {};
  const num = (v, def) => (Number.isFinite(+v) && +v >= 0 && +v <= 0.3 ? +v : def);
  return {
    retraso: num(d.retraso, POR_DEFECTO.retraso),
    delegado: typeof d.delegado === 'string' ? d.delegado : '',
    nombre: typeof d.nombre === 'string' ? d.nombre.slice(0, 12) : '',
    nivel: ['suave', 'normal', 'intenso'].includes(d.nivel) ? d.nivel : POR_DEFECTO.nivel,
    cancionId: Number.isInteger(d.cancionId) ? d.cancionId : null,
    opciones: { ...POR_DEFECTO.opciones, ...(esObjeto(d.opciones) ? d.opciones : {}) }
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
