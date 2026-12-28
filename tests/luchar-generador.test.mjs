import { describe, it, expect } from 'vitest';
import pkg from '../stepmania-web/js/luchar-generador.js';
const { DURACIONES, DURACION_POR_DEFECTO, MAX_SEGUNDOS, duracionAnalizada, semillaDeArchivo, esDuplicada, esAudio, resumenCoreografia, leerTempo } = pkg;

describe('leerTempo', () => {
  it('vacío significa detectarlo', () => {
    for (const v of ['', '  ', undefined, null]) expect(leerTempo(v)).toEqual({ valido: true, bpm: null });
  });
  it('admite de 40 a 240, con decimales y con coma', () => {
    expect(leerTempo('40')).toEqual({ valido: true, bpm: 40 });
    expect(leerTempo('240')).toEqual({ valido: true, bpm: 240 });
    expect(leerTempo('128,5')).toEqual({ valido: true, bpm: 128.5 });
  });
  it('rechaza lo que está fuera o no es un número', () => {
    for (const v of ['39.9', '241', '0', '-120', 'rápido', 'Infinity']) expect(leerTempo(v)).toEqual({ valido: false, bpm: null });
  });
});

describe('duracionAnalizada', () => {
  it('ofrece cuatro duraciones y la de por defecto es 2:30', () => {
    expect(DURACIONES.map((d) => d.id)).toEqual(['corta', 'media', 'larga', 'completa']);
    expect(DURACIONES.find((d) => d.id === DURACION_POR_DEFECTO).seg).toBe(150);
  });
  it('recorta al tope elegido', () => {
    expect(duracionAnalizada(300, 'corta')).toEqual({ seg: 90, recortada: true });
    expect(duracionAnalizada(300, 'media')).toEqual({ seg: 150, recortada: true });
    expect(duracionAnalizada(300, 'larga')).toEqual({ seg: 240, recortada: true });
  });
  it('no recorta si el audio cabe', () => {
    expect(duracionAnalizada(80, 'media')).toEqual({ seg: 80, recortada: false });
    expect(duracionAnalizada(90, 'corta')).toEqual({ seg: 90, recortada: false });
  });
  it('la canción completa nunca pasa de una hora', () => {
    expect(duracionAnalizada(7200, 'completa')).toEqual({ seg: 3600, recortada: true });
    expect(duracionAnalizada(600, 'completa')).toEqual({ seg: 600, recortada: false });
    expect(MAX_SEGUNDOS).toBe(3600);
  });
  it('una duración desconocida cae en la de por defecto', () => {
    expect(duracionAnalizada(300, 'inventada')).toEqual({ seg: 150, recortada: true });
    expect(duracionAnalizada(300, undefined)).toEqual({ seg: 150, recortada: true });
  });
  it('un audio sin duración válida devuelve cero', () => {
    for (const malo of [NaN, 0, -5, 'x', null, undefined]) expect(duracionAnalizada(malo, 'media').seg).toBe(0);
  });
});

describe('semillaDeArchivo', () => {
  it('es la misma para el mismo archivo', () => {
    expect(semillaDeArchivo('Mi canción.mp3', 1234)).toBe(semillaDeArchivo('Mi canción.mp3', 1234));
  });
  it('cambia con el nombre o con el tamaño', () => {
    expect(semillaDeArchivo('a.mp3', 1)).not.toBe(semillaDeArchivo('b.mp3', 1));
    expect(semillaDeArchivo('a.mp3', 1)).not.toBe(semillaDeArchivo('a.mp3', 2));
  });
  it('no se rompe con valores que no son texto ni número', () => {
    expect(typeof semillaDeArchivo(null, undefined)).toBe('string');
  });
});

describe('esDuplicada', () => {
  const biblioteca = [{ title: 'Café con leche', artist: 'Ana Ruiz' }, { title: 'Sin artista', artist: '' }];
  it('encuentra la misma canción aunque cambien tildes y mayúsculas', () => {
    expect(esDuplicada(biblioteca, 'cafe con leche', 'ANA RUIZ')).toBe(true);
  });
  it('no confunde canciones distintas', () => {
    expect(esDuplicada(biblioteca, 'Café con leche', 'Otro')).toBe(false);
    expect(esDuplicada(biblioteca, 'Otra', 'Ana Ruiz')).toBe(false);
  });
  it('da por el mismo al artista que falta y a la marca Unknown', () => {
    expect(esDuplicada(biblioteca, 'Sin artista', '')).toBe(true);
    expect(esDuplicada(biblioteca, 'Sin artista', 'Unknown')).toBe(true);
  });
  it('sin título no hay duplicado', () => {
    expect(esDuplicada(biblioteca, '', 'Ana Ruiz')).toBe(false);
  });
  it('una biblioteca que no es una lista no da duplicados', () => {
    expect(esDuplicada(null, 'Café con leche', 'Ana Ruiz')).toBe(false);
    expect(esDuplicada(undefined, 'Café con leche', 'Ana Ruiz')).toBe(false);
  });
  it('ignora entradas que no son canciones', () => {
    expect(esDuplicada([null, 'x', { title: 'Café con leche', artist: 'Ana Ruiz' }], 'Café con leche', 'Ana Ruiz')).toBe(true);
  });
});

describe('esAudio', () => {
  it('admite lo que el navegador marca como audio', () => {
    expect(esAudio('cosa.bin', 'audio/mpeg')).toBe(true);
    expect(esAudio('cosa.bin', 'AUDIO/FLAC')).toBe(true);
  });
  it('admite por extensión cuando el tipo no lo dice', () => {
    expect(esAudio('Cancion.MP3', '')).toBe(true);
    expect(esAudio('cancion.flac', undefined)).toBe(true);
  });
  it('rechaza lo que no es audio', () => {
    expect(esAudio('notas.txt', 'text/plain')).toBe(false);
    expect(esAudio('foto.png', 'image/png')).toBe(false);
    expect(esAudio('sin extension', '')).toBe(false);
    expect(esAudio(null, null)).toBe(false);
  });
});

describe('resumenCoreografia', () => {
  it('cuenta notas, barras y minas', () => {
    expect(resumenCoreografia({ notas: [1, 2], barras: [1], minas: [] })).toEqual({ notas: 2, barras: 1, minas: 0 });
  });
  it('tolera coreografías a medias', () => {
    expect(resumenCoreografia({})).toEqual({ notas: 0, barras: 0, minas: 0 });
    expect(resumenCoreografia(null)).toEqual({ notas: 0, barras: 0, minas: 0 });
  });
});
