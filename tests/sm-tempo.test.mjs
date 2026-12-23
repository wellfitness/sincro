import { describe, it, expect } from 'vitest';
import st from '../stepmania-web/js/sm-tempo.js';
import parser from '../stepmania-web/js/parser.js';
const UNO = [{ timeSec: 0, bpm: 120 }];
const DOS = [{ timeSec: 0, bpm: 120 }, { timeSec: 60, bpm: 124 }];
describe('SmTempo', () => {
  it('con un tempo da lo mismo que antes', () => {
    expect(st.quantizeOnsets([0.5, 1, 1.5, 0.2], UNO, 0.5)).toEqual([0, 48, 96]);
    expect(st.toBpmsString(UNO, 0.5)).toBe('0.000=120.000');
  });
  it('escribe el cambio en su pulso', () => {
    expect(st.toBpmsString(DOS, 0.5)).toBe('0.000=120.000,119.000=124.000');
  });
  it('sin tramos usa 120', () => {
    expect(st.toBpmsString([], 0)).toBe('0.000=120.000');
  });
  it('cada flecha cae en su sonido también tras el cambio (A-01)', () => {
    const engine = parser.buildTimingEngine({ BPMS: st.toBpmsString(DOS, 0.5), OFFSET: '-0.500' }, {});
    for (const sec of [30, 60, 90, 120, 180]) {
      const [pos] = st.quantizeOnsets([sec], DOS, 0.5);
      expect(Math.abs(engine.beatToTime(pos / 48) - sec)).toBeLessThan(0.006);
    }
  });
});
