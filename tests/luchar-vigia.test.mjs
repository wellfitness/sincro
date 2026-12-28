import { describe, it, expect } from 'vitest';
import pkg from '../stepmania-web/js/luchar-vigia.js';
const { crearVigia, crearGestoPausa, crearLatido } = pkg;

describe('vigía del cuerpo', () => {
  it('avisa una sola vez al perderte 1,5 s y otra al volver 1 s', () => {
    const v = crearVigia();
    expect(v.mirar(0, true)).toBeNull();
    expect(v.mirar(1.4, false)).toBeNull();
    expect(v.mirar(1.5, false)).toBe('perdida');
    expect(v.mirar(3, false)).toBeNull();
    expect(v.mirar(4, true)).toBeNull();
    expect(v.mirar(4.9, true)).toBeNull();
    expect(v.mirar(5, true)).toBe('vuelta');
    expect(v.mirar(5.1, true)).toBeNull();
  });
  it('un parpadeo corto no cuenta y volver a perderte reinicia el regreso', () => {
    const v = crearVigia();
    v.mirar(0, true); v.mirar(1, false);
    expect(v.mirar(1.2, true)).toBeNull();
    expect(v.mirar(2.6, false)).toBeNull();
    expect(v.mirar(2.7, false)).toBe('perdida');
    v.mirar(3, true); v.mirar(3.5, false); v.mirar(3.6, true);
    expect(v.mirar(4.5, true)).toBeNull();
    expect(v.mirar(4.6, true)).toBe('vuelta');
  });
  it('ponerse de perfil para esquivar no cuenta como perderte', () => {
    const v = crearVigia();
    v.mirar(0, true);
    for (let t = 0.1; t < 3; t += 0.1) expect(v.mirar(t, false, true)).toBeNull();
    expect(v.mirar(3.5, false)).toBeNull();
  });
  it('la primera mirada no avisa aunque no se vea a nadie', () => {
    expect(crearVigia().mirar(100, false)).toBeNull();
  });
});

describe('gesto de pausa', () => {
  const cuerpo = { x: 640, y: 440, w: 230 };
  const cruz = [{ x: 720, y: 480 }, { x: 560, y: 480 }], guardia = [{ x: 560, y: 480 }, { x: 720, y: 480 }];
  it('pide los brazos en cruz 0,8 s y salta una vez por gesto', () => {
    const g = crearGestoPausa();
    expect(g.mirar(0, cruz, cuerpo)).toBe(false);
    expect(g.progreso(0.4)).toBeCloseTo(0.5);
    expect(g.mirar(0.79, cruz, cuerpo)).toBe(false);
    expect(g.mirar(0.8, cruz, cuerpo)).toBe(true);
    expect(g.mirar(2, cruz, cuerpo)).toBe(false);
    expect(g.mirar(2.1, guardia, cuerpo)).toBe(false);
    g.mirar(3, cruz, cuerpo);
    expect(g.mirar(3.8, cruz, cuerpo)).toBe(true);
  });
  it('no salta en guardia, al golpear cruzado lejos del pecho ni sin manos', () => {
    const g = crearGestoPausa(), lejos = [{ x: 1019, y: 417 }, { x: 560, y: 480 }];
    for (const m of [guardia, lejos, [null, cruz[1]], null]) { g.mirar(0, m, cuerpo); expect(g.mirar(5, m, cuerpo)).toBe(false); }
    expect(g.mirar(9, cruz, null)).toBe(false);
  });
});

describe('fotogramas de la cámara', () => {
  it('avisa cuando la imagen lleva 1 s sin cambiar y deja de avisar al volver', () => {
    const l = crearLatido();
    for (let t = 0; t < 2; t += 0.1) expect(l.parada(t, t)).toBe(false);
    const ultima = 99;
    for (let t = 2; t < 2.95; t += 0.1) expect(l.parada(t, ultima)).toBe(false);
    expect(l.parada(3.05, ultima)).toBe(true);
    expect(l.parada(3.1, 100)).toBe(false);
  });
  it('no avisa al volver de una pestaña oculta, cuando nadie miraba', () => {
    const l = crearLatido();
    l.parada(0, 5);
    expect(l.parada(60, 5)).toBe(false);
    expect(l.parada(60.1, 5.1)).toBe(false);
  });
});
