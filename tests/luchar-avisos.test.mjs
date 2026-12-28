import { describe, it, expect } from 'vitest';
import pkg from '../stepmania-web/js/luchar-avisos.js';
const { estadoCamara } = pkg;
const de = (x) => estadoCamara({ disponible: true, camaras: 1, permiso: 'prompt', ...x });

describe('estadoCamara', () => {
  it('distingue lista, pendiente de permiso, bloqueada, sin cámara y sin soporte', () => {
    expect(de({ permiso: 'granted' }).titulo).toBe('Cámara lista.');
    expect(de({}).estado).toBe('permiso');
    expect(de({ permiso: 'denied' }).titulo).toBe('Cámara bloqueada.');
    expect(de({ camaras: 0, permiso: 'granted' }).titulo).toBe('Sin cámara.');
    expect(de({ disponible: false }).estado).toBe('error');
  });
  it('si el navegador no dice el permiso, avisa de que lo pedirá', () => {
    expect(de({ permiso: null }).estado).toBe('permiso');
  });
});
