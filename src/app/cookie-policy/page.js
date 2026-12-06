import Link from "next/link";
import { getFormPolicy } from "../../lib/api";
import styles from "../privacy-policy/page.module.css";
import { getT } from "../../i18n/server";

export async function generateMetadata() {
  const t = await getT("footer");
  return {
    title: `${t("cookieMetaTitle")} | Distinct Hospitality Solutions`,
    description: t("cookieMetaDescription"),
  };
}

export default async function CookiePolicy() {
  const t = await getT("legal");
  const policy = await getFormPolicy("cookie").catch(() => null);

  return (
    <div className={styles.page}>
      <main className="container">
        <div className={styles.content}>
          <span className={styles.eyebrow}>{t("eyebrow")}</span>
          <h1 className={styles.headline}>{t("cookieTitle")}</h1>

          {policy?.form_purpose ? (
            <article className={styles.policyArticle}>
              {policy.form_purpose}
            </article>
          ) : (
            <p className={styles.bodyCopy}>
              {t("cookieFallbackBefore")}{" "}
              <Link href="/privacy-policy" style={{ color: "var(--color-gold)" }}>
                {t("privacyLink")}
              </Link>{" "}
              {t("cookieFallbackAfter")}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
