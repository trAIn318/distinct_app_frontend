/**
 * Los papers que estan publicados de verdad, leidos de content/insights.
 *
 * El resto de las pruebas del centro usan ficheros de mentira en un directorio
 * temporal, asi que nadie vigila los archivos que de verdad se van a publicar.
 * Un frontmatter incompleto tumba la compilacion (US-7 de la ficha), y eso se
 * ve en Vercel, no aqui. Esta prueba lo adelanta.
 */
import { describe, it, expect } from "vitest";

import { getAllPapers } from "../insights";

describe("los papers publicados", () => {
  it("tienen todos el frontmatter obligatorio", () => {
    // getAllPapers() revienta nombrando el campo que falta. Que no reviente ES
    // la prueba; la cuenta solo evita que pase en vacio si alguien mueve la
    // carpeta de contenido.
    const papers = getAllPapers();
    expect(papers.length).toBeGreaterThan(0);
  });

  it('incluye "The Cost of Not Training", el paper que manda a la calculadora', () => {
    const paper = getAllPapers().find((p) => p.slug === "the-cost-of-not-training");
    expect(paper).toBeDefined();
    // El cuerpo enlaza al ancla de la calculadora en su propia pagina. Si
    // alguien reescribe esa frase y la deja apuntando al indice del centro, el
    // lector vuelve a salir del paper para hacer la cuenta.
    expect(paper.bodyHtml).toContain('href="#calculator"');
  });

  it('incluye "The Missing Layer"', () => {
    const paper = getAllPapers().find((p) => p.slug === "the-missing-layer");
    expect(paper).toBeDefined();
    // El PDF cierra mandando a "distincthospitalitysolutions.com". Dentro del
    // sitio eso tiene que ser el enlace al formulario de contacto, que vive en
    // la portada: quien lee ya esta en el sitio y escribirle la direccion es
    // mandarlo a dar la vuelta.
    expect(paper.bodyHtml).toContain('href="/#contact"');
  });
});
