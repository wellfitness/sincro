import { describe, it, expect } from 'vitest';
import pkg from '../stepmania-web/js/luchar-reglas.js';
const { VENTANAS, MARGEN, ESCALA_JUEZ, ventanasDe, margenDe, juzgar, distancia, crearGolpeadorManos, lineaPie, crearDetectorPie, crearDetectorLateral, crearArbitroPatadas, elegirNota, calcularNota } = pkg;

describe('juzgar', () => {
  it('devuelve el juicio más generoso que cubre el error', () => {
    expect(juzgar(0.05)).toEqual({ nombre: 'Perfecto', valor: 100 });
    expect(juzgar(-0.09)).toEqual({ nombre: 'Perfecto', valor: 100 });
    expect(juzgar(0.12)).toEqual({ nombre: 'Bien', valor: 70 });
    expect(juzgar(-0.26)).toEqual({ nombre: 'Vale', valor: 40 });
    expect(juzgar(0.27)).toBeNull();
  });
});

describe('distancia', () => {
  it('mide la distancia de la diana al tramo recorrido y dónde estuvo más cerca', () => {
    const d = { x: 100, y: 100 };
    expect(distancia(d, { x: 0, y: 100 }, { x: 200, y: 100 })).toEqual({ lejos: 0, k: 0.5 });
    expect(distancia(d, { x: 0, y: 0 }, { x: 0, y: 200 }).lejos).toBeCloseTo(100);
    expect(distancia(d, { x: 50, y: 50 }, { x: 50, y: 50 }).lejos).toBeCloseTo(70.71, 1);
  });
});

describe('crearGolpeadorManos', () => {
  const dianas = [{ x: 100, y: 100 }, { x: 300, y: 100 }, { x: 500, y: 100 }, { x: 700, y: 100 }];
  it('cuenta un golpe cuando la mano entra en la diana y no lo repite mientras sigue dentro', () => {
    const g = crearGolpeadorManos({ radio: 74 });
    // La mano entra en el radio de 74 px: 30 px de la diana.
    expect(g.golpear([{ x: 30, y: 100 }, null], [null, null], dianas, 1.0, 0.9)).toEqual([{ carril: 0, t: 1.0 }]);
    expect(g.golpear([{ x: 60, y: 100 }, null], [{ x: 30, y: 100 }, null], dianas, 1.1, 1.0)).toEqual([]);
    // Al salir del radio de reentrada (1,2 · radio) vuelve a poder golpear.
    expect(g.golpear([{ x: -100, y: 100 }, null], [{ x: 60, y: 100 }, null], dianas, 1.2, 1.1)).toEqual([]);
    expect(g.golpear([{ x: 90, y: 100 }, null], [{ x: -100, y: 100 }, null], dianas, 1.3, 1.2)).toEqual([{ carril: 0, t: 1.3 }]);
  });
  it('interpola el tiempo del golpe entre dos detecciones', () => {
    const g = crearGolpeadorManos({ radio: 74 });
    // La mano pasa de x=0 a x=200 entre t=1,0 y t=1,2; la diana está en x=100.
    expect(g.golpear([{ x: 200, y: 100 }, null], [{ x: 0, y: 100 }, null], dianas, 1.2, 1.0)).toEqual([{ carril: 0, t: 1.1 }]);
  });
  it('no golpea con la mano que no se ve', () => {
    const g = crearGolpeadorManos({ radio: 74 });
    expect(g.golpear([null, null], [{ x: 100, y: 100 }, null], dianas, 1.0, 0.9)).toEqual([]);
  });
});

describe('patada', () => {
  it('la línea del pie queda a media espinilla', () => {
    expect(lineaPie(600, 500)).toBe(550);
  });
  it('dispara una vez al subir y vuelve a disparar tras bajar y volver a subir', () => {
    const d = crearDetectorPie({ hist: 25 }), linea = 550;
    expect(d.sube(600, linea)).toBe(false);
    expect(d.sube(540, linea)).toBe(true);
    expect(d.sube(530, linea)).toBe(false);
    expect(d.sube(560, linea)).toBe(false);   // dentro de la histéresis
    expect(d.sube(600, linea)).toBe(false);
    expect(d.sube(545, linea)).toBe(true);
  });
});

