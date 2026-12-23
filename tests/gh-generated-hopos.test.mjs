import { describe, it, expect } from 'vitest';
import gc from '../stepmania-web/js/gh-chart.js';
describe('markGeneratedHopos (G-02)', () => {
  const n = (tick, ...frets) => ({ tick, frets, sustain: 0 });
  it('marca sueltas a media corchea del pulso con otro traste', () => {
    const out = gc.markGeneratedHopos([n(0, 0), n(96, 1), n(192, 2), n(288, 2), n(480, 3), n(672, 1)], 192);
    expect(out.map(x => !!x.forceFlip)).toEqual([false, true, false, false, false, false]);
  });
  it('no marca acordes, trastes contenidos ni HOPO naturales', () => {
    const out = gc.markGeneratedHopos([n(0, 0, 1), n(96, 1), n(192, 0), n(288, 1, 2), n(384, 3), n(432, 4)], 192);
    expect(out.some(x => x.forceFlip)).toBe(false);
  });
  it('el motor las lee como HOPO y no cambia el número de notas', () => {
    const out = gc.markGeneratedHopos([n(0, 0), n(96, 1)], 192);
    gc.annotateHopos(out, 65);
    expect(out.map(x => x.isHopo)).toEqual([false, true]);
  });
});
