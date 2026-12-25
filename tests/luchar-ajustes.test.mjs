import { describe, it, expect, beforeEach } from 'vitest';
import pkg from '../stepmania-web/js/luchar-ajustes.js';
const { leerAjustes, guardarAjuste, CLAVE } = pkg;

const store = {};
globalThis.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; }
};

describe('ajustes de Luchar', () => {
  beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; });
  it('empieza con los valores por defecto', () => {
    expect(leerAjustes()).toEqual({ retraso: 0.09, delegado: '', nombre: '', nivel: 'normal',
      opciones: { patadas: true, esquivar: true, agacharse: true, saltar: true, trampas: true }, cancionId: null });
  });
  it('conserva lo guardado al cambiar un ajuste', () => {
    guardarAjuste('retraso', 0.12);
    guardarAjuste('nombre', 'Elena');
    expect(leerAjustes().retraso).toBe(0.12);
    expect(leerAjustes().nombre).toBe('Elena');
  });
  it('empieza de cero si lo guardado está dañado', () => {
    for (const malo of ['{', 'null', '[]', '"x"', '{"opciones":null}']) {
      store[CLAVE] = malo;
      expect(leerAjustes().opciones.patadas).toBe(true);
    }
  });
  it('no revienta si localStorage no deja escribir', () => {
    const previo = globalThis.localStorage;
    globalThis.localStorage = { getItem: () => null, setItem: () => { throw new Error('lleno'); } };
    expect(() => guardarAjuste('retraso', 0.2)).not.toThrow();
    globalThis.localStorage = previo;
  });
});
