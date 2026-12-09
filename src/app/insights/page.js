import Link from "next/link";
import styles from "./page.module.css";
import PaperCard from "../../components/PaperCard";
import TurnoverCalculator from "../../components/TurnoverCalculator";
import { getT } from "../../i18n/server";
import { getAllCategories, getAllPapers } from "../../lib/insights";
import OrganizationSchema from "../../components/OrganizationSchema";
import { SITE_URL } from "../../lib/insightsSeo";

export async function generateMetadata() {
  const t = await getT("insights");
  // La descripción es la misma para el buscador y para Open Graph.
  const descripcion = t("metaDescription");
  return {
    title: `${t("metaTitle")} | Distinct`,
    description: descripcion,
    alternates: {
      canonical: `${SITE_URL}/insights`,
      types: { "application/rss+xml": `${SITE_URL}/insights/feed.xml` },
    },
    openGraph: {
      title: "Distinct Insights",
      description: descripcion,
      url: `${SITE_URL}/insights`,
      type: "website",
    },
  };
}

export default async function InsightsHub() {
  const t = await getT("insights");
  const tCalc = await getT("calculator");
  const papers = getAllPapers();
  const categorias = getAllCategories();
  const [destacado, ...resto] = papers;

  return (
    <div className={styles.page}>
      {/* Identidad de la empresa para Google. Va en el índice porque es la
          página raíz de la sección (sección 6 de la ficha). */}
      <OrganizationSchema />

      <header className={styles.header}>
        <div className="container">
          <span className={styles.eyebrow}>{t("label")}</span>
          <h1 className={styles.title}>{t("hubTitle")}</h1>
          <p className={styles.intro}>{t("hubIntro")}</p>
        </div>
      </header>

      {/* La calculadora de rotacion a la que remite el white paper "The Cost
          of Not Training". Tiene su propio id para poder enlazarla directa
          (/insights#calculator) desde el PDF o desde un correo. */}
      <section
        id="calculator"
        className={styles.calcSection}
        aria-label={tCalc("heading")}
      >
        <div className="container">
          <TurnoverCalculator />
        </div>
      </section>

      <section className={styles.listSection} aria-label={t("hubTitle")}>
        <div className="container">
          {/* El filtro solo aparece cuando hay más de una categoría: con una
              sola es ruido que no filtra nada. */}
          {categorias.length > 1 && (
            <nav className={styles.categories} aria-label={t("categoryLabel")}>
              {categorias.map((c) => (
                <Link
                  key={c.slug}
                  href={`/insights/category/${c.slug}`}
                  className={styles.categoryLink}
                >
                  {c.name} <span className={styles.categoryCount}>{c.count}</span>
                </Link>
              ))}
            </nav>
          )}

          {papers.length === 0 ? (
            <p className={styles.empty}>{t("empty")}</p>
          ) : (
            <>
              <PaperCard paper={destacado} readLabel={t("readPaper")} destacado />
              {resto.length > 0 && (
                <div className={styles.grid}>
                  {resto.map((paper) => (
                    <PaperCard key={paper.slug} paper={paper} readLabel={t("readPaper")} />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
