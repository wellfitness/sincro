import { describe, it, expect } from 'vitest';
import pkg from '../stepmania-web/js/luchar-radar.js';
const { ETIQUETAS, TOPES, calcularRadar, valoresDe } = pkg;

const CERO = { densidad: 0, intensidad: 0, patadas: 0, barreras: 0, trampas: 0 };
const coreo = (notas, barras = [], minas = []) => ({ notas, barras, minas });
const nota = (t, carril = 0) => ({ t, carril });
const barra = (t, tipo = 'agacharse') => ({ t, tipo, lado: tipo === 'objeto' ? 'puerta' : undefined });
const mina = (t, carril = 0) => ({ t, carril });

describe('radar de Luchar', () => {
  it('sin datos, o con duración o tempo que no valen, devuelve todo a cero', () => {
    expect(calcularRadar(coreo([]), 60, 120)).toEqual(CERO);
    expect(calcularRadar(null, 60, 120)).toEqual(CERO);
    expect(calcularRadar(coreo([nota(1)]), 0, 120)).toEqual(CERO);
    expect(calcularRadar(coreo([nota(1)]), 60, 0)).toEqual(CERO);
    expect(calcularRadar(coreo([nota(1)]), 60, 120).densidad).toBeGreaterThan(0);
  });

  it('mide la densidad de golpes y las patadas por segundo', () => {
    // Dos notas por segundo durante 60 s; una de cada cuatro es una patada.
    const notas = Array.from({ length: 120 }, (_, i) => nota(i * 0.5, i % 4 === 3 ? 4 : 0));
    const r = calcularRadar(coreo(notas), 60, 120);
    expect(r.densidad).toBeCloseTo(2 / TOPES.notasSeg, 5);
    expect(r.patadas).toBeCloseTo(0.5 / TOPES.patadasSeg, 5);
  });

  it('mide la intensidad como el pico de notas en una ventana de ocho pulsos', () => {
    // A 120 pulsos por minuto, ocho pulsos son 4 s: ocho notas seguidas y nada más.
    const notas = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((t) => nota(t));
    expect(calcularRadar(coreo(notas), 60, 120).intensidad).toBeCloseTo((8 / 4) / TOPES.notasSeg, 5);
    // Las mismas notas repartidas en 30 s no tienen pico.
    const repartidas = Array.from({ length: 8 }, (_, i) => nota(i * 4));
    expect(calcularRadar(coreo(repartidas), 60, 120).intensidad).toBeCloseTo((2 / 4) / TOPES.notasSeg, 5);
  });

  it('mide las barreras por minuto y las trampas por segundo', () => {
    const barras = Array.from({ length: 6 }, (_, i) => barra(i * 10));
    const minas = Array.from({ length: 15 }, (_, i) => mina(i * 4));
    const r = calcularRadar(coreo([nota(1)], barras, minas), 60, 120);
    expect(r.barreras).toBeCloseTo(6 / TOPES.barrerasMin, 5);
    expect(r.trampas).toBeCloseTo(0.25 / TOPES.trampasSeg, 5);
  });

  it('no cuenta dos veces una misma nota y nunca pasa de 1', () => {
    const muchas = Array.from({ length: 4000 }, (_, i) => nota(i * 0.01, i % 2 ? 4 : 0));
    const r = calcularRadar(coreo(muchas, Array.from({ length: 500 }, (_, i) => barra(i)), Array.from({ length: 500 }, (_, i) => mina(i))), 60, 120);
    expect(Object.values(r).every((v) => v >= 0 && v <= 1)).toBe(true);
    expect(r.densidad).toBe(1);
    expect(r.barreras).toBe(1);
    expect(r.trampas).toBe(1);
  });

  it('devuelve los cinco ejes en el orden de las etiquetas', () => {
    expect(ETIQUETAS).toEqual(['Densidad', 'Intensidad', 'Patadas', 'Barreras', 'Trampas']);
    expect(valoresDe({ densidad: 0.1, intensidad: 0.2, patadas: 0.3, barreras: 0.4, trampas: 0.5 })).toEqual([0.1, 0.2, 0.3, 0.4, 0.5]);
    expect(valoresDe(null)).toEqual([0, 0, 0, 0, 0]);
  });
});
