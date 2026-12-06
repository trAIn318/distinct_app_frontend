/**
 * Los errores dejan de salir con el texto crudo del backend.
 *
 * Ocho pantallas hacian `err.message || t("respaldo")`. El `||` le daba
 * PRIORIDAD al texto del backend, que esta escrito a mano en UN solo idioma:
 * una persona con la interfaz en ingles leia frases en espanol y al contrario.
 *
 * El arreglo no reescribe `errorMessageFor`: las pantallas pasan a
 * `errorMessageFor(err, tr, { safe: true })`, y `safe` -que ya existia y ya
 * usaba accept-invitation- se salta el paso del texto crudo. El `tr` es un
 * segundo traductor apuntado al namespace `companyAdmin`, donde viven las
 * claves `errors.*` (mismo precedente que accept-invitation).
 *
 * El copy NO se repite aqui: se deriva de los JSON.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import {
  render, screen, cleanup, waitFor, fireEvent,
} from "@testing-library/react";

import en from "../../i18n/messages/en.json";
import es from "../../i18n/messages/es.json";
import { makeT } from "../../i18n/t";
import { errorMessageFor } from "../../lib/companyAdmin";

// ── Mocks comunes a las ocho pantallas ─────────────────────────────────────
const push = vi.fn();
const replace = vi.fn();
const refresh = vi.fn();
// El router y los search params son objetos ESTABLES: devolver uno nuevo en
// cada llamada mete a AccountClient en un bucle infinito de renders, porque su
// efecto de guard lleva `[router]` en las dependencias.
const ROUTER = { push, replace, refresh };
const PARAMS = new URLSearchParams("");
vi.mock("next/navigation", () => ({
  useRouter: () => ROUTER,
  useSearchParams: () => PARAMS,
}));
vi.mock("next/link", () => ({
  default: ({ children, href }) => <a href={href}>{children}</a>,
}));

const api = {
  exportMyDataApi: vi.fn(),
  deleteAccountApi: vi.fn(),
  getSalesReport: vi.fn(),
  getProperties: vi.fn(),
  createProperty: vi.fn(),
  updateProperty: vi.fn(),
  previewUpload: vi.fn(),
  commitUpload: vi.fn(),
  getEvalCategories: vi.fn(),
  getEvalCourses: vi.fn(),
  getEvalStatus: vi.fn(),
  beginEval: vi.fn(),
  gradeEval: vi.fn(),
  saveEval: vi.fn(),
  getEvalHistory: vi.fn(),
  requestPasswordResetApi: vi.fn(),
  resetPasswordApi: vi.fn(),
  loginApi: vi.fn(),
  verifyLoginOtpApi: vi.fn(),
  registerApi: vi.fn(),
  verifyRegisterOtpApi: vi.fn(),
};
vi.mock("../../lib/api", () => ({
  exportMyDataApi: (...a) => api.exportMyDataApi(...a),
  deleteAccountApi: (...a) => api.deleteAccountApi(...a),
  getSalesReport: (...a) => api.getSalesReport(...a),
  getProperties: (...a) => api.getProperties(...a),
  createProperty: (...a) => api.createProperty(...a),
  updateProperty: (...a) => api.updateProperty(...a),
  previewUpload: (...a) => api.previewUpload(...a),
  commitUpload: (...a) => api.commitUpload(...a),
  getEvalCategories: (...a) => api.getEvalCategories(...a),
  getEvalCourses: (...a) => api.getEvalCourses(...a),
  getEvalStatus: (...a) => api.getEvalStatus(...a),
  beginEval: (...a) => api.beginEval(...a),
  gradeEval: (...a) => api.gradeEval(...a),
  saveEval: (...a) => api.saveEval(...a),
  getEvalHistory: (...a) => api.getEvalHistory(...a),
  requestPasswordResetApi: (...a) => api.requestPasswordResetApi(...a),
  resetPasswordApi: (...a) => api.resetPasswordApi(...a),
  loginApi: (...a) => api.loginApi(...a),
  verifyLoginOtpApi: (...a) => api.verifyLoginOtpApi(...a),
  registerApi: (...a) => api.registerApi(...a),
  verifyRegisterOtpApi: (...a) => api.verifyRegisterOtpApi(...a),
  warmBackend: () => {},
}));

// Misma razon que el router: `getCurrentUser` devuelve SIEMPRE el mismo
// objeto, o el `setUser` de AccountClient nunca converge.
const USUARIO = {
  id: 1, username: "ana", email: "ana@example.com",
  first_name: "Ana", last_name: "Gil",
};
vi.mock("../../lib/session", () => ({
  isAuthenticated: () => true,
  getCurrentUser: () => USUARIO,
  clearSession: () => {},
  saveSession: () => {},
}));
vi.mock("../../lib/preferences", () => ({
  loadServerPreferences: () => Promise.resolve(null),
}));

import AccountClient from "../account/AccountClient";
import PanelClient from "../dashboard/analytics/PanelClient";
import PropertiesClient from "../dashboard/analytics/properties/PropertiesClient";
import AnalyticsUploadClient from "../dashboard/analytics/upload/AnalyticsUploadClient";
import EvalClient from "../dashboard/eval/EvalClient";
import ForgotPasswordForm from "../forgot-password/ForgotPasswordForm";
import LoginForm from "../login/LoginForm";
import RegisterForm from "../register/RegisterForm";

afterEach(cleanup);
beforeEach(() => {
  push.mockClear();
  replace.mockClear();
  refresh.mockClear();
  for (const fn of Object.values(api)) fn.mockReset();
  window.localStorage.clear();
});

/** Un mensaje REAL del backend (api/analytics_report_views.py:30) que no esta
 *  mapeado a ningun codigo: la pantalla tiene que caer al generico traducido.
 *  Esta en espanol a proposito, que es la mitad de la fuga. */
