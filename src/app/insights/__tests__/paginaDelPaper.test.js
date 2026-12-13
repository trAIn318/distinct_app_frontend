/**
 * La pagina de un paper ensena la calculadora cuando ese paper la manda a usar.
 *
 * "The Cost of Not Training" remite al lector a la calculadora del coste de
 * rotacion. La pieza ya vivia en el indice del centro, ARRIBA de la lista, o
 * sea antes de leer nada; el paper la necesita debajo de su propio texto, que
 * es donde el lector acaba de ver la formula y tiene sus numeros en la cabeza.
 *
 * Se comprueba tambien el caso contrario: un paper que no la pide no la
 * arrastra. Si no, cualquier paper futuro saldria con una calculadora de
 * rotacion pegada al final venga a cuento o no.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "en" }) }),
  headers: async () => ({ get: () => "" }),
}));
vi.mock("next/image", () => ({
  default: (props) => {
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
    return <img {...props} />;
  },
}));

import PaperPage from "../[slug]/page";
import { I18nProvider } from "../../../i18n/client";
import en from "../../../i18n/messages/en.json";

afterEach(cleanup);

/** La pagina es un componente de servidor: se resuelve y se pinta su arbol. */
async function pintar(slug) {
  const arbol = await PaperPage({ params: Promise.resolve({ slug }) });
  return render(
    <I18nProvider locale="en" messages={en}>
      {arbol}
    </I18nProvider>
  );
}

describe("la pagina de un paper", () => {
  it("ensena la calculadora cuando el paper la pide", async () => {
    await pintar("the-cost-of-not-training");

    expect(
      screen.getByRole("heading", { name: en.calculator.heading })
    ).toBeInTheDocument();
    // El ancla a la que apunta el cuerpo del paper.
    expect(document.getElementById("calculator")).not.toBeNull();
  });

  it("no la ensena en un paper que no la pide", async () => {
    await pintar("ai-automation-in-hospitality");

    expect(
      screen.queryByRole("heading", { name: en.calculator.heading })
    ).toBeNull();
    expect(document.getElementById("calculator")).toBeNull();
  });
});
