/**
 * Un `next` que apunta a otro sitio NO se obedece.
 *
 * Prueba de que la pantalla usa el filtro y no el valor crudo de la URL: con
 * `?next=https://sitio-falso.com`, quien inicia sesion tiene que acabar en la
 * portada, y el enlace al registro no puede arrastrar ese destino.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams("next=https://sitio-falso.com"),
}));

const loginApi = vi.fn();
vi.mock("../../../lib/api", () => ({
  loginApi: (...a) => loginApi(...a),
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
beforeEach(() => {
  push.mockClear();
  loginApi.mockReset();
});

describe("login con un next que apunta afuera", () => {
  it("aterriza en la portada y el enlace al registro no lo arrastra", async () => {
    loginApi.mockResolvedValue({ access: "a", refresh: "r", user: { usr_id: 1 } });

    render(<LoginForm />);

    expect(screen.getByRole("link", { name: en.login.signUp }))
      .toHaveAttribute("href", "/register");

    fireEvent.change(screen.getByLabelText(en.login.identifier), {
      target: { value: "user" },
    });
    fireEvent.change(screen.getByLabelText(en.login.password), {
      target: { value: "secret123" },
    });
    fireEvent.click(screen.getByRole("button", { name: en.login.submit }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
  });
});
