// ============================================================================
//  ZIP ENCODER / DECODER (store-only, sin compresión)
// ============================================================================
//  Codificador ZIP en modo "store" (método 0, sin deflate) con las cabeceras
//  locales y del directorio central escritas a mano. Originally vivía dentro
//  de autostepper.html; aquí vive en un módulo propio para que las copias de
//  seguridad de la biblioteca (backup.js) y las pruebas de Vitest usen
//  EXACTAMENTE el mismo código.
//
//  Diferencia con los codificadores de autostepper.html y gh-autostepper.html:
//  aquí los nombres de archivo se marcan como UTF-8 (bit 11, 0x0800) en el
//  campo de flags de la cabecera local y del directorio central, de modo que
//  títulos con tilde o ñ se leen igual al restaurar. Los dos generadores
//  mantienen su codificador propio sin esa marca (A-08, fuera de este plan).
//
//  El lector (readZip) es el que ya usaba backup.js, movido aquí sin cambios
//  para que el módulo sea autocontenido y testeable.
//
//  Doble export: global de navegador (classic <script>) + CommonJS (Vitest).
// ============================================================================

// ============================================================
//                  ZIP ENCODER (store-only, no compression)
// ============================================================
let CRC_TABLE = null;
function makeCrcTable() {
  CRC_TABLE = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    CRC_TABLE[n] = c;
  }
}
function crc32(data) {
  if (!CRC_TABLE) makeCrcTable();
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < data.length; i++) {
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ data[i]) & 0xFF];
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function makeZip(files) {
  // files: [{ name: string, data: Uint8Array }]
  const enc = new TextEncoder();
  const local = [];
  const central = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const data = f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data);
    const crc = crc32(data);
    const size = data.length;

    // Local file header (30 + name + data)
    const lh = new Uint8Array(30 + nameBytes.length);
    const lhv = new DataView(lh.buffer);
    lhv.setUint32(0, 0x04034b50, true);
    lhv.setUint16(4, 20, true);
    lhv.setUint16(6, 0x0800, true); // flags = bit 11: nombre en UTF-8
    lhv.setUint16(8, 0, true);   // method = store
    lhv.setUint16(10, 0, true);  // mod time
    lhv.setUint16(12, 0x0021, true); // mod date 1980-01-01 (set valid date to avoid warnings)
    lhv.setUint32(14, crc, true);
    lhv.setUint32(18, size, true);
    lhv.setUint32(22, size, true);
    lhv.setUint16(26, nameBytes.length, true);
    lhv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);
    local.push(lh, data);

    // Central directory entry
    const ch = new Uint8Array(46 + nameBytes.length);
    const chv = new DataView(ch.buffer);
    chv.setUint32(0, 0x02014b50, true);
    chv.setUint16(4, 20, true);
    chv.setUint16(6, 20, true);
    chv.setUint16(8, 0x0800, true); // flags = bit 11: nombre en UTF-8
    chv.setUint16(10, 0, true);
    chv.setUint16(12, 0, true);
    chv.setUint16(14, 0x0021, true);
    chv.setUint32(16, crc, true);
    chv.setUint32(20, size, true);
    chv.setUint32(24, size, true);
    chv.setUint16(28, nameBytes.length, true);
    chv.setUint16(30, 0, true);
    chv.setUint16(32, 0, true);
    chv.setUint16(34, 0, true);
    chv.setUint16(36, 0, true);
    chv.setUint32(38, 0, true);
    chv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);
    central.push(ch);

    offset += lh.length + data.length;
  }

  const centralOffset = offset;
  let centralSize = 0;
  for (const c of central) centralSize += c.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, centralOffset, true);
  ev.setUint16(20, 0, true);

  let total = 0;
  for (const p of local) total += p.length;
  total += centralSize + 22;

  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of local) { out.set(p, pos); pos += p.length; }
  for (const c of central) { out.set(c, pos); pos += c.length; }
  out.set(eocd, pos);
  return out;
}

// ----- Límites de recursos de la lectura -------------------------------------
// El ZIP lo elige la usuaria, así que el bucle no puede hacer un trabajo
// ilimitado. Sin estos topes, un ZIP de 466 KB con 4.000 entradas apuntando
// todas al mismo bloque hacía que el CRC se calculara 4.000 veces sobre el
// mismo bloque: 1 GB hasheados por un fichero de 466 KB (unas 2.300 veces
// amplificado) y la pestaña congelada varios segundos.
// El tope de trabajo es proporcional al tamaño del fichero, así que una copia
// de seguridad legítima (que se verifica una vez) entra de sobra.
// Los mismos valores están en los otros dos lectores de ZIP del proyecto
// (gh-backup.js → ghReadZip y gh-play.html → parseZipStore). Si se tocan, se
// tocan los tres: los tres tienen que rechazar lo mismo.
const ZIP_MAX_ENTRIES = 20000;
const ZIP_MAX_HASH_RATIO = 8;
const ZIP_MIN_HASH_BUDGET = 4 * 1024 * 1024;

