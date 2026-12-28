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
      opciones: { patadas: true, esquivar: true, agacharse: true, saltar: true, trampas: true }, cancionId: null,
      desfase: 0, juez: 'j5', anticipacion: 1.8, espejo: false, orden: 'titulo-asc', filtroNivel: '' });
  });
  it('acepta los ajustes nuevos dentro de su rango', () => {
    store[CLAVE] = JSON.stringify({ desfase: -120, juez: 'j7', anticipacion: 2.5, espejo: true, orden: 'bpm-desc', filtroNivel: 'intenso' });
    const a = leerAjustes();
    expect(a.desfase).toBe(-120);
    expect(a.juez).toBe('j7');
    expect(a.anticipacion).toBe(2.5);
    expect(a.espejo).toBe(true);
    expect(a.orden).toBe('bpm-desc');
    expect(a.filtroNivel).toBe('intenso');
  });
  it('descarta los ajustes nuevos que no valen', () => {
    store[CLAVE] = JSON.stringify({ desfase: 9999, juez: 'j9', anticipacion: -1, espejo: 'sí', orden: 42, filtroNivel: 'experto' });
    const a = leerAjustes();
    expect(a.desfase).toBe(0);
    expect(a.juez).toBe('j5');
    expect(a.anticipacion).toBe(1.8);
    expect(a.espejo).toBe(false);
    expect(a.orden).toBe('titulo-asc');
    expect(a.filtroNivel).toBe('');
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