describe('elegirNota', () => {
  const notas = [{ t: 1.0, carril: 0, estado: 'viva' }, { t: 1.2, carril: 0, estado: 'viva' }, { t: 1.1, carril: 0, estado: 'dada' }];
  it('elige la nota viva más cercana del carril dentro del margen', () => {
    expect(elegirNota(notas, 0, 1.15)).toBe(notas[1]);
    expect(elegirNota(notas, 0, 1.6)).toBeNull();
    expect(elegirNota(notas, 1, 1.0)).toBeNull();
  });
});

describe('ventanas de precisión por juez', () => {
  const ventanas = (juez) => ventanasDe(juez).map(([nombre, ventana, valor]) => [nombre, +ventana.toFixed(6), valor]);
  it('J5 es la escala de Luchar y cada juez la multiplica', () => {
    expect(Object.keys(ESCALA_JUEZ)).toEqual(['j4', 'j5', 'j6', 'j7']);
    expect(ESCALA_JUEZ.j5).toBe(1);
    expect(ventanas('j5')).toEqual(VENTANAS.map(([n, v, p]) => [n, +v.toFixed(6), p]));
    expect(ventanas('j4')).toEqual(VENTANAS.map(([n, v, p]) => [n, +(v * 1.5).toFixed(6), p]));
    expect(ventanas('j6')).toEqual(VENTANAS.map(([n, v, p]) => [n, +(v * 0.84).toFixed(6), p]));
    expect(ventanas('j7')).toEqual(VENTANAS.map(([n, v, p]) => [n, +(v * 0.66).toFixed(6), p]));
  });
  it('un juez que no existe se queda en J5', () => {
    for (const malo of ['j9', '', undefined, null, 7]) {
      expect(ventanas(malo)).toEqual(ventanas('j5'));
      expect(margenDe(malo)).toBe(MARGEN);
    }
  });
  it('el margen de acierto sigue a las ventanas', () => {
    expect(margenDe('j5')).toBe(MARGEN);
    expect(margenDe('j4')).toBeCloseTo(MARGEN * 1.5, 6);
    expect(margenDe('j7')).toBeCloseTo(MARGEN * 0.66, 6);
  });
  it('juzgar y elegirNota usan las ventanas que se les pasan', () => {
    expect(juzgar(0.1)).toEqual({ nombre: 'Bien', valor: 70 });
    expect(juzgar(0.1, ventanasDe('j4'))).toEqual({ nombre: 'Perfecto', valor: 100 });
    expect(juzgar(0.2, ventanasDe('j7'))).toBeNull();
    const notas = [{ t: 1.0, carril: 0, estado: 'viva' }, { t: 1.2, carril: 0, estado: 'viva' }];
    expect(elegirNota(notas, 0, 1.42, margenDe('j5'))).toBe(notas[1]);
    expect(elegirNota(notas, 0, 1.42, margenDe('j7'))).toBeNull();
    expect(elegirNota(notas, 0, 1.42)).toBe(notas[1]);
  });
});

describe('ajustarRetraso', () => {
  it('sin desfase aprende poco a poco y no se sale de 0 a 0,3 s', () => {
    expect(pkg.ajustarRetraso(0.09, 0.05, 0)).toBeCloseTo(0.094);
    expect(pkg.ajustarRetraso(0.3, 0.2, 0)).toBe(0.3);
    expect(pkg.ajustarRetraso(0, -0.2, 0)).toBe(0);
  });
  it('con desfase puesto a mano no aprende, para no anularlo', () => {
    expect(pkg.ajustarRetraso(0.09, 0.1, 0.1)).toBe(0.09);
  });
});

