// ============================================================================
//  LUCHAR — qué escenario toca en cada canción. Sin DOM, se prueba en Node.
// ============================================================================
(function () {
// `pie` es la altura del suelo del público en el fondo de 640 × 270 y `tinte`
// el color por el que se multiplica para que encaje con la luz.
const ESCENARIOS = [
  { id: 'puerto', nombre: 'Puerto', pie: 232, tinte: '#968cbe', efecto: 'agua' },
  { id: 'dojo', nombre: 'Templo', pie: 214, tinte: '#be8c96', efecto: 'petalos' },
  { id: 'gimnasio', nombre: 'Gimnasio', pie: 196, tinte: '#787378', efecto: 'polvo' },
  { id: 'mercado', nombre: 'Mercado', pie: 216, tinte: '#aa96a0', efecto: 'vapor' },
  { id: 'feria', nombre: 'Verbena', pie: 222, tinte: '#b496a5', efecto: 'fuegos' },
  { id: 'volcan', nombre: 'Ruinas', pie: 204, tinte: '#be878c', efecto: 'ascuas' },
];
const SORPRESA = 'sorpresa';
const ids = ESCENARIOS.map((e) => e.id);
const escenario = (id) => ESCENARIOS.find((e) => e.id === id) || ESCENARIOS[0];

// Reparte los escenarios al azar como una baraja: salen todos antes de repetir
// y nunca sale el mismo dos veces seguidas, ni al volver a barajar. Lo que
// queda por salir se guarda en los ajustes, así que sirve entre visitas.
function siguienteEscenario({ elegido = SORPRESA, quedan = [], ultimo = '' } = {}, azar = Math.random) {
  if (ids.includes(elegido)) return { id: elegido, quedan, ultimo: elegido };
  let baraja = [...new Set(Array.isArray(quedan) ? quedan : [])].filter((id) => ids.includes(id));
  if (!baraja.length) baraja = ids.slice();
  const posibles = baraja.filter((id) => id !== ultimo);
  // Si solo quedaba el que acaba de salir, se baraja de nuevo sin él.
  const lista = posibles.length ? posibles : ids.filter((id) => id !== ultimo);
  const id = lista[Math.min(lista.length - 1, Math.floor(azar() * lista.length))];
  return { id, quedan: (posibles.length ? baraja : lista).filter((x) => x !== id), ultimo: id };
}

const api = { ESCENARIOS, SORPRESA, escenario, siguienteEscenario };
if (typeof window !== 'undefined') window.LucharEscenarios = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
