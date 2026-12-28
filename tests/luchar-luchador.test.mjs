import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import pkg from '../stepmania-web/js/luchar-luchador.js';
import ajustes from '../stepmania-web/js/luchar-ajustes.js';
const { FIGURAS, HOJAS, SIN_FIGURA, esLuchador, medirTalla, suavizar, articular, GUARDIA } = pkg;

// Persona de pie, de frente y con los brazos caídos, como la da el juego: 100 entre hombros y 152 de tronco.
const persona = (cambios = {}, { x = 640, y = 200, talla = 1 } = {}) => {
  const par = { 7: [-20, -58], 11: [-50, 0], 13: [-62, 75], 15: [-66, 145], 19: [-66, 160], 23: [-28, 152], 25: [-34, 272], 27: [-38, 386], 31: [-48, 408] };
  const p = Array.from({ length: 33 }, () => ({ x, y, v: 1 }));
  p[0] = { x, y: y - 53 * talla, v: 1 };
  for (const k in par) { const [a, b] = par[k]; p[k] = { x: x + a * talla, y: y + b * talla, v: 1 }; p[+k + 1] = { x: x - a * talla, y: y + b * talla, v: 1 }; }
  for (const k in cambios) p[k] = { ...p[k], ...cambios[k] };
  return p;
};
const pieza = (l, nombre, lado) => l.find((q) => q.pieza === nombre && (lado === undefined || q.lado === lado));
const todas = ['luchador', 'luchadora'];

describe('figuras que se pueden elegir', () => {
  it('ofrece los dos luchadores y la imagen de la cámara', () => {
    expect(FIGURAS.map((f) => f.id)).toEqual(['luchador', 'luchadora', 'camara']);
    expect(SIN_FIGURA).toBe('camara');
    expect(todas.every(esLuchador)).toBe(true);
    for (const no of ['camara', '', undefined, 'toString']) expect(esLuchador(no)).toBe(false);
  });
  it('los ajustes admiten exactamente esas', () => {
    const store = {};
    globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
    for (const { id } of FIGURAS) { ajustes.guardarAjuste('figura', id); expect(ajustes.leerAjustes().figura).toBe(id); }
    for (const malo of ['otra', 3, null]) { store[ajustes.CLAVE] = JSON.stringify({ figura: malo }); expect(ajustes.leerAjustes().figura).toBe('luchador'); }
  });
  it('cada luchador tiene su hoja con todas las piezas', () => {
    for (const id of todas) {
      expect(existsSync(`stepmania-web/img/luchar-${id}.webp`)).toBe(true);
      for (const n of ['torso', 'cabeza', 'brazo', 'antebrazo', 'mano', 'muslo', 'espinilla', 'pie']) expect(HOJAS[id][n].r).toHaveLength(4);
    }
  });
});

describe('talla', () => {
  it('sale del tamaño del cuerpo en pantalla', () => {
    expect(medirTalla(persona(), null)).toBeCloseTo(1, 2);
    expect(medirTalla(persona({}, { talla: 1.5 }), null)).toBeCloseTo(1.5, 2);
  });
  it('cambia poco a poco y no se dispara con puntos raros', () => {
    const t = medirTalla(persona({}, { talla: 2 }), 1);
    expect(t).toBeGreaterThan(1); expect(t).toBeLessThan(1.5);
    expect(medirTalla(persona({}, { talla: 0.01 }), null)).toBeGreaterThanOrEqual(0.5);
    expect(medirTalla(persona({}, { talla: 20 }), null)).toBeLessThanOrEqual(3);
  });
});

