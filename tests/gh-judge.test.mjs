import { describe, it, expect } from 'vitest';
import gj from '../stepmania-web/js/gh-judge.js';
const H = (...f) => [0, 1, 2, 3, 4].map(i => f.includes(i));
const note = (time, frets, extra = {}) => ({ time, frets, judged: false, isHopo: false, isTap: false, ...extra });
function run(notes, frames, combo = 20) {
  const state = gj.createInputState();
  let prevHeld = H();
  return frames.map(([t, held, strum = false]) => {
    const r = gj.stepInput(state, { t, strum, held, prevHeld, notes, nextIdx: 0, combo });
    prevHeld = held;
    if (r.hit !== null) notes[r.hit].judged = true;
    return r;
  });
}
const NADA = { hit: null, skipped: [], overstrums: 0 };
describe('GhJudge.stepInput', () => {
  it('rasgueo con el traste puesto acierta', () => {
    expect(run([note(1, [0])], [[1, H(0), true]])[0]).toEqual({ hit: 0, skipped: [], overstrums: 0 });
  });
  it('rasgueo 40 ms antes del traste también acierta (G-01)', () => {
    const r = run([note(1, [0])], [[1, H(), true], [1.04, H(0)]]);
    expect(r[0]).toEqual(NADA);
    expect(r[1]).toEqual({ hit: 0, skipped: [], overstrums: 0 });
  });
  it('a los 60 ms sin traste corta el combo una sola vez', () => {
    const r = run([note(1, [0])], [[1, H(), true], [1.06, H()], [1.08, H()]]);
    expect(r.map(x => x.overstrums)).toEqual([0, 1, 0]);
  });
  it('dos rasgueos fallidos seguidos cuentan por separado', () => {
    const r = run([note(1, [0])], [[1, H(), true], [1.02, H(), true], [1.09, H()]]);
    expect(r.map(x => x.overstrums)).toEqual([0, 1, 1]);
  });
  it('perdona un rasgueo en los 80 ms siguientes a una HOPO (G-03)', () => {
    const notes = [note(1, [1], { isHopo: true }), note(1.1, [2])];
    const r = run(notes, [[1, H(1)], [1.05, H(1), true], [1.12, H(1)]]);
    expect(r[0].hit).toBe(0);
    expect(r[1]).toEqual(NADA);
    expect(r[2]).toEqual(NADA);
  });
  it('el segundo rasgueo ya no se perdona', () => {
    const notes = [note(1, [1], { isHopo: true }), note(1.1, [2])];
    const r = run(notes, [[1, H(1)], [1.03, H(1), true], [1.05, H(1), true], [1.11, H(1)]]);
    expect(r[3].overstrums).toBe(1);
  });
  it('la HOPO exige combo y cambio de traste', () => {
    expect(run([note(1, [1], { isHopo: true })], [[1, H(1)]], 0)[0]).toEqual(NADA);
    const state = gj.createInputState();
    expect(gj.stepInput(state, { t: 1, strum: false, held: H(1), prevHeld: H(1), notes: [note(1, [1], { isHopo: true })], nextIdx: 0, combo: 5 })).toEqual(NADA);
  });
  it('sin combo salta a la nota que encaja y marca las anteriores (M-19)', () => {
    const r = run([note(1, [0]), note(1.1, [2])], [[1.05, H(2), true]], 0);
    expect(r[0]).toEqual({ hit: 1, skipped: [0], overstrums: 0 });
  });
  it('con combo no salta', () => {
    expect(run([note(1, [0]), note(1.1, [2])], [[1.05, H(2), true]], 5)[0].hit).toBeNull();
  });
  it('rasguear sin notas cerca no penaliza', () => {
    const r = run([note(5, [0])], [[1, H(), true], [1.1, H()]]);
    expect(r).toEqual([NADA, NADA]);
  });
});
describe('GhJudge.fretsMatchNote', () => {
  it('suelta con anclaje, acorde exacto y nota abierta', () => {
    expect(gj.fretsMatchNote([2], H(0, 2))).toBe(true);
    expect(gj.fretsMatchNote([2], H(2, 3))).toBe(false);
    expect(gj.fretsMatchNote([0, 2], H(0, 2))).toBe(true);
    expect(gj.fretsMatchNote([0, 2], H(0, 1, 2))).toBe(false);
    expect(gj.fretsMatchNote([7], H())).toBe(true);
    expect(gj.fretsMatchNote([7], H(0))).toBe(false);
  });
});
