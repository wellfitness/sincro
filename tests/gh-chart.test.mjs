import { describe, it, expect } from 'vitest';
import gc from '../stepmania-web/js/gh-chart.js';
const n = (tick, frets, extra = {}) => ({ tick, frets, sustain: 0, forceFlip: false, forceTap: false, ...extra });
const hopos = (notes, thr = 65) => { gc.annotateHopos(notes, thr); return notes.map(x => x.isHopo); };
describe('buildTempoMap', () => {
  it('suma cada tramo con su tempo (A-01)', () => {
    const m = gc.buildTempoMap([{ tick: 0, bpm: 120 }, { tick: 768, bpm: 60 }], 192);
    expect(m.tickToTime(768)).toBeCloseTo(2, 6);
    expect(m.tickToTime(960)).toBeCloseTo(3, 6);
    expect(m.bpmAtTime(1)).toBe(120);
    expect(m.bpmAtTime(2.5)).toBe(60);
  });
  it('respeta la resolución (M-21)', () => {
    expect(gc.buildTempoMap([{ tick: 0, bpm: 120 }], 480).tickToTime(480)).toBeCloseTo(0.5, 6);
  });
  it('sin tempos usa 120', () => {
    expect(gc.buildTempoMap([], 192).tickToTime(192)).toBeCloseTo(0.5, 6);
  });
});
describe('annotateHopos', () => {
  it('la separación igual al umbral es HOPO y una más no (M-26)', () => {
    expect(hopos([n(0, [0]), n(65, [1]), n(131, [2])])).toEqual([false, true, false]);
  });
  it('mismo traste suelto no es HOPO', () => {
    expect(hopos([n(0, [1]), n(48, [1])])).toEqual([false, false]);
  });
  it('una suelta contenida en el acorde anterior sí lo es (M-26)', () => {
    expect(hopos([n(0, [0, 1]), n(48, [1])])).toEqual([false, true]);
  });
  it('un acorde no es HOPO natural', () => {
    expect(hopos([n(0, [0]), n(48, [1, 2])])).toEqual([false, false]);
  });
  it('N 5 invierte en los dos sentidos (G-11)', () => {
    expect(hopos([n(0, [0]), n(48, [1], { forceFlip: true }), n(300, [2], { forceFlip: true }), n(600, [1, 2], { forceFlip: true })]))
      .toEqual([false, false, true, true]);
  });
  it('N 6 manda sobre N 5', () => {
    const notes = [n(0, [0]), n(48, [1], { forceFlip: true, forceTap: true })];
    gc.annotateHopos(notes, 65);
    expect(notes[1]).toMatchObject({ isTap: true, isHopo: false });
  });
});
describe('umbral, desfase y song.ini', () => {
  it('umbral según resolución, eighthnote_hopo y hopo_frequency (M-20)', () => {
    expect(gc.hopoThresholdTicks({ resolution: 192 })).toBe(65);
    expect(gc.hopoThresholdTicks({ resolution: 480 })).toBe(162);
    expect(gc.hopoThresholdTicks({ resolution: 192, eighthnoteHopo: true })).toBe(97);
    expect(gc.hopoThresholdTicks({ resolution: 192, eighthnoteHopo: true, hopoFrequency: 80 })).toBe(80);
  });
  it('delay manda sobre Offset y no se suman', () => {
    expect(gc.chartDelaySec(0.5, 0)).toBe(0.5);
    expect(gc.chartDelaySec(0.5, -120)).toBeCloseTo(-0.12, 6);
  });
  it('lee los tres campos de song.ini', () => {
    expect(gc.parseSongIni('[song]\r\nname = X\r\ndelay = 250\r\nhopo_frequency = 80\r\neighthnote_hopo = True'))
      .toEqual({ chartDelayMs: 250, hopoFrequency: 80, eighthnoteHopo: true });
    expect(gc.parseSongIni('')).toEqual({ chartDelayMs: 0, hopoFrequency: 0, eighthnoteHopo: false });
  });
});
describe('pickSongAudio (G-07)', () => {
  const f = (name, size) => ({ name, size });
  it('prefiere song.* aunque haya pistas mayores', () => {
    expect(gc.pickSongAudio([f('a/drums.ogg', 9), f('a/song.opus', 3)]).name).toBe('a/song.opus');
  });
  it('sin song.* elige la mayor y nunca preview ni crowd', () => {
    expect(gc.pickSongAudio([f('preview.ogg', 99), f('guitar.ogg', 5), f('bass.ogg', 4)]).name).toBe('guitar.ogg');
  });
  it('sin audio devuelve null', () => {
    expect(gc.pickSongAudio([f('notes.chart', 1)])).toBeNull();
  });
});
describe('normalizeTiming', () => {
  it('descarta valores que no sirven', () => {
    expect(gc.normalizeTiming({ chartDelayMs: 'x', hopoFrequency: -5, eighthnoteHopo: 'sí' }))
      .toEqual({ chartDelayMs: 0, hopoFrequency: 0, eighthnoteHopo: false });
    expect(gc.normalizeTiming({ chartDelayMs: 1e9 }).chartDelayMs).toBe(0);
    expect(gc.normalizeTiming(null)).toEqual({ chartDelayMs: 0, hopoFrequency: 0, eighthnoteHopo: false });
  });
  it('conserva los válidos', () => {
    const v = { chartDelayMs: -120, hopoFrequency: 80, eighthnoteHopo: true };
    expect(gc.normalizeTiming(v)).toEqual(v);
  });
});

const CHART = `[Song]
{
  Name = "Prueba"
  Offset = 0.25
  Resolution = 480
}
[SyncTrack]
{
  0 = TS 4
  0 = B 120000
  1920 = B 90000
}
[ExpertSingle]
{
  0 = N 0 0
  240 = N 1 0
  240 = N 5 0
  480 = N 2 120
  480 = N 6 0
  480 = S 2 960
}`;
describe('parseChart', () => {
  const p = gc.parseChart(CHART);
  it('lee todos los tempos, la resolución y el desfase', () => {
    expect(p).toMatchObject({ bpm: 120, resolution: 480, offsetSec: 0.25, timeSignature: 4 });
    expect(p.tempos).toEqual([{ tick: 0, bpm: 120 }, { tick: 1920, bpm: 90 }]);
  });
  it('separa las marcas N 5 y N 6 de los trastes', () => {
    expect(p.charts.ExpertSingle.map(n => [n.tick, n.frets, n.forceFlip, n.forceTap]))
      .toEqual([[0, [0], false, false], [240, [1], true, false], [480, [2], false, true]]);
  });
  it('sin Resolution ni tempo usa 192 y 120', () => {
    expect(gc.parseChart('[Song]\n{\n}\n[EasySingle]\n{\n  0 = N 0 0\n}')).toMatchObject({ resolution: 192, bpm: 120, offsetSec: 0, tempos: [] });
  });
});
