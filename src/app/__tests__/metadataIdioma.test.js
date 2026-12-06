/**
 * Los titulos y descripciones de pagina salen en el idioma de la persona.
 *
 * `export const metadata` es estatico y no puede llamar a t(), asi que durante
 * un tiempo la pestana del navegador (y lo que indexa Google) decia
 * "Sign In | Distinct..." aunque la app estuviera en espanol. Cada pagina pasa
 * a `generateMetadata` y estas pruebas lo vigilan.
 *
 * El copy NO se repite aqui: se deriva de los JSON, asi que el dia que cambie
 * una traduccion no revienta nada sin un defecto detras.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../i18n/messages/en.json";
import es from "../../i18n/messages/es.json";

let idioma = "en";
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: idioma }) }),
  headers: async () => ({ get: () => "" }),
}));
// Las paginas traen componentes y llamadas a la API que aqui no se ejercitan.
vi.mock("next/font/google", () => {
  const fuente = () => ({ variable: "" });
  return { Cormorant_Garamond: fuente, DM_Sans: fuente, DM_Mono: fuente, Playfair_Display: fuente };
});
vi.mock("next/link", () => ({ default: () => null }));
vi.mock("../../lib/api", () => ({
  getCourses: async () => [],
  getActivePolicy: async () => null,
  getFormPolicy: async () => null,
}));

const MARCA = " | Distinct Hospitality Solutions";

// [ruta de la pagina, namespace, clave del titulo, clave de la descripcion, sufijo]
// descripcion null = la pagina no declara descripcion.
const PAGINAS = [
  ["about/page.js", "aboutPage", "metaTitle", "metaDescription", MARCA],
  ["accept-invitation/page.js", "companyAdmin", "acceptMetaTitle", "acceptMetaDescription", MARCA],
  ["account/page.js", "account", "metaTitle", "metaDescription", MARCA],
  ["coming-soon/page.js", "comingSoon", "metaTitle", "metaDescription", MARCA],
  ["cookie-policy/page.js", "footer", "cookieMetaTitle", "cookieMetaDescription", MARCA],
  ["courses/page.js", "coursesPage", "metaTitle", "metaDescription", MARCA],
  ["dashboard/analytics/page.js", "analytics", "metaTitle", "metaDescription", MARCA],
  ["dashboard/analytics/properties/page.js", "analytics", "propertiesMetaTitle", "propertiesMetaDescription", MARCA],
  ["dashboard/analytics/upload/page.js", "analytics", "uploadMetaTitle", "uploadMetaDescription", MARCA],
  ["dashboard/eval/page.js", "eval", "metaTitle", "metaDescription", MARCA],
  ["dashboard/pay/page.js", "pay", "metaTitle", "metaDescription", MARCA],
  ["forgot-password/page.js", "forgotPassword", "metaTitle", "metaDescription", MARCA],
  ["insights/page.js", "insights", "metaTitle", "metaDescription", " | Distinct"],
  ["login/page.js", "login", "metaTitle", "metaDescription", MARCA],
  ["moodle-launch/page.js", "moodleLaunch", "metaTitle", null, MARCA],
  ["not-found.js", "notFound", "title", null, MARCA],
  ["privacy-policy/page.js", "footer", "privacyMetaTitle", "privacyMetaDescription", MARCA],
  ["register/page.js", "register", "metaTitle", "metaDescription", MARCA],
  ["settings/admin-company/import/page.js", "companyAdmin", "importMetaTitle", "importMetaDescription", MARCA],
  ["settings/admin-company/page.js", "companyAdmin", "metaTitle", "metaDescription", MARCA],
  ["settings/admin-company/training/page.js", "training", "metaTitle", "metaDescription", MARCA],
];

const MENSAJES = { en, es };
const cargar = (ruta) => import(/* @vite-ignore */ `../${ruta}`);

beforeEach(() => {
  idioma = "en";
});

describe.each(PAGINAS)("%s", (ruta, ns, claveTitulo, claveDesc, sufijo) => {
  it("ya no usa metadata estatica", () => {
    const fuente = readFileSync(join(__dirname, "..", ruta), "utf8");
    expect(fuente).not.toMatch(/export const metadata\b/);
    expect(fuente).toMatch(/export async function generateMetadata\b/);
  });

  it.each(["en", "es"])("el titulo y la descripcion salen en %s", async (lang) => {
    idioma = lang;
    const { generateMetadata } = await cargar(ruta);
    const meta = await generateMetadata();
    expect(meta.title).toBe(`${MENSAJES[lang][ns][claveTitulo]}${sufijo}`);
    if (claveDesc) expect(meta.description).toBe(MENSAJES[lang][ns][claveDesc]);
  });

  it("en espanol el titulo no es el ingles", async () => {
    idioma = "es";
    const { generateMetadata } = await cargar(ruta);
    const meta = await generateMetadata();
    expect(meta.title).not.toBe(`${en[ns][claveTitulo]}${sufijo}`);
  });
});

describe("lo que no es copy se conserva", () => {
  it("insights mantiene canonical, feed y Open Graph con la descripcion traducida", async () => {
    idioma = "es";
    const { generateMetadata } = await cargar("insights/page.js");
    const meta = await generateMetadata();
    expect(meta.alternates.canonical).toMatch(/\/insights$/);
    expect(meta.alternates.types["application/rss+xml"]).toMatch(/feed\.xml$/);
    expect(meta.openGraph.description).toBe(es.insights.metaDescription);
    expect(meta.openGraph.url).toMatch(/\/insights$/);
  });

  it.each(["moodle-launch/page.js", "not-found.js"])("%s sigue sin indexarse", async (ruta) => {
    const { generateMetadata } = await cargar(ruta);
    const meta = await generateMetadata();
    expect(meta.robots.index).toBe(false);
  });

  it("el layout traduce la descripcion y conserva la marca y metadataBase", async () => {
    idioma = "es";
    const { generateMetadata } = await cargar("layout.js");
    const meta = await generateMetadata();
    expect(meta.title).toBe("Distinct Hospitality Solutions");
    expect(meta.description).toBe(es.hero.metaDescription);
    expect(meta.metadataBase).toBeInstanceOf(URL);
  });
});