// ----- Minimal ZIP reader (store mode only) ---------------------------------
// Reads the End of Central Directory at the end of the buffer, then walks the
// central directory to find each file's local header offset. Only supports
// uncompressed entries (compression method 0) — sufficient for backups
// created by our own makeZip.
//
// El ZIP lo elige la usuaria, así que el lector NO se fía de lo que declara:
// antes de devolver una entrada comprueba que la cabecera local y los datos
// caben en el buffer y que el CRC coincide con los bytes leídos. Sin esas
// comprobaciones, un ZIP manipulado (tamaño inflado) colaba bytes del
// directorio central dentro del "audio" de una canción y la biblioteca
// acababa con audio corrupto y un mensaje de "restaurado" engañoso.
function readZip(uint8) {
  const dv = new DataView(uint8.buffer, uint8.byteOffset, uint8.byteLength);
  // Find EOCD: scan backwards from end (max 64KB comment per spec)
  let eocdOffset = -1;
  for (let i = uint8.length - 22; i >= Math.max(0, uint8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocdOffset = i; break; }
  }
  if (eocdOffset === -1) throw new Error('ZIP inválido: EOCD no encontrado');
  const numEntries = dv.getUint16(eocdOffset + 10, true);
  const cdSize     = dv.getUint32(eocdOffset + 12, true);
  const cdOffset   = dv.getUint32(eocdOffset + 16, true);
  // Tope de entradas: el EOCD declara un uint16 (hasta 65.535) y una copia
  // legítima usa dos ficheros por canción más el metadata, así que 20.000
  // entradas dejan margen de sobra para cualquier biblioteca real.
  if (numEntries > ZIP_MAX_ENTRIES) {
    throw new Error('ZIP corrupto: el fichero declara demasiadas entradas.');
  }
  // El directorio central declarado tiene que caber en el archivo.
  if (cdOffset > uint8.length || cdSize > uint8.length || cdOffset + cdSize > uint8.length) {
    throw new Error('ZIP corrupto: el directorio central declarado no cabe en el archivo.');
  }
  // Presupuesto de trabajo para la verificación del CRC. El total verificado
  // no puede multiplicarse sin límite: el tope es proporcional al tamaño del
  // fichero (con un suelo para los ficheros pequeños).
  let hashBudget = Math.max(ZIP_MIN_HASH_BUDGET, uint8.length * ZIP_MAX_HASH_RATIO);
  // El CRC de una misma región se calcula una sola vez, para que una entrada
  // repetida no multiplica el trabajo.
  const crcCache = new Map();
  const dec = new TextDecoder();
  const out = [];
  let p = cdOffset;
  for (let i = 0; i < numEntries; i++) {
    if (p + 46 > uint8.length || dv.getUint32(p, true) !== 0x02014b50) {
      throw new Error('ZIP corrupto: entrada CD inválida');
    }
    const method  = dv.getUint16(p + 10, true);
    const crc     = dv.getUint32(p + 16, true);
    const sizeC   = dv.getUint32(p + 20, true);
    const sizeU   = dv.getUint32(p + 24, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extLen  = dv.getUint16(p + 30, true);
    const cmtLen  = dv.getUint16(p + 32, true);
    const lhOff   = dv.getUint32(p + 42, true);
    const name    = dec.decode(uint8.subarray(p + 46, p + 46 + nameLen));
    // El mensaje NO incluye el nombre de la entrada. El nombre viene del
    // archivo que elige la usuaria y este error acaba pintado en la interfaz,
    // así que dejarlo fuera hace que el mensaje sea texto fijo y no pueda
    // inyectar nada, aunque algún `catch` futuro se olvide de escapar.
    if (method !== 0) throw new Error(`ZIP: una entrada usa compresión no soportada (método ${method}). Sincro solo restaura ZIP sin compresión.`);
    // En modo store el tamaño comprimido y el real coinciden. Si no, el ZIP
    // está manipulado.
    if (sizeC !== sizeU) throw new Error('ZIP corrupto: el tamaño declarado de una entrada no cuadra.');
    // La cabecera local tiene sus propios campos de longitud variables.
    if (lhOff + 30 > uint8.length) {
      throw new Error('ZIP corrupto: una entrada apunta fuera del archivo.');
    }
    const lhNameLen = dv.getUint16(lhOff + 26, true);
    const lhExtLen  = dv.getUint16(lhOff + 28, true);
    const dataStart = lhOff + 30 + lhNameLen + lhExtLen;
    // Los datos declarados tienen que caber en el archivo. Sin esta
    // comprobación, un tamaño inflado hacía que la entrada "audio" incluyera
    // el directorio central y el EOCD.
    if (dataStart + sizeU > uint8.length) {
      throw new Error('ZIP corrupto: una entrada declara más datos de los que contiene el archivo.');
    }
    // El trabajo de verificación se paga con el presupuesto. Sin este tope,
    // miles de entradas apuntando al mismo bloque hacen que el CRC se
    // calcule miles de veces sobre los mismos bytes.
    if (sizeU > hashBudget) {
      throw new Error('ZIP corrupto: el contenido declarado supera lo que el tamaño del fichero permite verificar.');
    }
    hashBudget -= sizeU;
    const data = uint8.subarray(dataStart, dataStart + sizeU);
    // Verificación del CRC: lo que se lee tiene que ser lo que se escribió.
    // El CRC de una región repetida se calcula una vez y se reutiliza.
    const cacheKey = lhOff + ':' + sizeU;
    let actualCrc = crcCache.get(cacheKey);
    if (actualCrc === undefined) {
      actualCrc = crc32(data);
      crcCache.set(cacheKey, actualCrc);
    }
    if (actualCrc !== crc) {
      throw new Error('ZIP corrupto: el contenido de una entrada no coincide con su checksum.');
    }
    out.push({ name, data });
    p += 46 + nameLen + extLen + cmtLen;
  }
  return out;
}

// ----- Doble export CJS para tests (Vitest) ---------------------------------
// Mismo patrón que parser.js y scores.js: en el navegador las funciones ya
// son globales (classic <script>), aquí se re-exportan para que el test
// pueda importarlas con `import pkg from '../stepmania-web/js/zip.js'`.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    crc32,
    makeZip,
    readZip
  };
}
