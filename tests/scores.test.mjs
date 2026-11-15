// Tests del sistema arcade de puntuaciones — helpers puros que orquestan
// el ranking. Si esto se rompe, la suite muestra rankings incorrectos sin
// que nadie se entere hasta que un jugador note que su record desapareció.
//
// IndexedDB queda fuera de cobertura por diseño: probar IndexedDB en Node
// requiere fake-indexeddb y eso es testear el navegador, no nuestra lógica.

import { describe, it, expect } from 'vitest';
import pkg from '../stepmania-web/js/scores.js';
const { chartIdOf, sanitizePlayerName, normalizeSearchText, normalizeImportedText, normalizeImportedGrade, sanitizeImportedSettings, rankRuns, bestRunPerPlayer } = pkg;

describe('chartIdOf', () => {
  it('produce string compuesto songId:chartKey', () => {
    expect(chartIdOf(7, 'hard')).toBe('7:hard');
  });

  it('acepta songId numérico o string sin perder estabilidad', () => {
    expect(chartIdOf(42, 'Challenge')).toBe('42:Challenge');
    expect(chartIdOf('42', 'Challenge')).toBe('42:Challenge');
  });

  it('preserva el casing del chartKey (importante para matching con .ssc)', () => {
    expect(chartIdOf(1, 'Beginner')).toBe('1:Beginner');
    expect(chartIdOf(1, 'beginner')).toBe('1:beginner');
  });
});

describe('sanitizePlayerName', () => {
  it('trim espacios al inicio y al final', () => {
    expect(sanitizePlayerName('  Elena  ')).toBe('Elena');
  });

  it('colapsa whitespace interno a un solo espacio', () => {
    expect(sanitizePlayerName('Elena   Cruces')).toBe('Elena Cruces');
  });

  it('strip de control chars (incluye DEL y \\u0000-\\u001f)', () => {
    expect(sanitizePlayerName('El\x00ena')).toBe('Elena');
    expect(sanitizePlayerName('El\x1fena')).toBe('Elena');
    expect(sanitizePlayerName('El\x7fena')).toBe('Elena');
  });

  it('capa a 12 caracteres', () => {
    expect(sanitizePlayerName('AbcdefghijklmnopQ')).toBe('Abcdefghijkl');
    expect(sanitizePlayerName('AbcdefghijklmnopQ').length).toBe(12);
  });

  it('vacío o solo whitespace → "Anónimo"', () => {
    expect(sanitizePlayerName('')).toBe('Anónimo');
    expect(sanitizePlayerName('   ')).toBe('Anónimo');
    expect(sanitizePlayerName('\t\n  \r')).toBe('Anónimo');
    expect(sanitizePlayerName(null)).toBe('Anónimo');
    expect(sanitizePlayerName(undefined)).toBe('Anónimo');
  });

  it('preserva acentos y caracteres no-ASCII Unicode', () => {
    expect(sanitizePlayerName('Élena')).toBe('Élena');
    expect(sanitizePlayerName('José')).toBe('José');
    expect(sanitizePlayerName('Ñoño')).toBe('Ñoño');
    expect(sanitizePlayerName('日本')).toBe('日本');
  });

  it('no rompe con input no-string (number, object)', () => {
    expect(sanitizePlayerName(42)).toBe('42');
    expect(sanitizePlayerName({})).toBe('[object Obje');  // toString truncado a 12
  });
});

describe('normalizeSearchText', () => {
  it('quita tildes y pasa a minúsculas', () => {
    expect(normalizeSearchText('Auditoría')).toBe('auditoria');
    expect(normalizeSearchText('  CANCIÓN Única ')).toBe('cancion unica');
  });
  it('una búsqueda sin tilde encuentra un título con tilde', () => {
    expect(normalizeSearchText('Prueba Auditoría ñ').includes(normalizeSearchText('auditoria'))).toBe(true);
  });
  it('null y undefined dan cadena vacía', () => {
    expect(normalizeSearchText(null)).toBe('');
    expect(normalizeSearchText(undefined)).toBe('');
  });
});

describe('rankRuns', () => {
  const r = (score, playedAt, extras = {}) => ({ score, playedAt, ...extras });

  it('ordena por score descendente', () => {
    const sorted = rankRuns([r(100, 1), r(300, 2), r(200, 3)]);
    expect(sorted.map(x => x.score)).toEqual([300, 200, 100]);
  });

  it('en ties por score, gana el playedAt más antiguo (convención arcade)', () => {
    const sorted = rankRuns([r(500, 100), r(500, 50), r(500, 200)]);
    expect(sorted.map(x => x.playedAt)).toEqual([50, 100, 200]);
  });

  it('es estable cuando score y playedAt coinciden (orden original)', () => {
    const a = r(100, 1, { name: 'A' });
    const b = r(100, 1, { name: 'B' });
    const c = r(100, 1, { name: 'C' });
    const sorted = rankRuns([a, b, c]);
    expect(sorted.map(x => x.name)).toEqual(['A', 'B', 'C']);
  });

  it('no muta el array original', () => {
    const input = [r(100, 1), r(300, 2)];
    const inputCopy = [...input];
    rankRuns(input);
    expect(input).toEqual(inputCopy);
  });

  it('maneja runs sin playedAt (los trata como 0)', () => {
    const sorted = rankRuns([r(100, undefined), r(100, 500)]);
    // El undefined→0 sale primero por ser "más antiguo"
    expect(sorted[0].playedAt).toBe(undefined);
  });

  it('array vacío devuelve array vacío', () => {
    expect(rankRuns([])).toEqual([]);
  });
});

