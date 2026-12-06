/**
 * Las dos paginas legales muestran su propio texto en el idioma de la persona.
 *
 * El CUERPO de la politica viene del backend y es de un solo idioma (no se
 * prueba aqui). Lo que si es de la pagina: la etiqueta "Legal", el titulo, la
 * fecha de vigencia y el parrafo de respaldo. Antes iban en ingles fijo y la
 * fecha salia siempre con formato estadounidense.
 *
 * El copy NO se repite aqui: se deriva de los JSON.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import en from "../../i18n/messages/en.json";
import es from "../../i18n/messages/es.json";

let idioma = "en";
let politica = null;
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: idioma }) }),
  headers: async () => ({ get: () => "" }),
}));
vi.mock("../../lib/api", () => ({
  getActivePolicy: async () => politica,
  getFormPolicy: async () => null,
}));

import PrivacyPolicy from "../privacy-policy/page";
import CookiePolicy from "../cookie-policy/page";

afterEach(() => {
  cleanup();
  idioma = "en";
  politica = null;
});

const texto = (c) => c.textContent.replace(/\s+/g, " ");

describe("las claves del namespace legal", () => {
  const CLAVES = [
    "eyebrow", "privacyTitle", "effectiveFrom", "privacyFallback",
    "cookieTitle", "cookieFallbackBefore", "privacyLink", "cookieFallbackAfter",
  ];
  for (const k of CLAVES) {
    it(`legal.${k} esta en en.json y es.json`, () => {
      expect(typeof en.legal?.[k]).toBe("string");
      expect(typeof es.legal?.[k]).toBe("string");
    });
  }
  it("el parrafo de respaldo esta traducido de verdad", () => {
    for (const k of ["privacyTitle", "privacyFallback", "cookieTitle", "cookieFallbackBefore", "cookieFallbackAfter", "effectiveFrom"]) {
      expect(es.legal[k]).not.toBe(en.legal[k]);
    }
  });
  it("la fecha conserva su marcador en los dos idiomas", () => {
    expect(en.legal.effectiveFrom).toContain("{date}");
    expect(es.legal.effectiveFrom).toContain("{date}");
  });
});

describe("politica de privacidad", () => {
  it("en espanol: etiqueta, titulo, fecha y respaldo salen de es.json", async () => {
    idioma = "es";
    const { container } = render(await PrivacyPolicy());
    const t = texto(container);
    expect(t).toContain(es.legal.eyebrow);
    expect(t).toContain(es.legal.privacyTitle);
    expect(t).toContain(es.legal.privacyFallback);
    expect(t).not.toContain(en.legal.privacyFallback);
  });

  it("la fecha usa el idioma activo, no en-US", async () => {
    politica = { policy_version: "2", policy_start_date: "2026-03-15T12:00:00Z", policy_text: "cuerpo" };
    const fecha = (loc) =>
      new Date(politica.policy_start_date).toLocaleDateString(loc, { year: "numeric", month: "long", day: "numeric" });
    idioma = "es";
    const a = render(await PrivacyPolicy());
    expect(texto(a.container)).toContain(es.legal.effectiveFrom.replace("{date}", fecha("es")));
    cleanup();
    idioma = "en";
    const b = render(await PrivacyPolicy());
    expect(texto(b.container)).toContain(en.legal.effectiveFrom.replace("{date}", fecha("en")));
    expect(fecha("es")).not.toBe(fecha("en"));
  });
});

describe("politica de cookies", () => {
  it("en espanol: etiqueta, titulo, respaldo y enlace salen de es.json", async () => {
    idioma = "es";
    const { container } = render(await CookiePolicy());
    const t = texto(container);
    expect(t).toContain(es.legal.eyebrow);
    expect(t).toContain(es.legal.cookieTitle);
    expect(t).toContain(es.legal.cookieFallbackBefore);
    expect(t).toContain(es.legal.cookieFallbackAfter);
    expect(container.querySelector('a[href="/privacy-policy"]').textContent).toBe(es.legal.privacyLink);
  });

  it("en ingles sigue diciendo lo mismo que antes", async () => {
    const { container } = render(await CookiePolicy());
    expect(texto(container)).toContain("This site uses only essential cookies");
    expect(container.querySelector("h1").textContent).toBe("Cookie Policy");
  });
});
