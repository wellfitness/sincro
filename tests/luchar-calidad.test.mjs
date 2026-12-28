import { describe, it, expect } from 'vitest';
import pkg from '../stepmania-web/js/luchar-calidad.js';
const { calidad, siguienteCalidad } = pkg;

describe('calidad del detector', () => {
  it('un valor desconocido se queda en la media', () => {
    for (const malo of ['', null, undefined, 'x']) expect(calidad(malo).id).toBe('media');
  });
  it('baja si tarda más de 50 ms y en la última se queda', () => {
    expect(siguienteCalidad('alta', 66)).toBe('media');
    expect(siguienteCalidad('media', 46)).toBe('media');
    expect(siguienteCalidad('media', 105)).toBe('rapida');
    expect(siguienteCalidad('rapida', 200)).toBe('rapida');
  });
  it('sube si va sobrado, pero no a una que ya se ha probado', () => {
    expect(siguienteCalidad('media', 15)).toBe('alta');
    expect(siguienteCalidad('media', 15, ['alta'])).toBe('media');
    expect(siguienteCalidad('alta', 10)).toBe('alta');
  });
  it('sin una medida válida no cambia', () => {
    for (const ms of [NaN, 0, -1, undefined]) expect(siguienteCalidad('media', ms)).toBe('media');
  });
});
