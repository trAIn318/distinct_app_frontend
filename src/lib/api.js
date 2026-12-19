/**
 * src/lib/api.js
 * Cliente del backend Django REST. Usa fetch nativo (server-compatible).
 *
 * Patrón de cache:
 *   - Por defecto Next.js cachea fetch() en server components.
 *   - Pasamos { revalidate: 60 } para revalidar cada 60s en builds prod.
 */

import { API_URL } from "./config";
import { getAccessToken } from "./session";

const DEFAULT_REVALIDATE = 60;

async function apiGet(path, { revalidate = DEFAULT_REVALIDATE } = {}) {
  const url = `${API_URL}/api${path}`;
  try {
    const res = await fetch(url, {
      headers: { "Content-Type": "application/json" },
      next: { revalidate },
    });
    if (!res.ok) {
      // No tiramos el render — devolvemos null y dejamos que el caller maneje
      console.error(`[api] GET ${url} → ${res.status}`);
      return null;
    }
    return res.json();
  } catch (err) {
    // Backend inaccesible (apagado, dormido en Render, o durante `next build`
    // sin API disponible). Sin este catch, el prerender de páginas que
    // fetchean (p.ej. /courses) tumba el build completo con ECONNREFUSED.
    // Devolvemos null: las secciones se ocultan y el ISR (revalidate 60s)
    // recupera los datos reales en cuanto el backend responda.
    console.error(`[api] GET ${url} → fetch failed: ${err?.message || err}`);
    return null;
  }
}

// ── Cursos ──────────────────────────────────────────────────────────────────

/**
 * Lista de cursos visibles.
 * @param {Object} opts
 * @param {number} [opts.limit] — máx cursos a devolver (la home pide 3)
 * @returns {Promise<Array>} array de cursos (vacío si falla)
 */
export async function getCourses({ limit } = {}) {
  const qs = limit ? `?limit=${limit}` : "";
  const data = await apiGet(`/courses/${qs}`);
  return data?.courses ?? [];
}

/**
 * Detalle de un curso por id.
 */
export async function getCourse(id) {
  return apiGet(`/courses/${id}/`);
}

// ── Auth ──────────────────────────────────────────────────────────────────

/**
 * Despierta el backend. Render (plan free) duerme el servicio tras ~15 min de
 * inactividad; el primer acceso tarda ~30-60s en arrancar y, durante ese
 * arranque, el preflight CORS se pierde (error "No Access-Control-Allow-Origin"
 * + ERR_FAILED). Llamando esto al abrir el login, el server despierta MIENTRAS
 * el usuario escribe, de modo que el POST ya lo encuentre listo.
 * Fire-and-forget: nunca lanza ni bloquea.
 */
export function warmBackend() {
  try {
    fetch(`${API_URL}/api/health/`, { method: "GET", cache: "no-store" }).catch(() => {});
  } catch {}
}

/**
 * Ejecuta un fetch reintentando SOLO ante fallos de red (fetch rechaza con
 * TypeError: server dormido en Render o preflight perdido durante el arranque
 * en frío). NO reintenta respuestas HTTP (4xx/5xx ya llegaron al backend).
 * Seguro para POST: un preflight fallido significa que la petición nunca se
 * ejecutó en el servidor, así que reintentarla no duplica efectos.
 */
async function fetchResilient(url, options, { retries = 3, baseDelayMs = 2000 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fetch(url, options);
    } catch (err) {
      lastErr = err;
      if (attempt === retries) break;
      await new Promise((r) => setTimeout(r, baseDelayMs * (attempt + 1)));
    }
  }
  throw lastErr;
}

/**
 * Error con el estado HTTP pegado, para que la pantalla pueda distinguir casos
 * sin leer la prosa del backend. Sin esto, un 502 de "no pudimos enviar el
 * código" llegaba indistinguible de unas credenciales malas y la pantalla
 * acababa pintando la frase en inglés — la misma fuga que ya se cerró en el
 * panel de Admin Company con firmas de texto.
 */
function conEstado(mensaje, status, code) {
  const error = new Error(mensaje);
  error.status = status;
  if (code) error.code = code;
  return error;
}

/**
 * Código del corte por falta de pago, o `undefined`.
 *
 * El 403 de una suscripción suspendida (`_finish_login`, api/views.py:134) es
 * INDISTINGUIBLE por el estado de un 403 de permisos o de "Account inactive.":
 * el frontend lo pintaba como "no tienes permiso" a quien había escrito la
 * contraseña correcta. Lo que lo distingue es el BOOLEANO `billing_suspended`,
 * que el backend puso en el cuerpo precisamente para no depender del texto
 * (lo documenta en `_respuesta_de_corte`, api/views.py:285) y que esta capa
 * tiraba a la basura.
 *
 * Viaja como `error.code` porque es el primer paso de `errorMessageFor`
 * (`codigoDe`, src/lib/companyAdmin.js): un booleano no se rompe cuando
 * alguien reescribe la frase; una firma de texto sí. Mismo contrato que el 402
 * de membresía, que ya se reconoce por `membership_required`.
 */
function codigoDeCorte(data) {
  return data && data.billing_suspended === true ? "billingSuspended" : undefined;
}

/**
 * POST /api/auth/login/
 * Acepta email O username en `usr_name`.
 * Devuelve { access, refresh, user }
 */
