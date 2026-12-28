// ============================================================================
//  LUCHAR — errores con un texto pensado para quien juega.
//  El resto lleva mensajes técnicos del navegador.
// ============================================================================
(function () {
class Aviso extends Error {}
const CONOCIDOS = {
  NotAllowedError: 'El navegador no tiene permiso para usar la cámara. Actívalo y vuelve a intentarlo.',
  NotFoundError: 'No encuentro ninguna cámara conectada.',
  NotReadableError: 'No puedo encender la cámara. Puede que la esté usando otro programa, como una videollamada. Ciérralo y vuelve a intentarlo.'
};
const textoDeError = (e) => (e instanceof Aviso ? e.message : CONOCIDOS[e && e.name] || 'No he podido empezar. Recarga la página y vuelve a intentarlo.');
// Cómo está la cámara antes de empezar. `permiso` es el del navegador
// (granted, prompt, denied) o null si no lo dice.
function estadoCamara({ disponible, camaras, permiso }) {
  if (!disponible) return { estado: 'error', titulo: 'Cámara no disponible.', texto: 'Este navegador no deja usar la cámara en esta página.' };
  if (!camaras) return { estado: 'error', titulo: 'Sin cámara.', texto: `${CONOCIDOS.NotFoundError} Conéctala y este aviso cambiará solo.` };
  if (permiso === 'denied') return { estado: 'error', titulo: 'Cámara bloqueada.', texto: 'Permite la cámara para esta página en los ajustes del navegador.' };
  if (permiso === 'granted') return { estado: 'lista', titulo: 'Cámara lista.', texto: 'Colócate donde se te vea de la cabeza a los pies.' };
  return { estado: 'permiso', titulo: 'Cámara encontrada.', texto: 'Al pulsar Jugar, el navegador te pedirá permiso para usarla.' };
}
const api = { Aviso, textoDeError, estadoCamara };
if (typeof window !== 'undefined') window.LucharAvisos = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
