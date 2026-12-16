/**
 * Quien se registra desde el login NO puede perder su destino.
 *
 * El camino que esto protege es el del boton "Enroll & Pay" de una ficha de
 * curso: sin sesion, PayClient manda a `/login?next=/dashboard/pay`, y quien
 * todavia no tiene cuenta sigue al registro desde ahi. Si el registro ignora
 * el `next`, la persona termina en la portada justo despues de crear su
 * cuenta, sin haber visto nunca la tienda, y lo mas probable es que no vuelva.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams("next=/dashboard/pay"),
}));

const registerApi = vi.fn();
const verifyRegisterOtpApi = vi.fn();
vi.mock("../../../lib/api", () => ({
  registerApi: (...a) => registerApi(...a),
  verifyRegisterOtpApi: (...a) => verifyRegisterOtpApi(...a),
}));

vi.mock("../../../lib/session", () => ({ saveSession: vi.fn() }));

import RegisterForm from "../RegisterForm";
import en from "../../../i18n/messages/en.json";

afterEach(cleanup);
beforeEach(() => {
  push.mockClear();
  registerApi.mockReset();
  verifyRegisterOtpApi.mockReset();
});

function llenarYEnviar() {
  const campos = {
    "First name": "New",
    "Last name": "Bie",
    Username: "newbie",
    Email: "newbie@example.com",
    Password: "Correct123!",
    "Confirm password": "Correct123!",
  };
  for (const [etiqueta, valor] of Object.entries(campos)) {
    fireEvent.change(screen.getByLabelText(etiqueta), {
      target: { value: valor },
    });
  }
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: en.register.submit }));
}

describe("registro con un destino pendiente", () => {
  it("al confirmar el codigo aterriza en el destino y no en la portada", async () => {
    registerApi.mockResolvedValue({ detail: "ok" });
    verifyRegisterOtpApi.mockResolvedValue({
      access: "a", refresh: "r", user: { usr_id: 1 },
    });

    render(<RegisterForm policy={null} />);
    llenarYEnviar();

    const casilla = await screen.findByLabelText(en.register.code);
    fireEvent.change(casilla, { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: en.register.verify }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard/pay"));
  });
});
