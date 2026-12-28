import { describe, it, expect } from 'vitest';
import pkg from '../stepmania-web/js/luchar-escenarios.js';
const { ESCENARIOS, escenario, siguienteEscenario } = pkg;

describe('escenario de cada canción', () => {
  it('en sorpresa salen los seis antes de repetir y nunca dos seguidos', () => {
    for (let vuelta = 0; vuelta < 200; vuelta++) {
      let estado = {}; const salen = [];
      for (let i = 0; i < 18; i++) { estado = siguienteEscenario(estado); salen.push(estado.id); }
      for (let i = 0; i < 18; i += 6) expect(new Set(salen.slice(i, i + 6)).size).toBe(6);
      expect(salen.every((id, i) => !i || id !== salen[i - 1])).toBe(true);
    }
  });
  it('con uno fijo sale siempre ese y no gasta la baraja', () => {
    expect(siguienteEscenario({ elegido: 'feria', quedan: ['dojo'], ultimo: 'feria' })).toEqual({ id: 'feria', quedan: ['dojo'], ultimo: 'feria' });
  });
  it('aguanta ajustes dañados y un azar en el límite', () => {
    const ids = ESCENARIOS.map((e) => e.id);
    for (const malo of [{ quedan: null }, { quedan: ['x', 3] }, { elegido: 'x', quedan: ['dojo'], ultimo: 'dojo' }, undefined]) expect(ids).toContain(siguienteEscenario(malo, () => 1).id);
    expect(escenario('x').id).toBe('puerto');
  });
});
