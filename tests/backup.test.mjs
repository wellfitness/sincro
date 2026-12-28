// Tests del helper puro que normaliza los charts de una canción restaurada
// desde una copia de seguridad. El metadata.json lo elige la usuaria, así que
// sus valores llegan sin validar: un `bpm` no numérico o un `charts` que no es
// array dejaban la canción ya en IndexedDB con un render roto que no se puede
// borrar desde la interfaz.
//
// backup.js toca el DOM al cargarse, pero el acceso va protegido con
// `typeof document !== 'undefined'`, así que el módulo es importable en Node.

import { describe, it, expect } from 'vitest';
import pkg from '../stepmania-web/js/backup.js';
const { normalizeImportedCharts, validateBackupMeta, runImportado } = pkg;

describe('normalizeImportedCharts', () => {
  it('devuelve array vacío si la entrada no es un array', () => {
    expect(normalizeImportedCharts(null)).toEqual([]);
    expect(normalizeImportedCharts(undefined)).toEqual([]);
    expect(normalizeImportedCharts(5)).toEqual([]);
    expect(normalizeImportedCharts({})).toEqual([]);
  });

  it('conserva los charts válidos del motor', () => {
    const out = normalizeImportedCharts([
      { name: 'Expert', key: 'challenge', rating: 13, count: 420, stepType: 'dance-double', numLanes: 4 }
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].name).toBe('Expert');
    expect(out[0].key).toBe('challenge');
    expect(out[0].rating).toBe(13);
    expect(out[0].count).toBe(420);
    expect(out[0].stepType).toBe('dance-double');
    expect(out[0].numLanes).toBe(4);
  });

  it('filtra la clave a caracteres seguros porque va dentro de un onclick', () => {
    const out = normalizeImportedCharts([{ name: 'X', key: "hard')+alert(1)+('" }]);
    expect(out[0].key).toBe('hardalert1');
    expect(out[0].key).not.toContain("'");
    expect(out[0].key).not.toContain('(');
  });

  it('acota el rating a 0-15 y coacciona count y numLanes', () => {
    const out = normalizeImportedCharts([
      { name: 'A', key: 'a', rating: 99, count: 'hola', numLanes: 0 },
      { name: 'B', key: 'b', rating: -5, count: -3, numLanes: 4.6 }
    ]);
    expect(out[0].rating).toBe(15);
    expect(out[0].count).toBe(0);
    expect(out[0].numLanes).toBe(4);
    expect(out[1].rating).toBe(0);
    expect(out[1].count).toBe(0);
    expect(out[1].numLanes).toBe(5); // 4.6 redondeado
  });

  it('sustituye los campos que no son del tipo esperado', () => {
    const out = normalizeImportedCharts([{ name: 42, key: null, stepType: 7 }]);
    expect(out[0].name).toBe('Edit');
    expect(out[0].key).toBe('edit');
    expect(out[0].stepType).toBe('dance-single');
    expect(out[0].numLanes).toBe(4);
  });

  it('un chart que no es un objeto no rompe el render', () => {
    const out = normalizeImportedCharts([null, 'x', 5]);
    expect(out).toHaveLength(3);
    for (const c of out) {
      expect(typeof c.name).toBe('string');
      expect(typeof c.key).toBe('string');
      expect(typeof c.rating).toBe('number');
      expect(typeof c.count).toBe('number');
      expect(typeof c.numLanes).toBe('number');
    }
  });
});

// La regresión que detectó la auditoría de seguridad: un `songs` que no es un
// array reventaba el for...of fuera del try/catch por canción, dejaba el
// estado congelado en "Leyendo ZIP..." y, como los ajustes se restauraban
// antes del bucle, los ajustes de la usuaria ya habían quedado sustituidos
// por los del fichero manipulado.
describe('validateBackupMeta', () => {
  it('acepta un metadata.json con la lista de canciones', () => {
    const meta = { version: 2, songs: [] };
    const res = validateBackupMeta(meta);
    expect(res.ok).toBe(true);
    expect(res.meta).toBe(meta);
  });

  it('rechaza una lista de canciones que no es un array', () => {
    for (const songs of [5, {}, null, 'canciones', undefined]) {
      const res = validateBackupMeta({ version: 2, songs });
      expect(res.ok).toBe(false);
      expect(res.message).toContain('la lista de canciones no es válida');
    }
  });

  it('rechaza un metadata.json que no es un objeto plano', () => {
    for (const meta of [null, undefined, 5, 'x', []]) {
      const res = validateBackupMeta(meta);
      expect(res.ok).toBe(false);
      expect(res.message).toContain('malformado');
    }
  });

  it('el mensaje de error es texto fijo, sin nada del fichero manipulado', () => {
    const res = validateBackupMeta({ songs: 5 });
    expect(res.message).not.toContain('<');
    expect(res.message).not.toContain('>');
  });
});

// Un run que llega en una copia de seguridad se recoloca en la canción recién
// insertada. Luchar tiene su propia base de datos y su propia copia, así que
// la copia de baile ya no lleva sus runs: los que vengan de una copia antigua
// se descartan en vez de guardarse como baile, donde aparecerían en el ranking
// de una dificultad que no existe.
describe('runImportado', () => {
  const base = { chartKey: 'Hard', playerName: '  Elena  ', score: '1200.4', accuracy: '87.5', maxCombo: '31', grade: 'A', gameType: 'sm', playedAt: 1700000000000 };
  it('recoloca el run en la canción nueva', () => {
    const r = runImportado(base, 9);
    expect(r.songId).toBe(9);
    expect(r.chartId).toBe('9:Hard');
    expect(r.playerName).toBe('Elena');
    expect(r.playerLower).toBe('elena');
    expect(r.score).toBe(1200);
    expect(r.maxCombo).toBe(31);
    expect(r.gameType).toBe('sm');
  });
  it('descarta los runs de Luchar de las copias antiguas', () => {
    expect(runImportado({ ...base, gameType: 'luchar' }, 9)).toBeNull();
  });
  it('trata como baile cualquier otro juego', () => {
    expect(runImportado({ ...base, gameType: 'gh' }, 9).gameType).toBe('sm');
    expect(runImportado({ ...base, gameType: undefined }, 9).gameType).toBe('sm');
    expect(runImportado({ ...base, gameType: 7 }, 9).gameType).toBe('sm');
  });
  it('descarta lo que no es del run y acota los objetos', () => {
    const r = runImportado({ ...base, chartKey: 'x'.repeat(80), judgments: { Perfecto: 3, malo: { a: 1 } }, mods: [1, 2], extra: 'sobra', playedAt: 'ayer' }, 9);
    expect(r.chartKey).toHaveLength(32);
    expect(r.judgments).toEqual({ Perfecto: 3 });
    expect(r.mods).toEqual({});
    expect(r).not.toHaveProperty('extra');
    expect(Number.isFinite(r.playedAt)).toBe(true);
  });
  it('sanea nombre, nota y números', () => {
    const r = runImportado({ ...base, playerName: null, grade: '<b>', score: 'x', accuracy: null, maxCombo: NaN }, 9);
    expect(r.playerName).toBe('Anónimo');
    expect(r.grade).toBe('b');
    expect(r.score).toBe(0);
    expect(r.accuracy).toBe(0);
    expect(r.maxCombo).toBe(0);
  });
});
