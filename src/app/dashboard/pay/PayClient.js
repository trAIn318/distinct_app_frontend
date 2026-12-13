"use client";

/**
 * PayClient — la pantalla de pagos que tres audiencias comparten.
 *
 * Pide `GET /api/pay/mi-estado/` y despacha por el campo `soy`. NUNCA mira el
 * rol del usuario: la autorización es del servidor, y duplicarla aquí
 * serían dos sitios donde equivocarse.
 *   - admin_distinct → la consola de empresas (AdminBillingTable) y el catálogo
 *                      de la membresía (CatalogPicker). Son dos paneles
 *                      hermanos y NO uno dentro del otro: si la lista de
 *                      empresas falla, el catálogo —la única pantalla donde se
 *                      ve un curso muerto u oculto que ya se está cobrando—
 *                      tiene que seguir ahí.
 *   - empresa        → el plan de su compañía y sus acciones (PlanCard).
 *   - individuo      → su membresía (MembershipCard) y sus paquetes de cursos
 *                      (PackagesCard). No comparte ni un campo con el panel de
 *                      empresa: una membresía no tiene cupos. Y los dos son
 *                      HERMANOS, como en la consola: una suscripción mensual al
 *                      catálogo y un pago único por unos cursos elegidos son dos
 *                      productos, se le pueden ofrecer los dos a la vez, y si la
 *                      tienda de paquetes falla la membresía tiene que seguir ahí
 *                      (y al revés). Cada uno en su límite de error, porque ser
 *                      hermanos solo aísla los fallos de RED.
 *   - nada           → el cuerpo viene mínimo a propósito (solo `soy` y si la
 *                      facturación está activa); no se asume ningún otro campo.
 *
 * Errores de carga, por ESTADO y no por texto (mismo criterio que
 * AdminCompanyClient): un 401 pide iniciar sesión —reintentar no puede
 * funcionar con un token vencido—; cualquier otro fallo es reintentable.
 */

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { getMiEstadoDePago } from "../../../lib/api";
import { isAuthenticated } from "../../../lib/session";
import { useT } from "../../../i18n/client";
import PlanCard from "../../../components/PlanCard";
import MembershipCard from "../../../components/MembershipCard";
import PackagesCard from "../../../components/PackagesCard";
import PanelBoundary from "../../../components/PanelBoundary";
import AdminBillingTable from "../../../components/AdminBillingTable";
import CatalogPicker from "../../../components/CatalogPicker";
import styles from "./PayClient.module.css";

const RUTA = "/dashboard/pay";

/** A los 4 s se avisa que el servicio puede estar despertando (Render free). */
const AVISO_MS = 4000;

const FASE = {
  CARGANDO: "cargando",
  LISTO: "listo",
  SESION_VENCIDA: "sesionVencida",
  FALLO: "fallo",
};

