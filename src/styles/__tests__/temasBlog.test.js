/**
 * El blog tiene que leerse en los DOS temas.
 *
 * Esta prueba no mira nombres de tokens: resuelve los valores reales de
 * tokens.css para el tema oscuro y para el claro, saca de las hojas de estilo
 * del blog qué token usa cada superficie y cada texto, y calcula el contraste
 * WCAG de cada par en los dos temas.
 *
 * Existe porque el bug real no se veía leyendo el CSS: la tarjeta usaba
 * `--color-surface-light` (que NO cambia con el tema) y el título heredaba el
 * color de la página (que SÍ cambia). En tema claro quedaba casi blanco sobre
 * casi blanco: 1.08:1, invisible.
 */
import { describe, it, expect } from "vitest";
import { temas, contraste, declarado, leer } from "./ayudasContraste.js";

const PAGINAS = [
  "src/app/insights/page.module.css",
  "src/app/insights/[slug]/page.module.css",
  "src/app/insights/category/[slug]/page.module.css",
];

describe("el blog se lee en los dos temas", () => {
  const { oscuro, claro } = temas();

  it.each(PAGINAS)("%s: el texto se lee sobre el fondo de la página", (ruta) => {
    const css = leer(ruta);
    const fondo = declarado(css, ".page", "background");
    const texto = declarado(css, ".page", "color");

    expect(contraste(oscuro, fondo, texto)).toBeGreaterThanOrEqual(4.5);
    expect(contraste(claro, fondo, texto)).toBeGreaterThanOrEqual(4.5);
  });

  it("el título del paper se lee sobre la tarjeta (hereda el color de la página)", () => {
    const tarjeta = declarado(leer("src/components/PaperCard.module.css"), ".card", "background");
    const heredado = declarado(leer("src/app/insights/page.module.css"), ".page", "color");

    // Este es el par que estaba en 1.08:1 en tema claro.
    expect(contraste(oscuro, tarjeta, heredado)).toBeGreaterThanOrEqual(4.5);
    expect(contraste(claro, tarjeta, heredado)).toBeGreaterThanOrEqual(4.5);
  });

  it("el acento y el texto secundario de la tarjeta se distinguen en los dos temas", () => {
    const css = leer("src/components/PaperCard.module.css");
    const tarjeta = declarado(css, ".card", "background");
    const acento = declarado(css, ".cardCategory", "color");
    const secundario = declarado(css, ".cardMeta", "color");

    for (const tema of [oscuro, claro]) {
      // El ACENTO sigue en 3.0, y no por comodidad: --color-gold-muted mide
      // 4.476 sobre la tarjeta clara y 4.068 sobre el fondo claro, ambos bajo
      // AA. Llevarlo a 4.5 en los dos exige bajarlo hasta ~#826741, un dorado
      // visiblemente mas oscuro: eso es una decision de marca, no del blog.
      expect(contraste(tema, tarjeta, acento)).toBeGreaterThanOrEqual(3);
      // El TEXTO SECUNDARIO si: estuvo en 3.0 mientras media 3.72 en tema
      // oscuro, y ahora --color-smoke vale distinto en cada tema y cumple AA.
      expect(contraste(tema, tarjeta, secundario)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("el blog usa el mismo fondo que el resto del sitio", () => {
    const body = declarado(leer("src/styles/global.css"), "body", "background-color");
    for (const ruta of PAGINAS) {
      expect(declarado(leer(ruta), ".page", "background")).toBe(body);
    }
  });
});
