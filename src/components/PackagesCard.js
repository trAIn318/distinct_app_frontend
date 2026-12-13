"use client";

/**
 * PackagesCard — los paquetes de cursos de una persona: la tienda y lo comprado.
 *
 * Es la HERMANA de MembershipCard, no su continuación, y por eso es otro panel:
 * una membresía es una suscripción mensual al catálogo entero y un paquete es un
 * pago único por unos cursos elegidos. Las dos se le pueden ofrecer a la misma
 * persona y ninguna depende de la otra.
 *
 * DOS BLOQUES Y DOS PETICIONES INDEPENDIENTES, y eso es deliberado:
 *
 *   `GET /api/pay/paquetes/`     — la tienda. Cuelga de los interruptores de
 *                                  venta, y un 404 significa "hoy no hay
 *                                  tienda" (pagos apagados, paquetes apagados o
 *                                  catálogo vacío), que es un estado NORMAL y
 *                                  el que hay hoy: no se pinta ningún error.
 *   `GET /api/pay/mis-paquetes/` — lo ya comprado. NO cuelga de ningún
 *                                  interruptor de venta.
 *
 * Que la tienda esté cerrada no puede esconder lo que alguien ya pagó, así que
 * un fallo o un 404 de la primera no impide pintar la segunda. Ese es el único
 * motivo por el que son dos estados y no uno.
 *
 * TRES COSAS QUE ESTA PANTALLA EXISTE PARA NO DECIR:
 *
 * 1. **Un descuento inventado.** El backend manda el CÓDIGO del cupón, nunca un
 *    porcentaje: el descuento lo define el cupón en Stripe y lo administra una
 *    persona a mano. Pintar "50%" aquí sería una cifra que el día que el cupón
 *    cambie contradice al checkout, que es el que cobra.
 *
 * 2. **"Ya tienes tus cursos" cuando Moodle no los confirmó.** La respuesta de
 *    elegir trae `entrega`, que es lo que Moodle CONFIRMÓ y no lo que se le
 *    pidió. Con faltantes se dice que se guardó la elección y que la matrícula
 *    no está completa; afirmar lo contrario es el fallo silencioso que todo el
 *    camino de entrega existe para evitar.
 *
 * 3. **Un tope que la pantalla deja pasar.** Las casillas no marcadas se
 *    desactivan al llegar a `por_elegir`, y el botón no se habilita sin
 *    selección. El 409 `tope` del backend y el disparador de la base son la red
 *    de seguridad, no la primera línea.
 *
 * Los errores se traducen por ESTADO y por el campo `motivo`, NUNCA por el
 * texto del backend, que es prosa en español y ya cambió una vez.
 */

import { useCallback, useEffect, useRef, useState } from "react";

import {
  comprarPaquete, elegirCursosDePaquete, getMisPaquetes, getPaquetes,
} from "../lib/api";
import { useT, useLocale } from "../i18n/client";
import styles from "./PackagesCard.module.css";

const FASE = { CARGANDO: "cargando", LISTO: "listo", FALLO: "fallo" };

/** El `status` de una compra que sí da acceso. Vocabulario del backend. */
const PAGADA = "paid";

/**
 * Clave i18n del error de comprar. Por ESTADO: el 409 es el candado de los 60 s
 * (un pago ya en curso) y el 404 es la tienda cerrada, que aquí solo puede
 * ocurrir si se apagó entre la carga y el clic.
 */
function claveDeErrorAlComprar(err) {
  const status = err && err.status;
  if (status === 409) return "packages.errInProgress";
  if (status === 401) return "errSession";
  if (status === 403) return "errForbidden";
  if (status === 404) return "packages.closed";
  if (status === 503) return "packages.errPaymentsDown";
  return "errGeneric";
}

/**
 * Clave i18n del error de elegir cursos. Por el campo `motivo`, que es lo que
 * el backend manda justamente para esto; el `status` solo decide los casos que
 * no traen motivo.
 */
