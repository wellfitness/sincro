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
const api = { Aviso, textoDeError };
if (typeof window !== 'undefined') window.LucharAvisos = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
