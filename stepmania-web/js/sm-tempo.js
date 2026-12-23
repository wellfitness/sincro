// ============================================================================
//  SM-TEMPO — pulsos y #BPMS del generador de baile con uno o varios tempos.
//  La posición de las flechas y los cambios escritos salen del mismo cálculo.
// ============================================================================
(function () {
  // Tramos útiles a partir del primer pulso. Un cambio anterior al desfase
  // inicial se descarta.
  function usableSegments(segments, offsetSec) {
    const out = [{ relSec: 0, beat: 0, bpm: segments[0].bpm }];
    for (const s of segments.slice(1)) {
      const prev = out[out.length - 1];
      const relSec = Math.max(0, s.timeSec - offsetSec);
      if (relSec <= prev.relSec) continue;
      out.push({ relSec, beat: prev.beat + (relSec - prev.relSec) * prev.bpm / 60, bpm: s.bpm });
    }
    return out;
  }

  function secToBeat(sec, segments, offsetSec) {
    const rel = sec - offsetSec;
    const segs = usableSegments(segments, offsetSec);
    const s = segs.filter(x => x.relSec <= rel).pop() || segs[0];
    return s.beat + (rel - s.relSec) * s.bpm / 60;
  }

  // Posiciones en unidades de 1/48 de pulso, ordenadas y sin repetir.
  function quantizeOnsets(onsetTimesSec, segments, offsetSec) {
    const positions = onsetTimesSec
      .map(t => Math.round(secToBeat(t, segments, offsetSec) * 48))
      .filter(p => p >= 0);
    return [...new Set(positions)].sort((a, b) => a - b);
  }

  function toBpmsString(segments, offsetSec) {
    if (!segments || !segments.length) return '0.000=120.000';
    return usableSegments(segments, offsetSec)
      .map(s => `${s.beat.toFixed(3)}=${s.bpm.toFixed(3)}`)
      .join(',');
  }

  const api = { secToBeat, quantizeOnsets, toBpmsString };
  if (typeof window !== 'undefined') window.SmTempo = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