describe('suavizar los puntos', () => {
  it('amortigua el temblor pero sigue un golpe rápido', () => {
    const antes = persona(), quieto = suavizar(antes, persona({ 15: { x: antes[15].x + 4 } }), 1);
    expect(quieto[15].x - antes[15].x).toBeLessThan(3);
    const golpe = suavizar(antes, persona({ 15: { x: antes[15].x - 150 } }), 1);
    expect(golpe[15].x).toBeCloseTo(antes[15].x - 150, 5);
  });
  it('un brazo que no se ve se queda como estaba y acompaña al cuerpo', () => {
    const antes = persona(), ahora = persona({}, { x: 740 });
    ahora[15] = { x: 0, y: 0, v: 0.1 };
    const s = suavizar(antes, ahora, 1);
    expect(s[15].x - s[13].x).toBeCloseTo(antes[15].x - antes[13].x, 5);
    expect(s[15].y - s[13].y).toBeCloseTo(antes[15].y - antes[13].y, 5);
  });
  it('sin postura anterior usa la nueva', () => { const p = persona(); expect(suavizar(null, p, 1)[15].x).toBe(p[15].x); });
});

describe('colocar las piezas', () => {
  it('la mano queda en la muñeca de quien juega, con cualquier talla', () => {
    for (const id of todas) for (const talla of [0.7, 1, 1.6]) {
      const p = persona({}, { talla }), l = articular(p, HOJAS[id], talla);
      for (const i of [0, 1]) { const m = pieza(l, 'mano', i); expect(m.x).toBeCloseTo(p[15 + i].x, 5); expect(m.y).toBeCloseTo(p[15 + i].y, 5); }
    }
  });
  it('están las catorce piezas y los brazos van por delante del tronco', () => {
    const l = articular(persona(), HOJAS.luchador, 1), n = l.map((q) => q.pieza);
    expect(new Set(l.map((q) => q.pieza + (q.lado ?? ''))).size).toBe(14);
    expect(n.indexOf('brazo')).toBeGreaterThan(n.indexOf('torso'));
    expect(n.indexOf('torso')).toBeGreaterThan(n.indexOf('muslo'));
  });
  it('un muslo levantado pasa por delante del tronco', () => {
    const l = articular(persona({ 25: { x: 560, y: 330 }, 27: { x: 560, y: 440 } }), HOJAS.luchador, 1);
    const orden = l.map((q) => q.pieza + (q.lado ?? ''));
    expect(orden.lastIndexOf('muslo0')).toBeGreaterThan(orden.indexOf('torso'));
    expect(orden.lastIndexOf('muslo1')).toBeLessThan(orden.indexOf('torso'));
  });
  it('un puñetazo hacia la cámara agranda el puño', () => {
    const lejos = pieza(articular(persona(), HOJAS.luchador, 1), 'mano', 0);
    const cerca = pieza(articular(persona({ 13: { x: 590, y: 215 }, 15: { x: 592, y: 222 } }), HOJAS.luchador, 1), 'mano', 0);
    expect(cerca.ancho).toBeGreaterThan(lejos.ancho * 1.2);
  });
  it('de perfil el tronco se estrecha y los hombros no se colocan uno encima del otro', () => {
    const p = persona({ 11: { x: 636, y: 190 }, 12: { x: 644, y: 212 } });
    const l = articular(p, HOJAS.luchador, 1), t = pieza(l, 'torso'), a = pieza(l, 'brazo', 0), b = pieza(l, 'brazo', 1);
    expect(t.ancho).toBeLessThan(pieza(articular(persona(), HOJAS.luchador, 1), 'torso').ancho * 0.7);
    expect(Math.abs(a.y - b.y)).toBeLessThan(Math.abs(a.x - b.x));
  });
  it('nunca da medidas imposibles, ni con todos los puntos juntos', () => {
    const p = Array.from({ length: 33 }, () => ({ x: 640, y: 300, v: 0 }));
    for (const id of todas) for (const q of articular(p, HOJAS[id], 1)) for (const v of [q.x, q.y, q.giro, q.largo, q.ancho]) expect(Number.isFinite(v)).toBe(true);
  });
  it('la postura del menú es una persona entera', () => {
    expect(GUARDIA).toHaveLength(33);
    expect(articular(GUARDIA, HOJAS.luchadora, 1)).toHaveLength(14);
  });
});
