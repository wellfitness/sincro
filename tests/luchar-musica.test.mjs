import { describe, it, expect } from 'vitest';
import pkg from '../stepmania-web/js/luchar-musica.js';
const {escuchar, elegirPulso, encajarPulso, crearCancion, cancionDeBiblioteca, crearCoreografia, detectarPulso,
  empaquetarCoreografia, desempaquetarCoreografia, filtrarCoreografia, coreografiaDe, espejoCoreografia } = pkg;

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

describe('cantidad de golpes', () => {
  const con = (densidad, nivel) => crear({ ...cancionCon(cada(0.25, 80)), densidad }, nivel).notas.length;
  it('sin elegir nada, o en normal, sale la misma coreografía de siempre', () => {
    const cancion = cancionCon(cada(0.25, 80));
    expect(crear({ ...cancion, densidad: 'normal' })).toEqual(crear(cancion));
    expect(crear({ ...cancion, densidad: 'otra' })).toEqual(crear(cancion));
  });
  for (const nivel of ['suave', 'normal', 'intenso']) it('en el nivel ' + nivel + ' hay más golpes cuanto más intensa', () => {
    expect(con('suave', nivel)).toBeGreaterThan(0);
    expect(con('suave', nivel)).toBeLessThan(con('normal', nivel));
    expect(con('normal', nivel)).toBeLessThan(con('intenso', nivel));
  });
  it('la canción de la biblioteca la conserva', () => {
    const datos = new Float32Array(SR * 4), buffer = { sampleRate: SR, length: datos.length, numberOfChannels: 1, duration: 4, getChannelData: () => datos };
    expect(cancionDeBiblioteca({ id: 1, title: 'A', bpm: 120, offsetSec: 0, duration: 4, densidad: 'intenso' }, buffer).densidad).toBe('intenso');
  });
});

describe('tempo puesto a mano', () => {
  it('se respeta tal cual y busca dónde empieza el pulso', () => {
    const fps = 100, odf = new Float32Array(60 * fps);
    for (let t = 0.3; t < 60; t += 0.5) odf[Math.round(t * fps)] = 1;
    const { bpm, inicio } = encajarPulso(odf, fps, 120, 0.5);
    expect(bpm).toBe(120);
    expect(inicio).toBeCloseTo(0.3, 2);
  });
});

