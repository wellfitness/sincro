// Ranking de guitarra separado por número de colores.
//
// Va en un archivo propio, y no en scores.js, por la caché de la PWA. Con una
// versión nueva sin confirmar, el navegador recibe el HTML nuevo y el JS viejo
// que tenía guardado. Un archivo nuevo no puede estar en esa caché antigua, así
// que la página nunca llama a una función que no existe.

// Número de colores con el que se jugó una partida de guitarra. Las partidas
// antiguas no lo guardaban y devuelven null.
const GH_COLOR_GROUPS = [['5', '5 colores'], ['4', '4 colores'], ['3', '3 colores'], [null, 'Sin especificar']];
function runColors(run) {
  const c = run && run.mods && run.mods.colors;
  return c === '3' || c === '4' || c === '5' ? c : null;
}
function groupRunsByColors(runs) {
  return GH_COLOR_GROUPS
    .map(([colors, label]) => ({ colors, label, runs: runs.filter(r => runColors(r) === colors) }))
    .filter(g => g.runs.length > 0);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { runColors, groupRunsByColors };
}
