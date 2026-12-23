// ============================================================================
//  HOLD-TICKS — puntos por mantener una nota larga en baile.
//  El reloj de la nota avanza siempre y solo se cobra con el panel pisado.
// ============================================================================
(function () {
  // `award` es false en el primer fotograma tras el golpe, para no cobrar el
  // tramo anterior a una pisada tardía.
  function advanceHoldTicks({ lastTickAt, interval, audioTime, endTime, pressed, award }) {
    const limit = Math.min(audioTime, endTime);
    let ticks = 0;
    while (lastTickAt + interval <= limit) {
      lastTickAt += interval;
      if (pressed && award) ticks++;
    }
    return { lastTickAt, ticks };
  }

  const api = { advanceHoldTicks };
  if (typeof window !== 'undefined') window.HoldTicks = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
