/**
 * El texto secundario tiene que cumplir AA (4.5:1) en los DOS temas.
 *
 * `--color-text-secondary` es el par más repetido del sitio: etiquetas de
 * formulario, metadatos de tarjeta, ayudas bajo los campos, encabezados de
 * tabla. Aparece en login, cuenta, los paneles de analytics, evaluaciones y
 * pagos. Hasta ahora valía lo mismo en los dos temas (#6E6E73), lo que en tema
 * claro da 4.50–4.95 pero en tema OSCURO daba 3.72:1 — bajo el mínimo de AA
 * para texto normal.
 *
 * La prueba mide contra los valores reales de tokens.css, no contra nombres,
 * así que detecta tanto un cambio de token como un cambio de su valor.
 */
import { describe, it, expect } from "vitest";
import { temas, contraste, declarado, leer } from "./ayudasContraste.js";

/** Las dos superficies sobre las que el sitio pinta texto secundario. */
const SUPERFICIES = [
  ["el fondo de la página", "var(--color-obsidian)"],
  ["una tarjeta", "var(--color-surface-dark)"],
];

describe("el texto secundario cumple AA en los dos temas", () => {
  const { oscuro, claro } = temas();

  it.each(SUPERFICIES)("se lee sobre %s en tema oscuro", (_, superficie) => {
    expect(contraste(oscuro, superficie, "var(--color-text-secondary)")).toBeGreaterThanOrEqual(4.5);
  });

  it.each(SUPERFICIES)("se lee sobre %s en tema claro", (_, superficie) => {
    expect(contraste(claro, superficie, "var(--color-text-secondary)")).toBeGreaterThanOrEqual(4.5);
  });

  it("el fondo que mide la prueba es el que el sitio pinta de verdad", () => {
    // Si global.css dejara de usar --color-obsidian en el body, las medidas de
    // arriba seguirían pasando mientras la pantalla real empeora.
    expect(declarado(leer("src/styles/global.css"), "body", "background-color")).toBe(
      "var(--color-obsidian)"
    );
  });
});
