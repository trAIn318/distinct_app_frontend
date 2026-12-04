import { describe, it, expect } from "vitest";

import en from "../../../../../i18n/messages/en.json";
import es from "../../../../../i18n/messages/es.json";

// La direccion pidio por escrito el vocabulario de esta pantalla: ENROLL y END
// ENROLL en ingles, MATRICULAR y DESMATRICULAR en espanol. Antes decia "Cover
// the course" / "Stop covering", que es lenguaje de seguro medico y no de
// formacion.
//
// SE MIRAN LOS VALORES, NO LAS CLAVES. `result.cubrir.covered` y
// `coverage.covered` son claves: nombres internos que viajan al backend y a
// Moodle (`covered`, `uncovered`, `already_covered` son la respuesta literal de
// la API). Renombrar esas claves romperia el contrato sin mejorar lo que la
// persona lee. Lo que se traduce es el valor.

/** Todos los textos que la persona llega a leer, aplanados. */
function textos(objeto) {
  return Object.values(objeto).flatMap((v) =>
    typeof v === "string" ? [v] : textos(v)
  );
}

describe("el vocabulario de la pantalla de formacion", () => {
  it("en ingles no quedan rastros de 'cover'", () => {
    const sobrantes = textos(en.training).filter((t) => /cover/i.test(t));

    expect(sobrantes).toEqual([]);
  });

  it("en espanol no quedan rastros de 'cubrir'", () => {
    const sobrantes = textos(es.training).filter((t) => /cubr|cubiert/i.test(t));

    expect(sobrantes).toEqual([]);
  });

  it("las dos acciones se llaman como las pidio la direccion", () => {
    expect(en.training.modeCover).toMatch(/enroll/i);
    expect(en.training.modeStop).toMatch(/enroll/i);
    expect(es.training.modeCover).toMatch(/matricular/i);
    expect(es.training.modeStop).toMatch(/desmatricular/i);
  });

  it("el panel de la empresa habla del mismo modo que esta pantalla", () => {
    // Son la misma accion vista desde dos sitios: el panel contaba "cursos
    // cubiertos por tu empresa" mientras la pantalla de al lado decia ENROLL.
    // Esa mezcla es justo lo que la direccion pidio quitar.
    //
    // Ojo: en INGLES no se puede barrer "cover" a ciegas por todo el archivo.
    // En hosteleria un "cover" es un comensal, y `howItWorks.step4Body` dice
    // "sales per cover", que es correcto y no se toca.
    for (const idioma of [en, es]) {
      const panel = idioma.companyAdmin.panel;
      const textos = [
        panel.deactivateCoursesNone,
        panel.deactivateCoursesOne,
        panel.deactivateCoursesMany,
      ];

      expect(textos.filter((t) => /cover|cubiert/i.test(t))).toEqual([]);
      expect(textos.every((t) => /enrollment|matriculad/i.test(t))).toBe(true);
    }
  });

  it("los dos idiomas tienen exactamente las mismas claves", () => {
    // El control: una prueba que solo mire `en` pasaria con `es` a medio
    // traducir, y la persona veria la mitad de la pantalla en el idioma ajeno.
    const claves = (o, prefijo = "") =>
      Object.entries(o).flatMap(([k, v]) =>
        typeof v === "string" ? [`${prefijo}${k}`] : claves(v, `${prefijo}${k}.`)
      );

    expect(claves(es.training).sort()).toEqual(claves(en.training).sort());
  });
});
