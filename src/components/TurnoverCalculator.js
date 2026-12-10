"use client";

/**
 * Calculadora del coste anual de la rotacion de personal.
 *
 * La manda el white paper "The Cost of Not Training": el paper da la formula a
 * mano y remite a esta calculadora para quien no quiera hacer la cuenta.
 *
 * DOS COSAS QUE SE APARTAN DEL HANDOFF DE DISENO, A PROPOSITO:
 *
 * 1. **No es un HTML suelto dentro de un iframe.** El handoff proponia
 *    `public/turnover-calculator.html` embebido con un iframe que se
 *    autoajusta mandando su altura por `postMessage`. Eso dejaba la
 *    calculadora FUERA del i18n del sitio: todas sus etiquetas iban escritas
 *    en ingles y el documento declaraba `lang="en"`, asi que con la interfaz
 *    en espanol se veria en ingles — exactamente la fuga de idioma que se
 *    acaba de cerrar en todo el sitio. Como componente, el texto pasa por t()
 *    y el apano de la altura desaparece.
 *
 * 2. **La cuenta se hace al pintar, no en un efecto.** Asi el HTML que sale
 *    del servidor YA trae el ejemplo y su resultado, y la pieza dice algo
 *    aunque el JavaScript no llegue nunca (claude.md 5.1: "base HTML must be
 *    functional without JavaScript"). Lo que el JavaScript anade es que los
 *    numeros cambien al escribir.
 *
 * NO MANDA NADA A NINGUNA PARTE. No hay peticiones, no hay analitica y los
 * numeros que escribe la persona no salen de su navegador.
 */

import { useMemo, useState } from "react";

import styles from "./TurnoverCalculator.module.css";
import { useLocale, useT } from "../i18n/client";

/** El formulario de consulta de Distinct en HubSpot, verificado: responde 200. */
export const ENLACE_DE_CONTACTO =
  "https://42fuxj.share-na2.hsforms.com/24Ln277W4Q_q7nIfS-ugOhw";

/**
 * Los valores de arranque.
 *
 * Plantilla y tasa son las que fijo el handoff. El costo es $5.000: el mismo
 * "piso conservador" que usa el white paper. Se decidio asi el 2026-12-09
 * porque el handoff traia $4.000 y las dos piezas de la misma campana no
 * pueden dar cifras distintas para la misma cosa.
 *
 * Son un EJEMPLO y no una media del sector; el aviso del pie lo dice, y los
 * nombra interpolando estas constantes en vez de repetirlos a mano, para que
 * el dia que se cambie un valor el aviso no se quede mintiendo.
 */
export const ARRANQUE = { plantilla: "40", rotacion: "60", costo: "5000" };

/**
 * El numero que escribio la persona, o 0.
 *
 * Vacio, texto, negativo y cero caen todos en 0: la alternativa es pintar
 * `NaN` o un coste negativo, que no significan nada en una factura.
 */
function cantidad(texto) {
  const x = parseFloat(texto);
  return Number.isFinite(x) && x > 0 ? x : 0;
}

export default function TurnoverCalculator() {
  const t = useT("calculator");
  const locale = useLocale();

  const [plantilla, setPlantilla] = useState(ARRANQUE.plantilla);
  const [rotacion, setRotacion] = useState(ARRANQUE.rotacion);
  const [costo, setCosto] = useState(ARRANQUE.costo);

  // Se formatea en el idioma de la persona: en espanol los miles van con
  // punto. La moneda es USD siempre, porque los precios de Distinct lo son.
  //
  // `useGrouping: "always"` porque el espanol, por norma, NO agrupa los
  // numeros de cuatro cifras: dejaria "5000 US$" justo encima de
  // "120.000 US$", dos cifras del mismo bloque leyendose distinto, y el
  // white paper publica la suya agrupada ("$5,000"). En ingles no cambia
  // nada. Lo comprueba la prueba de la agrupacion en espanol.
  const { dinero, numero } = useMemo(
    () => ({
      dinero: new Intl.NumberFormat(locale, {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 0,
        useGrouping: "always",
      }),
      numero: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }),
    }),
    [locale]
  );

  const equipo = cantidad(plantilla);
  const tasa = cantidad(rotacion);
  const reemplazo = cantidad(costo);

  const salidas = (equipo * tasa) / 100;
  const total = salidas * reemplazo;
  // Lo que cuestan 10 puntos de rotacion sobre esta misma plantilla.
  const diezPuntos = equipo * 0.1 * reemplazo;

  const campos = [
    {
      id: "turnover-team",
      label: t("teamLabel"),
      hint: t("teamHint"),
      valor: plantilla,
      set: setPlantilla,
      paso: "1",
    },
    {
      id: "turnover-rate",
      label: t("rateLabel"),
      hint: t("rateHint"),
      valor: rotacion,
      set: setRotacion,
      paso: "1",
    },
    {
      id: "turnover-cost",
      label: t("costLabel"),
      hint: t("costHint"),
      valor: costo,
      set: setCosto,
      paso: "50",
    },
  ];

  return (
    <div className={styles.card}>
      <h2 className={styles.heading}>{t("heading")}</h2>
      <p className={styles.intro}>{t("intro")}</p>

      <div className={styles.fields}>
        {campos.map((campo) => (
          <div key={campo.id}>
            <label className={styles.label} htmlFor={campo.id}>
              {campo.label}
            </label>
            <input
              id={campo.id}
              className={styles.input}
              type="number"
              min="0"
              step={campo.paso}
              inputMode="decimal"
              value={campo.valor}
              onChange={(e) => campo.set(e.target.value)}
            />
            <p className={styles.hint}>{campo.hint}</p>
          </div>
        ))}
      </div>

      {/* `aria-live` para que el lector de pantalla cante el resultado nuevo
          sin que la persona tenga que ir a buscarlo. */}
      <div className={styles.result} aria-live="polite">
        <span className={styles.resultLabel}>{t("resultLabel")}</span>
        <p className={styles.total}>{dinero.format(total)}</p>
        <p className={styles.people}>
          {salidas === 1
            ? t("peopleOne", { count: numero.format(salidas) })
            : t("peopleMany", { count: numero.format(salidas) })}
        </p>
        <p className={styles.math}>
          {t("math", {
            team: numero.format(equipo),
            rate: numero.format(tasa),
            cost: dinero.format(reemplazo),
          })}
        </p>
        <p className={styles.insight}>
          <strong>{t("pointsLead")}</strong>{" "}
          {t("pointsBody", { amount: dinero.format(diezPuntos) })}{" "}
          <strong>{t("personLead")}</strong>{" "}
          {t("personBody", { amount: dinero.format(reemplazo) })}
        </p>
      </div>

      <div className={styles.cta}>
        <p className={styles.ctaQuestion}>{t("ctaQuestion")}</p>
        <a
          className={styles.ctaButton}
          href={ENLACE_DE_CONTACTO}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t("ctaButton")}
        </a>
      </div>

      <p className={styles.disclaimer}>
        {t("disclaimer", {
          team: ARRANQUE.plantilla,
          rate: ARRANQUE.rotacion,
          cost: dinero.format(cantidad(ARRANQUE.costo)),
        })}
      </p>
    </div>
  );
}
