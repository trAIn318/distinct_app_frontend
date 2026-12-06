/**
 * Los textos que solo oye el lector de pantalla salen en el idioma de la persona.
 *
 * `aria-label`, `alt` y el texto de respaldo de `<video>` no se ven, y por eso
 * nadie notaba que estaban en ingles fijo: quien usa la app en espanol con un
 * lector de pantalla los oia en ingles. Cada uno pasa ahora por t().
 *
 * El copy NO se repite aqui. Los componentes de cliente se prueban con un
 * I18nProvider cuyas claves valen un centinela: si el atributo trae el
 * centinela, salio de t() y no de un literal. Los de servidor se prueban con
 * la cookie en espanol y se compara contra es.json.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import en from "../../i18n/messages/en.json";
import es from "../../i18n/messages/es.json";
import { I18nProvider } from "../../i18n/client";

let idioma = "en";
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: idioma }) }),
  headers: async () => ({ get: () => "" }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("../../lib/session", () => ({
  getCurrentUser: () => null,
  clearSession: () => {},
  saveSession: () => {},
}));
vi.mock("../../lib/api", () => ({
  getMenu: () => Promise.resolve([]),
  getActivePolicy: async () => null,
  getFormPolicy: async () => null,
  registerApi: vi.fn(),
  verifyRegisterOtpApi: vi.fn(),
}));
vi.mock("../../lib/preferences", () => ({
  SUPPORTED_LANGUAGES: [
    { code: "en", label: "English" },
    { code: "es", label: "Español" },
  ],
  getStoredTheme: () => "dark",
  getStoredLanguage: () => "en",
  setTheme: () => {},
  setLanguage: () => {},
  applyTheme: () => {},
  loadServerPreferences: () => Promise.resolve(null),
}));
vi.mock("../SettingsPanel", async (importOriginal) => {
  // Navigation monta el panel de ajustes; aqui se prueba por separado.
  return { default: () => null };
});
vi.mock("../DashboardMenu", () => ({ default: () => null }));
vi.mock("next/image", () => ({ default: () => null }));

import Navigation from "../Navigation";
import NavDrawer from "../NavDrawer";
import ScrollRail from "../ScrollRail";
import TestimonialsCarousel from "../TestimonialsCarousel";
import Footer from "../Footer";
import PlatformOverview from "../PlatformOverview";
import VideoSection from "../VideoSection";
import RegisterForm from "../../app/register/RegisterForm";
import PaperPage from "../../app/insights/[slug]/page";
import CategoryPage from "../../app/insights/category/[slug]/page";
import { getAllPapers, getAllCategories } from "../../lib/insights";
// SettingsPanel real (el mock de arriba solo aplica a Navigation).
const { default: SettingsPanelReal } = await vi.importActual("../SettingsPanel");

afterEach(() => {
  cleanup();
  idioma = "en";
});

// [namespace, clave] de cada texto que antes era literal.
const CLAVES = {
  breadcrumb: ["insights", "breadcrumbLabel"],
  footer: ["footer", "ariaLabel"],
  drawerClose: ["nav", "closePanel"],
  mainNav: ["nav", "mainNavigation"],
  toggleMenu: ["nav", "toggleMenu"],
  mobileNav: ["nav", "mobileNavigation"],
  platformAlt: ["platform", "imageAlt"],
  rail: ["rail", "pageSections"],
  uiLanguage: ["settings", "languageGroup"],
  theme: ["settings", "themeGroup"],
  prev: ["testimonials", "previous"],
  next: ["testimonials", "next"],
  selector: ["testimonials", "selector"],
  videoLabel: ["video", "ariaLabel"],
  videoFallback: ["video", "unsupported"],
  registerClose: ["register", "close"],
};

const centinela = (ns, k) => `§${ns}.${k}§`;

/** en.json con todas las claves de CLAVES sustituidas por su centinela. */
function mensajesCentinela() {
  const m = structuredClone(en);
  for (const [ns, k] of Object.values(CLAVES)) {
    m[ns] = { ...m[ns], [k]: centinela(ns, k) };
  }
  return m;
}

function conIdioma(ui) {
  return render(
    <I18nProvider locale="es" messages={mensajesCentinela()}>
      {ui}
    </I18nProvider>
  );
}
const S = (id) => centinela(...CLAVES[id]);

