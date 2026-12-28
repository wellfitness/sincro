// ============================================================================
//  LUCHAR — vigilancia del cuerpo y gesto de pausa. Sin DOM ni cámara.
//  Los tiempos van en segundos de reloj real, no de la canción.
// ============================================================================
(function () {
const MIN = 1e-6; // margen para el redondeo de los decimales
// Avisa una vez con 'perdida' si no se ve el cuerpo durante `limite` segundos
// seguidos, y con 'vuelta' cuando se le vuelve a ver `regreso` segundos.
// `exento` es para los momentos en los que ponerse de perfil es lo correcto.
function crearVigia({ limite = 1.5, regreso = 1 } = {}) {
  let ultimo = null, perdida = false, desde = null;
  return {
    mirar(ahora, visto, exento = false) {
      if (perdida) {
        if (!visto) { desde = null; return null; }
        if (desde === null) desde = ahora;
        if (ahora - desde < regreso - MIN) return null;
        perdida = false; ultimo = ahora; return 'vuelta';
      }
      if (visto || exento || ultimo === null) { ultimo = ahora; return null; }
      if (ahora - ultimo < limite - MIN) return null;
      perdida = true; desde = null; return 'perdida';
    },
    reiniciar() { ultimo = null; perdida = false; desde = null; }
  };
}

// Pausa sin teclado: brazos en cruz delante del pecho durante `segundos`.
// En el lienzo, que va en espejo, la mano 0 (izquierda) queda a la izquierda.
// Cruzadas, pasa a la derecha de la otra.
function brazosEnCruz(manos, cuerpo) {
  if (!cuerpo || !manos || !manos[0] || !manos[1]) return false;
  const cerca = (m) => Math.abs(m.x - cuerpo.x) < 0.8 * cuerpo.w && m.y > cuerpo.y - 0.2 * cuerpo.w && m.y < cuerpo.y + cuerpo.w;
  return manos[0].x - manos[1].x > 0.25 * cuerpo.w && cerca(manos[0]) && cerca(manos[1]);
}
function crearGestoPausa({ segundos = 0.8 } = {}) {
  let desde = null, dado = false;
  return {
    // Devuelve true una sola vez por gesto. Hay que soltar para repetirlo.
    mirar(ahora, manos, cuerpo) {
      if (!brazosEnCruz(manos, cuerpo)) { desde = null; dado = false; return false; }
      if (desde === null) desde = ahora;
      if (dado || ahora - desde < segundos - MIN) return false;
      dado = true; return true;
    },
    // De 0 a 1, para pintar cuánto falta.
    progreso(ahora) { return desde === null || dado ? 0 : Math.min(1, (ahora - desde) / segundos); },
    reiniciar() { desde = null; dado = false; }
  };
}

// Dice si la cámara ha dejado de mandar imágenes: `marca` (el tiempo del vídeo)
// lleva `limite` segundos sin cambiar. Si nadie ha mirado en medio segundo, por
// ejemplo con la pestaña oculta, se vuelve a contar desde ahí.
function crearLatido({ limite = 1 } = {}) {
  let marca = null, desde = 0, previo = -Infinity;
  return {
    parada(ahora, actual) {
      if (actual !== marca || ahora - previo > 0.5) { marca = actual; desde = ahora; }
      previo = ahora;
      return ahora - desde >= limite - MIN;
    }
  };
}

const api = { crearLatido, crearVigia, brazosEnCruz, crearGestoPausa };
if (typeof window !== 'undefined') window.LucharVigia = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
