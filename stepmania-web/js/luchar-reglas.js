// ============================================================================
//  LUCHAR — reglas puras: ventanas de acierto, golpe de mano, patada y nota.
//  Sin DOM ni cámara, para poder probarlas en Node (Vitest).
// ============================================================================
(function () {
const VENTANAS = [['Perfecto', 0.09, 100], ['Bien', 0.17, 70], ['Vale', 0.26, 40]];
const MARGEN = 0.26;
// Las ventanas de Luchar se escalan con los mismos factores que las de Bailar
// (J4 la más generosa, J7 la más estricta). J5 es la escala propia del modo.
const ESCALA_JUEZ = { j4: 1.5, j5: 1, j6: 0.84, j7: 0.66 };
const escalaDe = (juez) => ESCALA_JUEZ[juez] || 1;

function limitar(v, min, max) { return Math.min(max, Math.max(min, v)); }

function ventanasDe(juez) {
  const k = escalaDe(juez);
  return VENTANAS.map(([nombre, ventana, valor]) => [nombre, ventana * k, valor]);
}

const margenDe = (juez) => MARGEN * escalaDe(juez);

function juzgar(error, ventanas = VENTANAS) {
  const abs = Math.abs(error);
  for (const [nombre, ventana, valor] of ventanas) if (abs <= ventana) return { nombre, valor };
  return null;
}

// Distancia de la diana `d` al tramo recorrido de `a` a `b`, y punto (0..1) del tramo
// donde más cerca estuvo. Sirve para no perder golpes rápidos entre dos fotogramas.
function distancia(d, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
  const k = l ? limitar(((d.x - a.x) * dx + (d.y - a.y) * dy) / l, 0, 1) : 0;
  return { lejos: Math.hypot(d.x - a.x - k * dx, d.y - a.y - k * dy), k };
}

// Una mano por índice (0 izquierda, 1 derecha). Una diana queda "dentro" hasta que la
// mano sale de `reentrada` veces el radio, así una mano apoyada no golpea en bucle.
function crearGolpeadorManos({ radio, reentrada = 1.2, saltoMax = 0.25 }) {
  const dentro = [new Set(), new Set()];
  return {
    golpear(manos, previas, dianas, t, tPrevio) {
      const golpes = [];
      manos.forEach((m, i) => {
        if (!m) { dentro[i].clear(); return; }
        const previa = previas && previas[i] ? previas[i] : null;
        dianas.forEach((d, carril) => {
          if (dentro[i].has(carril)) {
            if (Math.hypot(d.x - m.x, d.y - m.y) > radio * reentrada) dentro[i].delete(carril);
            return;
          }
          const { lejos, k } = distancia(d, previa || m, m);
          if (lejos >= radio) return;
          if (Math.hypot(d.x - m.x, d.y - m.y) < radio * reentrada) dentro[i].add(carril);
          golpes.push({ carril, t: previa && t - tPrevio < saltoMax ? tPrevio + k * (t - tPrevio) : t });
        });
      });
      return golpes;
    },
    reiniciar() { dentro[0].clear(); dentro[1].clear(); }
  };
}

// Línea del pie: media espinilla de la pierna de pie. Tobillo y rodilla son la `y`
// (en píxeles de lienzo, crece hacia abajo) medida al colocarse.
function lineaPie(tobilloY, rodillaY) { return tobilloY - 0.5 * (tobilloY - rodillaY); }

function crearDetectorPie({ hist = 25 } = {}) {
  let arriba = false;
  return {
    sube(y, linea) {
      if (y < linea) { const nuevo = !arriba; arriba = true; return nuevo; }
      if (y > linea + hist) arriba = false;
      return false;
    },
    reiniciar() { arriba = false; }
  };
}

// Patada lateral: el tobillo se aleja de su cadera hacia fuera con el pie en el
// aire. Las dos medidas van en anchos de hombros. `alza` es lo que sube ese pie
// sobre el otro, así un paso al lado no cuenta. Basta con abrir unos 25 grados.
// Vuelve a contar al recoger la pierna o al apoyar el pie, aunque quede lejos.
const LATERAL = { fuera: 0.8, alza: 0.2, vuelta: 0.5, apoyo: 0.1 };
function crearDetectorLateral() {
  let abierta = false;
  return {
    abre({ fuera, alza }) {
      if (fuera < LATERAL.vuelta || alza < LATERAL.apoyo) abierta = false;
      if (abierta || fuera < LATERAL.fuera || alza < LATERAL.alza) return false;
      return (abierta = true);
    },
    reiniciar() { abierta = false; }
  };
}
// Una misma patada puede cruzar la línea del pie y además abrirse. Decide si lo que
// se ha visto cuenta como golpe. `hay` dice si toca una patada de cada tipo con esa pierna.
const MISMA_PATADA = 0.6;
function crearArbitroPatadas() {
  let ultima = -Infinity, tipoUltima = null;
  return {
    cuenta(tipo, hay, t) {
      const otro = tipo === 'frontal' ? 'lateral' : 'frontal';
      if (!hay[tipo] && (hay[otro] || (tipoUltima === otro && t - ultima < MISMA_PATADA))) return false;
      ultima = t; tipoUltima = tipo;
      return true;
    },
    reiniciar() { ultima = -Infinity; tipoUltima = null; }
  };
}

function elegirNota(notas, carril, real, margen = MARGEN) {
  let mejor = null;
  for (const n of notas) {
    if (n.estado !== 'viva' || n.carril !== carril) continue;
    const d = Math.abs(real - n.t);
    if (d <= margen && (!mejor || d < Math.abs(real - mejor.t))) mejor = n;
  }
  return mejor;
}

// Aprende poco a poco cuánto tarda todo en llegar. Con un desfase puesto a mano
// no aprende, porque iría anulando lo que se ha elegido.
function ajustarRetraso(retraso, error, desfase) {
  return desfase ? retraso : limitar(retraso + error * 0.08, 0, 0.3);
}

function calcularNota(cuenta, total) {
  const pct = (cuenta.Perfecto * 100 + cuenta.Bien * 70 + cuenta.Vale * 40) / (total || 1);
  return pct >= 95 ? 'S' : pct >= 85 ? 'A' : pct >= 70 ? 'B' : pct >= 50 ? 'C' : 'D';
}

const api = { VENTANAS, MARGEN, ESCALA_JUEZ, ventanasDe, margenDe, limitar, juzgar, distancia, crearGolpeadorManos, lineaPie, crearDetectorPie, crearDetectorLateral, crearArbitroPatadas, elegirNota, ajustarRetraso, calcularNota };
if (typeof window !== 'undefined') window.LucharReglas = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
