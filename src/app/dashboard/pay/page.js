import PayClient from "./PayClient";
import { getT } from "../../../i18n/server";
import styles from "./PayClient.module.css";

export async function generateMetadata() {
  const t = await getT("pay");
  return {
    title: `${t("metaTitle")} | Distinct Hospitality Solutions`,
    description: t("metaDescription"),
  };
}

export default async function PayPage({ searchParams }) {
  const t = await getT("pay");
  // Stripe devuelve aquí con ?pago=ok o ?pago=cancelado (billing_views.py) para
  // una SUSCRIPCIÓN, y con ?compra=ok o ?compra=cancelada (paquetes_views.py)
  // para un PAQUETE. Son dos parámetros y no uno a propósito: lo que aparecerá
  // en pantalla es un plan o una compra, y cada tarjeta solo habla de la suya.
  const { pago, compra } = (await searchParams) ?? {};
  return (
    <div className={styles.page}>
      {/* Sin <main>: el layout raíz ya envuelve cada página en uno. */}
      <div className={`container ${styles.wrapper}`}>
        <h1 className={styles.h1}>{t("pageTitle")}</h1>
        <PayClient
          pago={typeof pago === "string" ? pago : undefined}
          compra={typeof compra === "string" ? compra : undefined}
        />
      </div>
    </div>
  );
}