export default function PayClient({ pago, compra }) {
  const t = useT("pay");
  const router = useRouter();

  const [ready, setReady] = useState(false);
  const [fase, setFase] = useState(FASE.CARGANDO);
  const [estado, setEstado] = useState(null);
  const [despertando, setDespertando] = useState(false);

  // La sesión vive en una cookie que el servidor no lee: el `ready` pasa
  // después de montar para no provocar un error de hidratación.
  useEffect(() => {
    if (!isAuthenticated()) {
      router.replace(`/login?next=${RUTA}`);
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- ver arriba
    setReady(true);
  }, [router]);

  /** Carga el estado. Con `silencioso` no vuelve a la pantalla de carga (el
   *  panel sigue montado) y propaga el error a quien lo pidió. */
  const cargar = useCallback(async ({ silencioso = false } = {}) => {
    if (!silencioso) setFase(FASE.CARGANDO);
    try {
      const datos = await getMiEstadoDePago();
      setEstado(datos);
      setFase(FASE.LISTO);
    } catch (err) {
      if (silencioso) throw err;
      setFase(err && err.status === 401 ? FASE.SESION_VENCIDA : FASE.FALLO);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    const avisa = setTimeout(() => setDespertando(true), AVISO_MS);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
    cargar().finally(() => clearTimeout(avisa));
    return () => clearTimeout(avisa);
  }, [ready, cargar]);

  const irALogin = () => router.replace(`/login?next=${RUTA}`);

  if (!ready || fase === FASE.CARGANDO) {
    return (
      <section className={styles.card} aria-busy="true">
        <p className={styles.muted}>{t("loading")}</p>
        {despertando && <p className={styles.muted}>{t("waking")}</p>}
      </section>
    );
  }

  if (fase === FASE.SESION_VENCIDA) {
    return (
      <section className={styles.card}>
        <h2 className={styles.cardTitle}>{t("signedOutTitle")}</h2>
        <p className={styles.muted}>{t("signedOutBody")}</p>
        <button type="button" className="btn-primary" onClick={irALogin}>
          {t("signIn")}
        </button>
      </section>
    );
  }

  if (fase === FASE.FALLO) {
    return (
      <section className={styles.card}>
        <h2 className={styles.cardTitle}>{t("loadFailedTitle")}</h2>
        <p className={styles.error} role="alert">{t("loadFailedBody")}</p>
        {/* Volver de Stripe con ?pago=ok significa que el cargo YA pudo ocurrir:
            un GET fallido no dice nada del cobro, así que aquí no se afirma ni
            se niega; se dice dónde está el pago. */}
        {pago === "ok" && <p className={styles.notice} role="status">{t("payOkLoadFailed")}</p>}
        <button type="button" className="btn-ghost" onClick={() => cargar()}>
          {t("retry")}
        </button>
      </section>
    );
  }

  // Los dos sujetos que pueden volver de Stripe son la empresa y el individuo;
  // cada uno con su texto, porque lo que aparecerá es un plan o una membresía.
  // Se llama `esSujetoDeCompra` y no `compra` porque `compra` es el parámetro
  // de la URL con el que vuelve un PAQUETE, que es otra cosa.
  const esSujetoDeCompra = estado.soy === "empresa" || estado.soy === "individuo";

  // "Lo comprado YA apareció" = el backend ya no ofrece pagar Y ya no ofrece
  // elegir plan. `!puede_pagar` a secas no alcanza: una empresa sin plan
  // asignado tiene `puede_pagar` falso porque no hay plan que cobrar, y aun así
  // el selector sigue en pantalla esperando a que el webhook lo reemplace. Con
  // un plan asignado por ventas `planes_ofrecidos` llega vacío y esta cuenta se
  // reduce a la de antes.
  const haySelector = !estado.plan_code
    && Array.isArray(estado.planes_ofrecidos) && estado.planes_ofrecidos.length > 0;

  return (
    <>
      {esSujetoDeCompra && (
        <AvisoDePago
          pago={pago}
          yaAparecio={!estado.puede_pagar && !haySelector}
          claveOk={estado.soy === "individuo" ? "membership.payOk" : "payOk"}
          t={t}
        />
      )}
      <Panel estado={estado} pago={pago} compra={compra}
             onRefresh={() => cargar({ silencioso: true })} t={t} />
    </>
  );
}

/** `?pago=ok` NO significa que el plan o la membresía ya estén activos: el
 *  webhook puede no haber llegado. Por eso el texto dice "recibido", nunca
 *  "activo". */
function AvisoDePago({ pago, yaAparecio, claveOk, t }) {
  // Cuando el backend ya no ofrece pagar, lo comprado apareció: "aparecerá en un
  // momento" sería falso sobre algo que ya está ahí.
  if (pago === "ok" && !yaAparecio) return <p className={styles.notice} role="status">{t(claveOk)}</p>;
  if (pago === "cancelado") return <p className={styles.notice} role="status">{t("payCancelled")}</p>;
  return null;
}

/** Lo que queda en el sitio de un panel que revento al pintarse. Dice que fue
 *  de ESE panel y no de la pantalla, para que el hermano no parezca sospechoso. */
function AvisoDePanelCaido({ t }) {
  return (
    <section className={styles.card}>
      <p className={styles.error} role="alert">{t("panelCrashed")}</p>
    </section>
  );
}

function Panel({ estado, pago, compra, onRefresh, t }) {
  switch (estado.soy) {
    case "admin_distinct":
      // Hermanos, no anidados: ver la cabecera del archivo. Y cada uno en su
      // limite de error, porque ser hermanos solo aisla los fallos de RED: una
      // excepcion de render tumba el arbol entero y se perderian los dos.
      return (
        <>
          <PanelBoundary fallback={<AvisoDePanelCaido t={t} />}>
            <AdminBillingTable />
          </PanelBoundary>
          <PanelBoundary fallback={<AvisoDePanelCaido t={t} />}>
            <CatalogPicker />
          </PanelBoundary>
        </>
      );
    case "empresa":
      return <PlanCard estado={estado} pagoRecibido={pago === "ok"} onRefresh={onRefresh} />;
    case "individuo":
      return (
        <>
          <PanelBoundary fallback={<AvisoDePanelCaido t={t} />}>
            <MembershipCard estado={estado} pagoRecibido={pago === "ok"} onRefresh={onRefresh} />
          </PanelBoundary>
          <PanelBoundary fallback={<AvisoDePanelCaido t={t} />}>
            {/* `compra` y no `pago`: son dos vueltas de Stripe distintas
                (?pago=ok es la membresía, ?compra=ok es un paquete) y cada
                tarjeta solo habla de la suya. */}
            <PackagesCard compra={compra} onRefresh={onRefresh} />
          </PanelBoundary>
        </>
      );
    default:
      // "nada" y cualquier valor que esta versión no conozca: nada que comprar.
      return (
        <section className={styles.card}>
          <p className={styles.muted}>{t("nothingToBuy")}</p>
        </section>
      );
  }
}
