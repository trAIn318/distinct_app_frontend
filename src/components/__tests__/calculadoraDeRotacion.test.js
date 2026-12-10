/**
 * La calculadora de coste de rotacion que el white paper "The Cost of Not
 * Training" manda a usar desde /insights.
 *
 * La prueba que importa es la segunda: el paper publica su propio ejemplo
 * -120 personas, 70% de rotacion, $5.000 de reemplazo, $420.000 al ano- y la
 * calculadora tiene que dar ESE numero. Si el dia que alguien toque la cuenta
 * la calculadora y el paper dejan de coincidir, el lector ve dos cifras
 * distintas firmadas por la misma empresa.
 *
 * El copy NO se repite aqui. Se comprueba que cada texto sale de t() midiendo
 * contra es.json con el proveedor en espanol: un literal en ingles no podria
 * pasar esa prueba.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";

import TurnoverCalculator from "../TurnoverCalculator";
import { I18nProvider } from "../../i18n/client";
import en from "../../i18n/messages/en.json";
import es from "../../i18n/messages/es.json";

afterEach(cleanup);

function pintar(locale = "en") {
  const messages = locale === "es" ? es : en;
  return render(
    <I18nProvider locale={locale} messages={messages}>
      <TurnoverCalculator />
    </I18nProvider>
  );
}

/** Los tres campos, por su etiqueta accesible. */
function campos() {
  return {
    plantilla: screen.getByLabelText(en.calculator.teamLabel),
    rotacion: screen.getByLabelText(en.calculator.rateLabel),
    costo: screen.getByLabelText(en.calculator.costLabel),
  };
}

function escribir(campo, valor) {
  fireEvent.change(campo, { target: { value: valor } });
}

