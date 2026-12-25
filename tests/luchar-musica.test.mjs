import { describe, it, expect } from 'vitest';
import pkg from '../stepmania-web/js/luchar-musica.js';
const {escuchar, elegirPulso, crearCancion, cancionDeBiblioteca, crearCoreografia } = pkg;

const SR = 8000;
/** Canción de prueba: un chasquido en cada tiempo indicado, sobre silencio. */
const cancionCon = (golpes, { bpm = 120, dur = 80 } = {}) => {
  const datos = new Float32Array(dur * SR);
  for (const t of golpes) {
    for (let k = 0; k < SR * 0.05; k++) datos[Math.round(t * SR) + k] += Math.sin(k * 0.8) * Math.exp(-k / 80);
  }
  const buffer = { sampleRate: SR, length: datos.length, numberOfChannels: 1, getChannelData: () => datos };
  return { id: 'prueba', bpm, inicio: 0, dur, sonido: escuchar(buffer, dur) };
};
const cada = (paso, dur) => Array.from({ length: Math.floor((dur - 1) / paso) }, (_, i) => i * paso);
const TODO = { agacharse: true, patadas: true, trampas: true, saltar: true, esquivar: true };
const crear = (cancion, nivel = 'normal', dia = '2026-12-25') => crearCoreografia(cancion, nivel, TODO, dia);

describe('las notas siguen la canción', () => {
  it('solo salen donde suena un golpe', () => {
    const golpes = cada(1, 80);
    const { notas } = crear(cancionCon(golpes));
    expect(notas.length).toBeGreaterThan(10);
    for (const n of notas) expect(golpes.some((t) => Math.abs(t - n.t) < 0.06)).toBe(true);
  });
  it('el pulso no se confunde con otro que encaja cada tres golpes', () => {
    const fps = 100, odf = new Float32Array(60 * fps);
    for (let t = 0; t < 60; t += 60 / 210) odf[Math.round(t * fps)] = 1;
    expect(Math.abs(elegirPulso(odf, fps, 140).bpm - 210)).toBeLessThan(1);
  });
});

describe('la coreografía se puede jugar', () => {
  for (const nivel of ['suave', 'normal', 'intenso']) {
    for (const bpm of [90, 120, 200]) {
      it('nivel ' + nivel + ' a ' + bpm + ' pulsos por minuto', () => {
        const { notas, barras, minas } = crear(cancionCon(cada(30 / bpm, 80), { bpm }), nivel);
        expect(notas.length).toBeGreaterThan(0);
        expect(barras.length).toBeGreaterThan(0);
        // Carriles 0 y 1 son la mano izquierda, 2 y 3 la derecha, 4 y 5 las patadas.
        for (const [carriles, hueco] of [[[0, 1], 0.45], [[2, 3], 0.45], [[4, 5], 0.8]]) {
          const tiempos = notas.filter((n) => carriles.includes(n.carril)).map((n) => n.t).sort((a, b) => a - b);
          tiempos.slice(1).forEach((t, i) => expect(t - tiempos[i]).toBeGreaterThanOrEqual(hueco - 1e-6));
        }
        for (const b of barras) expect(notas.every((n) => Math.abs(n.t - b.t) >= 0.8 - 1e-6)).toBe(true);
        for (const m of minas) expect(notas.every((n) => n.carril !== m.carril || Math.abs(n.t - m.t) >= 0.45 - 1e-6)).toBe(true);
      });
    }
  }
  it('es la misma durante todo el día, para poder superar la marca', () => {
    const cancion = cancionCon(cada(0.5, 80));
    expect(crear(cancion)).toEqual(crear(cancion));
  });
  it('sin patadas no hay notas en los carriles 4 y 5', () => {
    const { notas } = crearCoreografia(cancionCon(cada(0.5, 80)), 'normal', { ...TODO, patadas: false }, '2026-12-25');
    expect(notas.every((n) => n.carril < 4)).toBe(true);
  });
});

describe('cancionDeBiblioteca', () => {
  const buffer = { sampleRate: SR, duration: 80, length: 80 * SR, numberOfChannels: 1, getChannelData: () => new Float32Array(80 * SR) };
  it('usa el BPM y el desfase de la biblioteca', () => {
    const c = cancionDeBiblioteca({ id: 7, title: 'Prueba', bpm: 132, offsetSec: 0.35 }, buffer);
    expect(c.id).toBe(7);
    expect(c.bpm).toBe(132);
    expect(c.inicio).toBe(0.35);
    expect(c.dur).toBe(80);
  });
  it('detecta el pulso cuando la biblioteca no trae BPM', () => {
    const P = globalThis.window?.AudioPipeline;
    globalThis.window = { AudioPipeline: {
      toMono: () => new Float32Array(80 * SR),
      bassEmphasize: (x) => x,
      computeEnergyEnvelope: () => ({ env: new Float32Array(8000), framesPerSec: 100 }),
      computeODF: () => new Float32Array(8000),
      detectBPM: () => 120
    } };
    // Con una rejilla vacía el tempo es arbitrario; solo se comprueba que devuelve un valor válido.
    const c = cancionDeBiblioteca({ id: 7, title: 'Prueba', bpm: 0, offsetSec: 0 }, buffer);
    expect(c.bpm).toBeGreaterThan(0);
    globalThis.window = P ? { AudioPipeline: P } : undefined;
  });
});