describe('bestRunPerPlayer', () => {
  const r = (playerLower, score, playedAt, playerName) => ({
    playerLower, score, playedAt, playerName: playerName || playerLower
  });

  it('colapsa runs del mismo jugador, quedándose con la de mayor score', () => {
    const runs = [
      r('elena', 100, 1),
      r('elena', 300, 2),
      r('elena', 200, 3)
    ];
    const best = bestRunPerPlayer(runs);
    expect(best.length).toBe(1);
    expect(best[0].score).toBe(300);
  });

  it('match case-insensitive vía playerLower', () => {
    const runs = [
      { playerLower: 'elena', playerName: 'Elena', score: 100, playedAt: 1 },
      { playerLower: 'elena', playerName: 'ELENA', score: 200, playedAt: 2 }
    ];
    const best = bestRunPerPlayer(runs);
    expect(best.length).toBe(1);
    expect(best[0].score).toBe(200);
    expect(best[0].playerName).toBe('ELENA'); // el del run ganador
  });

  it('preserva el playerName original (no lowercase) del run ganador', () => {
    const runs = [
      r('elena', 100, 1, 'Elena'),
      r('elena', 300, 2, 'ELENA-2'),
      r('mario', 200, 3, 'Mario')
    ];
    const best = bestRunPerPlayer(runs);
    const elena = best.find(x => x.playerLower === 'elena');
    expect(elena.playerName).toBe('ELENA-2');
  });

  it('en ties por score, el playedAt más antiguo se queda con el slot', () => {
    const runs = [
      r('elena', 500, 200),
      r('elena', 500, 100)  // más antigua, gana el slot
    ];
    const best = bestRunPerPlayer(runs);
    expect(best[0].playedAt).toBe(100);
  });

  it('devuelve el resultado ya ordenado por rankRuns (score desc)', () => {
    const runs = [
      r('mario', 100, 1),
      r('elena', 300, 2),
      r('ana', 200, 3)
    ];
    const best = bestRunPerPlayer(runs);
    expect(best.map(x => x.playerLower)).toEqual(['elena', 'ana', 'mario']);
  });

  it('fallback a playerName.toLowerCase() si falta playerLower', () => {
    const runs = [
      { playerName: 'Elena', score: 100, playedAt: 1 },
      { playerName: 'elena', score: 200, playedAt: 2 }
    ];
    const best = bestRunPerPlayer(runs);
    expect(best.length).toBe(1);
    expect(best[0].score).toBe(200);
  });

  it('array vacío devuelve array vacío', () => {
    expect(bestRunPerPlayer([])).toEqual([]);
  });
});

// La normalización del grade es la ÚNICA barrera que impide que un grade con
// comillas o angle brackets llegue a los atributos `class` de la Biblioteca y
// de los rankings. Si esta función se toca, la tiene que romper una prueba.
describe('normalizeImportedGrade', () => {
  it('deja intactos los grades que genera el motor', () => {
    expect(normalizeImportedGrade('AAA')).toBe('AAA');
    expect(normalizeImportedGrade('AA')).toBe('AA');
    expect(normalizeImportedGrade('D')).toBe('D');
    expect(normalizeImportedGrade('S')).toBe('S');
    expect(normalizeImportedGrade('F')).toBe('F');
  });

  it('descarta comillas y angle brackets que romperían el atributo class', () => {
    // El grade se acota a 8 caracteres, así que "Aonclickx" queda en "Aonclick".
    expect(normalizeImportedGrade('A" onclick="x')).toBe('Aonclick');
    expect(normalizeImportedGrade('<img src=x onerror=alert(1)>')).toBe('imgsrcxo');
    expect(normalizeImportedGrade("'")).toBe('');
  });

  it('null y undefined dan cadena vacía', () => {
    expect(normalizeImportedGrade(null)).toBe('');
    expect(normalizeImportedGrade(undefined)).toBe('');
  });

  it('acota la longitud a 8 caracteres', () => {
    expect(normalizeImportedGrade('ABCDEFGHIJK')).toBe('ABCDEFGH');
  });
});

