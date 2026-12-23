import { describe, it, expect } from 'vitest';
import gc from '../stepmania-web/js/gh-chart.js';
describe('Star Power por frase (G-08)', () => {
  const frase = () => gc.buildSpPhrases([{ startTick: 100, endTick: 200 }, { startTick: 900, endTick: 950 }], [{ tick: 100 }, { tick: 150 }, { tick: 300 }]);
  it('cuenta solo las notas jugables y descarta frases vacías', () => {
    expect(frase()).toEqual([{ startTick: 100, endTick: 200, hits: 0, failed: false, noteCount: 2 }]);
  });
  it('da 0,5 al completar la frase entera', () => {
    const p = frase();
    expect([gc.registerSpNote(p, 100, true), gc.registerSpNote(p, 150, true)]).toEqual([0, 0.5]);
  });
  it('un fallo dentro de la frase la anula', () => {
    const p = frase();
    expect([gc.registerSpNote(p, 100, false), gc.registerSpNote(p, 150, true)]).toEqual([0, 0]);
  });
  it('una nota fuera de frase no da nada', () => {
    expect(gc.registerSpNote(frase(), 300, true)).toBe(0);
  });
});
