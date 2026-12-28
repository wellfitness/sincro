// ============================================================================
//  LUCHAR — partida con varias canciones. Cada canción guarda quién la jugó,
//  porque en casa se alternan los turnos dentro de la misma partida.
// ============================================================================
(function () {
function crearSesion({ ids, nivel, jugador }) {
  const cola = Array.isArray(ids) ? ids.slice() : [], resultados = [];
  let i = 0, quien = jugador;
  return {
    nivel, total: cola.length,
    get indice() { return i; },
    get jugador() { return quien; },
    actual: () => (i < cola.length ? cola[i] : null),
    proxima: () => (i + 1 < cola.length ? cola[i + 1] : null),
    esUltima: () => i >= cola.length - 1,
    cambiarJugador(nombre) { quien = nombre; },
    // `resultado` es { titulo, puntos, precision, letra }.
    registrar(resultado) { resultados.push({ ...resultado, jugador: quien }); },
    // Pasa a la siguiente. Una canción que no se puede abrir se salta igual.
    avanzar() { i = Math.min(cola.length, i + 1); return i < cola.length; },
    resumen() {
      const porJugador = new Map();
      for (const r of resultados) {
        const p = porJugador.get(r.jugador) || { jugador: r.jugador, canciones: 0, puntos: 0 };
        p.canciones++; p.puntos += r.puntos; porJugador.set(r.jugador, p);
      }
      const suma = (campo) => resultados.reduce((a, r) => a + r[campo], 0);
      return {
        resultados: resultados.slice(), puntos: suma('puntos'),
        precision: resultados.length ? suma('precision') / resultados.length : 0,
        porJugador: [...porJugador.values()].sort((a, b) => b.puntos - a.puntos),
      };
    }
  };
}

const api = { crearSesion };
if (typeof window !== 'undefined') window.LucharSesion = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