export async function loginApi(identifier, password) {
  let res;
  try {
    res = await fetchResilient(`${API_URL}/api/auth/login/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usr_name: identifier, usr_password: password }),
      cache: "no-store",
    });
  } catch {
    throw new Error("We couldn't reach the server — it may be waking up. Please try again in a moment.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw conEstado(
      data.detail || "Invalid credentials.", res.status, codigoDeCorte(data));
  }
  return data;
}

/**
 * POST /api/auth/verify-login-otp/
 * Segundo paso del login cuando la cuenta requiere OTP por inactividad.
 * Acepta el mismo identificador (email o username) usado en el login.
 * Devuelve { access, refresh, user }.
 */
export async function verifyLoginOtpApi(identifier, otp) {
  let res;
  try {
    res = await fetchResilient(`${API_URL}/api/auth/verify-login-otp/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usr_name: identifier, otp }),
      cache: "no-store",
    });
  } catch {
    throw new Error("We couldn't reach the server — it may be waking up. Please try again in a moment.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // `verify-login-otp` pasa por la MISMA puerta que el login (`_finish_login`
    // cubre los cinco caminos que entregan sesión), así que el corte por pago
    // también sale por aquí: una empresa suspendida cuya cuenta pide OTP leería
    // "no tienes permiso" en el segundo paso. El estado viaja por lo mismo que
    // en el login: sin él, el 403 no tiene de dónde salir.
    throw conEstado(
      data.detail || "Invalid or expired code.", res.status, codigoDeCorte(data));
  }
  return data;
}

/**
 * POST /api/auth/register/
 * Crea usuario en nuestra DB + Moodle (best-effort) + registra policy_agreement.
 */
export async function registerApi(payload) {
  const res = await fetch(`${API_URL}/api/auth/register/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // El backend devuelve { detail } o { field: [errors] }
    if (data.detail) throw conEstado(data.detail, res.status);
    const firstField = Object.keys(data)[0];
    if (firstField) {
      const value = data[firstField];
      throw conEstado(
        Array.isArray(value) ? value[0] : String(value), res.status);
    }
    throw conEstado("Registration failed.", res.status);
  }
  return data;
}

/**
 * POST /api/auth/verify-register-otp/
 * Paso 2 del registro: valida el código de activación enviado al email y, si es
 * correcto, activa la cuenta y devuelve { access, refresh, user }.
 */
export async function verifyRegisterOtpApi(email, otp) {
  const res = await fetch(`${API_URL}/api/auth/verify-register-otp/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, otp }),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (data.detail) throw new Error(data.detail);
    const firstField = Object.keys(data)[0];
    if (firstField) {
      const value = data[firstField];
      throw new Error(Array.isArray(value) ? value[0] : String(value));
    }
    throw new Error("Could not verify your code.");
  }
  return data;
}

/**
 * POST /api/auth/forgot-password/
 * Paso 1 del flujo OTP: solicita el envío de un código de 6 dígitos al email.
 * El backend SIEMPRE responde 200 con el mismo mensaje (no revela si la cuenta
 * existe) para evitar enumeración de cuentas. Devuelve { detail }.
 */
export async function requestPasswordResetApi(email) {
  const res = await fetch(`${API_URL}/api/auth/forgot-password/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || "Could not start password reset.");
  }
  return data;
}

/**
 * POST /api/auth/reset-password/
 * Paso 2 del flujo OTP: valida el código y fija la nueva contraseña.
 * Mismo mensaje de error para OTP inválido/expirado. Devuelve { detail }.
 */
export async function resetPasswordApi({ email, otp, newPassword, confirmPassword }) {
  const res = await fetch(`${API_URL}/api/auth/reset-password/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email,
      otp,
      new_password: newPassword,
      confirm_password: confirmPassword,
    }),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (data.detail) throw new Error(data.detail);
    const firstField = Object.keys(data)[0];
    if (firstField) {
      const value = data[firstField];
      throw new Error(Array.isArray(value) ? value[0] : String(value));
    }
    throw new Error("Could not reset password.");
  }
  return data;
}

// ── Derechos del titular (autenticado) ─────────────────────────────────────

/**
 * GET /api/user/data-export/
 * Portabilidad: devuelve todos los datos personales del usuario en JSON.
 */
export async function exportMyDataApi() {
  const token = getAccessToken();
  if (!token) throw new Error("You must be signed in.");
  const res = await fetch(`${API_URL}/api/user/data-export/`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Could not export your data.");
  return data;
}

/**
 * DELETE /api/user/account/
 * Supresión: anonimiza la cuenta. Requiere reconfirmar la contraseña.
 */
export async function deleteAccountApi(password) {
  const token = getAccessToken();
  if (!token) throw new Error("You must be signed in.");
  const res = await fetch(`${API_URL}/api/user/account/`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ password }),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Could not delete your account.");
  return data;
}

/**
 * GET /api/policies/active/
 * Devuelve la política de tratamiento de datos vigente.
 */
export async function getActivePolicy() {
  return apiGet(`/policies/active/`, { revalidate: 300 });
}

/**
 * GET /api/policies/form/<name>/
 * Devuelve la finalidad de tratamiento de un formulario (ej. 'cookie').
 */
export async function getFormPolicy(formName) {
  return apiGet(`/policies/form/${formName}/`, { revalidate: 300 });
}

// ── Reviews / Partners / FAQ (preparado para futuras secciones) ────────────

/**
 * GET /api/reviews/?limit=N
 * Lista de testimonios aprobados.
 */
export async function getReviews({ limit } = {}) {
  const qs = limit ? `?limit=${limit}` : "";
  const data = await apiGet(`/reviews/${qs}`);
  return data?.reviews ?? [];
}