describe("las claves existen y estan traducidas", () => {
  for (const [id, [ns, k]] of Object.entries(CLAVES)) {
    it(`${id}: ${ns}.${k} esta en en.json y es.json y difiere`, () => {
      expect(typeof en[ns]?.[k]).toBe("string");
      expect(typeof es[ns]?.[k]).toBe("string");
      expect(es[ns][k]).not.toBe(en[ns][k]);
    });
  }
});

describe("componentes de cliente: el atributo sale de t()", () => {
  it("Navigation: las dos navegaciones y el boton del menu", () => {
    const { container } = conIdioma(<Navigation />);
    expect(container.querySelector(`nav[aria-label="${S("mainNav")}"]`)).not.toBeNull();
    expect(container.querySelector(`nav[aria-label="${S("mobileNav")}"]`)).not.toBeNull();
    expect(container.querySelector(`button[aria-label="${S("toggleMenu")}"]`)).not.toBeNull();
  });

  it("NavDrawer: el boton de cerrar", () => {
    conIdioma(
      <NavDrawer open onOpenChange={() => {}} label="x" trigger="T">
        <span>dentro</span>
      </NavDrawer>
    );
    expect(screen.getByRole("button", { name: S("drawerClose") })).toBeInTheDocument();
  });

  it("SettingsPanel: los grupos de idioma y tema", () => {
    const { container } = conIdioma(<SettingsPanelReal menu={[]} />);
    fireEvent.click(container.querySelector("button")); // abre el panel
    expect(container.querySelector(`[role="radiogroup"][aria-label="${S("uiLanguage")}"]`)).not.toBeNull();
    expect(container.querySelector(`[role="radiogroup"][aria-label="${S("theme")}"]`)).not.toBeNull();
  });

  it("ScrollRail: la navegacion de secciones", async () => {
    const main = document.createElement("main");
    main.innerHTML = "<section></section><section></section>";
    document.body.appendChild(main);
    try {
      conIdioma(<ScrollRail />);
      expect(await screen.findByRole("navigation", { name: S("rail") })).toBeInTheDocument();
    } finally {
      main.remove();
    }
  });

  it("TestimonialsCarousel: anterior, siguiente y selector", () => {
    const testimonios = [1, 2].map((id) => ({
      id, name: "N", role: "R", company: "C", content: "texto", rating: 5, city: "X",
    }));
    conIdioma(<TestimonialsCarousel testimonials={testimonios} />);
    expect(screen.getByRole("button", { name: S("prev") })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: S("next") })).toBeInTheDocument();
    expect(screen.getByRole("tablist", { name: S("selector") })).toBeInTheDocument();
  });

  it("RegisterForm: el boton de cerrar la politica", () => {
    conIdioma(<RegisterForm />);
    // El enlace a la politica abre el modal: es el unico boton con esa clase.
    fireEvent.click(screen.getAllByRole("button").find((b) => b.className.includes("policyLink")));
    expect(screen.getAllByRole("button", { name: S("registerClose") }).length).toBeGreaterThan(0);
  });
});

describe("componentes de servidor: salen en espanol con la cookie en es", () => {
  it("Footer", async () => {
    idioma = "es";
    const { container } = render(await Footer());
    expect(container.querySelector(`footer[aria-label="${es.footer.ariaLabel}"]`)).not.toBeNull();
  });

  it("PlatformOverview: el alt de la imagen", async () => {
    idioma = "es";
    const { container } = render(await PlatformOverview());
    expect(container.querySelector(`img[alt="${es.platform.imageAlt}"]`)).not.toBeNull();
  });

  it("VideoSection: el aria-label y el texto de respaldo", async () => {
    idioma = "es";
    const { container } = render(await VideoSection({}));
    expect(container.querySelector(`section[aria-label="${es.video.ariaLabel}"]`)).not.toBeNull();
    expect(container.querySelector("video").textContent).toContain(es.video.unsupported);
  });

  it("migas de pan del articulo y de la categoria", async () => {
    idioma = "es";
    const paper = getAllPapers()[0];
    const a = render(await PaperPage({ params: Promise.resolve({ slug: paper.slug }) }));
    expect(a.container.querySelector(`nav[aria-label="${es.insights.breadcrumbLabel}"]`)).not.toBeNull();
    cleanup();
    const cat = getAllCategories()[0];
    const b = render(await CategoryPage({ params: Promise.resolve({ slug: cat.slug }) }));
    expect(b.container.querySelector(`nav[aria-label="${es.insights.breadcrumbLabel}"]`)).not.toBeNull();
  });
});
