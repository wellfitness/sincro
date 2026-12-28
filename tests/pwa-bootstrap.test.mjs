// Pruebas de la lógica pura del bloqueo de dispositivos no compatibles.
//
// Vive en stepmania-web/js/pwa-bootstrap.js (fuera del IIFE del bootstrap)
// porque es determinista y no toca el DOM. La comprobación de si el
// dispositivo es compatible sí necesita el navegador; aquí se pasa como
// parámetro (`isCompatible`), así que la matriz de rutas se puede ejecutar
// entera en Node.
//
// Contexto: Sincro no tiene versión móvil. Si una página del motor se carga en
// un móvil, la usuaria ve la app entera (que no se puede jugar sin alfombra) en
// lugar del cuadro de bloqueo. La barrera es esta decisión, así que necesita
// una red de seguridad automática: añadir una página nueva al motor y
// olvidarla en la lista debe saltar en las pruebas, no en producción.

import { describe, it, expect } from 'vitest';
import pkg from '../stepmania-web/js/pwa-bootstrap.js';
const { ENGINE_PAGE_RE, decodeEnginePath, shouldBlockEnginePage } = pkg;

// Páginas del motor. Si se añade una nueva, tiene que entrar aquí también.
const PAGINAS_MOTOR = [
  'play.html',
  'stepmania-play.html',
  'gh-play.html',
  'autostepper.html',
  'gh-autostepper.html',
  'test-pad.html',
  'rankings.html',
  'calibration.html',
  'luchar.html',
  'luchar-autostepper.html',
  'luchar-canciones.html',
];

// Páginas que NUNCA se bloquean: la portada, el tutorial (la portada lo
// enlaza y tiene que verse en móvil) y el shell que muestra el cuadro.
const PAGINAS_PUBLICAS = ['index.html', 'tutorial.html', 'app.html', ''];

describe('decodeEnginePath', () => {
  it('decodifica la ruta para que la regex la vea', () => {
    expect(decodeEnginePath('/stepmania-play%2ehtml')).toBe('/stepmania-play.html');
    expect(decodeEnginePath('/stepmania-play%2Ehtml')).toBe('/stepmania-play.html');
    expect(decodeEnginePath('/gh-play.html')).toBe('/gh-play.html');
  });
  it('no lanza con rutas mal formadas y devuelve la original', () => {
    expect(() => decodeEnginePath('/%ZZ')).not.toThrow();
    expect(decodeEnginePath('/%ZZ')).toBe('/%ZZ');
    expect(decodeEnginePath('/stepmania-play%.html')).toBe('/stepmania-play%.html');
  });
});

describe('shouldBlockEnginePage', () => {
  it('bloquea todas las páginas del motor en un dispositivo incompatible', () => {
    for (const p of PAGINAS_MOTOR) {
      expect(shouldBlockEnginePage('/' + p, false, false)).toBe(true);
    }
  });
  it('no bloquea en un dispositivo compatible', () => {
    for (const p of PAGINAS_MOTOR) {
      expect(shouldBlockEnginePage('/' + p, false, true)).toBe(false);
    }
  });
  it('bloquea también la ruta con el punto codificado (%2e)', () => {
    // El navegador NO decodifica location.pathname, pero el servidor sí
    // decodifica el %2e y sirve el fichero. Sin decodificar antes de
    // comparar, el motor se cargaba en un móvil saltándose el bloqueo.
    expect(shouldBlockEnginePage('/stepmania-play%2ehtml', false, false)).toBe(true);
    expect(shouldBlockEnginePage('/gh-play%2ehtml', false, false)).toBe(true);
    expect(shouldBlockEnginePage('/autostepper%2ehtml', false, false)).toBe(true);
    expect(shouldBlockEnginePage('/rankings%2ehtml', false, false)).toBe(true);
    expect(shouldBlockEnginePage('/play%2ehtml', false, false)).toBe(true);
    expect(shouldBlockEnginePage('/test-pad%2ehtml', false, false)).toBe(true);
    expect(shouldBlockEnginePage('/gh-autostepper%2ehtml', false, false)).toBe(true);
    expect(shouldBlockEnginePage('/luchar%2ehtml', false, false)).toBe(true);
    expect(shouldBlockEnginePage('/luchar-autostepper%2ehtml', false, false)).toBe(true);
    expect(shouldBlockEnginePage('/luchar-canciones%2ehtml', false, false)).toBe(true);
  });
  it('no bloquea nunca dentro del shell (la página va en un iframe)', () => {
    for (const p of PAGINAS_MOTOR) {
      expect(shouldBlockEnginePage('/' + p, true, false)).toBe(false);
      expect(shouldBlockEnginePage('/' + p + '%2e', true, false)).toBe(false);
    }
  });
  it('no bloquea la portada, el tutorial ni el shell', () => {
    for (const p of PAGINAS_PUBLICAS) {
      expect(shouldBlockEnginePage('/' + p, false, false)).toBe(false);
    }
  });
  it('bloquea la ruta del motor aunque venga en un subdirectorio', () => {
    expect(shouldBlockEnginePage('/sub/stepmania-play.html', false, false)).toBe(true);
    expect(shouldBlockEnginePage('/sub/stepmania-play%2ehtml', false, false)).toBe(true);
  });
  it('una ruta mal formada no rompe la decisión', () => {
    expect(() => shouldBlockEnginePage('/%ZZ', false, false)).not.toThrow();
    expect(shouldBlockEnginePage('/%ZZ', false, false)).toBe(false);
  });
  it('la regex de páginas del motor no se amplía a otras rutas', () => {
    expect(ENGINE_PAGE_RE.test('/stepmania-play.html')).toBe(true);
    expect(ENGINE_PAGE_RE.test('/index.html')).toBe(false);
    expect(ENGINE_PAGE_RE.test('/app.html')).toBe(false);
    expect(ENGINE_PAGE_RE.test('/tutorial.html')).toBe(false);
    expect(ENGINE_PAGE_RE.test('/stepmania-play.html.bak')).toBe(false);
  });
});
