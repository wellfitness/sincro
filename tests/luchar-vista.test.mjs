import { describe, it, expect } from 'vitest';
import pkg from '../stepmania-web/js/luchar-vista.js';
const { calcularVista } = pkg;

describe('vista a pantalla completa', () => {
  it('en 16:9 la zona de juego llena la pantalla', () => {
    expect(calcularVista({ ancho: 1920, alto: 1080 })).toEqual({ w: 1920, h: 1080, escala: 1.5, dx: 0, dy: 0, izq: 0, arriba: 0, visibleW: 1280, visibleH: 720 });
  });
  it('en una pantalla más ancha sobra sitio a los lados y nada queda sin cubrir', () => {
    const v = calcularVista({ ancho: 2000, alto: 720 });
    expect(v.escala).toBe(1);
    expect([v.izq, v.visibleW, v.arriba, v.visibleH]).toEqual([-360, 2000, 0, 720]);
  });
  it('en una más alta sobra arriba y abajo', () => {
    const v = calcularVista({ ancho: 1280, alto: 1024 });
    expect([v.arriba, v.visibleH, v.izq, v.visibleW]).toEqual([-152, 1024, 0, 1280]);
  });
  it('respeta la densidad de la pantalla hasta el tope de píxeles', () => {
    expect(calcularVista({ ancho: 1280, alto: 720, dpr: 1.5 }).w).toBe(1920);
    const v = calcularVista({ ancho: 1920, alto: 1080, dpr: 2 });
    expect([v.w, v.h]).toEqual([2560, 1440]);
  });
  it('aguanta un tamaño vacío', () => {
    const v = calcularVista({ ancho: 0, alto: 0 });
    expect(Object.values(v).every(Number.isFinite)).toBe(true);
  });
});