const CRUDO = "Fecha inválida (usa YYYY-MM-DD).";

function errorCrudo(status = 400) {
  const err = new Error(CRUDO);
  err.status = status;
  return err;
}

const GENERICO = en.companyAdmin.errors.generic;

/** Rellena el registro y lo envia. El correo es parametro porque `validate()`
 *  de la pantalla solo exige un "@": un correo como `ana@gmail` PASA el filtro
 *  del navegador y el que lo rechaza es el backend. */
function entraAlRegistro(email = "ana@example.com") {
  const campos = {
    [en.register.firstName]: "Ana",
    [en.register.lastName]: "Gil",
    [en.register.username]: "anagil",
    [en.register.email]: email,
    [en.register.password]: "Correct123!",
    [en.register.confirmPassword]: "Correct123!",
  };
  for (const [etiqueta, valor] of Object.entries(campos)) {
    fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
  }
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: en.register.submit }));
}

function entraAlLogin() {
  fireEvent.change(screen.getByLabelText(en.login.identifier), {
    target: { value: "ana" },
  });
  fireEvent.change(screen.getByLabelText(en.login.password), {
    target: { value: "secret123" },
  });
  fireEvent.click(screen.getByRole("button", { name: en.login.submit }));
}

/** El texto crudo no esta en la pantalla y el generico traducido si. */
async function esperaGenerico() {
  await waitFor(() =>
    expect(screen.getAllByText(GENERICO).length).toBeGreaterThan(0)
  );
  expect(screen.queryByText(CRUDO)).not.toBeInTheDocument();
}

// ── 1. Las ocho pantallas ──────────────────────────────────────────────────

