import { describe, it, expect } from 'vitest';
import pkg from '../stepmania-web/js/luchar-puntuacion.js';
import reglas from '../stepmania-web/js/luchar-reglas.js';
import musica from '../stepmania-web/js/luchar-musica.js';
const { calcularPrecision, letraDe, energiaTras } = pkg;

const cuenta = (Perfecto, Bien, Vale, Fallo) => ({ Perfecto, Bien, Vale, Fallo });

describe('precisión de la partida', () => {
  it('sin obstáculos ni golpes al aire es la media de los juicios', () => {
    expect(calcularPrecision({ cuenta: cuenta(8, 1, 1, 0), notas: 10, barras: 0, superadas: 0, trampasTocadas: 0, aire: 0 })).toBeCloseTo(91, 5);
  });
  it('cada obstáculo cuenta como un golpe', () => {
    const base = { cuenta: cuenta(10, 0, 0, 0), notas: 10, barras: 10, trampasTocadas: 0, aire: 0 };
    expect(calcularPrecision({ ...base, superadas: 10 })).toBe(100);
    expect(calcularPrecision({ ...base, superadas: 0 })).toBe(50);
  });
  it('las trampas y los golpes al aire bajan la precisión', () => {
    const base = { cuenta: cuenta(10, 0, 0, 0), notas: 10, barras: 0, superadas: 0 };
    expect(calcularPrecision({ ...base, trampasTocadas: 10, aire: 0 })).toBe(50);
    expect(calcularPrecision({ ...base, trampasTocadas: 0, aire: 40 })).toBe(50);
  });
  it('aguanta una partida vacía o sin datos', () => {
    expect(calcularPrecision({ cuenta: cuenta(0, 0, 0, 0), notas: 0 })).toBe(0);
    expect(calcularPrecision()).toBe(0);
  });
  it('las letras empiezan en 95, 85, 70 y 50', () => {
    expect([95, 94.9, 85, 84.9, 70, 69.9, 50, 49.9].map(letraDe)).toEqual(['S', 'A', 'A', 'B', 'B', 'C', 'C', 'D']);
  });
});

it('la energía sube al acertar, baja al fallar y no se sale de 0 a 100', () => {
  expect([energiaTras(50, 'Perfecto'), energiaTras(50, 'Fallo'), energiaTras(50, 'trampa'), energiaTras(50, 'otra cosa')]).toEqual([52, 46, 42, 50]);
  expect([energiaTras(100, 'superada'), energiaTras(3, 'golpeada')]).toEqual([100, 0]);
});

describe('agitar las manos no aprueba', () => {
  const SR = 8000, dur = 60, RADIO = 74, fps = 20;
  const cancion = (bpm) => {
    const datos = new Float32Array(dur * SR);
    for (let t = 0; t < dur - 1; t += 30 / bpm) for (let k = 0; k < SR * 0.05; k++) datos[Math.round(t * SR) + k] += Math.sin(k * 0.8) * Math.exp(-k / 80);
    const buffer = { sampleRate: SR, length: datos.length, numberOfChannels: 1, getChannelData: () => datos };
    return { id: 'ciega', bpm, inicio: 0, dur, sonido: musica.escuchar(buffer, dur) };
  };
  const D = [{ x: 261, y: 417 }, { x: 475, y: 170 }, { x: 805, y: 170 }, { x: 1019, y: 417 }];
  const entre = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
  const SOLO_MANOS = { patadas: false, esquivar: false, agacharse: false, saltar: false, trampas: false };
  for (const nivel of ['suave', 'normal', 'intenso']) {
    it('en nivel ' + nivel, () => {
      const c = cancion(120), { notas } = musica.crearCoreografia(c, nivel, SOLO_MANOS, 'x');
      for (const ritmo of [1, 2, 3]) {
        const vivas = notas.map((n) => ({ ...n })), g = reglas.crearGolpeadorManos({ radio: RADIO });
        const total = { Perfecto: 0, Bien: 0, Vale: 0, Fallo: 0 };
        let aire = 0, previas = null, tPrevio = -9;
        for (let t = 0; t < dur; t += 1 / fps) {
          const k = 0.5 + 0.5 * Math.sin(2 * Math.PI * ritmo * t), manos = [entre(D[0], D[1], k), entre(D[3], D[2], k)];
          for (const h of g.golpear(manos, previas, D, t, tPrevio)) {
            const nota = reglas.elegirNota(vivas, h.carril, h.t), v = nota && reglas.juzgar(h.t - nota.t);
            if (v) { nota.estado = 'dada'; total[v.nombre]++; } else aire++;
          }
          previas = manos; tPrevio = t;
        }
        expect(letraDe(calcularPrecision({ cuenta: total, notas: vivas.length, aire }))).toBe('D');
      }
    });
  }
});
