import { describe, it, expect } from 'vitest';
import pkg from '../stepmania-web/js/zip.js';
const { makeZip, readZip } = pkg;
const enc = new TextEncoder();

describe('makeZip + readZip', () => {
  it('ida y vuelta conserva nombres con tilde y ñ y los bytes', () => {
    const files = [
      { name: 'Canción ñandú_1/chart.ssc', data: enc.encode('#TITLE:Canción;') },
      { name: 'Canción ñandú_1/audio.mp3', data: new Uint8Array([0, 255, 1, 254, 2]) },
    ];
    const out = readZip(makeZip(files));
    expect(out.map(f => f.name)).toEqual(files.map(f => f.name));
    expect(Array.from(out[1].data)).toEqual([0, 255, 1, 254, 2]);
    expect(new TextDecoder().decode(out[0].data)).toBe('#TITLE:Canción;');
  });
  it('marca los nombres como UTF-8 (bit 11 de flags)', () => {
    const zip = makeZip([{ name: 'ñ.txt', data: enc.encode('x') }]);
    const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    expect(dv.getUint16(6, true) & 0x0800).toBe(0x0800);
  });
  it('lista vacía produce un ZIP válido sin entradas', () => {
    const zip = makeZip([]);
    expect(zip).toBeInstanceOf(Uint8Array);
    expect(readZip(zip)).toEqual([]);
  });
  it('readZip rechaza datos que no son ZIP', () => {
    expect(() => readZip(new Uint8Array(40))).toThrow(/ZIP/);
  });
  it('readZip rechaza una entrada con el tamaño inflado', () => {
    const zip = makeZip([{ name: 'a.mp3', data: new Uint8Array([1, 2, 3, 4]) }]);
    const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    const cdOffset = dv.getUint32(dv.byteLength - 6, true);
    dv.setUint32(cdOffset + 24, 0xFFFFFF00, true); // tamaño sin comprimir
    expect(() => readZip(zip)).toThrow(/corrupto/i);
  });
  it('readZip rechaza una entrada con el CRC corrupto', () => {
    const zip = makeZip([{ name: 'a.txt', data: enc.encode('hola') }]);
    const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    const cdOffset = dv.getUint32(dv.byteLength - 6, true);
    dv.setUint32(cdOffset + 16, 0xDEADBEEF, true); // CRC del directorio central
    expect(() => readZip(zip)).toThrow(/checksum/i);
  });
  it('readZip rechaza una entrada que apunta fuera del archivo', () => {
    const zip = makeZip([{ name: 'a.txt', data: enc.encode('x') }]);
    const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    const cdOffset = dv.getUint32(dv.byteLength - 6, true);
    dv.setUint32(cdOffset + 42, 0xFFFFFF00, true); // offset de la cabecera local
    expect(() => readZip(zip)).toThrow(/corrupto/i);
  });
  it('readZip rechaza un directorio central que no cabe en el archivo', () => {
    const zip = makeZip([{ name: 'a.txt', data: enc.encode('x') }]);
    const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    dv.setUint32(dv.byteLength - 6, 0xFFFFFF00, true); // cdOffset del EOCD
    expect(() => readZip(zip)).toThrow(/corrupto/i);
  });

  // La regresión que encontró la auditoría de seguridad: el lector verificaba
  // el CRC de cada entrada sin ningún límite de trabajo. Un ZIP pequeño con
  // miles de entradas apuntando todas al mismo bloque hacía que el mismo
  // bloque se verificara miles de veces (1 GB hasheados por un fichero de
  // 466 KB, unas 2.300 veces amplificado) y dejaba la pestaña congelada.
  it('readZip rechaza un ZIP que multiplica el trabajo de verificación', () => {
    const hostile = makeZipWithRepeatedEntries(4000, 256 * 1024);
    expect(() => readZip(hostile)).toThrow(/corrupto/i);
  });

  it('readZip rechaza un ZIP que declara demasiadas entradas', () => {
    const hostile = makeZipWithRepeatedEntries(20001, 0);
    expect(() => readZip(hostile)).toThrow(/demasiadas entradas/i);
  });

  it('readZip admite una copia de seguridad legítima con un audio grande', () => {
    // El tope de trabajo es proporcional al tamaño del fichero, así que una
    // copia real con un audio de 6 MB tiene que leerse sin problemas.
    const audio = new Uint8Array(6 * 1024 * 1024);
    for (let i = 0; i < audio.length; i += 997) audio[i] = i % 251;
    const zip = makeZip([
      { name: 'Cancion_1/audio.mp3', data: audio },
      { name: 'metadata.json', data: enc.encode('{"version":2,"songs":[]}') },
    ]);
    const out = readZip(zip);
    expect(out.length).toBe(2);
    expect(out[0].data.length).toBe(audio.length);
    expect(out[1].name).toBe('metadata.json');
  });
});

// Construye un ZIP hostil: el directorio central repite la misma entrada
// `entryCount` veces, todas apuntando al mismo bloque de datos. Es la forma
// más barata de hacer que el lector verifique el mismo CRC miles de veces
// sin que el fichero crezca.
function makeZipWithRepeatedEntries(entryCount, payloadSize) {
  const zip = makeZip([{ name: 'bloque.bin', data: new Uint8Array(payloadSize) }]);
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
