import { describe, it, expect, beforeEach } from 'vitest';
import pkg from '../stepmania-web/js/luchar-ajustes.js';
import escenarios from '../stepmania-web/js/luchar-escenarios.js';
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
      desfase: 0, juez: 'j5', anticipacion: 1.8, espejo: false, orden: 'titulo-asc', filtroNivel: '',
      escenario: 'sorpresa', barajaEscenarios: { quedan: [], ultimo: '' }, sonidoGolpes: 40,
      calidad: 'auto', calidadAuto: 'media', figura: 'luchador' });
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
  it('guarda el volumen de los golpes entre 0 y 100', () => {
    for (const v of [0, 65, 100]) { guardarAjuste('sonidoGolpes', v); expect(leerAjustes().sonidoGolpes).toBe(v); }
    for (const malo of [-1, 101, 'alto', {}]) {
      store[CLAVE] = JSON.stringify({ sonidoGolpes: malo });
      expect(leerAjustes().sonidoGolpes).toBe(40);
    }
  });
  it('guarda la calidad de la cámara y descarta la que no existe', () => {
    for (const v of ['auto', 'alta', 'media', 'rapida']) { guardarAjuste('calidad', v); expect(leerAjustes().calidad).toBe(v); }
    for (const v of ['alta', 'media', 'rapida']) { guardarAjuste('calidadAuto', v); expect(leerAjustes().calidadAuto).toBe(v); }
    for (const malo of ['ultra', 3, null, {}]) {
      store[CLAVE] = JSON.stringify({ calidad: malo, calidadAuto: malo });
      expect(leerAjustes().calidad).toBe('auto');
      expect(leerAjustes().calidadAuto).toBe('media');
    }
    store[CLAVE] = JSON.stringify({ calidadAuto: 'auto' });
    expect(leerAjustes().calidadAuto).toBe('media');
  });
  it('recuerda el escenario elegido y los que quedan por salir', () => {
    for (const id of [escenarios.SORPRESA, ...escenarios.ESCENARIOS.map((e) => e.id)]) {
      guardarAjuste('escenario', id);
      expect(leerAjustes().escenario).toBe(id);
    }
    guardarAjuste('barajaEscenarios', { quedan: ['feria', 'dojo'], ultimo: 'puerto' });
    expect(leerAjustes().barajaEscenarios).toEqual({ quedan: ['feria', 'dojo'], ultimo: 'puerto' });
  });
  it('descarta un escenario o una baraja que no valen', () => {
    for (const malo of ['azotea', 3, null, {}]) {
      store[CLAVE] = JSON.stringify({ escenario: malo });
      expect(leerAjustes().escenario).toBe('sorpresa');
    }
    for (const mala of ['x', null, [], { quedan: 'feria', ultimo: 7 }, { quedan: ['azotea', 3, null], ultimo: 'azotea' }]) {
      store[CLAVE] = JSON.stringify({ barajaEscenarios: mala });
      expect(leerAjustes().barajaEscenarios).toEqual({ quedan: [], ultimo: '' });
    }
    store[CLAVE] = JSON.stringify({ barajaEscenarios: { quedan: ['feria', 'x', 'feria', 'dojo'], ultimo: 'dojo' } });
    expect(leerAjustes().barajaEscenarios).toEqual({ quedan: ['feria', 'dojo'], ultimo: 'dojo' });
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
