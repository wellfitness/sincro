// ============================================================================
//  LUCHAR — análisis del audio, tempo y coreografía.
//  Portado del juego de cámara del Oráculo (solo lectura) a script clásico.
// ============================================================================

// El BPM detectado sale de un retardo entero. Se afina probando tempos cercanos
// y quedándose con la rejilla de pulsos que más ataques recoge en toda la canción.
(function () {
// Con ese tempo exacto, dónde empieza el pulso para recoger más ataques. Solo
// cambia `mejor` si lo supera.
function encajarPulso(odf, fps, bpm, saltoFase, mejor = { bpm, inicio: 0, valor: -1 }) {
  const paso = fps * 60 / bpm;
  for (let fase = 0; fase < paso; fase += saltoFase) {
    let suma = 0, n = 0;
    for (let x = fase; x < odf.length - 1; x += paso, n++) {
      const i = Math.floor(x), k = x - i;
      suma += odf[i] * (1 - k) + odf[i + 1] * k;
    }
    if (n && suma / n > mejor.valor) mejor = { bpm, inicio: fase / fps, valor: suma / n };
  }
  return mejor;
}
function afinarPulso(odf, fps, bpm0) {
  let mejor = { bpm: bpm0, inicio: 0, valor: -1 };
  const probar = (bpm, saltoFase) => { mejor = encajarPulso(odf, fps, bpm, saltoFase, mejor); };
  for (let d = -0.025; d <= 0.025; d += 0.00025) probar(bpm0 * (1 + d), 1);
  const centro = mejor.bpm;
  for (let d = -0.0003; d <= 0.0003; d += 0.00003) probar(centro * (1 + d), 0.5);
  return mejor;
}

// El detector a veces confunde el pulso con otro que encaja cada tres golpes (140 en lugar de 210).
// Gana la rejilla de medios pulsos que más ataques recoge por encima de lo que recogería al azar.
function elegirPulso(odf, fps, bpm0) {
  const total = odf.reduce((a, v) => a + v, 0) || 1, margen = Math.round(fps * 0.02);
  const opciones = [1, 1.5, 2 / 3].map((x) => bpm0 * x).filter((b) => b >= 85 && b <= 215).map((b) => {
    const pulso = afinarPulso(odf, fps, b), paso = fps * 30 / pulso.bpm;
    let dentro = 0;
    for (let x = pulso.inicio * fps; x < odf.length; x += paso) for (let i = Math.round(x) - margen; i <= Math.round(x) + margen; i++) dentro += odf[i] || 0;
    return { ...pulso, encaje: dentro / total - Math.min(1, (2 * margen + 1) / paso) };
  });
  // Solo se cambia el primero si otro es claramente mejor.
  return opciones.reduce((m, o) => (o.encaje > m.encaje * 1.15 ? o : m));
}

// Mide cada 10 ms cuánto suenan graves, medios y agudos, y cuánto suben de golpe (los ataques).
const PASO_SONIDO = 0.01;
const percentil = (l, p) => Float32Array.from(l).sort()[Math.floor((l.length - 1) * p)] || 0;
function escuchar(buffer, dur) {
  const sr = buffer.sampleRate, salto = Math.round(sr * PASO_SONIDO), total = Math.floor(Math.min(buffer.length, dur * sr) / salto);
  const canales = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  const nivel = [0, 1, 2].map(() => new Float32Array(total)), volumen = new Float32Array(total);
  const a = 1 - Math.exp(-2 * Math.PI * 200 / sr), b = 1 - Math.exp(-2 * Math.PI * 2500 / sr);
  let g1 = 0, g2 = 0, m1 = 0, m2 = 0;
  for (let f = 0; f < total; f++) {
    let eg = 0, em = 0, ea = 0, ev = 0;
    for (let k = f * salto; k < (f + 1) * salto; k++) {
      let x = 0;
      for (const canal of canales) x += canal[k];
      x /= canales.length;
      g1 += a * (x - g1); g2 += a * (g1 - g2); m1 += b * (x - m1); m2 += b * (m1 - m2);
      eg += g2 * g2; em += (m2 - g2) ** 2; ea += (x - m2) ** 2; ev += x * x;
    }
    [eg, em, ea].forEach((e, i) => { nivel[i][f] = Math.sqrt(e / salto); });
    volumen[f] = Math.sqrt(ev / salto);
  }
  const ataques = nivel.map((n) => {
    const s = new Float32Array(total);
    for (let i = 3; i < total - 2; i++) s[i] = Math.max(0, (n[i] + n[i + 1] + n[i + 2] - n[i - 1] - n[i - 2] - n[i - 3]) / 3);
    const tope = percentil(s, 0.98) || 1;
    return s.map((v) => Math.min(1.5, v / tope));
  });
  // Los niveles se dejan de 0 a 1 para que el escenario se mueva con ellos.
  return { ataques, volumen, nivel: nivel.map((n) => { const tope = percentil(n, 0.98) || 1; return n.map((v) => Math.min(1, v / tope)); }) };
}

function azar(semilla) {
  let h = 2166136261;
  for (const ch of semilla) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let x = Math.imul(h ^ (h >>> 15), 1 | h);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

// Carriles: 0 pecho izquierdo, 1 cabeza izquierda, 2 cabeza derecha, 3 pecho derecho,
// 4 patada izquierda, 5 patada derecha, 6 y 7 patada lateral de cada pierna.
// `flechas` es el mínimo y el máximo por compás, según lo fuerte que suene. `hueco` es
// la separación mínima en segundos, `minas` la probabilidad de trampa cada dos pulsos
// y `bloque`, cada cuántos pulsos toca agacharse. Mandan los golpes y las patadas: lo
// que hay que evitar solo da variedad.
const NIVELES = {
  suave:   { flechas: [1, 3], hueco: 0.8,  dobles: false, minas: 0.05, bloque: 64 },
  normal:  { flechas: [1, 4], hueco: 0.24, dobles: true,  minas: 0.07, bloque: 32 },
  intenso: { flechas: [3, 8], hueco: 0.2,  dobles: true,  minas: 0.12, bloque: 32 },
};
const HUECO_MANO = 0.45, HUECO_PATADA = 0.8;
// Una patada lateral pide abrir la pierna y recogerla, así que necesita más sitio.
// Lo es una de cada tres. Entre dos trampas van al menos dos compases.
const HUECO_LATERAL = 1.2, CADA_LATERAL = 3, PULSOS_TRAMPA = 8;
// Cuántos golpes lleva la canción, elegido al crearla. Se redondea hacia fuera
// para que se note también en los compases que llevan uno o dos.
const DENSIDADES = {
  suave: (golpes) => Math.max(1, Math.floor(golpes * 0.7)),
  normal: (golpes) => Math.round(golpes),
  intenso: (golpes) => Math.ceil(golpes * 1.3),
};
const densidadDe = (valor) => (Object.hasOwn(DENSIDADES, valor) ? valor : 'normal');

// Qué suena en cada casilla de cada compás. Las casillas son medios pulsos.
function leerCompases(cancion, primero, beat) {
  const { ataques, volumen } = cancion.sonido, n = 8, paso = beat / 2;
  const lista = [];
  for (let b = primero; cancion.inicio + (b + 4) * beat < cancion.dur - 2; b += 4) {
    const t0 = cancion.inicio + b * beat;
    const casillas = Array.from({ length: n }, (_, k) => {
      const t = t0 + k * paso, c = Math.round(t / PASO_SONIDO);
      const [grave, medio, agudo] = ataques.map((s) => { let v = 0; for (let f = c - 5; f <= c + 5; f++) v = Math.max(v, s[f] || 0); return v; });
      return { t, k, grave, medio, agudo, fuerza: 0.6 * grave + medio + 0.5 * agudo };
    });
    const trozo = volumen.subarray(Math.round(t0 / PASO_SONIDO), Math.round((t0 + 4 * beat) / PASO_SONIDO));
    lista.push({ t0, casillas, fuerte: Math.sqrt(trozo.reduce((a, v) => a + v * v, 0) / (trozo.length || 1)) });
  }
  const bajo = percentil(lista.map((c) => c.fuerte), 0.1), alto = percentil(lista.map((c) => c.fuerte), 0.9);
  // Si toda la canción suena igual de fuerte, se queda en un punto medio alto.
  for (const c of lista) c.intensidad = alto - bajo < 0.15 * alto ? 0.7 : Math.max(0, Math.min(1, (c.fuerte - bajo) / (alto - bajo)));
  return lista;
}
const parecido = (a, b) => {
  let ab = 0, aa = 0, bb = 0;
  a.casillas.forEach((x, i) => ['grave', 'medio', 'agudo'].forEach((k) => { const y = b.casillas[i][k]; ab += x[k] * y; aa += x[k] ** 2; bb += y ** 2; }));
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
};

function crearCancion({ id, nombre, buffer, bpm, inicio, dur, coreos, densidad }) {
  const d = Math.min(buffer.duration, dur || 150);
  return { id, nombre, buffer, bpm, inicio, dur: d, coreos: coreos || null, densidad: densidadDe(densidad), sonido: escuchar(buffer, d) };
}

// `dur` (opcional) son los segundos que se van a jugar. Analizar el archivo
// entero en una canción larga no aporta nada y multiplica la espera, así que
// el pulso se busca solo en esa parte. Con `bpmForzado` se usa ese tempo y solo
// se busca dónde empieza.
function detectarPulso(buffer, dur, bpmForzado) {
  const P = window.AudioPipeline;
  const mono = P.toMono(buffer);
  const tope = Number.isFinite(+dur) && +dur > 0 ? Math.min(mono.length, Math.round(+dur * buffer.sampleRate)) : mono.length;
  const graves = P.bassEmphasize(mono.subarray(0, tope), buffer.sampleRate);
  const { env, framesPerSec } = P.computeEnergyEnvelope(graves, buffer.sampleRate);
  const odf = P.computeODF(env);
  const { bpm, inicio } = bpmForzado ? encajarPulso(odf, framesPerSec, bpmForzado, 0.5) : elegirPulso(odf, framesPerSec, P.detectBPM(odf, framesPerSec));
  if (!Number.isFinite(bpm) || bpm <= 0) throw new window.LucharAvisos.Aviso('No encuentro el pulso de esta canción.');
  // La ventana de análisis dura 23 ms y nota el golpe en cuanto lo roza: lo marca unos 20 ms antes.
  return { bpm, inicio: inicio + 0.02 };
}

function cancionDeBiblioteca(song, buffer) {
  const bpmOk = Number.isFinite(+song.bpm) && +song.bpm >= 40 && +song.bpm <= 300;
  const offsetOk = Number.isFinite(+song.offsetSec);
  // La duración la decide quien creó la canción (el generador analiza solo
  // una parte del audio y el juego reproduce esa misma parte). Sin duración
  // guardada se queda el tope de 150 s de `crearCancion`.
  const dur = Number.isFinite(+song.duration) && +song.duration > 0 ? +song.duration : undefined;
  const detectado = bpmOk && offsetOk ? null : detectarPulso(buffer, dur);
  return crearCancion({
    id: song.id,
    nombre: song.title || 'Sin título',
    buffer,
    bpm: bpmOk ? +song.bpm : detectado.bpm,
    inicio: offsetOk ? +song.offsetSec : detectado.inicio,
    dur,
    coreos: song.coreos,
    densidad: song.densidad
  });
}

function crearCoreografia(cancion, nivel, opciones, dia) {
  const { agacharse = true, patadas = true, trampas = true, saltar = true, esquivar = true } = opciones || {};
  const cfg = NIVELES[nivel], rnd = azar(`${cancion.id}|${nivel}|${dia}`), beat = 60 / cancion.bpm;
  const primero = Math.ceil((3 - cancion.inicio) / beat / 4) * 4;
  const compases = leerCompases(cancion, primero, beat), todas = compases.flatMap((c) => c.casillas);
  const umbral = 0.2 * percentil(todas.map((c) => c.fuerza), 0.95), muyFuerte = percentil(todas.map((c) => c.fuerza), 0.85);
  const brillo = (c) => c.agudo + 0.5 * c.medio - c.grave, brilloMedio = percentil(todas.filter((c) => c.fuerza > umbral).map(brillo), 0.5);
  // En canciones muy rápidas los obstáculos se espacian al doble, para que dé tiempo a hacerlos.
  const largo = cancion.bpm > 150 ? 2 : 1, bloque = cfg.bloque * largo, ciclo = 64 * largo;
  // En Suave la separación es tan amplia que no cabrían más golpes. Se acorta un
  // poco, y nunca por debajo de lo que necesita una mano.
  const densidad = densidadDe(cancion.densidad), hueco = densidad === 'intenso' ? Math.max(Math.min(cfg.hueco, HUECO_MANO), cfg.hueco / 1.3) : cfg.hueco;
  const barras = [], propuestas = [], vistos = [];
  let lados = [], ultimaDoble = -9;

  // Elige las casillas de un compás: las que más suenan, hasta el cupo que marca su intensidad.
  const elegir = (compas) => {
    const [min, max] = cfg.flechas, cupo = DENSIDADES[densidad](min + (max - min) * compas.intensidad), elegidas = [];
    const peso = (c) => c.fuerza * (c.k % (compas.casillas.length / 4) === 0 ? 1.15 : 1);
    for (const c of [...compas.casillas].sort((a, b) => peso(b) - peso(a))) {
      if (elegidas.length >= cupo || c.fuerza < umbral) break;
      if (elegidas.every((e) => Math.abs(e.t - c.t) >= hueco)) elegidas.push(c);
    }
    let mano = rnd() < 0.5 ? 0 : 1;
    const pasos = elegidas.sort((a, b) => a.k - b.k).map((c) => {
      mano = 1 - mano;
      // Lo agudo va arriba y lo grave a los lados.
      return { k: c.k, mano, arriba: brillo(c) > brilloMedio };
    });
    if (patadas) {
      const grave = elegidas.filter((c) => brillo(c) <= brilloMedio).sort((a, b) => b.grave - a.grave)[0];
      if (grave) pasos.find((p) => p.k === grave.k).patada = true;
    }
    return pasos;
  };

  compases.forEach((compas, i) => {
    const pos = i * 4, reservar = (tipo, extra) => barras.push({ t: compas.t0 + 2 * beat, tipo, estado: 'viva', ok: false, ...extra });
    // El último compás de cada bloque es para agacharse.
    if (agacharse && pos % bloque === bloque - 4) { reservar('agacharse'); return; }
    // Salto y objetos se reparten el resto del ciclo, con tres compases libres entre dos obstáculos.
    if (saltar && pos % ciclo === 12 * largo) { reservar('salto'); return; }
    if (esquivar && pos % ciclo === 44 * largo) {
      if (!lados.length) lados = ['puerta', 'izquierda', 'derecha'].sort(() => rnd() - 0.5);
      reservar('objeto', { lado: lados.pop() }); return;
    }
    // Si este compás suena como uno anterior, se repiten sus golpes. En la frase siguiente, en espejo.
    let modelo = vistos.find((v) => Math.abs(v.compas.intensidad - compas.intensidad) < 0.2 && parecido(v.compas, compas) > 0.96);
    if (!modelo) vistos.push(modelo = { compas, pasos: elegir(compas) });
    const espejo = Math.floor(i / 4) % 2;
    for (const p of modelo.pasos) {
      const c = compas.casillas[p.k], mano = espejo ? 1 - p.mano : p.mano;
      // En Suave abundan los compases de un solo golpe: uno para la pierna y otro para la mano.
      if (p.patada && (nivel !== 'suave' || modelo.pasos.length > 1 || i % 2)) { propuestas.push({ t: c.t, patada: true, mano }); continue; }
      const sola = modelo.pasos.every((q) => q === p || Math.abs(compas.casillas[q.k].t - c.t) >= HUECO_MANO);
      if (cfg.dobles && sola && c.fuerza >= muyFuerte && i - ultimaDoble >= 2) {
        ultimaDoble = i; propuestas.push({ t: c.t, doble: true, arriba: p.arriba });
      } else propuestas.push({ t: c.t, mano, arriba: p.arriba });
    }
  });

  // La mano tiene que poder llegar. Si no le da tiempo, golpea la otra, y si tampoco, se quita el golpe.
  const jugables = [], ultimaMano = [-9, -9], ultimaPatada = [-9, -9];
  let desdeLateral = 0, previaLateral = false;
  const libre = (m, t) => t - ultimaMano[m] >= HUECO_MANO;
  const poner = (t, mano, arriba) => { ultimaMano[mano] = t; jugables.push({ t, carril: mano ? (arriba ? 2 : 3) : (arriba ? 1 : 0), estado: 'viva' }); };
  for (const p of propuestas) {
    if (barras.some((b) => Math.abs(b.t - p.t) < 0.8)) continue;
    if (p.patada) {
      const pasado = p.t - Math.max(...ultimaPatada);
      if (pasado < (previaLateral ? HUECO_LATERAL : HUECO_PATADA)) continue;
      const lado = ultimaPatada[0] <= ultimaPatada[1] ? 0 : 1;
      previaLateral = ++desdeLateral >= CADA_LATERAL && pasado >= HUECO_LATERAL;
      if (previaLateral) desdeLateral = 0;
      ultimaPatada[lado] = p.t; jugables.push({ t: p.t, carril: (previaLateral ? 6 : 4) + lado, estado: 'viva' });
    } else if (p.doble && libre(0, p.t) && libre(1, p.t)) { poner(p.t, 0, p.arriba); poner(p.t, 1, p.arriba); }
    else {
      const mano = p.mano ?? 0;
      if (libre(mano, p.t)) poner(p.t, mano, p.arriba); else if (libre(1 - mano, p.t)) poner(p.t, 1 - mano, p.arriba);
    }
  }
  // Trampas en pulsos con el carril despejado, para que siempre se puedan evitar.
  const minas = [];
  let ultimaTrampa = -Infinity;
  if (trampas) {
    for (let b = primero + 8; cancion.inicio + b * beat < cancion.dur - 3; b += 2) {
      const t = cancion.inicio + b * beat;
      if (rnd() > cfg.minas || b - ultimaTrampa < PULSOS_TRAMPA || barras.some((x) => Math.abs(x.t - t) < 2 * beat)) continue;
      const libres = [0, 1, 2, 3].filter((l) => !jugables.some((n) => n.carril === l && Math.abs(n.t - t) < 0.45));
      if (libres.length) { ultimaTrampa = b; minas.push({ t, carril: libres[Math.floor(rnd() * libres.length)], estado: 'viva' }); }
    }
  }
  return { notas: jugables, barras, minas };
}

// ---------- Coreografía guardada ---------------------------------------------
// La coreografía que genera `crearCoreografia` lleva estado de partida
// (`estado`, `ok`). Para guardarla en la librería se empaqueta sin ese estado y
// con los tiempos en milisegundos; al cargarla se reconstruye viva. Los datos
// que llegan de un fichero importado se validan enteros: una coreografía con
// un carril o un tiempo que no cuadran no se carga.
const TIPOS_BARRA = ['agacharse', 'salto', 'objeto'];
const LADOS = ['puerta', 'izquierda', 'derecha'];
const MAX_NOTAS = 20000, MAX_BARRAS = 2000, MAX_MINAS = 5000, MAX_TIEMPO = 3600;
// Cambia cuando cambia el reparto de movimientos. Las guardadas con otro reparto se
// vuelven a crear al jugarlas. Las primeras no llevaban número.
const VERSION_COREO = 3;
const alDia = (datos) => !!datos && datos.version === VERSION_COREO;
const coreosAntiguas = (coreos) => Object.values(coreos || {}).some((c) => c && !alDia(c));
// Buscar el tempo o analizar un audio muy largo bloquea la página varios segundos. Esas
// canciones no se ponen al día al mirarlas en la lista, solo al jugarlas.
const MAX_EN_LISTA = 600;
const ligeraDePonerAlDia = ({ bpm, offsetSec, duration }) => bpm >= 40 && bpm <= 300 && Number.isFinite(offsetSec) && duration > 0 && duration <= MAX_EN_LISTA;
const milisegundos = (t) => Math.round(t * 1000) / 1000;

function empaquetarCoreografia(coreo, version = VERSION_COREO) {
  const { notas = [], barras = [], minas = [] } = coreo || {};
  return {
    version,
    notas: notas.map((n) => ({ t: milisegundos(n.t), carril: n.carril })),
    barras: barras.map((b) => (b.tipo === 'objeto'
      ? { t: milisegundos(b.t), tipo: b.tipo, lado: b.lado }
      : { t: milisegundos(b.t), tipo: b.tipo })),
    minas: minas.map((m) => ({ t: milisegundos(m.t), carril: m.carril })),
  };
}

function desempaquetarCoreografia(datos) {
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) return null;
  const { notas, barras, minas } = datos;
  if (!Array.isArray(notas) || !Array.isArray(barras) || !Array.isArray(minas)) return null;
  if (notas.length > MAX_NOTAS || barras.length > MAX_BARRAS || minas.length > MAX_MINAS) return null;
  const tiempo = (v) => Number.isFinite(+v) && +v >= 0 && +v <= MAX_TIEMPO;
  const carril = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
  const esObjeto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  for (const n of notas) if (!esObjeto(n) || !tiempo(n.t) || !carril(n.carril, 7)) return null;
  for (const b of barras) {
    if (!esObjeto(b) || !tiempo(b.t) || !TIPOS_BARRA.includes(b.tipo)) return null;
    if (b.tipo === 'objeto' && !LADOS.includes(b.lado)) return null;
  }
  for (const m of minas) if (!esObjeto(m) || !tiempo(m.t) || !carril(m.carril, 3)) return null;
  return {
    notas: notas.map((n) => ({ t: +n.t, carril: n.carril, estado: 'viva' })),
    barras: barras.map((b) => (b.tipo === 'objeto'
      ? { t: +b.t, tipo: b.tipo, lado: b.lado, estado: 'viva', ok: false }
      : { t: +b.t, tipo: b.tipo, estado: 'viva', ok: false })),
    minas: minas.map((m) => ({ t: +m.t, carril: m.carril, estado: 'viva' })),
  };
}

// Espejo: intercambia las dos manos y las patadas (carriles 0↔3, 1↔2, 4↔5 y
// 6↔7) y el lado de los objetos que hay que esquivar. Devuelve una coreografía
// nueva, sin tocar la que recibe, para poder jugar en espejo sin cambiar la
// guardada.
const CARRIL_ESPEJO = [3, 2, 1, 0, 5, 4, 7, 6];
const LADO_ESPEJO = { izquierda: 'derecha', derecha: 'izquierda', puerta: 'puerta' };
function espejoCoreografia(coreo) {
  const { notas = [], barras = [], minas = [] } = coreo || {};
  return {
    notas: notas.map((n) => ({ ...n, carril: CARRIL_ESPEJO[n.carril] ?? n.carril })),
    barras: barras.map((b) => (b.lado ? { ...b, lado: LADO_ESPEJO[b.lado] ?? b.lado } : { ...b })),
    minas: minas.map((m) => ({ ...m, carril: CARRIL_ESPEJO[m.carril] ?? m.carril })),
  };
}

// La coreografía guardada en la librería manda; si la canción no la trae para
// ese nivel (o la que trae no es válida), se genera al vuelo como siempre.
// Con `opciones.espejo` la coreografía resultante sale invertida.
function coreografiaDe(cancion, nivel, opciones, dia) {
  const { espejo = false } = opciones || {};
  const guardada = desempaquetarCoreografia(cancion.coreos && cancion.coreos[nivel]);
  const coreo = guardada ? filtrarCoreografia(guardada, opciones) : crearCoreografia(cancion, nivel, opciones, dia);
  return espejo ? espejoCoreografia(coreo) : coreo;
}

// La que se juega. Si la guardada lleva un reparto anterior, se genera la de
// ahora. Si al quitar movimientos se pierde algo de la guardada, se genera de nuevo
// con esos movimientos: filtrarla dejaría compases enteros vacíos.
function coreografiaParaJugar(cancion, nivel, opciones, dia) {
  const guardada = desempaquetarCoreografia(cancion.coreos && cancion.coreos[nivel]);
  const cuantos = (c) => c.notas.length + c.barras.length + c.minas.length;
  const completa = guardada && alDia(cancion.coreos[nivel]) && cuantos(filtrarCoreografia(guardada, opciones)) === cuantos(guardada);
  const coreo = coreografiaDe(completa ? cancion : { ...cancion, coreos: null }, nivel, opciones, dia);
  // Si de esta canción ya no sale ningún golpe, vale más la que tenía.
  return guardada && !coreo.notas.length ? coreografiaDe(cancion, nivel, opciones, dia) : coreo;
}

// La coreografía guardada trae todos los movimientos. Lo que la usuaria
// desactive en el menú se quita aquí, sin volver a generar nada.
function filtrarCoreografia(coreo, opciones) {
  const { patadas = true, esquivar = true, agacharse = true, saltar = true, trampas = true } = opciones || {};
  const { notas = [], barras = [], minas = [] } = coreo || {};
  return {
    notas: patadas ? notas.slice() : notas.filter((n) => n.carril < 4),
    barras: barras.filter((b) => (b.tipo === 'objeto' ? esquivar : b.tipo === 'agacharse' ? agacharse : saltar)),
    minas: trampas ? minas.slice() : [],
  };
}

const api = { PASO_SONIDO, NIVELES, HUECO_MANO, HUECO_PATADA, DENSIDADES, encajarPulso, afinarPulso, elegirPulso, escuchar, crearCancion, cancionDeBiblioteca, detectarPulso, crearCoreografia, coreografiaDe, coreografiaParaJugar,
  TIPOS_BARRA, LADOS, VERSION_COREO, coreosAntiguas, ligeraDePonerAlDia, empaquetarCoreografia, desempaquetarCoreografia, filtrarCoreografia, espejoCoreografia };
if (typeof window !== 'undefined') window.LucharMusica = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