function claveDeErrorAlElegir(err) {
  const motivo = err && err.motivo;
  if (motivo === "tope") return "packages.errCap";
  if (motivo === "vencida") return "packages.errExpired";
  if (motivo === "no_pagada") return "packages.errNotPaid";
  if (motivo === "curso_desconocido") return "packages.errUnknownCourse";
  if (motivo === "sin_cursos") return "packages.errNoCourses";
  const status = err && err.status;
  if (status === 401) return "errSession";
  if (status === 403) return "errForbidden";
  if (status === 404) return "packages.errNotFound";
  return "errGeneric";
}

/** Una fecha como la escribe el idioma de la persona, o nada si no vino. */
function fecha(locale, valor) {
  if (!valor) return null;
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(d);
}

export default function PackagesCard({ compra: avisoDeCompra, onRefresh }) {
  const t = useT("pay");
  const locale = useLocale();

  const [fase, setFase] = useState(FASE.CARGANDO);
  const [tienda, setTienda] = useState(null);     // null = cerrada (404) o no cargó
  const [mias, setMias] = useState(null);
  const ocupadoRef = useRef(false);
  const [enCurso, setEnCurso] = useState(null);   // null | pack_code | purchase_id
  const [fallo, setFallo] = useState(null);       // {clave} del último error

  const cargar = useCallback(async () => {
    setFase(FASE.CARGANDO);
    setFallo(null);
    // Las dos en paralelo y con `allSettled`: que la tienda esté cerrada no
    // puede impedir ver lo ya comprado, ni al revés.
    const [respTienda, respMias] = await Promise.allSettled([
      getPaquetes(), getMisPaquetes(),
    ]);
    setTienda(respTienda.status === "fulfilled" ? respTienda.value : null);
    if (respMias.status === "fulfilled") {
      setMias(respMias.value);
      setFase(FASE.LISTO);
      return;
    }
    // Si lo comprado no se pudo leer, la pantalla sí falla: esconder una compra
    // es peor que decir que no se pudo cargar.
    setMias(null);
    setFase(FASE.FALLO);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
    cargar();
  }, [cargar]);

  async function ejecutar(cual, fn) {
    if (ocupadoRef.current) return;
    ocupadoRef.current = true;
    setEnCurso(cual);
    setFallo(null);
    try {
      const navega = await fn();
      if (navega) return;   // se va de la página: el botón se queda inerte
    } catch (err) {
      setFallo(err);
    }
    ocupadoRef.current = false;
    setEnCurso(null);
  }

  const comprar = (packCode) => ejecutar(packCode, async () => {
    const { url } = await comprarPaquete(packCode);
    // Sin url no hay a dónde ir: navegar a `undefined` dejaría a la persona en
    // una página rota con el botón desactivado para siempre.
    if (typeof url !== "string" || !url) throw new Error("La respuesta no trae url.");
    window.location.href = url;
    return true;
  });

  if (fase === FASE.CARGANDO) {
    return (
      <section className={styles.card} aria-busy="true">
        <h2 className={styles.cardTitle}>{t("packages.title")}</h2>
        <p className={styles.muted}>{t("packages.loading")}</p>
      </section>
    );
  }

  if (fase === FASE.FALLO) {
    return (
      <section className={styles.card}>
        <h2 className={styles.cardTitle}>{t("packages.title")}</h2>
        <p className={styles.error} role="alert">{t("packages.loadFailed")}</p>
        <button type="button" className="btn-ghost" onClick={cargar}>{t("retry")}</button>
      </section>
    );
  }

  const paquetes = (tienda && Array.isArray(tienda.paquetes)) ? tienda.paquetes : [];
  const compras = (mias && Array.isArray(mias.compras)) ? mias.compras : [];
  const disponibles = (mias && Array.isArray(mias.cursos_disponibles))
    ? mias.cursos_disponibles : [];

  // Sin tienda y sin compras no hay nada que mostrar: el panel entero se
  // calla en vez de dejar una tarjeta vacía al lado de la membresía.
  if (paquetes.length === 0 && compras.length === 0) return null;

  return (
    <section className={styles.card}>
      <h2 className={styles.cardTitle}>{t("packages.title")}</h2>

      {/* `?compra=ok` NO significa que la compra ya esté guardada: el webhook
          puede no haber llegado. El texto dice "aparecerá", nunca "listo". */}
      {avisoDeCompra === "ok" && compras.length === 0 && (
        <p className={styles.notice} role="status">{t("packages.payOk")}</p>
      )}
      {avisoDeCompra === "cancelada" && (
        <p className={styles.notice} role="status">{t("packages.payCancelled")}</p>
      )}

      {paquetes.length > 0 && (
        <>
          <p className={styles.muted}>{t("packages.body")}</p>
          <p className={styles.data}>
            {t(tienda.cursos_disponibles === 1
              ? "packages.availableCoursesOne" : "packages.availableCourses",
            { count: tienda.cursos_disponibles })}
          </p>
          {/* Solo el código del cupón decide si se avisa; el porcentaje no se
              nombra. Ver el punto 1 de la cabecera. */}
          {tienda.cupon && (
            <p className={styles.notice} role="status">{t("packages.launchCoupon")}</p>
          )}
          <div className={styles.grid}>
            {paquetes.map((p) => (
              <div key={p.pack_code} className={styles.pack}>
                <p className={styles.packPrice}>
                  {t("packages.price", { price: p.precio_usd })}
                </p>
                <p className={styles.packWhat}>
                  {t(p.courses_included === 1
                    ? "packages.coursesAndMonthsOne" : "packages.coursesAndMonths",
                  { courses: p.courses_included, months: p.months_included })}
                </p>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => comprar(p.pack_code)}
                  disabled={enCurso !== null}
                >
                  {enCurso === p.pack_code
                    ? t("packages.redirecting") : t("packages.buy")}
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {fallo && (
        <p className={styles.error} role="alert">{t(claveDeErrorAlComprar(fallo))}</p>
      )}

      <div className={styles.block}>
        <h3 className={styles.blockTitle}>{t("packages.mineTitle")}</h3>
        {compras.length === 0 ? (
          <p className={styles.muted}>{t("packages.mineEmpty")}</p>
        ) : compras.map((c) => (
          <Compra
            key={c.purchase_id}
            compra={c}
            disponibles={disponibles}
            locale={locale}
            t={t}
            bloqueado={enCurso !== null}
            onElegido={async () => {
              await cargar();
              // La membresía y los paquetes comparten pantalla: refrescar el
              // estado de arriba mantiene las dos tarjetas de acuerdo.
              //
              // SU FALLO SE TRAGA A PROPÓSITO. Lo que puede reventar aquí es la
              // OTRA tarjeta, y propagarlo haría que `confirmar` pintara "no se
              // pudo guardar" sobre una elección que el backend YA guardó: la
              // persona la repetiría y vería que no cambia nada. Lo que no se
              // pudo refrescar es la membresía, y eso ya se ve en su panel.
              if (onRefresh) {
                try {
                  await onRefresh();
                } catch {
                  // Nada que hacer aquí: la elección sí se guardó.
                }
              }
            }}
          />
        ))}
      </div>
    </section>
  );
}

/** Una compra: lo que da, hasta cuándo, qué cursos tiene y el selector si le
 *  quedan por elegir. */
function Compra({ compra, disponibles, locale, t, bloqueado, onElegido }) {
  const [marcados, setMarcados] = useState([]);
  const [fallo, setFallo] = useState(null);
  const [entrega, setEntrega] = useState(null);
  const [guardando, setGuardando] = useState(false);

  const porElegir = typeof compra.por_elegir === "number" ? compra.por_elegir : 0;
  const vencida = Boolean(compra.vencida);
  const pagada = compra.status === PAGADA;
  const yaElegidos = Array.isArray(compra.cursos) ? compra.cursos : [];
  const yaTiene = yaElegidos.map((c) => c.moodle_course_id);
  // Lo que queda por elegir: nunca lo que ya está en esta compra. Entre compras
  // distintas sí se puede repetir un curso, y eso lo decide el backend.
  const elegibles = disponibles.filter((c) => !yaTiene.includes(c.moodle_course_id));
  const puedeElegir = pagada && !vencida && porElegir > 0 && elegibles.length > 0;

  const comprado = fecha(locale, compra.purchased_at);
  const vence = fecha(locale, compra.expires_at);

  function alternar(id) {
    setMarcados((previos) => {
      if (previos.includes(id)) return previos.filter((x) => x !== id);
      // El tope se respeta en la pantalla: marcar más de lo que cabe solo
      // serviría para que el backend lo rechace entero.
      if (previos.length >= porElegir) return previos;
      return [...previos, id];
    });
  }

  async function confirmar() {
    if (guardando || marcados.length === 0) return;
    setGuardando(true);
    setFallo(null);
    setEntrega(null);
    try {
      const resp = await elegirCursosDePaquete(compra.purchase_id, marcados);
      setMarcados([]);
      // `entrega` es lo que Moodle CONFIRMÓ. Se guarda antes de recargar para
      // poder decir que la matrícula quedó incompleta; ver el punto 2 de la
      // cabecera del archivo.
      setEntrega(resp && resp.entrega ? resp.entrega : null);
      await onElegido();
    } catch (err) {
      setFallo(err);
    }
    setGuardando(false);
  }

  const faltantes = entrega && Array.isArray(entrega.faltantes) ? entrega.faltantes : [];

  return (
    <div className={styles.purchase}>
      <p className={styles.data}>
        {t(compra.courses_included === 1
          ? "packages.coursesAndMonthsOne" : "packages.coursesAndMonths",
        { courses: compra.courses_included, months: compra.months_included })}
      </p>
      {comprado && (
        <p className={styles.muted}>{t("packages.purchasedOn", { date: comprado })}</p>
      )}
      {vence && !vencida && (
        <p className={styles.muted}>{t("packages.expiresOn", { date: vence })}</p>
      )}
      {vencida && <p className={styles.notice} role="status">{t("packages.expired")}</p>}
      {!pagada && <p className={styles.notice} role="status">{t("packages.refunded")}</p>}

      {yaElegidos.length > 0 && (
        <>
          <p className={styles.data}>{t("packages.chosenCourses")}</p>
          <ul className={styles.courses}>
            {yaElegidos.map((c) => (
              <li key={c.moodle_course_id} className={styles.courseLabel}>
                <span>{c.nombre}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {pagada && !vencida && porElegir > 0 && elegibles.length === 0 && (
        <p className={styles.notice} role="status">{t("packages.nothingToChoose")}</p>
      )}

      {pagada && !vencida && porElegir === 0 && yaElegidos.length > 0 && (
        <p className={styles.muted}>{t("packages.allChosen")}</p>
      )}

      {puedeElegir && (
        <>
          <p className={styles.data}>
            {t(porElegir === 1 ? "packages.toChooseOne" : "packages.toChoose",
              { count: porElegir })}
          </p>
          <p className={styles.muted}>
            {t("packages.chooseHelp", { count: porElegir })}
          </p>
          <ul className={styles.courses}>
            {elegibles.map((c) => {
              // Al llegar al tope se desactivan las NO marcadas, nunca las
              // marcadas: si no, no habría forma de cambiar de opinión.
              const marcado = marcados.includes(c.moodle_course_id);
              return (
                <li key={c.moodle_course_id}>
                  <label className={styles.courseLabel}>
                    <input
                      type="checkbox"
                      checked={marcado}
                      disabled={guardando || bloqueado
                        || (!marcado && marcados.length >= porElegir)}
                      onChange={() => alternar(c.moodle_course_id)}
                    />
                    <span>{c.nombre}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            className="btn-primary"
            onClick={confirmar}
            disabled={guardando || bloqueado || marcados.length === 0}
          >
            {guardando ? t("packages.confirming") : t("packages.confirm")}
          </button>
        </>
      )}

      {/* Lo que Moodle confirmó, no lo que se pidió. Con faltantes NO se dice
          que ya tiene sus cursos. */}
      {entrega && faltantes.length > 0 && (
        <p className={styles.error} role="alert">{t("packages.notDelivered")}</p>
      )}
      {entrega && faltantes.length === 0 && (
        <p className={styles.notice} role="status">{t("packages.chosenOk")}</p>
      )}

      {fallo && (
        <p className={styles.error} role="alert">{t(claveDeErrorAlElegir(fallo))}</p>
      )}
    </div>
  );
}
