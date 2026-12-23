import { describe, it, expect } from 'vitest';
import ht from '../stepmania-web/js/hold-ticks.js';
const step = o => ht.advanceHoldTicks({ lastTickAt: 10, interval: 0.125, audioTime: 11, endTime: 12, pressed: true, award: true, ...o });
describe('HoldTicks.advanceHoldTicks', () => {
  it('cobra cada intervalo con el panel pisado', () => {
    expect(step()).toEqual({ lastTickAt: 11, ticks: 8 });
  });
  it('sin pisar avanza el reloj y no cobra (M-12)', () => {
    expect(step({ pressed: false })).toEqual({ lastTickAt: 11, ticks: 0 });
  });
  it('al repisar solo cobra desde ese momento', () => {
    const suelto = step({ pressed: false });
    expect(step({ lastTickAt: suelto.lastTickAt, audioTime: 11.25 })).toEqual({ lastTickAt: 11.25, ticks: 2 });
  });
  it('el primer fotograma tras un golpe tardío no cobra lo anterior', () => {
    expect(step({ audioTime: 10.25, award: false })).toEqual({ lastTickAt: 10.25, ticks: 0 });
  });
  it('no pasa del final de la nota', () => {
    expect(step({ audioTime: 20, endTime: 10.5 })).toEqual({ lastTickAt: 10.5, ticks: 4 });
  });
});
