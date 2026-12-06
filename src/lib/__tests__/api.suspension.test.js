/**
 * La empresa con la suscripcion SUSPENDIDA se entera de que es un problema de
 * pago, no de permisos.
 *
 * `_finish_login` (api/views.py:134) es la unica puerta de los caminos que
 * entregan sesion, y cuando `motivo_de_corte` dispara responde
 * 403 {"detail": "Company subscription suspended. Contact your administrator.",
 *      "billing_suspended": true}.
 *
 * El 403 por si solo significa "no tienes permiso" (`POR_ESTADO[403]`), asi que
 * sin distinguir este caso el jefe de una empresa que dejo de pagar mete su
 * contrasena CORRECTA y lee "No tienes permiso para hacer eso.": indistinguible
 * de "Account inactive." y de un 403 de permisos de verdad.
 *
 * Lo que distingue el caso es el BOOLEANO `billing_suspended`, que el backend
 * puso en el cuerpo precisamente para no depender del texto (lo documenta en
 * `_respuesta_de_corte`, api/views.py:285). Un booleano no se rompe cuando
 * alguien reescribe la frase; una firma de texto si. Mismo contrato que el 402
 * de membresia, que ya se reconoce por `membership_required`.
 *
 * La cadena se prueba COMPLETA -cuerpo real del backend -> api.js -> el texto
 * que ve la persona-, porque el defecto vivia justo en la junta entre las dos
 * mitades.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import en from "../../i18n/messages/en.json";
import es from "../../i18n/messages/es.json";
import { makeT } from "../../i18n/t";
import { errorMessageFor } from "../companyAdmin";
import { loginApi, verifyLoginOtpApi } from "../api";

/** El cuerpo literal de `_respuesta_de_corte` (api/views.py:294). */
const DETALLE = "Company subscription suspended. Contact your administrator.";

function respuesta(status, cuerpo) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(cuerpo),
  };
}

beforeEach(() => {
  global.fetch = vi.fn();
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** El error tal como sale de api.js ante el 403 del corte. */
async function errorDeLogin(llamada) {
  global.fetch.mockResolvedValue(
    respuesta(403, { detail: DETALLE, billing_suspended: true }),
  );
  try {
    await llamada();
  } catch (err) {
    return err;
  }
  throw new Error("se esperaba un error y no lo hubo");
}

const CAMINOS = [
  ["loginApi", () => loginApi("jefe@empresa.com", "la-correcta")],
  ["verifyLoginOtpApi", () => verifyLoginOtpApi("jefe@empresa.com", "123456")],
];

describe("el 403 del corte por pago viaja como codigo, no como texto", () => {
  for (const [nombre, llamada] of CAMINOS) {
    it(`${nombre} propaga el booleano billing_suspended como codigo`, async () => {
      const err = await errorDeLogin(llamada);
      expect(err.code).toBe("billingSuspended");
      expect(err.status).toBe(403);
    });

    it(`${nombre}: la empresa suspendida lee el motivo real, no "no tienes permiso"`, async () => {
      const err = await errorDeLogin(llamada);
      for (const [idioma, mensajes] of [["en", en], ["es", es]]) {
        const esperado = mensajes.companyAdmin.errors.billingSuspended;
        expect(typeof esperado, `${idioma}: falta errors.billingSuspended`).toBe("string");
        const t = makeT(mensajes, "companyAdmin", en);
        // `safe: true` es lo que usa la pantalla de entrar (es publica).
        const visto = errorMessageFor(err, t, { safe: true });
        expect(visto).toBe(esperado);
        // El defecto concreto que esto cierra.
        expect(visto).not.toBe(mensajes.companyAdmin.errors.forbidden);
        // Y nunca el texto crudo del backend.
        expect(visto).not.toBe(DETALLE);
      }
    });
  }

  it("el mensaje dice que hable con su administrador, en los dos idiomas", () => {
    expect(en.companyAdmin.errors.billingSuspended.toLowerCase())
      .toContain("administrator");
    expect(es.companyAdmin.errors.billingSuspended.toLowerCase())
      .toContain("administrador");
  });

  it("un 403 SIN el booleano no se cuenta como corte de pago", async () => {
    global.fetch.mockResolvedValue(
      respuesta(403, { detail: "Account inactive." }),
    );
    const err = await loginApi("ana", "secret123").catch((e) => e);
    expect(err.code).toBeUndefined();
    const t = makeT(en, "companyAdmin", en);
    // "Account inactive." tiene su propia firma de texto y sigue ganandole al
    // estado; un 403 pelado si sale por POR_ESTADO como "no tienes permiso".
    expect(errorMessageFor(err, t, { safe: true }))
      .toBe(en.companyAdmin.errors.accountInactive);
    expect(errorMessageFor({ status: 403 }, t, { safe: true }))
      .toBe(en.companyAdmin.errors.forbidden);
  });
});
