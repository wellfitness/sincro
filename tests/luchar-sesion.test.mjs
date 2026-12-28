import { describe, it, expect } from 'vitest';
import pkg from '../stepmania-web/js/luchar-sesion.js';
const { crearSesion } = pkg;

describe('partida con varias canciones', () => {
  it('recorre las canciones en orden y sabe cuál es la última', () => {
    const s = crearSesion({ ids: [7, 3], nivel: 'normal', jugador: 'Ana' });
    expect([s.actual(), s.proxima(), s.esUltima(), s.total]).toEqual([7, 3, false, 2]);
    expect(s.avanzar()).toBe(true);
    expect([s.actual(), s.proxima(), s.esUltima(), s.indice]).toEqual([3, null, true, 1]);
    expect(s.avanzar()).toBe(false);
    expect(s.actual()).toBeNull();
  });
  it('cada canción se queda con quien la jugó', () => {
    const s = crearSesion({ ids: [1, 2, 3], nivel: 'suave', jugador: 'Ana' });
    s.registrar({ titulo: 'A', puntos: 100, precision: 80, letra: 'B' }); s.avanzar();
    s.cambiarJugador('Leo');
    s.registrar({ titulo: 'B', puntos: 300, precision: 90, letra: 'A' }); s.avanzar();
    s.cambiarJugador('Ana');
    s.registrar({ titulo: 'C', puntos: 50, precision: 70, letra: 'B' });
    const r = s.resumen();
    expect(r.resultados.map((x) => x.jugador)).toEqual(['Ana', 'Leo', 'Ana']);
    expect(r.puntos).toBe(450);
    expect(r.precision).toBeCloseTo(80);
    expect(r.porJugador).toEqual([{ jugador: 'Leo', canciones: 1, puntos: 300 }, { jugador: 'Ana', canciones: 2, puntos: 150 }]);
  });
  it('una canción que no se puede abrir se salta y no entra en el resumen', () => {
    const s = crearSesion({ ids: [1, 2], nivel: 'normal', jugador: 'Ana' });
    s.avanzar(); s.registrar({ titulo: 'B', puntos: 10, precision: 50, letra: 'C' });
    expect(s.resumen().resultados.length).toBe(1);
  });
  it('aguanta una partida sin canciones', () => {
    const s = crearSesion({ ids: undefined, nivel: 'normal', jugador: 'Ana' });
    expect(s.actual()).toBeNull();
    expect(s.resumen()).toEqual({ resultados: [], puntos: 0, precision: 0, porJugador: [] });
  });
});
