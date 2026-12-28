// Los selectores de archivo de las páginas de Luchar tienen que poder
// alcanzarse con el teclado. styles.css oculta todos los input[type=file] con
// display:none (regla global, sin ancestro), así que cada página necesita la
// clase `visually-hidden` en su input y una regla en luchar.css con más
// especificidad que lo devuelva al orden de tabulación. Es el mismo patrón que
// ya usa rankings.html; sin él, la acción principal de cada página —añadir
// canciones, importar la copia— solo responde al ratón.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync('stepmania-web/css/luchar.css', 'utf8');
const paginas = ['luchar-autostepper.html', 'luchar-canciones.html']
  .map((f) => ({ f, html: readFileSync(f, 'utf8') }));

describe('selectores de archivo de Luchar', () => {
  it.each(paginas.map((p) => [p.f, p.html]))('%s marca su input de archivo como oculto a la vista, no como inexistente', (f, html) => {
    const inputs = html.match(/<input type="file"[^>]*>/g) || [];
    expect(inputs.length).toBeGreaterThan(0);
    for (const etiqueta of inputs) expect(etiqueta).toMatch(/class="[^"]*\bvisually-hidden\b[^"]*"/);
  });

  it('luchar.css devuelve el input al orden de tabulación con más especificidad que la regla global', () => {
    expect(css).toMatch(/#menu input\[type=file\]\.visually-hidden\s*\{[^}]*display:\s*inline-block/);
    expect(css).toMatch(/\.visually-hidden\s*\{[^}]*clip-path/);
  });

  it('la zona que envuelve el input marca el foco', () => {
    expect(css).toMatch(/\.zona:focus-within/);
  });
});