// Los ajustes llegan de un fichero que elige la usuaria. Si se copian tal cual,
// un string donde el motor espera un número rompe el cuadro de Ajustes y deja
// los ajustes corruptos en localStorage.
describe('sanitizeImportedSettings', () => {
  it('acepta los valores válidos del motor', () => {
    const out = sanitizeImportedSettings({
      globalOffset: 25, scrollSpeed: 1.5, speedMode: 'cmod',
      cmodBPM: 300, mmodBPM: 450, timingWindow: 'j6'
    });
    expect(out).toEqual({
      globalOffset: 25, scrollSpeed: 1.5, speedMode: 'cmod',
      cmodBPM: 300, mmodBPM: 450, timingWindow: 'j6'
    });
  });

  it('descarta un string donde el motor espera un número', () => {
    const out = sanitizeImportedSettings({ scrollSpeed: 'muy rápido' });
    expect(out.scrollSpeed).toBeUndefined();
  });

  it('descarta un enum que no existe', () => {
    const out = sanitizeImportedSettings({ speedMode: 'xmod2', timingWindow: 'j9' });
    expect(out.speedMode).toBeUndefined();
    expect(out.timingWindow).toBeUndefined();
  });

  it('descarta claves desconocidas y no inyecta __proto__', () => {
    const out = sanitizeImportedSettings({ '__proto__': { polluted: true }, inventada: 1, scrollSpeed: 2 });
    expect(Object.keys(out)).toEqual(['scrollSpeed']);
    expect({}.polluted).toBeUndefined();
  });

  it('entradas que no son objeto plano devuelven vacío', () => {
    expect(sanitizeImportedSettings(null)).toEqual({});
    expect(sanitizeImportedSettings(undefined)).toEqual({});
    expect(sanitizeImportedSettings(5)).toEqual({});
    expect(sanitizeImportedSettings([1, 2])).toEqual({});
  });
});

// El título y el artista llegan de un fichero que elige la usuaria. Si se
// guardan tal cual, un `title` que fuese un objeto reventaba el render de la
// biblioteca (`(s.title||'').toLowerCase()`) y dejaba la canción sin poder
// borrar desde la interfaz.
describe('normalizeImportedText', () => {
  it('conserva el texto tal cual, con tildes y eñes', () => {
    expect(normalizeImportedText('Prueba Auditoría ñ')).toBe('Prueba Auditoría ñ');
  });

  it('vacia lo que no es texto ni número', () => {
    expect(normalizeImportedText({ evil: true })).toBe('');
    expect(normalizeImportedText(['a'])).toBe('');
    expect(normalizeImportedText(null)).toBe('');
    expect(normalizeImportedText(undefined)).toBe('');
    expect(normalizeImportedText(true)).toBe('');
  });

  it('acepta un número finito y descarta Infinity y NaN', () => {
    expect(normalizeImportedText(42)).toBe('42');
    expect(normalizeImportedText(Infinity)).toBe('');
    expect(normalizeImportedText(NaN)).toBe('');
  });

  it('limpia caracteres de control y colapsa espacios', () => {
    expect(normalizeImportedText('Canción \x07 con   espacios')).toBe('Canción con espacios');
  });

  it('acota la longitud', () => {
    expect(normalizeImportedText('x'.repeat(500)).length).toBe(120);
    expect(normalizeImportedText('x'.repeat(500), 10).length).toBe(10);
  });
});

// `Number()` convierte null, '', [] y false en 0, y 0 es un número finito: sin
// esta comprobación, un backup manipulado dejaba `scrollSpeed: 0` (la pista no
// se mueve y la partida es injugable) o `cmodBPM: 0`.
describe('sanitizeImportedSettings — coerción numérica y rango', () => {
  it('descarta null, cadena vacía, array y booleano en las claves numéricas', () => {
    const out = sanitizeImportedSettings({
      globalOffset: null, scrollSpeed: '', cmodBPM: [], mmodBPM: false
    });
    expect(out).toEqual({});
  });

  it('acepta un texto numérico y descarta un texto no numérico', () => {
    expect(sanitizeImportedSettings({ scrollSpeed: '1.5' }).scrollSpeed).toBe(1.5);
    expect(sanitizeImportedSettings({ scrollSpeed: 'pronto' }).scrollSpeed).toBeUndefined();
  });

  it('acota los valores al rango del cuadro de Ajustes', () => {
    const out = sanitizeImportedSettings({
      globalOffset: 99999, scrollSpeed: 99, cmodBPM: 0, mmodBPM: 100000
    });
    expect(out.globalOffset).toBe(200);
    expect(out.scrollSpeed).toBe(3);
    expect(out.cmodBPM).toBe(100);
    expect(out.mmodBPM).toBe(700);
  });

  it('descarta Infinity y NaN', () => {
    const out = sanitizeImportedSettings({ scrollSpeed: Infinity, globalOffset: NaN });
    expect(out.scrollSpeed).toBeUndefined();
    expect(out.globalOffset).toBeUndefined();
  });
});