export async function getPartners() {
  const data = await apiGet(`/partners/`);
  return data?.partners ?? [];
}

export async function getFaq() {
  const data = await apiGet(`/chatbot/faq/`);
  return data?.faqs ?? [];
}

// ── Dashboard / Menú (autenticado) ─────────────────────────────────────────

/** GET /api/menu/ — opciones de menú del rol del usuario. [] si falla. */
export async function getMenu() {
  const token = getAccessToken();
  if (!token) return [];
  try {
    const res = await fetch(`${API_URL}/api/menu/`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data?.menu ?? [];
  } catch {
    return [];
  }
}

// ── Pagos (autenticado) ────────────────────────────────────────────────────
// Mismo patrón que el panel de la empresa: `_apiAuth` propaga el `status` en el
// Error para que la pantalla distinga un 401 de un 409 de un 503. Ninguna de
// estas manda comp_id: el backend lo saca de la cuenta autenticada.

/**
 * GET /api/pay/mi-estado/ → {soy, facturacion_activa, ...}
 * `soy` ("admin_distinct" | "empresa" | "individuo" | "nada") decide qué panel
 * se pinta. Con "nada" el cuerpo trae SOLO `soy` y `facturacion_activa`.
 */
export async function getMiEstadoDePago() {
  return _apiAuth("/pay/mi-estado/", { respaldo: "Could not load your billing." });
}

/**
 * POST /api/pay/checkout/ → {url} de Stripe Checkout.
 * `planCode` solo lo usa una empresa SIN plan asignado, que elige el suyo; sin
 * argumento no se manda cuerpo y el backend cobra el plan ya asignado.
 */
export async function iniciarCheckout(planCode) {
  const opciones = { method: "POST", respaldo: "Could not start the payment." };
  if (typeof planCode === "string" && planCode) opciones.body = { plan_code: planCode };
  return _apiAuth("/pay/checkout/", opciones);
}

/** POST /api/pay/portal/ → {url} del portal de facturación de Stripe. */
export async function abrirPortal() {
  return _apiAuth("/pay/portal/", { method: "POST", respaldo: "Could not open billing." });
}

/**
 * POST /api/pay/cupos/ → {cupos_extra, precio_cupos_usd}
 * `cuantos` es el TOTAL de cupos extra que se quiere, nunca cuántos agregar.
 */
export async function autorizarCupos(cuantos) {
  return _apiAuth("/pay/cupos/", {
    method: "POST", body: { cuantos }, respaldo: "Could not authorize the seats.",
  });
}

/**
 * GET /api/pay/paquetes/ → {paquetes, cursos_disponibles, cupon}
 * La tienda de paquetes de cursos de un individuo. Cada paquete es
 * `{pack_code, courses_included, months_included, precio_usd}`, del más barato
 * al más caro, y `cursos_disponibles` es CUÁNTOS cursos hay para elegir.
 *
 * `cupon` es el CÓDIGO del cupón que se aplicará solo, o `null`. Nunca un
 * porcentaje: el descuento lo define el cupón en Stripe, y pintar "50%" aquí
 * sería una cifra inventada que el día que el cupón cambie contradice al
 * checkout.
 *
 * Un 404 significa "hoy no hay tienda" (pagos apagados, paquetes apagados o
 * catálogo vacío), no un error: es un estado normal y el que hay hoy.
 */
export async function getPaquetes() {
  return _apiAuth("/pay/paquetes/", { respaldo: "Could not load the course packages." });
}

/**
 * POST /api/pay/paquetes/comprar/ → {url} de Stripe Checkout.
 * `packCode` es el único dato que viaja: el `usr_id` lo saca el backend de la
 * cuenta autenticada y es lo que acaba en los metadatos del pago.
 */
export async function comprarPaquete(packCode) {
  return _apiAuth("/pay/paquetes/comprar/", {
    method: "POST", body: { pack_code: packCode },
    respaldo: "Could not start the payment.",
  });
}

/**
 * GET /api/pay/mis-paquetes/ → {compras, cursos_disponibles}
 * Lo que esta persona YA compró, con los cursos que eligió en cada compra y
 * `por_elegir` (cuántos le quedan). NO cuelga de los interruptores de venta:
 * cerrar la tienda no esconde lo ya pagado.
 */
export async function getMisPaquetes() {
  return _apiAuth("/pay/mis-paquetes/", { respaldo: "Could not load your packages." });
}

/**
 * POST /api/pay/mis-paquetes/<id>/cursos/ → {elegidos, por_elegir, cursos, entrega}
 * `ids` son ids DE MOODLE, los que vinieron en `cursos_disponibles`.
 *
 * Es idempotente en el backend: repetir la misma elección no gasta el tope dos
 * veces. Y es todo-o-nada: pasarse del tope no guarda ninguno.
 */
export async function elegirCursosDePaquete(purchaseId, ids) {
  return _apiAuth(`/pay/mis-paquetes/${purchaseId}/cursos/`, {
    method: "POST", body: { moodle_course_ids: ids },
    respaldo: "Could not save your course choice.",
  });
}

/** GET /api/pay/admin/empresas/ → {empresas: [...]} (solo personal de Distinct). */
export async function getEmpresasDePago() {
  return _apiAuth("/pay/admin/empresas/", { respaldo: "Could not load the companies." });
}

/** POST /api/pay/admin/empresas/ → la fila de la empresa creada. */
export async function crearEmpresa(datos) {
  return _apiAuth("/pay/admin/empresas/", {
    method: "POST", body: datos, respaldo: "Could not create the company.",
  });
}

/** PATCH /api/pay/admin/empresas/<id>/ → la fila actualizada. */
export async function asignarPlan(compId, datos) {
  return _apiAuth(`/pay/admin/empresas/${compId}/`, {
    method: "PATCH", body: datos, respaldo: "Could not assign the plan.",
  });
}

/**
 * GET|PUT /api/pay/admin/catalogo/ — qué cursos entrega la membresía individual.
 * Solo personal de Distinct (alcance global): GET con `pay.read`, PUT con
 * `pay.manage`.
 *
 * El GET devuelve `{cursos, incluidos, incluidos_sin_curso_en_moodle,
 * incluidos_ocultos_en_moodle}`; cada curso es
 * `{moodle_course_id, nombre, categoria, categoria_codigo, visible, incluido}`.
 * Un 503 con `motivo: "moodle_no_responde"` significa que no se pudo preguntar:
 * no es "Moodle no tiene cursos".
 */
export async function getCatalogoDeMembresia() {
  return _apiAuth("/pay/admin/catalogo/", { respaldo: "Could not load the membership catalog." });
}

/**
 * PUT /api/pay/admin/catalogo/ → la vista del catálogo ya recalculada.
 * `ids` es la SELECCIÓN COMPLETA, no las diferencias: el contrato del endpoint
 * es "esto es el catálogo", y mandar diferencias desde dos pestañas abiertas se
 * pisa (`guardar_el_catalogo` reemplaza).
 */
export async function guardarCatalogoDeMembresia(ids) {
  return _apiAuth("/pay/admin/catalogo/", {
    method: "PUT", body: { moodle_course_ids: ids },
    respaldo: "Could not save the membership catalog.",
  });
}

/**
 * GET /api/dashboard/courses/ — cursos + avances.
 *
 * Best-effort: cualquier fallo devuelve la lista vacía, que el Tablero pinta
 * como "no tienes cursos". El 402 por membresía es la ÚNICA excepción, y se
 * reconoce por el BOOLEANO `membership_required` del cuerpo, nunca por su
 * texto (que ya cambió una vez). Sin esa rama, a quien le falta la membresía se
 * le diría que no tiene cursos en vez de ofrecerle comprarla.
 *
 * Se mantiene la forma de siempre (`courses`, `moodle_linked`) y se le añaden
 * los campos del 402, así que quien no los mire sigue funcionando igual.
 */
export async function getDashboardCourses() {
  const token = getAccessToken();
  if (!token) return { courses: [], moodle_linked: false };
  try {
    const res = await fetch(`${API_URL}/api/dashboard/courses/`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) {
      if (res.status === 402) {
        const data = await _cuerpo(res);
        if (data.membership_required === true) {
          return {
            courses: [],
            moodle_linked: false,
            membership_required: true,
            // El motivo del corte, que el backend manda aquí: puede ser
            // "plan_ajeno" (hay otra suscripción cobrando) y entonces la
            // pantalla NO puede decir "paga".
            estado_suscripcion: data.estado_suscripcion ?? null,
          };
        }
      }
      return { courses: [], moodle_linked: false };
    }
    return await res.json();
  } catch {
    return { courses: [], moodle_linked: false };
  }
}

/**
 * Añade `wantsurl` a un loginurl SSO de Moodle (auth_userkey). Su login.php
 * redirige a esa URL tras iniciar sesión, así el usuario cae ya logueado en un
 * curso concreto (mismo Moodle → URL local permitida). Sin destino, devuelve el
 * loginurl tal cual (aterriza en el dashboard de Moodle).
 * @param {string} loginurl
 * @param {string} [targetUrl]
 * @returns {string}
 */
export function appendWantsurl(loginurl, targetUrl) {
  if (!loginurl || !targetUrl) return loginurl;
  const sep = loginurl.includes("?") ? "&" : "?";
  return `${loginurl}${sep}wantsurl=${encodeURIComponent(targetUrl)}`;
}

/**
 * GET /api/dashboard/training/ — devuelve la loginurl SSO de Moodle.
 * @param {string} [targetUrl] si se pasa, el SSO redirige a esa URL tras loguear
 *   (p.ej. un curso). Si no, aterriza en el dashboard de Moodle (botón Entrenar).
 */
export async function startTraining(targetUrl) {
  const token = getAccessToken();
  if (!token) throw new Error("You must be signed in.");
  const res = await fetch(`${API_URL}/api/dashboard/training/`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.detail || "Training is unavailable right now.");
    err.status = res.status;
    // La SEGUNDA puerta del 402 por membresía (la primera es la lista de
    // cursos). Sin esto, a quien le falta la membresía se le culpaba a Moodle
    // con "no pudimos iniciar tu sesión", que ni explica ni deja hacer nada. Se
    // reconoce por el BOOLEANO del cuerpo, nunca por el texto del mensaje.
    if (res.status === 402 && data.membership_required === true) {
      err.membershipRequired = true;
      err.estadoSuscripcion = data.estado_suscripcion ?? null;
    }
    throw err;
  }
  return appendWantsurl(data.loginurl, targetUrl);
}

