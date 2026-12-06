/**
 * Cuatro atributos que la primera auditoria no vio porque estaban escritos con
 * plantillas (backticks) y no con comillas: dos aria-label, un alt y un title.
 * Ahora pasan por t() con interpolacion {nombre}.
 *
 * El copy NO se repite aqui: se deriva de los JSON.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import en from "../../i18n/messages/en.json";
import es from "../../i18n/messages/es.json";
import { I18nProvider } from "../../i18n/client";

let idioma = "en";
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: idioma }) }),
  headers: async () => ({ get: () => "" }),
}));
vi.mock("next/navigation", () => ({ notFound: () => {} }));
vi.mock("next/link", () => ({ default: ({ children }) => children }));
vi.mock("../Reveal", () => ({ default: ({ children }) => <div>{children}</div> }));
vi.mock("../ContactOwnersButton", () => ({ default: () => null }));
vi.mock("../../lib/api", () => ({
  getPartners: async () => [{ id: 1, partner_name: "Acme", partner_logo_url: "a.png" }],
  getCourse: async () => ({
    id: 1, title: "Curso X", code: "C1", modules: 1, video_url: "https://youtu.be/abc123",
    description: "d", image_url: "i.png",
  }),
  getReviews: async () => [],
}));
vi.mock("../../lib/courseText", () => ({
  getCourseTitle: (c) => c.title,
  getCourseDescription: (c) => c.description,
}));

import HomePartners from "../HomePartners";
import TestimonialsCarousel from "../TestimonialsCarousel";
import CourseDetailPage from "../../app/courses/[id]/page";

afterEach(() => {
  cleanup();
  idioma = "en";
});

const rellena = (s, vars) => Object.entries(vars).reduce((a, [k, v]) => a.split(`{${k}}`).join(v), s);

describe("las claves existen con su marcador", () => {
  const CLAVES = [
    ["courseDetail", "previewTitle", ["title"]],
    ["partners", "logoAlt", ["name"]],
    ["testimonials", "rating", ["n"]],
    ["testimonials", "showTestimonial", ["n"]],
  ];
  for (const [ns, k, vars] of CLAVES) {
    it(`${ns}.${k} esta en los dos idiomas con {${vars.join("}, {")}}`, () => {
      for (const m of [en, es]) {
        expect(typeof m[ns]?.[k]).toBe("string");
        for (const v of vars) expect(m[ns][k]).toContain(`{${v}}`);
      }
    });
  }
});

describe("salen en espanol con la cookie en es", () => {
  it("HomePartners: el alt del logo", async () => {
    idioma = "es";
    const { container } = render(await HomePartners());
    expect(container.querySelector(`img[alt="${rellena(es.partners.logoAlt, { name: "Acme" })}"]`)).not.toBeNull();
  });

  it("CourseDetailPage: el title del video", async () => {
    idioma = "es";
    const { container } = render(await CourseDetailPage({ params: Promise.resolve({ id: "1" }) }));
    expect(container.querySelector(`iframe[title="${rellena(es.courseDetail.previewTitle, { title: "Curso X" })}"]`)).not.toBeNull();
  });
});

describe("TestimonialsCarousel: calificacion y puntos", () => {
  const testimonios = [1, 2].map((id) => ({
    id, name: "N", role: "R", company: "C", content: "texto", rating: 4, city: "X",
  }));
  it.each([["en", en], ["es", es]])("%s", (loc, m) => {
    render(
      <I18nProvider locale={loc} messages={m}>
        <TestimonialsCarousel testimonials={testimonios} />
      </I18nProvider>
    );
    expect(screen.getByLabelText(rellena(m.testimonials.rating, { n: 4 }))).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: rellena(m.testimonials.showTestimonial, { n: 2 }) })).toBeInTheDocument();
  });
});
