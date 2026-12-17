import { describe, it, expect, vi, beforeEach } from "vitest";

// Fija el contrato que los tests de pantalla DAN POR HECHO: el authFetch real
// (no un mock de api.js) adjunta `status` al error. Sin esto, errorMessageFor y
// los 409/403 de grupos caen siempre en "algo salió mal".
const getAccessToken = vi.fn();
vi.mock("../session", () => ({
  getAccessToken: (...a) => getAccessToken(...a),
}));

import { getGroups, createGroup } from "../api";

function respuesta(status, data) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(data) });
}

beforeEach(() => {
  getAccessToken.mockReset();
  getAccessToken.mockReturnValue("test-token");
  global.fetch = vi.fn();
});

describe("authFetch real: el error lleva el estado HTTP", () => {
  it("un 409 con JSON lanza un Error con status 409 y el mensaje del backend", async () => {
    global.fetch.mockReturnValue(respuesta(409, { errors: ["Ya existe un grupo con ese nombre."] }));
    const err = await createGroup({ name: "X" }).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err.status).toBe(409);
    expect(err.message).toBe("Ya existe un grupo con ese nombre.");
  });

  it("un 403 sin cuerpo JSON también lleva status", async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      status: 403,
      json: () => Promise.reject(new Error("no json")),
    });
    const err = await getGroups().catch((e) => e);
    expect(err.status).toBe(403);
  });
});