// ── Evaluaciones (autenticado) ──────────────────────────────────────────────

/**
 * Fetch autenticado con el mismo patrón usado por `exportMyDataApi` /
 * `deleteAccountApi` / `startTraining`: bearer token de session.js, JSON body,
 * sin caché, y error con el `detail` del backend si la respuesta no es ok.
 * Se extrae aquí porque el módulo de evaluaciones tiene 7 endpoints que
 * comparten exactamente ese comportamiento.
 */
async function authFetch(path, { method = "GET", body } = {}) {
  const token = getAccessToken();
  if (!token) throw new Error("You must be signed in.");
  const res = await fetch(`${API_URL}/api${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      data.detail ||
        (Array.isArray(data.errors) && data.errors[0]) ||
        "Something went wrong. Please try again."
    );
    // Sin el estado, errorMessageFor no puede distinguir 403/404/409 y todo
    // acaba en "algo salió mal" (mismo patrón que startTraining y _errorDe).
    err.status = res.status;
    throw err;
  }
  return data;
}

/** GET /api/eval/categories/ — categorías de evaluación disponibles. */
export async function getEvalCategories() {
  return authFetch("/eval/categories/");
}

/** GET /api/eval/courses/?category_id=<id> — cursos evaluables de una categoría. */
export async function getEvalCourses(categoryId) {
  return authFetch(`/eval/courses/?category_id=${categoryId}`);
}

/** GET /api/eval/status/?course_id=<id> — estado de la evaluación del usuario para el curso. */
export async function getEvalStatus(courseId) {
  return authFetch(`/eval/status/?course_id=${courseId}`);
}

/** POST /api/eval/begin/ — inicia (o retoma) un intento de evaluación. */
export async function beginEval(courseId) {
  return authFetch("/eval/begin/", {
    method: "POST",
    body: { course_id: courseId },
  });
}

/**
 * POST /api/eval/grade/ — envía respuestas para calificar.
 * @param {number|string} courseId
 * @param {Object} answers — { questionId: [answerId, ...] }
 */
export async function gradeEval(courseId, answers) {
  return authFetch("/eval/grade/", {
    method: "POST",
    body: { course_id: courseId, answers },
  });
}

/**
 * POST /api/eval/save/ — persiste/confirma el intento de evaluación ya
 * calificado (llamado desde el botón "Guardar" del wizard, después de
 * `gradeEval`). El backend vuelve a calificar las respuestas server-side
 * antes de guardarlas — no es un guardado de progreso parcial sin calificar.
 * @param {number|string} courseId
 * @param {Object} answers — { questionId: [answerId, ...] }
 */
export async function saveEval(courseId, answers) {
  return authFetch("/eval/save/", {
    method: "POST",
    body: { course_id: courseId, answers },
  });
}

/** GET /api/eval/history/ — historial de evaluaciones del usuario. */
export async function getEvalHistory() {
  return authFetch("/eval/history/");
}

// ── Analytics: propiedades + carga de ventas (autenticado) ──────────────────

/** POST multipart autenticado. No fija Content-Type: el navegador pone el
 *  boundary de multipart/form-data automáticamente. */
export async function authUpload(path, formData) {
  const token = getAccessToken();
  if (!token) throw new Error("You must be signed in.");
  const res = await fetch(`${API_URL}/api${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      data.detail ||
        (Array.isArray(data.errors) && data.errors[0]) ||
        "Upload failed. Please try again."
    );
  }
  return data;
}

