import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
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

vi.mock("../../lib/api", () => ({
  getDashboardCourses: () => Promise.resolve({ courses: [] }),
  startTraining: () => Promise.resolve(null),
}));

import SettingsPanel from "../SettingsPanel";
import DashboardMenu from "../DashboardMenu";

afterEach(cleanup);

// Sin I18nProvider, useT cae al ingles de en.json: los dos titulos se buscan en
// ingles ("Settings" y "Dashboard").

/** Pinta un panel, lo abre por su disparador y devuelve su titulo (el <h2>). */
function tituloDelPanel(componente, nombreDelDisparador) {
  const { unmount } = render(componente);
  fireEvent.click(screen.getByRole("button", { name: nombreDelDisparador }));
  const titulo = screen.getByRole("heading", { name: nombreDelDisparador });
  const clases = titulo.className;
  unmount();
  return clases;
}

// El Tablero y la rueda de ajustes son los DOS paneles laterales del producto y
// tienen que leerse como el mismo sitio: si en uno el titulo es dorado y grande,
// en el otro tambien. Quedo a medias cuando la rueda recibio su titulo dorado y
// el Tablero se quedo en marfil.
//
// Se comparan las CLASES y no los colores: jsdom no aplica hojas de estilo, asi
// que el color calculado seria vacio en los dos y la prueba pasaria siempre. Los
// dos titulos salen del mismo modulo (`NavDrawer.module.css`), asi que clases
// iguales significa tratamiento igual, sin depender del hash del nombre ni de
// que el color sea dorado hoy y otro manana.
describe("los dos paneles laterales se ven como el mismo sitio", () => {
  it("el titulo del Tablero y el de la rueda llevan el mismo tratamiento", () => {
    const rueda = tituloDelPanel(<SettingsPanel menu={[]} />, "Settings");
    const tablero = tituloDelPanel(<DashboardMenu menu={[]} />, "Dashboard");

    expect(tablero).toBe(rueda);
  });

  it("ninguno de los dos queda sin clase, que haria trivial la comparacion", () => {
    // El control: con los dos en blanco la prueba de arriba tambien pasaria, y
    // entonces no estaria comprobando nada.
    const rueda = tituloDelPanel(<SettingsPanel menu={[]} />, "Settings");

    expect(rueda.trim()).not.toBe("");
  });
});
