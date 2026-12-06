import AnalyticsUploadClient from "./AnalyticsUploadClient";
import { getT } from "../../../../i18n/server";
import styles from "./page.module.css";

export async function generateMetadata() {
  const t = await getT("analytics");
  return {
    title: `${t("uploadMetaTitle")} | Distinct Hospitality Solutions`,
    description: t("uploadMetaDescription"),
  };
}

export default async function AnalyticsUploadPage() {
  const t = await getT("analytics");
  return (
    <div className={styles.page}>
      <div className={`container ${styles.wrapper}`}>
        <h1 className={styles.h1}>{t("uploadTitle")}</h1>
        <AnalyticsUploadClient />
      </div>
    </div>
  );
}
