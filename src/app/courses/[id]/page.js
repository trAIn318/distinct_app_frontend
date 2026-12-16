import Link from "next/link";
import { notFound } from "next/navigation";
import { getCourse, getReviews } from "../../../lib/api";
import { MOODLE_URL, resolveCourseImage } from "../../../lib/config";
import TestimonialsCarousel from "../../../components/TestimonialsCarousel";
import Reveal from "../../../components/Reveal";
import ContactOwnersButton from "../../../components/ContactOwnersButton";
import { getT, getLocale } from "../../../i18n/server";
import { getCourseTitle, getCourseDescription } from "../../../lib/courseText";
import styles from "./page.module.css";

/**
 * La pestaña y lo que indexa Google salen en el idioma de la página.
 *
 * Esta página se escapó de la auditoría porque ya tenía `generateMetadata` (lo
 * que se buscó fue `export const metadata`), y el resultado era que el `<h1>`
 * decía "Camarero" mientras la pestaña decía "Waiter": el CUERPO sí resolvía el
 * idioma con `getCourseTitle/getCourseDescription` y los metadatos no. Se usan
 * los MISMOS dos ayudantes, para que las dos mitades no puedan separarse.
 */
export async function generateMetadata({ params }) {
  const { id } = await params;
  const t = await getT("courseDetail");
  const locale = await getLocale();
  const course = await getCourse(id);
  if (!course) {
    return { title: `${t("metaNotFound")} | Distinct Hospitality Solutions` };
  }
  return {
    title: `${getCourseTitle(course, locale)} | Distinct Hospitality Solutions`,
    description: getCourseDescription(course, locale).slice(0, 160) || undefined,
  };
}

/**
 * Extrae el ID de YouTube de cualquier formato de URL (youtu.be, watch?v=, embed/…)
 * y devuelve la URL de embed lista para iframe.
 */
function toYouTubeEmbed(url) {
  if (!url) return null;
  const trimmed = url.trim();
  // youtu.be/<id>
  const shortMatch = trimmed.match(/youtu\.be\/([^?&/]+)/);
  if (shortMatch) return `https://www.youtube.com/embed/${shortMatch[1]}`;
  // youtube.com/watch?v=<id>
  const watchMatch = trimmed.match(/[?&]v=([^&]+)/);
  if (watchMatch) return `https://www.youtube.com/embed/${watchMatch[1]}`;
  // youtube.com/embed/<id> — ya está en formato embed
  if (trimmed.includes("/embed/")) return trimmed;
  return null;
}

export default async function CourseDetailPage({ params }) {
  const t = await getT("courseDetail");
  const tTesti = await getT("testimonials");
  const locale = await getLocale();
  const { id } = await params;
  const course = await getCourse(id);

  if (!course) {
    notFound();
  }

  // Contenido en el idioma de la UI (con fallback al original)
  const displayTitle = getCourseTitle(course, locale);
  const displayDescription = getCourseDescription(course, locale);

  // Testimonios: hoy son generales (no hay vínculo por curso en la tabla).
  // Si más adelante se agrega `mcourse_id` a `testimonials`, aquí se filtra.
  const testimonials = await getReviews({ limit: 8 }).catch(() => []);

  const imageSrc = resolveCourseImage(course.image_url);
  const videoEmbed = toYouTubeEmbed(course.video_url);

  const interes = {
    subject: `Interested in: ${course.title}`,
    body: `Hi Veronica, Luznedy, and Hugo,\n\nI'd like to know more about the course "${course.title}" (code: ${course.code}).\n\nThank you,\n`,
  };

  return (
    <div className={styles.page}>
      {/* Breadcrumb */}
      <div className={`container ${styles.breadcrumbWrapper}`}>
        <Link href="/courses" className={styles.breadcrumb}>
          {t("breadcrumb")}
        </Link>
      </div>

      {/* Hero del curso */}
      <section className={styles.hero} aria-labelledby="course-title">
        <Reveal group className={`container ${styles.heroGrid}`}>
          <div className={styles.heroCopy}>
            <span className={styles.code}>{course.code}</span>
            <h1 id="course-title" className={styles.title}>
              {displayTitle}
            </h1>

            {course.modules > 0 && (
              <p className={styles.meta}>
                <span className={styles.metaLabel}>{t("modules")}</span>
                <span className={styles.metaValue}>{course.modules}</span>
              </p>
            )}

            <div className={styles.actions}>
              {/* "Enroll & Pay" COBRA: lleva a la tienda de paquetes de
                  cursos. Antes abria un correo a los owners, o sea que pedia
                  informacion justo en la pantalla donde la persona ya decidio.

                  Es un enlace pelado y no un boton que mire la sesion, a
                  proposito: PayClient ya manda a /login?next=/dashboard/pay
                  cuando no hay sesion, y decidirlo tambien aqui serian dos
                  sitios donde equivocarse.

                  Quien forma a su equipo sigue teniendo "I'm Interested": una
                  cuenta CON compania recibe 403 de la tienda y no puede
                  comprar un paquete, asi que para ella este enlace no es el
                  camino. */}
              <Link href="/dashboard/pay" className="btn-primary">
                {t("enrollPay")}
              </Link>
              <ContactOwnersButton
                {...interes}
                label={t("interested")}
                className="btn-ghost"
              />
              {/* Botón de acceso a Moodle ocultado temporalmente (puede reactivarse). */}
              {/* <a
                href={MOODLE_URL}
                className="btn-white"
                target="_blank"
                rel="noopener noreferrer"
              >
                {t("accessMoodle")}
              </a> */}
            </div>
          </div>

          <div className={styles.heroImageWrapper}>
            <img
              src={imageSrc}
              alt={course.title}
              className={styles.heroImage}
            />
          </div>
        </Reveal>
      </section>

      {/* Descripción */}
      {displayDescription && (
        <section className={styles.section} aria-labelledby="course-overview">
          <Reveal className="container">
            <h2 id="course-overview" className={styles.sectionHeadline}>
              {t("overview")}
            </h2>
            <p className={styles.body}>{displayDescription}</p>
          </Reveal>
        </section>
      )}

      {/* Video preview (si hay YouTube) */}
      {videoEmbed && (
        <section className={styles.section} aria-labelledby="course-preview">
          <Reveal className="container">
            <h2 id="course-preview" className={styles.sectionHeadline}>
              {t("preview")}
            </h2>
            <div className={styles.videoWrapper}>
              <iframe
                src={videoEmbed}
                title={t("previewTitle", { title: displayTitle })}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className={styles.videoFrame}
              />
            </div>
          </Reveal>
        </section>
      )}

      {/* Testimonios rotando */}
      <TestimonialsCarousel
        testimonials={testimonials}
        eyebrow={tTesti("eyebrow")}
        title={tTesti("title")}
      />

      {/* Footer CTA */}
      <section className={styles.footerCta}>
        <Reveal className="container">
          <h2 className={styles.footerHeadline}>{t("ctaTitle")}</h2>
          <p className={styles.footerCopy}>{t("ctaBody")}</p>
          <div className={styles.actions}>
            {/* El mismo destino que arriba: la misma etiqueta no puede
                hacer dos cosas distintas en una pagina. */}
            <Link href="/dashboard/pay" className="btn-primary">
              {t("enrollPay")}
            </Link>
            <ContactOwnersButton
              {...interes}
              label={t("interested")}
              className="btn-ghost"
            />
          </div>
        </Reveal>
      </section>
    </div>
  );
}
