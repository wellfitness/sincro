// Tests de los helpers puros de la copia de seguridad de guitarra.
//
// gh-backup.js toca el DOM al cargarse (el bind del input de restauración),
// pero ese acceso va protegido con `typeof document !== 'undefined'`, así que
// el módulo es importable en Node igual que backup.js.

import { describe, it, expect } from 'vitest';
import pkg from '../stepmania-web/js/gh-backup.js';
const { validateGhBackupMeta, _ghSanitizeGuitarMapping, _ghCleanGuitarMapping, ghMakeZip, ghReadZip } = pkg;

// La regresión que detectó la auditoría de seguridad: un `songs` que no es un
// array reventaba el for...of fuera del try/catch por chart y dejaba la
// importación congelada en "Leyendo ZIP...".
describe('validateGhBackupMeta', () => {
  it('acepta un metadata.json con la lista de partituras', () => {
    const meta = { version: 2, songs: [] };
    const res = validateGhBackupMeta(meta);
    expect(res.ok).toBe(true);
    expect(res.meta).toBe(meta);
  });

  it('rechaza una lista de partituras que no es un array', () => {
    for (const songs of [5, {}, null, 'partituras', undefined]) {
      const res = validateGhBackupMeta({ version: 2, songs });
      expect(res.ok).toBe(false);
      expect(res.message).toContain('la lista de partituras no es válida');
    }
  });

  it('rechaza un metadata.json que no es un objeto plano', () => {
    for (const meta of [null, undefined, 5, 'x', []]) {
      const res = validateGhBackupMeta(meta);
      expect(res.ok).toBe(false);
      expect(res.message).toContain('malformado');
    }
  });

  it('el mensaje de error es texto fijo, sin nada del fichero manipulado', () => {
    const res = validateGhBackupMeta({ songs: 5 });
    expect(res.message).not.toContain('<');
    expect(res.message).not.toContain('>');
  });
});

// La calibración de la guitarra llega del metadata.json, que elige la usuaria,
// y se pinta en la tabla de calibración de test-pad.html. Sin filtro, un ZIP
// manipulado dejaba en localStorage un texto que se interpolaba sin escapar en
// esa tabla: un XSS almacenado que sobrevivía a borrar la biblioteca.
describe('_ghSanitizeGuitarMapping', () => {
  it('conserva los valores que escribe el calibrador', () => {
    // `whammyAxis` es el índice del eje (entero), no una spec: lo escribe el
    // detector de palanca (test-pad.html → finishWhammy).
    const out = _ghSanitizeGuitarMapping({
      fretGreen: 0, fretRed: 1, strumUp: 7, whammyAxis: 2
    });
    expect(out).toEqual({
      fretGreen: 0, fretRed: 1, strumUp: 7, whammyAxis: 2
    });
  });

  it('conserva el mapa real del calibrador, incluidas las lecturas de la palanca', () => {
    // Es el mapa que deja el detector de whammy de test-pad.html: los tres
    // trastes, el strum en eje, el índice del eje de la palanca y las dos
    // lecturas crudas de reposo y "a fondo" (flotantes con signo).
    const real = {
      fretGreen: 0, fretRed: 1,
      strumUp: { axis: 1, dir: -1 },
      whammyAxis: 2, whammyRest: -0.983, whammyActive: 0.012
    };
    expect(_ghSanitizeGuitarMapping(real)).toEqual(real);
  });

  it('descarta un texto que se inyectaría como HTML en la tabla', () => {
    const out = _ghSanitizeGuitarMapping({
      fretGreen: '<img src=x onerror=alert(document.domain)>'
    });
    expect(out).toEqual({});
  });

  it('descarta un rol con nombre peligroso', () => {
    const out = _ghSanitizeGuitarMapping({
      'fretGreen"><script>alert(1)</script>': 1,
      fretRed: 2
    });
    expect(Object.keys(out)).toEqual(['fretRed']);
    expect(out.fretRed).toBe(2);
  });

  it('descarta un rol que el calibrador no escribe', () => {
    // Un rol inventado rompe la tabla de calibración (FRET_META[role] no
    // existe) y se colaría en el selector del data-role.
    const out = _ghSanitizeGuitarMapping({ fretPurple: 3, fretRed: 2 });
    expect(Object.keys(out)).toEqual(['fretRed']);
  });

  it('descarta índices de botón fuera de rango y specs de eje inválidas', () => {
    const out = _ghSanitizeGuitarMapping({
      fretGreen: 999, fretRed: -1, fretBlue: 1.5,
      strumUp: { axis: 99, dir: 1 }, strumDown: { axis: 2, dir: 7 },
      select: { axis: 2, dir: -1 }
    });
    expect(Object.keys(out)).toEqual(['select']);
    expect(out.select).toEqual({ axis: 2, dir: -1 });
  });

  it('descarta lecturas de palanca que no son números del rango del eje', () => {
    const out = _ghSanitizeGuitarMapping({
      whammyAxis: 2, whammyRest: 'x', whammyActive: 999
    });
    expect(out).toEqual({ whammyAxis: 2 });
  });

  it('entradas que no son objeto plano devuelven vacío', () => {
    expect(_ghSanitizeGuitarMapping(null)).toEqual({});
    expect(_ghSanitizeGuitarMapping(undefined)).toEqual({});
    expect(_ghSanitizeGuitarMapping(5)).toEqual({});
    expect(_ghSanitizeGuitarMapping([1, 2])).toEqual({});
  });

  it('una calibración con solo valores inválidos queda vacía', () => {
    const out = _ghSanitizeGuitarMapping({
      fretGreen: '<img src=x onerror=alert(1)>',
      fretRed: 'btn[9]'
    });
    expect(out).toEqual({});
  });

  it('no inyecta __proto__', () => {
    const raw = JSON.parse('{"__proto__": {"polluted": true}, "fretRed": 1}');
    const out = _ghSanitizeGuitarMapping(raw);
    expect(Object.keys(out)).toEqual(['fretRed']);
    expect({}.polluted).toBeUndefined();
  });
});

