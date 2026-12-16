/**
 * El enlace al registro arrastra el `next` del login.
 *
 * Sin esto, el destino se pierde en el salto login -> registro: quien llega
 * desde "Enroll & Pay" sin cuenta se registra y aterriza en la portada en vez
 * de en la tienda de paquetes. El enlace a recuperar contrasena ya hace lo
 * mismo con el correo escrito; este es el mismo patron.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams("next=/dashboard/pay"),
}));

vi.mock("../../../lib/api", () => ({
  loginApi: vi.fn(),
  verifyLoginOtpApi: vi.fn(),
  warmBackend: () => {},
}));
vi.mock("../../../lib/session", () => ({ saveSession: vi.fn() }));
vi.mock("../../../lib/preferences", () => ({
  loadServerPreferences: () => Promise.resolve(null),
}));

import LoginForm from "../LoginForm";
import en from "../../../i18n/messages/en.json";

afterEach(cleanup);

describe("login con un destino pendiente", () => {
  it("el enlace de registrarse lleva el mismo destino", () => {
    render(<LoginForm />);

    expect(screen.getByRole("link", { name: en.login.signUp })).toHaveAttribute(
      "href", "/register?next=%2Fdashboard%2Fpay"
    );
  });
});