/** GET /api/analytics/properties/ — propiedades del alcance. [] si falla suave. */
export async function getProperties() {
  const data = await authFetch("/analytics/properties/");
  return data?.properties ?? [];
}

/** POST /api/analytics/properties/ — crea una propiedad. */
export async function createProperty({ name, currency, comp_id }) {
  return authFetch("/analytics/properties/", {
    method: "POST",
    body: { name, currency, ...(comp_id != null ? { comp_id } : {}) },
  });
}

/** PATCH /api/analytics/properties/<id>/ — renombra / cambia moneda / activa. */
export async function updateProperty(id, changes) {
  return authFetch(`/analytics/properties/${id}/`, { method: "PATCH", body: changes });
}

/** GET /api/analytics/groups/ — grupos con sus compañías y las compañías sin grupo. Solo el dueño. */
export async function getGroups() {
  const data = await authFetch("/analytics/groups/");
  return { groups: data?.groups ?? [], unassigned: data?.unassigned ?? [] };
}

/** POST /api/analytics/groups/ — crea un grupo. */
export async function createGroup({ name }) {
  return authFetch("/analytics/groups/", { method: "POST", body: { name } });
}

/** PATCH /api/analytics/groups/<id>/ — renombra un grupo. */
export async function renameGroup(id, name) {
  return authFetch(`/analytics/groups/${id}/`, { method: "PATCH", body: { name } });
}

/** DELETE /api/analytics/groups/<id>/ — borra un grupo sin compañías. */
export async function deleteGroup(id) {
  return authFetch(`/analytics/groups/${id}/`, { method: "DELETE" });
}

/** POST /api/analytics/groups/<id>/companies/ — mete una compañía al grupo. */
export async function assignCompany(groupId, compId) {
  return authFetch(`/analytics/groups/${groupId}/companies/`, {
    method: "POST",
    body: { comp_id: compId },
  });
}

/** DELETE /api/analytics/groups/<id>/companies/<comp_id>/ — saca una compañía del grupo. */
export async function unassignCompany(groupId, compId) {
  return authFetch(`/analytics/groups/${groupId}/companies/${compId}/`, { method: "DELETE" });
}

/** POST /api/analytics/uploads/preview/ — dry-run (no escribe). */
export async function previewUpload(propertyId, file) {
  const fd = new FormData();
  fd.append("property_id", propertyId);
  fd.append("file", file);
  return authUpload("/analytics/uploads/preview/", fd);
}