// La calibración vigente de la usuaria solo se sobrescribe si el backup trae
// una calibración utilizable. Si no, un backup manipulado podría borrarle la
// calibración con un `guitarMapping` sin valores válidos.
describe('_ghCleanGuitarMapping', () => {
  it('devuelve la calibración filtrada cuando hay algo válido', () => {
    const out = _ghCleanGuitarMapping({ fretRed: 1, whammyRest: -0.98 });
    expect(out).toEqual({ fretRed: 1, whammyRest: -0.98 });
  });

  it('devuelve null si no queda nada válido, para no tocar la calibración vigente', () => {
    expect(_ghCleanGuitarMapping({ fretGreen: '<img src=x onerror=alert(1)>' })).toBeNull();
    expect(_ghCleanGuitarMapping({})).toBeNull();
    expect(_ghCleanGuitarMapping(null)).toBeNull();
    expect(_ghCleanGuitarMapping(undefined)).toBeNull();
    expect(_ghCleanGuitarMapping('nope')).toBeNull();
  });
});

// El lector de guitarra tiene que comportarse igual que el de baile. La
// regresión que encontró la auditoría de seguridad: sin límite de trabajo,
// miles de entradas apuntando al mismo bloque hacían que el mismo bloque se
// verificara miles de veces y dejaban la pestaña congelada.
describe('ghReadZip', () => {
  it('rechaza un ZIP que multiplica el trabajo de verificación', () => {
    const hostile = makeZipWithRepeatedEntries(4000, 256 * 1024);
    expect(() => ghReadZip(hostile)).toThrow(/corrupto/i);
  });

  it('rechaza un ZIP que declara demasiadas entradas', () => {
    const hostile = makeZipWithRepeatedEntries(20001, 0);
    expect(() => ghReadZip(hostile)).toThrow(/demasiadas entradas/i);
  });

  it('lee una copia de seguridad legítima con un audio grande', () => {
    const audio = new Uint8Array(6 * 1024 * 1024);
    for (let i = 0; i < audio.length; i += 997) audio[i] = i % 251;
    const zip = ghMakeZip([
      { name: 'Partitura_1/audio.mp3', data: audio },
      { name: 'metadata.json', data: new TextEncoder().encode('{"kind":"gh-backup","songs":[]}') },
    ]);
    const out = ghReadZip(zip);
    expect(out.length).toBe(2);
    expect(out[0].data.length).toBe(audio.length);
    expect(out[1].name).toBe('metadata.json');
  });
});

// Construye un ZIP hostil: el directorio central repite la misma entrada
// `entryCount` veces, todas apuntando al mismo bloque de datos.
function makeZipWithRepeatedEntries(entryCount, payloadSize) {
  const zip = ghMakeZip([{ name: 'bloque.bin', data: new Uint8Array(payloadSize) }]);
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const cdOffset = dv.getUint32(zip.byteLength - 6, true);
  const nameLen = dv.getUint16(cdOffset + 28, true);
  const entryLen = 46 + nameLen;
  const oneEntry = zip.slice(cdOffset, cdOffset + entryLen);

  const cd = new Uint8Array(entryLen * entryCount);
  for (let i = 0; i < entryCount; i++) cd.set(oneEntry, i * entryLen);

  const out = new Uint8Array(cdOffset + cd.length + 22);
  out.set(zip.subarray(0, cdOffset), 0);
  out.set(cd, cdOffset);
  const odv = new DataView(out.buffer);
  const eocdOffset = cdOffset + cd.length;
  odv.setUint32(eocdOffset, 0x06054b50, true);
  odv.setUint16(eocdOffset + 8, entryCount, true);
  odv.setUint16(eocdOffset + 10, entryCount, true);
  odv.setUint32(eocdOffset + 12, cd.length, true);
  odv.setUint32(eocdOffset + 16, cdOffset, true);
  return out;
}