describe("la calculadora de coste de rotacion", () => {
  it("arranca con el ejemplo y su cuenta a la vista", () => {
    pintar();

    // 40 x 60% x $5.000 = $120.000, y 24 personas reemplazadas.
    expect(screen.getByText("$120,000")).toBeInTheDocument();
    expect(screen.getByText(/24 people replaced per year/)).toBeInTheDocument();
    expect(screen.getByText("40 staff × 60% × $5,000")).toBeInTheDocument();
  });

  it("da el MISMO numero que el ejemplo publicado en el white paper", () => {
    // El paper dice, con letras: "a 120-person team at 70% turnover, at the
    // $5,000 floor, carries $420,000 a year in replacement cost alone".
    pintar();
    const { plantilla, rotacion, costo } = campos();

    escribir(plantilla, "120");
    escribir(rotacion, "70");
    escribir(costo, "5000");

    expect(screen.getByText("$420,000")).toBeInTheDocument();
    expect(screen.getByText(/84 people replaced per year/)).toBeInTheDocument();
  });

  it("dice 'person' y no 'people' cuando sale exactamente una", () => {
    pintar();
    const { plantilla, rotacion } = campos();

    escribir(plantilla, "2");
    escribir(rotacion, "50");

    expect(screen.getByText(/1 person replaced per year/)).toBeInTheDocument();
    expect(screen.queryByText(/people replaced/)).not.toBeInTheDocument();
  });

  it("un campo vacio o negativo cuenta como cero y no pinta NaN", () => {
    pintar();
    const { plantilla, rotacion, costo } = campos();

    escribir(plantilla, "");
    expect(screen.getByText("$0")).toBeInTheDocument();

    escribir(plantilla, "40");
    escribir(rotacion, "-10");
    expect(screen.getByText("$0")).toBeInTheDocument();

    escribir(rotacion, "60");
    escribir(costo, "abc");
    expect(screen.getByText("$0")).toBeInTheDocument();

    expect(document.body.textContent).not.toMatch(/NaN/);
  });

  it("el aviso del pie nombra los valores de arranque de verdad", () => {
    // El handoff traia los numeros escritos a mano dentro de la frase ("40
    // staff, 60%, $5,000"). Escritos a mano, el dia que alguien cambie un
    // valor por omision el aviso miente. Van interpolados.
    pintar();

    const esperado = en.calculator.disclaimer
      .split("{team}").join("40")
      .split("{rate}").join("60")
      .split("{cost}").join("$5,000");

    expect(screen.getByText(esperado)).toBeInTheDocument();
  });

  it("el aviso sigue nombrando el ARRANQUE despues de cambiar los campos", () => {
    // El control de la prueba de arriba: si el aviso interpolara el estado en
    // vez de los valores por omision, diria "los numeros de arranque (120
    // staff...)", que es falso.
    pintar();
    escribir(campos().plantilla, "120");

    expect(document.body.textContent).toContain("(40 staff, 60%, $5,000)");
  });

  it("en espanol no queda ni una palabra en ingles fijo", () => {
    pintar("es");

    expect(screen.getByText(es.calculator.resultLabel)).toBeInTheDocument();
    expect(screen.getByLabelText(es.calculator.teamLabel)).toBeInTheDocument();
    expect(screen.getByLabelText(es.calculator.rateLabel)).toBeInTheDocument();
    expect(screen.getByLabelText(es.calculator.costLabel)).toBeInTheDocument();
    expect(screen.getByText(es.calculator.ctaButton)).toBeInTheDocument();

    // El control: las mismas etiquetas en ingles ya no estan en la pantalla.
    expect(screen.queryByText(en.calculator.resultLabel)).not.toBeInTheDocument();
    expect(screen.queryByText(en.calculator.ctaButton)).not.toBeInTheDocument();
  });

  it("en espanol los miles van agrupados hasta en los numeros de cuatro cifras", () => {
    // El espanol, por norma CLDR, NO agrupa los numeros de cuatro cifras:
    // Intl da "5000 US$" al lado de "120.000 US$". Dentro del mismo bloque
    // las dos cifras se leen como si fueran de distinta naturaleza, y el
    // paper publica "$5,000" agrupado. Por eso se fuerza la agrupacion.
    pintar("es");

    // Se mide contra textContent y no con getByText porque el normalizador
    // de testing-library convierte el espacio duro de Intl en uno normal.
    const texto = document.body.textContent;

    expect(texto).toContain("120.000\u00a0US$");
    expect(texto).toContain("5.000\u00a0US$");
    expect(texto).not.toMatch(/[^.\d]5000/);
  });

  it("los dos idiomas tienen exactamente las mismas claves", () => {
    const claves = (o, prefijo = "") =>
      Object.entries(o).flatMap(([k, v]) =>
        typeof v === "string" ? [`${prefijo}${k}`] : claves(v, `${prefijo}${k}.`)
      );

    expect(claves(es.calculator).sort()).toEqual(claves(en.calculator).sort());
  });

  it("el HTML del servidor ya trae la cuenta hecha, sin JavaScript", () => {
    // claude.md 5.1: "base HTML must be functional without JavaScript". La
    // cuenta se hace al pintar y no en un efecto justamente para esto: quien
    // llegue con el JavaScript bloqueado ve el ejemplo y su resultado, y lo
    // unico que pierde es que los numeros cambien al escribir.
    const html = renderToStaticMarkup(
      <I18nProvider locale="en" messages={en}>
        <TurnoverCalculator />
      </I18nProvider>
    );

    expect(html).toContain("$120,000");
    expect(html).toContain("40 staff");
    expect(html).toContain(en.calculator.resultLabel);
  });

  it("el boton lleva al formulario de HubSpot, en una pestana nueva y sin referrer", () => {
    pintar();

    const boton = screen.getByText(en.calculator.ctaButton);
    expect(boton).toHaveAttribute(
      "href",
      "https://42fuxj.share-na2.hsforms.com/24Ln277W4Q_q7nIfS-ugOhw"
    );
    expect(boton).toHaveAttribute("target", "_blank");
    expect(boton.getAttribute("rel")).toContain("noopener");
  });
});
