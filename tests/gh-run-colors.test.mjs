import { describe, it, expect } from 'vitest';
import scores from '../stepmania-web/js/gh-colors.js';

const run = (id, colors) => ({ id, score: id, playedAt: id, playerName: 'A', mods: colors ? { colors } : {} });

describe('groupRunsByColors (G-04)', () => {
  it('ordena 5, 4, 3 y deja al final las partidas antiguas', () => {
    const g = scores.groupRunsByColors([run(1), run(2, '3'), run(3, '5'), run(4, '4'), run(5, '5')]);
    expect(g.map(x => [x.label, x.runs.map(r => r.id)]))
      .toEqual([['5 colores', [3, 5]], ['4 colores', [4]], ['3 colores', [2]], ['Sin especificar', [1]]]);
  });
  it('sin partidas devuelve una lista vacía', () => {
    expect(scores.groupRunsByColors([])).toEqual([]);
  });
  it('un valor desconocido o mods ausente cuenta como sin especificar', () => {
    expect(scores.runColors({ mods: { colors: '9' } })).toBeNull();
    expect(scores.runColors({})).toBeNull();
    expect(scores.runColors({ mods: { colors: '4' } })).toBe('4');
  });
});