describe("ninguna de las ocho pantallas pinta el texto crudo del backend", () => {
  it("account: descargar mis datos", async () => {
    api.exportMyDataApi.mockRejectedValue(errorCrudo());
    render(<AccountClient />);
    fireEvent.click(screen.getByRole("button", { name: en.account.downloadBtn }));
    await esperaGenerico();
  });

  it("account: eliminar la cuenta", async () => {
    api.deleteAccountApi.mockRejectedValue(errorCrudo());
    render(<AccountClient />);
    fireEvent.click(screen.getByRole("button", { name: en.account.deleteBtn }));
    fireEvent.change(screen.getByLabelText(en.account.currentPassword), {
      target: { value: "secret123" },
    });
    fireEvent.click(screen.getByRole("button", { name: en.account.deleteForever }));
    await esperaGenerico();
  });

  it("analytics: panel de ventas", async () => {
    api.getProperties.mockResolvedValue([]);
    api.getSalesReport.mockRejectedValue(errorCrudo());
    render(<PanelClient />);
    await esperaGenerico();
  });

  it("analytics: mis propiedades", async () => {
    api.getProperties.mockRejectedValue(errorCrudo());
    render(<PropertiesClient />);
    await esperaGenerico();
  });

  it("analytics: cargar ventas", async () => {
    api.getProperties.mockRejectedValue(errorCrudo());
    render(<AnalyticsUploadClient />);
    await esperaGenerico();
  });

  it("evaluaciones", async () => {
    api.getEvalCategories.mockRejectedValue(errorCrudo());
    render(<EvalClient />);
    await esperaGenerico();
  });

  it("forgot-password", async () => {
    api.requestPasswordResetApi.mockRejectedValue(errorCrudo());
    render(<ForgotPasswordForm />);
    fireEvent.change(screen.getByLabelText(en.forgotPassword.email), {
      target: { value: "ana@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: en.forgotPassword.send }));
    await esperaGenerico();
  });

  it("login", async () => {
    api.loginApi.mockRejectedValue(errorCrudo());
    render(<LoginForm />);
    entraAlLogin();
    await esperaGenerico();
  });

  // El fallo de verdad del login -una contrasena mala- tiene su propio codigo:
  // sin el, el 401 saldria por POR_ESTADO como "Tu sesion termino", que en la
  // pantalla de entrar no significa nada.
  it("login: unas credenciales malas dicen por que", async () => {
    const err = new Error("Invalid credentials.");
    err.status = 401;
    api.loginApi.mockRejectedValue(err);
    render(<LoginForm />);
    entraAlLogin();
    await waitFor(() =>
      expect(
        screen.getByText(en.companyAdmin.errors.invalidCredentials)
      ).toBeInTheDocument()
    );
    expect(screen.queryByText("Invalid credentials.")).not.toBeInTheDocument();
  });

  // La empresa que dejo de pagar mete su contrasena CORRECTA: lo que no puede
  // leer es "no tienes permiso", porque no es un problema de permisos y la
  // manda a buscar en el sitio equivocado. El caso se reconoce por el BOOLEANO
  // `billing_suspended` que pega `api.js`, no por el texto -el contrato del
  // backend (api/views.py:285)-. La cadena completa, desde el cuerpo del 403,
  // vive en `src/lib/__tests__/api.suspension.test.js`.
  it("login: la suscripcion suspendida dice que es de pago, no de permisos", async () => {
    const err = new Error("Company subscription suspended. Contact your administrator.");
    err.status = 403;
    err.code = "billingSuspended";
    api.loginApi.mockRejectedValue(err);
    render(<LoginForm />);
    entraAlLogin();
    await waitFor(() =>
      expect(
        screen.getByText(en.companyAdmin.errors.billingSuspended)
      ).toBeInTheDocument()
    );
    expect(
      screen.queryByText(en.companyAdmin.errors.forbidden)
    ).not.toBeInTheDocument();
  });

  it("register", async () => {
    api.registerApi.mockRejectedValue(errorCrudo());
    render(<RegisterForm />);
    entraAlRegistro();
    await esperaGenerico();
  });

  // Quien fue INVITADO e intenta registrarse por su cuenta: el 409 sin codigo
  // salia como `already`, que esta escrito para el jefe y en tercera persona.
  it("register: a quien fue invitado se le dice que mire su correo", async () => {
    const err = new Error(
      "Tienes una invitación pendiente. Revisa tu correo y usa el enlace de la "
      + "invitación para activar tu cuenta."
    );
    err.status = 409;
    api.registerApi.mockRejectedValue(err);
    render(<RegisterForm />);
    entraAlRegistro();
    await waitFor(() =>
      expect(
        screen.getByText(en.companyAdmin.errors.invitationPending)
      ).toBeInTheDocument()
    );
    expect(
      screen.queryByText(en.companyAdmin.errors.already)
    ).not.toBeInTheDocument();
  });

  // `ana@gmail` pasa el `includes("@")` de la pantalla y lo rechaza DRF.
  it("register: un correo mal escrito dice que el correo no es valido", async () => {
    const err = new Error("Enter a valid email address.");
    err.status = 400;
    api.registerApi.mockRejectedValue(err);
    render(<RegisterForm />);
    entraAlRegistro("ana@gmail");
    await waitFor(() =>
      expect(
        screen.getByText(en.companyAdmin.errors.invalidEmail)
      ).toBeInTheDocument()
    );
    expect(screen.queryByText(GENERICO)).not.toBeInTheDocument();
  });
});

// ── 2. Cada pantalla pide el modo `safe` ───────────────────────────────────
//
// La prueba de render de arriba prueba el efecto; esta prueba el mecanismo, y
// ademas vigila que no vuelva a aparecer un `err.message` en esos archivos.

// Numero de llamadas a `errorMessageFor` en cada pantalla: los SITIOS que este
// grep vigila. Esta aqui porque es la mitad que hace honesto al guardian de
// fuente: la prueba de render de arriba solo ejercita los sitios de carga y de
// primer envio -una minoria de los 27-, y este grep cubre los 27 PORQUE lee el
// archivo entero. Si una pantalla gana o pierde un sitio, este numero lo dice,
// y quien lo actualice tiene que mirar que el sitio nuevo tambien pase por
// `errorMessageFor`.
const PANTALLAS = [
  ["account/AccountClient.js", 2],
  ["dashboard/analytics/PanelClient.js", 1],
  ["dashboard/analytics/properties/PropertiesClient.js", 5],
  ["dashboard/analytics/upload/AnalyticsUploadClient.js", 4],
  ["dashboard/eval/EvalClient.js", 7],
  ["forgot-password/ForgotPasswordForm.js", 3],
  ["login/LoginForm.js", 2],
  ["register/RegisterForm.js", 3],
];

/**
 * La fuga, en TODAS sus formas.
 *
 * El patron de antes era `/err\w*\.message/`, y eso deja pasar justo el estilo
 * que estas pantallas ya usan para el 502: `err?.message`. Medido en node:
 * "err.message" y "error.message" caian, pero "err?.message" y "e.message" NO.
 * O sea que devolver la fuga en una sola linea -`err?.message || ...`- dejaba
 * la suite entera verde. Este patron no mira el nombre de la variable: mira el
 * acceso, con o sin `?.`.
 */
const FUGA = /\??\.message\b/;

describe("las ocho pantallas usan errorMessageFor en modo safe", () => {
  it("el patron de la fuga caza las cinco formas, no solo err.message", () => {
    for (const forma of ["err.message", "error.message", "err?.message",
                         "e.message", "e?.message"]) {
      expect(forma, `${forma} se escapa del guardian`).toMatch(FUGA);
    }
  });

  for (const [ruta, sitios] of PANTALLAS) {
    it(`${ruta} no lee err.message y pide safe en sus ${sitios} sitios`, () => {
      const fuente = readFileSync(join(__dirname, "..", ruta), "utf8");
      expect(fuente).not.toMatch(FUGA);
      expect(fuente).toMatch(/\{\s*safe:\s*true\s*\}/);
      // Los comentarios de cabecera de cuatro de estas pantallas CITAN la
      // llamada, asi que las lineas de comentario no cuentan como sitios.
      const llamadas = fuente.split("\n").filter((linea) => {
        const l = linea.trim();
        if (l.startsWith("*") || l.startsWith("//") || l.startsWith("/*")) return false;
        return /errorMessageFor\(err\b/.test(l);
      });
      expect(llamadas.length).toBe(sitios);
    });
  }

  it("son 27 sitios en total, y el guardian de fuente los cubre todos", () => {
    const total = PANTALLAS.reduce((suma, [, sitios]) => suma + sitios, 0);
    expect(total).toBe(27);
  });
});

// ── 3. Las tres pantallas que ya usaban errorMessageFor no cambian ─────────

describe("las pantallas que ya usaban errorMessageFor siguen igual", () => {
  it("accept-invitation sigue pidiendo safe", () => {
    const fuente = readFileSync(
      join(__dirname, "..", "accept-invitation/AcceptInvitationClient.js"), "utf8");
    expect(fuente).toMatch(/errorMessageFor\(err, t, \{ safe: true \}\)/);
  });

  for (const ruta of [
    "settings/admin-company/AdminCompanyClient.js",
    "settings/admin-company/import/ImportMembersClient.js",
  ]) {
    it(`${ruta} sigue SIN safe: ve el motivo real del backend`, () => {
      const fuente = readFileSync(join(__dirname, "..", ruta), "utf8");
      expect(fuente).toContain("errorMessageFor");
      expect(fuente).not.toMatch(/\{\s*safe:\s*true\s*\}/);
    });
  }

  it("el respaldo de texto crudo de errorMessageFor sigue vivo sin safe", () => {
    const t = makeT(en, "companyAdmin", en);
    expect(errorMessageFor({ detail: CRUDO }, t)).toBe(CRUDO);
    expect(errorMessageFor({ detail: CRUDO }, t, { safe: true })).toBe(GENERICO);
  });
});

// ── 4. Los codigos: cada mensaje accionable resuelve a su clave ────────────
//
// Solo se mapean los mensajes ACCIONABLES: los que le dicen a la persona algo
// que puede hacer distinto. Los que describen un fallo interno
// ("property_id invalido", "Metodo no permitido") caen al generico traducido.
//
// `status` va a proposito: prueba que la firma de texto le GANA al estado
// -"Account inactive." es un 403 y no debe salir como "no tienes permiso"-.
//
// [codigo, mensaje del backend, status, forma de la respuesta]
const CODIGOS = [
  // login
  ["invalidCredentials", "Invalid credentials.", 401, "detail"],
  ["invalidCode", "Invalid or expired code.", 400, "detail"],
  ["accountInactive", "Account inactive.", 403, "detail"],
  ["accountBlocked", "Account temporarily blocked.", 423, "detail"],
  // forgot-password
  ["invalidCode", "Invalid or expired reset code.", 400, "detail"],
  // register
  ["usernameTaken", "Username already taken.", 409, "detail"],
  ["emailTaken", "Email already registered.", 409, "detail"],
  // Quien fue INVITADO e intenta registrarse por su cuenta (api/views.py:85,
  // emitido en :688 y :813). Es un 409, y `already` -el codigo del 409- esta
  // escrito para el JEFE y en tercera persona ("Esta persona ya esta en tu
  // equipo"): quien lo lee es la persona misma, en la pantalla de crear
  // cuenta, y pierde la unica instruccion que la saca del atasco.
  ["invitationPending",
    "Tienes una invitación pendiente. Revisa tu correo y usa el enlace de la "
    + "invitación para activar tu cuenta.", 409, "detail"],
  // DRF, `RegisterSerializer.EmailField`: `validate()` de la pantalla solo
  // exige un "@", asi que `ana@gmail` llega al backend y vuelve con esto. Sin
  // firma sale como "algo salio mal" y la persona reintenta el mismo correo
  // para siempre. La clave `invalidEmail` ya existia: cero copy nuevo.
  ["invalidEmail", "Enter a valid email address.", 400, "detail"],
  // account
  ["wrongPassword", "Password confirmation is required and must be correct.", 400, "detail"],
  // evaluaciones
  ["maxAttempts", "Maximum attempts reached.", 403, "detail"],
  ["noEvaluation", "This course has no evaluation configured.", 422, "detail"],
  ["noQuestions", "No questions available for this course.", 503, "detail"],
  // cargar ventas
  ["propertyInactive", "Esa propiedad está desactivada.", 400, "detail"],
  ["noToastProfile", "No hay perfil de mapeo de Toast configurado.", 503, "detail"],
  ["fileMissing", "Falta el archivo.", 400, "detail"],
  ["fileZipDamaged", "El archivo ZIP está dañado.", 422, "errors"],
  ["fileNotToastReport", "El archivo no parece el reporte de ventas por día de Toast.", 422, "errors"],
  ["fileNotToastReport", "No se encontró el reporte de ventas por día dentro del ZIP.", 422, "errors"],
  ["fileMissingColumn", "Falta la columna requerida: Net sales", 422, "errors"],
  ["fileNoDataRows", "El archivo no contiene filas de datos.", 422, "errors"],
  // mis propiedades
  ["nameRequired", "El nombre es obligatorio.", 400, "errors"],
  ["duplicateName", "Ya existe una propiedad con ese nombre en tu compañía.", 409, "errors"],
  // firmas nuevas sobre codigos que YA existian (sin clave nueva)
  ["unavailable",
    "We couldn't reach the server — it may be waking up. Please try again in a moment.",
    undefined, "message"],
  ["noCompany", "No perteneces a ninguna compañía.", 403, "errors"],
  ["fileUnreadable", "No se pudo leer el archivo (codificación no válida).", 422, "errors"],
];

function comoError(mensaje, status, forma) {
  const err = forma === "errors"
    ? { errors: [mensaje] }
    : forma === "message" ? { message: mensaje } : { detail: mensaje };
  if (status !== undefined) err.status = status;
  return err;
}

describe("cada mensaje accionable resuelve a su clave traducida", () => {
  for (const [codigo, mensaje, status, forma] of CODIGOS) {
    it(`"${mensaje.slice(0, 44)}" -> errors.${codigo}`, () => {
      for (const [idioma, mensajes] of [["en", en], ["es", es]]) {
        const esperado = mensajes.companyAdmin.errors[codigo];
        expect(typeof esperado, `${idioma}: falta errors.${codigo}`).toBe("string");
        const t = makeT(mensajes, "companyAdmin", en);
        expect(errorMessageFor(comoError(mensaje, status, forma), t, { safe: true }))
          .toBe(esperado);
      }
    });
  }

  it("un fallo interno NO tiene codigo: cae al generico", () => {
    const t = makeT(en, "companyAdmin", en);
    for (const crudo of ["property_id inválido.", "Method \"PUT\" not allowed.",
                         "Login failed: token generation error."]) {
      expect(errorMessageFor({ detail: crudo, status: 400 }, t, { safe: true }))
        .toBe(GENERICO);
    }
  });
});
