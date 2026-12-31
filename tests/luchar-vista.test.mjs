import { describe, it, expect } from 'vitest';
import pkg from '../stepmania-web/js/luchar-vista.js';
const { calcularVista, FIGURA, ENTERA, encuadreDe, colocarCamara, techoDianas } = pkg;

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

describe('encuadre del cuerpo entero', () => {
  // Persona de pie. `alto` y `pie` en partes de la imagen, `x` el centro.
  const persona = ({ x = 0.5, alto = 0.7, pie = 0.95 } = {}) => {
    const y = (k) => pie - k * alto, p = Array.from({ length: 33 }, () => ({ x, y: y(0.5), visibility: 1 }));
    p[0].y = y(0.93); [11, 12].forEach((i) => { p[i].y = y(0.82); }); [23, 24].forEach((i) => { p[i].y = y(0.52); });
    [25, 26].forEach((i) => { p[i].y = y(0.28); }); [27, 28].forEach((i) => { p[i].y = y(0.05); }); [29, 30, 31, 32].forEach((i) => { p[i].y = y(0); });
    return p;
  };
  const video = { ancho: 1280, alto: 720 };
  const enPantalla = (q, r) => ({ x: 1280 - (r.x + q.x * r.w), y: r.y + q.y * r.h });
  it('sin cuerpo entero la cámara llena la zona de juego, apoyada en el suelo', () => {
    expect(colocarCamara(video, ENTERA, 720)).toEqual({ x: 0, y: 0, w: 1280, h: 720 });
    expect(colocarCamara({ ancho: 640, alto: 480 }, ENTERA, 860)).toEqual({ x: 0, y: -100, w: 1280, h: 960 });
  });
  for (const [caso, datos] of [['cerca', { alto: 0.88 }], ['lejos y a un lado', { alto: 0.5, x: 0.3, pie: 0.8 }]]) {
    it('de ' + caso + ' queda entera, centrada y del mismo tamaño', () => {
      const p = persona(datos), r = colocarCamara(video, encuadreDe(p, video), 720);
      expect(enPantalla(p[11], r).x).toBeCloseTo(640);
      expect(enPantalla(p[31], r).y).toBeCloseTo(720 - FIGURA.pie);
      const coronilla = datos.alto && enPantalla({ x: 0, y: p[31].y - datos.alto }, r).y;
      expect(Math.abs(720 - FIGURA.pie - coronilla - FIGURA.alto)).toBeLessThan(25);
    });
  }
  it('con un luchador queda más baja, con los pies en el mismo sitio', () => {
    const p = persona({ alto: 0.88 }), r = colocarCamara(video, encuadreDe(p, video, FIGURA.altoLuchador), 720);
    expect(FIGURA.altoLuchador).toBeLessThan(FIGURA.alto);
    expect(enPantalla(p[31], r).y).toBeCloseTo(720 - FIGURA.pie);
    expect(Math.abs(720 - FIGURA.pie - enPantalla({ x: 0, y: p[31].y - 0.88 }, r).y - FIGURA.altoLuchador)).toBeLessThan(25);
  });
  for (const [quien, alto] of [['tu imagen', FIGURA.alto], ['un luchador', FIGURA.altoLuchador]]) {
    it('llenando el 92 % de la cámara, con ' + quien + ' la imagen llega hasta las dianas de arriba', () => {
      const p = persona({ alto: 0.92, pie: 0.985 }), r = colocarCamara(video, encuadreDe(p, video, alto), 720);
      expect(r.y).toBeLessThan(techoDianas(alto) - 20);
    });
  }
  it('en una ventana más alta también se puede empezar llenando el 92 % de la cámara', () => {
    for (const suelo of [720, 840, 946]) {
      const p = persona({ alto: 0.92, pie: 0.985 }), r = colocarCamara(video, encuadreDe(p, video), suelo);
      expect(r.y).toBeLessThan(techoDianas(FIGURA.alto, suelo) - 20);
    }
  });
  it('las dianas de arriba bajan con la figura y con tu imagen siguen donde estaban', () => {
    expect(techoDianas(FIGURA.alto)).toBe(138);
    const sobre = (alto) => (720 - FIGURA.pie - techoDianas(alto)) / alto;
    expect(sobre(FIGURA.altoLuchador)).toBeCloseTo(sobre(FIGURA.alto));
  });
  it('si no se ven los pies, o se salen de la imagen, no hay encuadre', () => {
    const sin = persona(); sin[27].visibility = 0.2;
    expect(encuadreDe(sin, video)).toBeNull();
    expect(encuadreDe(persona({ pie: 1.1 }), video)).toBeNull();
  });
  it('muy lejos no amplía sin límite y lo dice', () => {
    expect(encuadreDe(persona({ alto: 0.2 }), video)).toMatchObject({ k: FIGURA.zoomMax, lejos: true });
    expect(encuadreDe(persona(), video).lejos).toBe(false);
  });
});