describe('calcularNota', () => {
  it('pondera los juicios sobre el total de notas', () => {
    expect(calcularNota({ Perfecto: 10, Bien: 0, Vale: 0, Fallo: 0 }, 10)).toBe('S');
    expect(calcularNota({ Perfecto: 8, Bien: 2, Vale: 0, Fallo: 0 }, 10)).toBe('A');
    expect(calcularNota({ Perfecto: 5, Bien: 0, Vale: 0, Fallo: 5 }, 10)).toBe('C');
    expect(calcularNota({ Perfecto: 0, Bien: 0, Vale: 0, Fallo: 0 }, 0)).toBe('D');
  });
});

describe('crearDetectorLateral', () => {
  // Medidas en anchos de hombros: `fuera` es lo que se aleja el tobillo de su cadera y `alza`, lo que sube sobre el otro.
  it('cuenta al abrir la pierna con el pie en el aire, una vez por patada', () => {
    const d = crearDetectorLateral();
    expect(d.abre({ fuera: 0.1, alza: 0 })).toBe(false);
    expect(d.abre({ fuera: 0.9, alza: 0.3 })).toBe(true);
    expect(d.abre({ fuera: 1.1, alza: 0.5 })).toBe(false);
    expect(d.abre({ fuera: 0.7, alza: 0.1 })).toBe(false);
    expect(d.abre({ fuera: 0.9, alza: 0.3 })).toBe(false);
    expect(d.abre({ fuera: 0.2, alza: 0 })).toBe(false);
    expect(d.abre({ fuera: 0.9, alza: 0.3 })).toBe(true);
  });
  it('al apoyar el pie, aunque quede lejos, la siguiente vuelve a contar', () => {
    const d = crearDetectorLateral();
    expect(d.abre({ fuera: 1, alza: 0.4 })).toBe(true);
    expect(d.abre({ fuera: 0.9, alza: 0.02 })).toBe(false);
    expect(d.abre({ fuera: 1, alza: 0.4 })).toBe(true);
  });
  it('un paso al lado con el pie en el suelo no cuenta, ni una rodillada de frente', () => {
    const d = crearDetectorLateral();
    expect(d.abre({ fuera: 1.2, alza: 0.05 })).toBe(false);
    expect(d.abre({ fuera: 0.2, alza: 1 })).toBe(false);
  });
  it('se reinicia', () => {
    const d = crearDetectorLateral();
    d.abre({ fuera: 1, alza: 0.4 }); d.reiniciar();
    expect(d.abre({ fuera: 1, alza: 0.4 })).toBe(true);
  });
});

describe('crearArbitroPatadas', () => {
  const nada = { frontal: false, lateral: false }, F = { frontal: true, lateral: false }, L = { frontal: false, lateral: true };
  it('la patada que toca siempre cuenta', () => {
    const a = crearArbitroPatadas();
    expect(a.cuenta('lateral', L, 1)).toBe(true);
    expect(a.cuenta('frontal', F, 1.1)).toBe(true);
  });
  it('subir el pie camino de una lateral no es un golpe al aire, ni al revés', () => {
    const a = crearArbitroPatadas();
    expect(a.cuenta('frontal', L, 1)).toBe(false);
    expect(a.cuenta('lateral', L, 1.1)).toBe(true);
    expect(a.cuenta('frontal', nada, 1.2)).toBe(false);
    expect(a.cuenta('lateral', F, 3)).toBe(false);
  });
  it('sin nada que golpear, una patada al aire cuenta una sola vez', () => {
    const a = crearArbitroPatadas();
    expect(a.cuenta('frontal', nada, 1)).toBe(true);
    expect(a.cuenta('lateral', nada, 1.2)).toBe(false);
    expect(a.cuenta('lateral', nada, 2)).toBe(true);
    expect(a.cuenta('lateral', nada, 2.3)).toBe(true);
  });
});
