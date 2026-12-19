/**
 * Ayudas compartidas para medir contraste WCAG contra los valores REALES de
 * tokens.css, tema por tema.
 *
 * Vivían dentro de `temasBlog.test.js`. Se sacaron aquí cuando una segunda
 * prueba (`contrasteTextoSecundario.test.js`) necesitó las mismas cuentas:
 * duplicar el cálculo de luminancia es justo la clase de copia que deja las
 * dos pruebas midiendo cosas distintas sin que nadie lo note.
 *
 * Este archivo NO termina en `.test.js` a propósito: así vitest no lo recoge
 * como suite vacía.
 */
import { expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const raiz = process.cwd();
export const leer = (p) => fs.readFileSync(path.join(raiz, p), "utf8");
export const sinComentarios = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");

/** Los valores de tokens.css, resueltos, para cada tema. */
export function temas() {
  const css = sinComentarios(leer("src/styles/tokens.css"));
  const corte = css.search(/^\[data-theme="light"\]\s*\{/m);
  expect(corte).toBeGreaterThan(-1);

  const declaraciones = (trozo) => {
    const mapa = {};
    for (const m of trozo.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
      mapa[m[1]] = m[2].trim();
    }
    return mapa;
  };
  const oscuro = declaraciones(css.slice(0, corte));
  const claro = { ...oscuro, ...declaraciones(css.slice(corte)) };
  // Si el corte falla, los mapas salen vacíos y la prueba pasaría en falso.
  expect(oscuro["--color-text-primary"]).toBeTruthy();
  return { oscuro, claro };
}

export function resolver(tokens, valor, nivel = 0) {
  const v = String(valor).trim();
  const m = /^var\((--[\w-]+)\)$/.exec(v);
  if (m && nivel < 10) return resolver(tokens, tokens[m[1]] ?? "", nivel + 1);
  return v;
}

function rgb(hex) {
  let v = hex.trim().replace(/^#/, "");
  if (v.length === 3) v = [...v].map((c) => c + c).join("");
  expect(v).toMatch(/^[0-9A-Fa-f]{6}$/);
  return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16));
}

function luminancia([r, g, b]) {
  const f = (x) => {
    const s = x / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contraste(tokens, fondoTok, textoTok) {
  const a = luminancia(rgb(resolver(tokens, fondoTok)));
  const b = luminancia(rgb(resolver(tokens, textoTok)));
  const [alto, bajo] = a > b ? [a, b] : [b, a];
  return (alto + 0.05) / (bajo + 0.05);
}

/** El token declarado para `propiedad` dentro de `selector`, tal cual.
 *
 * Busca el selector como CABEZA DE REGLA, no como texto: `.page` no debe
 * encontrarse dentro de `.pageHeader`, ni `body` dentro de `--font-body`. */
export function declarado(css, selector, propiedad) {
  for (const trozo of sinComentarios(css).split("}")) {
    const llave = trozo.indexOf("{");
    if (llave === -1) continue;
    if (trozo.slice(0, llave).trim() !== selector) continue;

    for (const declaracion of trozo.slice(llave + 1).split(";")) {
      const dosPuntos = declaracion.indexOf(":");
      if (dosPuntos === -1) continue;
      if (declaracion.slice(0, dosPuntos).trim() !== propiedad) continue;
      return declaracion.slice(dosPuntos + 1).trim();
    }
  }
  throw new Error(`no encontré ${selector} { ${propiedad}: ... }`);
}
