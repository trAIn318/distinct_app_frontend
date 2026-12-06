import { getActivePolicy } from "../../lib/api";
import styles from "./page.module.css";
import { getT, getLocale } from "../../i18n/server";

export async function generateMetadata() {
  const t = await getT("footer");
  return {
    title: `${t("privacyMetaTitle")} | Distinct Hospitality Solutions`,
    description: t("privacyMetaDescription"),
  };
}

export default async function PrivacyPolicy() {
  const t = await getT("legal");
  const locale = await getLocale();
  const policy = await getActivePolicy().catch(() => null);

  return (
    <div className={styles.page}>
      <main className="container">
        <div className={styles.content}>
          <span className={styles.eyebrow}>{t("eyebrow")}</span>
          <h1 className={styles.headline}>
            {t("privacyTitle")}
            {policy?.policy_version ? ` — v${policy.policy_version}` : ""}
          </h1>
          {policy?.policy_start_date && (
            <p className={styles.metaCopy}>
              {t("effectiveFrom", {
                date: new Date(policy.policy_start_date).toLocaleDateString(
                  locale,
                  { year: "numeric", month: "long", day: "numeric" }
                ),
              })}
            </p>
          )}

          {policy?.policy_text ? (
            <article className={styles.policyArticle}>
              {policy.policy_text}
            </article>
          ) : (
            <p className={styles.bodyCopy}>
              {t("privacyFallback")}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