/** POST /api/analytics/uploads/ — confirma y guarda. */
export async function commitUpload(propertyId, file) {
  const fd = new FormData();
  fd.append("property_id", propertyId);
  fd.append("file", file);
  return authUpload("/analytics/uploads/", fd);
}

/** GET /api/analytics/reports/sales/ — reporte agregado del panel. */
export async function getSalesReport({ start, end, propertyId } = {}) {
  const qs = new URLSearchParams();
  if (start) qs.set("start", start);
  if (end) qs.set("end", end);
  if (propertyId && propertyId !== "all") qs.set("property_id", propertyId);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return authFetch(`/analytics/reports/sales/${suffix}`);
}

// ── Panel de administración de compañía e invitaciones ──────────────────────
//
// Dos grupos: los endpoints PÚBLICOS de la invitación (sin sesión, porque la
// persona todavía no tiene cuenta usable) y los del panel (con Bearer).
//
// Todos adjuntan al Error el `status` y, cuando el backend la usa, la forma
// `errors`. El patrón heredado del repo lanzaba `new Error(detail)` y perdía el
// estado, así que `companyAdmin.errorMessageFor` solo podía traducir por texto;
// con el estado traduce también los 401/403/404/422/5xx, y con `errors` puede
// mostrar el motivo real de un archivo rechazado en vez del genérico.

/** Lee el cuerpo como JSON, o devuelve {} si no es JSON. */
async function _cuerpo(res) {
  try {
    return (await res.json()) ?? {};
  } catch {
    return {};
  }
}

/** Convierte una respuesta no-ok en un Error con todo lo que el backend dio.
 *
 * El mensaje NO lleva prosa inventada en inglés. `companyAdmin.errorMessageFor`
 * usa el texto crudo del error como penúltimo recurso, así que una frase en
 * inglés puesta aquí se pintaba LITERALMENTE en una interfaz en español cada
 * vez que el backend no mandaba `detail` (un 500 de Django, por ejemplo). El
 * texto que lee la persona lo decide esa función, con sus claves i18n; aquí
 * solo viaja lo que el backend dijo, más el estado para que pueda traducirlo.
 *
 * `respaldo` queda como mensaje de diagnóstico para la consola cuando no hay
 * nada del backend, nunca como texto de pantalla: va a `devMessage`.
 */
function _errorDe(res, data, respaldo) {
  const err = new Error(data.detail || "");
  err.status = res.status;
  err.devMessage = respaldo || `HTTP ${res.status}`;

  // QUINTA forma: el `motivo` con el que el backend separa dos respuestas del
  // MISMO código. Viaja aparte y en claro porque la pantalla tiene que poder
  // decir cosas distintas sin mirar el texto: los dos 409 del checkout de la
  // membresía ("ya la tienes" / "tienes otra suscripción cobrándose") son el
  // caso que lo motivó, y ese texto ya cambió una vez. Comparar la prosa del
  // backend es exactamente lo que no puede hacer el cliente.
  if (typeof data.motivo === "string") err.motivo = data.motivo;
  // Y las listas de cursos culpables del catálogo de la membresía, para que el
  // mensaje pueda NOMBRAR el curso en vez de pedir que lo busquen.
  if (Array.isArray(data.cursos_ocultos)) err.cursosOcultos = data.cursos_ocultos;
  if (Array.isArray(data.cursos_desconocidos)) err.cursosDesconocidos = data.cursos_desconocidos;

  if (data.errors !== undefined) {
    err.errors = data.errors;
    return err;
  }
  // CUARTA forma de error del backend: los errores de campo de DRF al TOPE del
  // cuerpo, sin envolver. Es lo que devuelve `invitation_accept_view` en su 400
  // (`Response(ser.errors, 400)`), por ejemplo cuando la contraseña no llega a
  // los 8 caracteres que exige el serializador. Sin leerla, la persona invitada
  // veía un mensaje que no decía nada en la única pantalla que debe pasar para
  // existir en el sistema.
  const campos = Object.entries(data).filter(
    ([, v]) => typeof v === "string"
      || (Array.isArray(v) && v.some((x) => typeof x === "string")),
  );
  if (campos.length) err.errors = Object.fromEntries(campos);
  return err;
}

function _bearer() {
  const token = getAccessToken();
  if (!token) throw new Error("You must be signed in.");
  return token;
}

/** Petición autenticada con cuerpo JSON (o sin cuerpo). */
async function _apiAuth(path, { method = "GET", body, respaldo } = {}) {
  const token = _bearer();
  const headers = { Authorization: `Bearer ${token}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${API_URL}/api${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
  });
  const data = await _cuerpo(res);
  if (!res.ok) throw _errorDe(res, data, respaldo);
  return data;
}

/** Petición autenticada que sube un archivo.
 *  NO fija Content-Type: el navegador tiene que poner el boundary del
 *  multipart, y fijarlo a mano produce una petición que el backend no parsea. */
async function _apiUpload(path, file, respaldo) {
  const token = _bearer();
  const body = new FormData();
  body.append("file", file);
  const res = await fetch(`${API_URL}/api${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body,
    cache: "no-store",
  });
  const data = await _cuerpo(res);
  if (!res.ok) throw _errorDe(res, data, respaldo);
  return data;
}

// ── Invitación: público, sin sesión ────────────────────────────────────────

/**
 * GET /api/invitations/<token>/
 * De qué empresa es la invitación y de qué tipo. NO devuelve el correo: el
 * backend lo omite a propósito para no confirmar que una dirección fue invitada.
 */
