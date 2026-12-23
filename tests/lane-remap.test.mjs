import { describe, it, expect } from 'vitest';
import lr from '../stepmania-web/js/lane-remap.js';

const { remapNotes } = lr;
const R4 = ['left', 'down', 'up', 'right'];
const R6 = ['left', 'upLeft', 'up', 'down', 'upRight', 'right'];
const R6D = ['left', 'downLeft', 'up', 'down', 'downRight', 'right'];
const R8 = ['left', 'upLeft', 'downLeft', 'up', 'down', 'upRight', 'downRight', 'right'];
const tap = (beat, lane, extra = {}) => ({ beat, lane, type: 'tap', endBeat: null, ...extra });
const lanes = notes => notes.map(n => n.lane);
const one = (srcLanes, roles) => Array.from({ length: srcLanes }, (_, l) =>
  roles[remapNotes([tap(0, l)], srcLanes, roles)[0].lane]);
function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('LaneRemap.remapNotes', () => {
  it('8 a 8 conserva la flecha de cada nota (N-03)', () => {
    expect(one(8, R8)).toEqual(['left', 'down', 'up', 'right', 'upLeft', 'upRight', 'downLeft', 'downRight']);
  });
  it('Solo de StepMania a Solo no cruza arriba y abajo (N-03)', () => {
    expect(one(6, R6)).toEqual(['left', 'upLeft', 'down', 'up', 'upRight', 'right']);
  });
  it('4 a 4 no cambia nada', () => {
    expect(one(4, R4)).toEqual(R4);
  });
  it('8 a 4 lleva cada diagonal a su lado', () => {
    expect(one(8, R4)).toEqual(['left', 'down', 'up', 'right', 'left', 'right', 'left', 'right']);
  });
  it('8 a Solo con diagonales inferiores usa las inferiores', () => {
    expect(one(8, R6D)).toEqual(['left', 'down', 'up', 'right', 'downLeft', 'downRight', 'downLeft', 'downRight']);
  });
  it('un salto nunca cae en una sola flecha (N-02)', () => {
    for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) for (const roles of [R4, R6, R6D, R8]) {
      const out = remapNotes([tap(0, a), tap(0, b)], 8, roles);
      expect(new Set(lanes(out)).size).toBe(2);
    }
  });
  it('dos pasos laterales distintos seguidos no repiten flecha', () => {
    const out = remapNotes([tap(0, 0), tap(1, 4)], 8, R4); // ← y ↖
    expect(lanes(out)).toEqual([0, 2]); // ← y ↑
  });
  it('no pone notas encima de una nota larga', () => {
    const out = remapNotes([tap(0, 0, { type: 'hold', endBeat: 4 }), tap(2, 4)], 8, R4);
    expect(out[1].lane).not.toBe(out[0].lane);
  });
  it('4 a 8 reparte los laterales entre la cardinal y sus diagonales', () => {
    const out = remapNotes([0, 1, 2].map(b => tap(b, 0)), 4, R8);
    expect(out.map(n => R8[n.lane])).toEqual(['left', 'upLeft', 'downLeft']);
  });
  it('da siempre el mismo reparto y no toca las notas de entrada (N-01)', () => {
    const notes = Array.from({ length: 64 }, (_, i) => tap(i / 2, (i * 5) % 8));
    const copy = JSON.parse(JSON.stringify(notes));
    expect(remapNotes(notes, 8, R4)).toEqual(remapNotes(notes, 8, R4));
    expect(notes).toEqual(copy);
  });
  it('al azar tampoco rompe saltos y usa todos los carriles', () => {
    const notes = [];
    for (let i = 0; i < 400; i++) { notes.push(tap(i, i % 8)); notes.push(tap(i, (i + 3) % 8)); }
    const out = remapNotes(notes, 8, R8, { randomize: true, rng: mulberry32(7) });
    expect(out).toHaveLength(800);
    for (let i = 0; i < 800; i += 2) expect(out[i].lane).not.toBe(out[i + 1].lane);
    expect(new Set(lanes(out)).size).toBe(8);
  });
  it('rechaza un número de carriles desconocido', () => {
    expect(() => remapNotes([], 5, R4)).toThrow('Número de carriles no admitido: 5');
  });
});
