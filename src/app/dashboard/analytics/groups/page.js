import GroupsClient from "./GroupsClient";
import { getT } from "../../../../i18n/server";
import styles from "./page.module.css";

export async function generateMetadata() {
  const t = await getT("analytics");
  return {
    title: `${t("groupsMetaTitle")} | Distinct Hospitality Solutions`,
    description: t("groupsMetaDescription"),
  };
}

export default async function GroupsPage() {
  const t = await getT("analytics");
  return (
    <div className={styles.page}>
      <div className={`container ${styles.wrapper}`}>
        <h1 className={styles.h1}>{t("groupsTitle")}</h1>
        <GroupsClient />
      </div>
    </div>
  );
}