export async function getInvitationInfo(token) {
  // fetchResilient, no `fetch` pelado: esta es la PRIMERA peticion que hace una
  // persona nueva, y en Render free el servicio tarda ~30-60 s en despertar. El
  // login ya usa este helper por el mismo motivo; aqui hacia mas falta todavia,
  // porque un fallo se le presentaba como "tu enlace esta muerto".
  const res = await fetchResilient(`${API_URL}/api/invitations/${encodeURIComponent(token)}/`, {
    cache: "no-store",
  });
  const data = await _cuerpo(res);
  if (!res.ok) throw _errorDe(res, data, "This invitation link is not valid.");
  return data;
}

/**
 * POST /api/invitations/<token>/accept/
 * Activa la cuenta y devuelve la sesión (igual que el login).
 * Para una cuenta nueva el backend EXIGE `accept_policy`; para una cuenta que ya
 * existe ignora el cuerpo, así que se manda vacío.
 */
export async function acceptInvitation(token, { password, confirmPassword, acceptPolicy } = {}) {
  const body = {};
  if (password !== undefined) {
    body.password = password;
    body.confirm_password = confirmPassword;
    body.accept_policy = Boolean(acceptPolicy);
  }
  const res = await fetch(`${API_URL}/api/invitations/${encodeURIComponent(token)}/accept/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const data = await _cuerpo(res);
  if (!res.ok) throw _errorDe(res, data, "Could not activate your account.");
  return data;
}

// ── Panel: requiere sesión ─────────────────────────────────────────────────

/** GET /api/company-admin/members/ → {members, invitations, total} */
export async function getCompanyMembers({ q, limit, offset } = {}) {
  const qs = new URLSearchParams();
  if (q) qs.set("q", q);
  if (limit !== undefined && limit !== null) qs.set("limit", String(limit));
  if (offset !== undefined && offset !== null) qs.set("offset", String(offset));
  const cola = qs.toString();
  return _apiAuth(`/company-admin/members/${cola ? `?${cola}` : ""}`, {
    respaldo: "Could not load your staff.",
  });
}

/** POST /api/company-admin/members/ → {invitation, email_sent} */
export async function addCompanyMember(email) {
  return _apiAuth("/company-admin/members/", {
    method: "POST", body: { email }, respaldo: "Could not send the invitation.",
  });
}

/**
 * PATCH /api/company-admin/members/<id>/
 *
 * OJO con los nombres: el backend **lee** con `firstname`/`lastname`/`phone` y
 * **escribe** con `usr_firstname`/`usr_lastname`/`usr_phone`/`lang_code` (su
 * lista blanca `EDITABLE_FIELDS`). O sea que los nombres NO coinciden en tres
 * de los cuatro campos. Pasar los de lectura hace que el backend no encuentre
 * ningun campo editable y responda un 400 con texto interno
 * ("no hay campos editables en la solicitud"), que acabaria en pantalla.
 *
 * @param {Object} fields - solo `usr_firstname`, `usr_lastname`, `usr_phone`,
 *   `lang_code`.
 */
export async function updateCompanyMember(id, fields) {
  return _apiAuth(`/company-admin/members/${id}/`, {
    method: "PATCH", body: fields, respaldo: "Could not save the changes.",
  });
}

/** POST /api/company-admin/members/<id>/deactivate/ */
export async function deactivateCompanyMember(id) {
  return _apiAuth(`/company-admin/members/${id}/deactivate/`, {
    method: "POST", respaldo: "Could not deactivate this person.",
  });
}

/**
 * POST /api/company-admin/members/<id>/activate/
 *
 * El reverso de `deactivateCompanyMember`: devuelve el acceso a quien el propio
 * administrador se lo quitó. OJO con la ruta: `deactivate/` CONTIENE
 * `activate/`, así que una verificación por subcadena no distingue las dos.
 */
export async function activateCompanyMember(id) {
  return _apiAuth(`/company-admin/members/${id}/activate/`, {
    method: "POST", respaldo: "Could not turn this person's access back on.",
  });
}

/** POST /api/company-admin/members/<id>/unlink/ */
export async function unlinkCompanyMember(id) {
  return _apiAuth(`/company-admin/members/${id}/unlink/`, {
    method: "POST", respaldo: "Could not remove this person from your team.",
  });
}

/** POST /api/company-admin/invitations/<id>/resend/ → {invitation, email_sent} */
export async function resendInvitation(id) {
  return _apiAuth(`/company-admin/invitations/${id}/resend/`, {
    method: "POST", respaldo: "Could not resend the invitation.",
  });
}

/** DELETE /api/company-admin/invitations/<id>/ */
export async function cancelInvitation(id) {
  return _apiAuth(`/company-admin/invitations/${id}/`, {
    method: "DELETE", respaldo: "Could not cancel the invitation.",
  });
}

// ── Carga por archivo ──────────────────────────────────────────────────────

/** GET /api/company-admin/import/template/ → el CSV como TEXTO, no JSON. */
export async function getImportTemplate() {
  const token = _bearer();
  const res = await fetch(`${API_URL}/api/company-admin/import/template/`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok) throw _errorDe(res, await _cuerpo(res), "Could not download the template.");
  return res.text();
}

/** POST /api/company-admin/import/preview/ → qué pasaría, sin escribir nada. */
export async function previewMembersImport(file) {
  return _apiUpload("/company-admin/import/preview/", file, "Could not read the file.");
}

/** POST /api/company-admin/import/ → emite las invitaciones. */
export async function commitMembersImport(file) {
  return _apiUpload("/company-admin/import/", file, "Could not import the file.");
}

// ── Formación: cubrir cursos a varias personas ─────────────────────────────
//
// Los fallos se distinguen por ESTADO HTTP y por la FORMA del cuerpo, nunca por
// el texto. Y el texto del servidor NO viaja en el Error: el 503 lo dice con el
// nombre del proveedor de cursos y el jefe no sabe qué es. Lo que se pinta lo
// decide la pantalla con su propia copia, a partir de `error.kind`.

/** Estado HTTP → `kind`. */
function _kindFormacion(status) {
  if (status === 503) return "sin_lectura"; // no se pudo hablar con el proveedor de cursos
  if (status === 400) return "pedido";
  if (status === 401) return "sesion";
  if (status === 403) return "permiso";
  return "generico";
}

async function _apiFormacion(path, opciones, formaValida) {
  // Sin sesión no hay petición que valga: el error lo dice por su `kind`.
  if (!getAccessToken()) {
    const sinSesion = new Error("");
    sinSesion.kind = "sesion";
    throw sinSesion;
  }
  let datos;
  try {
    datos = await _apiAuth(path, opciones);
  } catch (err) {
    const e = new Error("");
    e.devMessage = err && err.devMessage;
    if (err && typeof err.status === "number") {
      e.status = err.status;
      e.kind = _kindFormacion(err.status);
    } else {
      e.kind = "red"; // fetch rechazó: no llegó respuesta
    }
    throw e;
  }
  // `_cuerpo` devuelve `{}` ante un cuerpo que no es JSON (un 200 del proxy de
  // Render dormido). Un `{}` no es "cero filas": es que no se entendió.
  if (!formaValida(datos)) {
    const e = new Error("");
    e.kind = "ilegible";
    throw e;
  }
  return datos;
}

const _tieneFilas = (d) => Boolean(d) && Array.isArray(d.filas);

/** GET /api/company-admin/training/catalog/ → {secciones: [...], avisos: int}.
 *  `avisos` es solo un número: el backend no detalla los desajustes. */
export async function getCatalogoDeFormacion() {
  return _apiFormacion("/company-admin/training/catalog/", {},
    (d) => Boolean(d) && Array.isArray(d.secciones)
      && typeof d.avisos === "number" && Number.isFinite(d.avisos));
}

/** POST /api/company-admin/training/cover/ → {filas: [{usr_id, email, resultado, detalle}]}.
 *  Un lote parcial responde 200: las que entraron, entraron. */
export async function cubrirCurso(courseId, usrIds) {
  return _apiFormacion("/company-admin/training/cover/", {
    method: "POST", body: { course_id: courseId, usr_ids: usrIds },
  }, _tieneFilas);
}

/** POST /api/company-admin/training/uncover/ — SUSPENDE la matrícula; su
 *  vocabulario de resultados es otro: uncovered / not_covered / enrol_failed. */
export async function dejarDeCubrirCurso(courseId, usrIds) {
  return _apiFormacion("/company-admin/training/uncover/", {
    method: "POST", body: { course_id: courseId, usr_ids: usrIds },
  }, _tieneFilas);
}

/**
 * GET /api/company-admin/training/covered/?course_id=&usr_ids=1,2,3
 * → {filas: [{usr_id, email, resultado, detalle}]}
 *
 * `resultado` es `covered`, `not_covered` o `unknown`. `unknown` significa
 * "NO SE PUDO PREGUNTAR" y NUNCA se lee como `not_covered`: esta función
 * devuelve las filas tal cual y deja esa distinción a quien las consume. El
 * tope es 10 personas por petición (con 11 el servidor responde 400 sin
 * preguntar a nadie), que es lo que pagina la pantalla. Quien no es de la
 * empresa o no es de rol 3 o 4 no recibe fila.
 */
export async function getCoberturaDeCurso(courseId, usrIds) {
  const q = `course_id=${encodeURIComponent(courseId)}&usr_ids=${usrIds.map(encodeURIComponent).join(",")}`;
  return _apiFormacion(`/company-admin/training/covered/?${q}`, {}, _tieneFilas);
}

/**
 * GET /api/company-admin/members/<id>/covered-courses/ → {cursos_cubiertos: n}
 *
 * Aparte del botón de desactivar (cuesta 4 llamadas secuenciales, hasta ~45 s).
 * Un 503 significa "no se pudo contar" y NUNCA es un 0: un 0 es "se preguntó y
 * no tiene ninguno", y esta función conserva esa diferencia.
 */
export async function getCursosCubiertos(usrId) {
  return _apiFormacion(`/company-admin/members/${encodeURIComponent(usrId)}/covered-courses/`, {},
    (d) => Boolean(d) && typeof d.cursos_cubiertos === "number" && Number.isFinite(d.cursos_cubiertos));
}

/**
 * POST /api/contact/ — el formulario de contacto del sitio público.
 *
 * Vive en el backend y no en una ruta de Vercel a propósito: ahí está el envío
 * de correo verificado, el límite por IP y la auditoría, y no hay que copiar la
 * llave de Resend a un segundo sitio. Usa `fetchResilient` porque Render free
 * duerme y el primer envío puede tocar un arranque en frío.
 */
export async function sendContactApi(payload) {
  let res;
  try {
    res = await fetchResilient(`${API_URL}/api/contact/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
    });
  } catch {
    throw conEstado("No pudimos contactar el servidor.", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw conEstado(data.detail || "Contact failed.", res.status);
  }
  return data;
}