describe('coreografía guardada', () => {
  const coreo = {
    notas: [{ t: 1.23456, carril: 0, estado: 'viva' }, { t: 2, carril: 5, estado: 'golpeada' }],
    barras: [{ t: 3, tipo: 'agacharse', estado: 'viva', ok: true }, { t: 4, tipo: 'objeto', lado: 'puerta', estado: 'viva', ok: false }],
    minas: [{ t: 5, carril: 2, estado: 'viva' }],
  };
  it('se empaqueta sin estado de partida y con los tiempos en milisegundos', () => {
    const e = empaquetarCoreografia(coreo);
    expect(e.notas).toEqual([{ t: 1.235, carril: 0 }, { t: 2, carril: 5 }]);
    expect(e.barras).toEqual([{ t: 3, tipo: 'agacharse' }, { t: 4, tipo: 'objeto', lado: 'puerta' }]);
    expect(e.minas).toEqual([{ t: 5, carril: 2 }]);
  });
  it('vuelve a estar viva al desempaquetar', () => {
    const d = desempaquetarCoreografia(empaquetarCoreografia(coreo));
    expect(d.notas.map((n) => n.t)).toEqual([1.235, 2]);
    expect(d.notas.every((n) => n.estado === 'viva')).toBe(true);
    expect(d.barras.every((b) => b.estado === 'viva' && b.ok === false)).toBe(true);
    expect(d.barras[1].lado).toBe('puerta');
    expect(d.barras[0].lado).toBeUndefined();
    expect(d.minas.every((m) => m.estado === 'viva')).toBe(true);
  });
  it('rechaza lo que no es una coreografía', () => {
    const malos = [
      null, 'x', [], {},
      { notas: [], barras: [] },
      { notas: [{ t: 1, carril: 9 }], barras: [], minas: [] },
      { notas: [{ t: 'a', carril: 0 }], barras: [], minas: [] },
      { notas: [{ t: -1, carril: 0 }], barras: [], minas: [] },
      { notas: [{ t: 1, carril: 1.5 }], barras: [], minas: [] },
      { notas: [], barras: [{ t: 1, tipo: 'vuelo' }], minas: [] },
      { notas: [], barras: [{ t: 1, tipo: 'objeto' }], minas: [] },
      { notas: [], barras: [{ t: 1, tipo: 'objeto', lado: 'arriba' }], minas: [] },
      { notas: [], barras: [], minas: [{ t: 1, carril: 6 }] },
    ];
    for (const malo of malos) expect(desempaquetarCoreografia(malo)).toBeNull();
  });
  it('rechaza coreografías enormes', () => {
    const muchas = Array.from({ length: 20001 }, () => ({ t: 1, carril: 0 }));
    expect(desempaquetarCoreografia({ notas: muchas, barras: [], minas: [] })).toBeNull();
    expect(desempaquetarCoreografia({ notas: muchas.slice(0, 20000), barras: [], minas: [] })).not.toBeNull();
  });
  it('se filtra por los movimientos elegidos', () => {
    const d = desempaquetarCoreografia(empaquetarCoreografia(coreo));
    expect(filtrarCoreografia(d, TODO)).toEqual(d);
    expect(filtrarCoreografia(d, { ...TODO, patadas: false }).notas.map((n) => n.carril)).toEqual([0]);
    expect(filtrarCoreografia(d, { ...TODO, agacharse: false, esquivar: false }).barras).toEqual([]);
    expect(filtrarCoreografia(d, { ...TODO, saltar: false }).barras.length).toBe(2);
    expect(filtrarCoreografia(d, { ...TODO, trampas: false }).minas).toEqual([]);
    expect(filtrarCoreografia(d, undefined)).toEqual(d);
  });
  it('la coreografía generada sobrevive a guardarla y volverla a cargar', () => {
    const c = crear(cancionCon(cada(0.5, 40)));
    const d = desempaquetarCoreografia(JSON.parse(JSON.stringify(empaquetarCoreografia(c))));
    expect(d.notas.length).toBe(c.notas.length);
    expect(d.barras.length).toBe(c.barras.length);
    expect(d.minas.length).toBe(c.minas.length);
    expect(d.notas.map((n) => n.carril)).toEqual(c.notas.map((n) => n.carril));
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
  it('respeta la duración guardada en la biblioteca', () => {
    const c = cancionDeBiblioteca({ id: 7, title: 'Prueba', bpm: 132, offsetSec: 0.35, duration: 30 }, buffer);
    expect(c.dur).toBe(30);
  });
  it('sin duración guardada analiza como mucho 150 s', () => {
    const largo = { sampleRate: SR, duration: 400, length: 400 * SR, numberOfChannels: 1, getChannelData: () => new Float32Array(400 * SR) };
    expect(cancionDeBiblioteca({ id: 7, title: 'Prueba', bpm: 132, offsetSec: 0 }, largo).dur).toBe(150);
  });
  it('al buscar el pulso solo mira la parte que se va a jugar', () => {
    let muestras = 0;
    globalThis.window = { AudioPipeline: {
      toMono: () => new Float32Array(80 * SR),
      bassEmphasize: (x) => { muestras = x.length; return x; },
      computeEnergyEnvelope: () => ({ env: new Float32Array(8000), framesPerSec: 100 }),
      computeODF: () => new Float32Array(8000),
      detectBPM: () => 120
    } };
    detectarPulso(buffer, 20);
    expect(muestras).toBe(20 * SR);
    globalThis.window = undefined;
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

describe('coreografiaDe', () => {
  const cancion = cancionCon(cada(0.5, 40));
  const guardada = empaquetarCoreografia({
    notas: [{ t: 1, carril: 4 }, { t: 2, carril: 0 }],
    barras: [{ t: 3, tipo: 'salto' }],
    minas: [{ t: 4, carril: 1 }],
  });
  it('usa la coreografía guardada y le quita lo que se desactiva', () => {
    const c = coreografiaDe({ ...cancion, coreos: { normal: guardada } }, 'normal', { ...TODO, patadas: false }, '2026-12-25');
    expect(c.notas).toEqual([{ t: 2, carril: 0, estado: 'viva' }]);
    expect(c.barras.map((b) => b.tipo)).toEqual(['salto']);
    expect(c.minas.length).toBe(1);
  });
  it('si ese nivel no tiene coreografía guardada, la genera', () => {
    const c = coreografiaDe({ ...cancion, coreos: { suave: guardada } }, 'normal', TODO, '2026-12-25');
    expect(c.notas.length).toBeGreaterThan(0);
    expect(c).toEqual(crearCoreografia(cancion, 'normal', TODO, '2026-12-25'));
  });
  it('si la guardada no es válida, la genera', () => {
    const rota = { notas: [{ t: 1, carril: 9 }], barras: [], minas: [] };
    const c = coreografiaDe({ ...cancion, coreos: { normal: rota } }, 'normal', TODO, '2026-12-25');
    expect(c.notas.length).toBeGreaterThan(0);
  });
  it('con el espejo activo invierte la coreografía guardada y la generada', () => {
    const guardadaEspejo = coreografiaDe({ ...cancion, coreos: { normal: guardada } }, 'normal', { ...TODO, espejo: true }, '2026-12-25');
    expect(guardadaEspejo.notas.map((n) => n.carril)).toEqual([5, 3]);
    expect(guardadaEspejo.minas.map((m) => m.carril)).toEqual([2]);
    expect(guardadaEspejo.barras.map((b) => b.tipo)).toEqual(['salto']);
    const generada = coreografiaDe(cancion, 'normal', { ...TODO, espejo: true }, '2026-12-25');
    expect(generada).toEqual(espejoCoreografia(crearCoreografia(cancion, 'normal', TODO, '2026-12-25')));
  });
  it('sin espejo la coreografía sale como siempre', () => {
    const c = coreografiaDe({ ...cancion, coreos: { normal: guardada } }, 'normal', { ...TODO, espejo: false }, '2026-12-25');
    expect(c.notas.map((n) => n.carril)).toEqual([4, 0]);
  });
});

describe('coreografiaParaJugar', () => {
  const { coreografiaParaJugar } = pkg;
  const cancion = cancionCon(cada(0.25, 80));
  const guardada = empaquetarCoreografia(crearCoreografia(cancion, 'normal', TODO, 'otro día'));
  const conGuardada = { ...cancion, coreos: { normal: guardada } };
  it('con todos los movimientos se juega la guardada', () => {
    expect(coreografiaParaJugar(conGuardada, 'normal', TODO, 'guardada')).toEqual(coreografiaDe(conGuardada, 'normal', TODO, 'guardada'));
  });
  it('al quitar movimientos se crea de nuevo, sin compases vacíos', () => {
    const NADA = { agacharse: false, patadas: false, trampas: false, saltar: false, esquivar: false };
    const c = coreografiaParaJugar(conGuardada, 'normal', NADA, 'guardada');
    expect(c).toEqual(crearCoreografia(cancion, 'normal', NADA, 'guardada'));
    expect(c.notas.length).toBeGreaterThan(filtrarCoreografia(desempaquetarCoreografia(guardada), NADA).notas.length);
  });
  it('en espejo sale la misma, invertida', () => {
    const sin = { ...TODO, saltar: false };
    expect(coreografiaParaJugar(conGuardada, 'normal', { ...sin, espejo: true }, 'guardada')).toEqual(espejoCoreografia(coreografiaParaJugar(conGuardada, 'normal', sin, 'guardada')));
  });
});

describe('espejoCoreografia', () => {
  const coreo = {
    notas: [{ t: 1, carril: 0, estado: 'viva' }, { t: 2, carril: 1, estado: 'viva' }, { t: 3, carril: 4, estado: 'viva' }, { t: 4, carril: 5, estado: 'viva' }],
    barras: [{ t: 5, tipo: 'objeto', lado: 'izquierda', estado: 'viva', ok: false }, { t: 6, tipo: 'objeto', lado: 'derecha', estado: 'viva', ok: false },
      { t: 7, tipo: 'objeto', lado: 'puerta', estado: 'viva', ok: false }, { t: 8, tipo: 'salto', estado: 'viva', ok: false }],
    minas: [{ t: 9, carril: 2, estado: 'viva' }, { t: 10, carril: 3, estado: 'viva' }],
  };
  it('intercambia manos y dianas, patadas y lados de los objetos', () => {
    const e = espejoCoreografia(coreo);
    expect(e.notas.map((n) => n.carril)).toEqual([3, 2, 5, 4]);
    expect(e.notas.map((n) => n.t)).toEqual([1, 2, 3, 4]);
    expect(e.notas.every((n) => n.estado === 'viva')).toBe(true);
    expect(e.minas.map((m) => m.carril)).toEqual([1, 0]);
    expect(e.barras.map((b) => b.lado)).toEqual(['derecha', 'izquierda', 'puerta', undefined]);
    expect(e.barras.every((b) => b.estado === 'viva' && b.ok === false)).toBe(true);
  });
  it('no toca la original y aplicarlo dos veces la devuelve', () => {
    const copia = JSON.parse(JSON.stringify(coreo));
    expect(espejoCoreografia(espejoCoreografia(coreo))).toEqual(coreo);
    expect(coreo).toEqual(copia);
  });
  it('aguanta una coreografía que no existe', () => {
    expect(espejoCoreografia(null)).toEqual({ notas: [], barras: [], minas: [] });
    expect(espejoCoreografia({})).toEqual({ notas: [], barras: [], minas: [] });
  });
});
