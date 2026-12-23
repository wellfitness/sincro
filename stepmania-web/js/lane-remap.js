// ============================================================================
//  LANE-REMAP — reparto de las flechas de una partitura a 4, 6 u 8 carriles.
//  Respeta la coreografía: cada paso conserva su lado del cuerpo, un salto
//  nunca cae en una sola flecha y la misma canción sale siempre igual.
//  Con `randomize` reparte al azar sin romper saltos ni notas largas.
// ============================================================================
(function () {
  const SOURCE_ROLES = {
    4: ['left', 'down', 'up', 'right'],
    6: ['left', 'upLeft', 'down', 'up', 'upRight', 'right'],
    8: ['left', 'down', 'up', 'right', 'upLeft', 'upRight', 'downLeft', 'downRight']
  };
  const CANDIDATES = {
    left:      ['left', 'up', 'down', 'right'],
    right:     ['right', 'down', 'up', 'left'],
    up:        ['up', 'down', 'left', 'right'],
    down:      ['down', 'up', 'right', 'left'],
    upLeft:    ['upLeft', 'downLeft', 'left', 'up', 'down', 'right'],
    downLeft:  ['downLeft', 'upLeft', 'left', 'down', 'up', 'right'],
    upRight:   ['upRight', 'downRight', 'right', 'up', 'down', 'left'],
    downRight: ['downRight', 'upRight', 'right', 'down', 'up', 'left']
  };
  // Una partitura de 4 carriles jugada en Solo o Full reparte los laterales.
  const EXPAND = { left: ['left', 'upLeft', 'downLeft'], right: ['right', 'upRight', 'downRight'] };

  function sideOf(role) {
    return /left$/i.test(role) ? 'L' : /right$/i.test(role) ? 'R' : 'P';
  }

  function remapNotes(notes, sourceLanes, targetRoles, opts = {}) {
    const src = SOURCE_ROLES[sourceLanes];
    if (!src) throw new Error('Número de carriles no admitido: ' + sourceLanes);
    const rng = opts.randomize ? (opts.rng || Math.random) : null;
    const index = new Map(targetRoles.map((r, i) => [r, i]));
    const expand = sourceLanes === 4 && targetRoles.length > 4;
    const count = { left: 0, right: 0 };
    const isLate = n => n.type === 'mine' || n.type === 'fake';

    const rows = new Map();
    for (const n of notes) {
      if (!rows.has(n.beat)) rows.set(n.beat, []);
      rows.get(n.beat).push(n);
    }
    const heldUntil = new Array(targetRoles.length).fill(-Infinity);
    let prevSrc = -1, prevDst = -1;
    const out = [];

    for (const beat of [...rows.keys()].sort((a, b) => a - b)) {
      // Primero los pasos y, entre ellos, los que ya tienen su carril en el destino.
      const row = rows.get(beat).slice().sort((x, y) =>
        (isLate(x) - isLate(y))
        || ((index.has(src[y.lane]) ? 1 : 0) - (index.has(src[x.lane]) ? 1 : 0))
        || (x.lane - y.lane));
      const steps = row.filter(n => !isLate(n));
      const used = new Set();
      let lastSrc = -1, lastDst = -1;

      for (const n of row) {
        const role = src[n.lane];
        let options;
        if (rng) {
          options = targetRoles.map((_, i) => i);
        } else {
          let roles = CANDIDATES[role].filter(r => index.has(r));
          if (expand && !isLate(n) && EXPAND[role]) {
            const cycle = EXPAND[role].filter(r => index.has(r));
            const first = cycle[count[role]++ % cycle.length];
            roles = [first, ...roles.filter(r => r !== first)];
          }
          options = roles.map(r => index.get(r));
        }
        const free = options.filter(i => !used.has(i) && heldUntil[i] < beat);
        if (!free.length) continue; // sin carril libre, la nota se descarta

        let dst = free[0];
        if (rng) {
          dst = free[Math.floor(rng() * free.length)];
        } else if (steps.length === 1 && !isLate(n) && dst === prevDst && n.lane !== prevSrc) {
          // Dos pasos distintos no acaban seguidos en la misma flecha.
          const side = sideOf(role);
          const alt = free.find(i => {
            const s = sideOf(targetRoles[i]);
            return i !== prevDst && (side === 'P' || s === 'P' || s === side);
          });
          if (alt !== undefined) dst = alt;
        }
        used.add(dst);
        if (n.endBeat != null) heldUntil[dst] = n.endBeat;
        if (!isLate(n)) { lastSrc = n.lane; lastDst = dst; }
        out.push({ ...n, lane: dst });
      }
      if (steps.length === 1) { prevSrc = lastSrc; prevDst = lastDst; }
      else if (steps.length > 1) { prevSrc = prevDst = -1; }
    }
    return out;
  }

  const api = { SOURCE_ROLES, remapNotes };
  if (typeof window !== 'undefined') window.LaneRemap = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
