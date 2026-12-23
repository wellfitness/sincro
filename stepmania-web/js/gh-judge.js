// ============================================================================
//  GH-JUDGE — qué nota acierta la guitarra en cada fotograma.
//  Márgenes de YARG.Core: 50 ms entre rasgueo y traste y un rasgueo
//  perdonado durante los 80 ms posteriores a una HOPO tocada con el traste.
// ============================================================================
(function () {
  const WINDOW = 0.135, STRUM_LENIENCY = 0.050, HOPO_LENIENCY = 0.080;
  function fretsMatchNote(noteFrets, held) {
    if (noteFrets.length === 1) {
      if (noteFrets[0] === 7) return !held.some(Boolean);
      const M = noteFrets[0];
      return held[M] && !held.some((h, i) => h && i > M);
    }
    return held.every((h, i) => !!h === noteFrets.includes(i));
  }
  function createInputState() { return { pendingStrumAt: null, hopoLeniencyUntil: -Infinity }; }
  function stepInput(state, { t, strum, held, prevHeld, notes, nextIdx, combo }) {
    const result = { hit: null, skipped: [], overstrums: 0 };
    if (state.pendingStrumAt !== null && t - state.pendingStrumAt > STRUM_LENIENCY) {
      state.pendingStrumAt = null;
      result.overstrums++;
    }
    const candidates = [];
    for (let i = nextIdx; i < notes.length; i++) {
      if (notes[i].time - t > WINDOW) break;
      if (!notes[i].judged && t - notes[i].time <= WINDOW) candidates.push(i);
    }
    if (strum) {
      if (t <= state.hopoLeniencyUntil) {
        state.hopoLeniencyUntil = -Infinity; // un solo rasgueo perdonado
      } else if (candidates.length) {
        if (state.pendingStrumAt !== null) result.overstrums++;
        state.pendingStrumAt = t;
      }
    }
    if (!candidates.length) return result;
    // Con combo solo cuenta la primera nota. Sin combo se puede saltar.
    const comboNow = result.overstrums ? 0 : combo;
    const reachable = comboNow > 0 ? candidates.slice(0, 1) : candidates;
    const changed = held.some((h, i) => h !== prevHeld[i]);
    const strummed = state.pendingStrumAt !== null;
    for (const i of reachable) {
      const n = notes[i];
      if (!fretsMatchNote(n.frets, held)) continue;
      const byFret = changed && (n.isTap || (n.isHopo && comboNow > 0));
      if (!strummed && !byFret) continue;
      result.hit = i;
      result.skipped = candidates.slice(0, candidates.indexOf(i));
      state.pendingStrumAt = null;
      state.hopoLeniencyUntil = strummed ? -Infinity : t + HOPO_LENIENCY;
      break;
    }
    return result;
  }
  const api = { WINDOW, STRUM_LENIENCY, HOPO_LENIENCY, fretsMatchNote, createInputState, stepInput };
  if (typeof window !== 'undefined') window.GhJudge = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
