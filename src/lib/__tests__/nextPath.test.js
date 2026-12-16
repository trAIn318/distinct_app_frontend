/**
 * `next` viene de la URL, o sea de cualquiera que sepa escribir un enlace.
 *
 * Un `/login?next=https://sitio-falso.com` convierte nuestra pantalla de
 * inicio de sesion en un redirector: la persona ve nuestro dominio, escribe
 * su contrasena y acaba en una copia del sitio. Es la pieza que falta en una
 * suplantacion creible, y la aporta el enlace, no nosotros.
 *
 * Por eso solo se acepta una ruta de esta misma aplicacion.
 */
import { describe, it, expect } from "vitest";
import { safeNextPath } from "../nextPath";

describe("safeNextPath", () => {
  it("deja pasar una ruta interna", () => {
    expect(safeNextPath("/dashboard/pay")).toBe("/dashboard/pay");
    expect(safeNextPath("/courses/2?x=1")).toBe("/courses/2?x=1");
  });

  it("rechaza otro sitio y devuelve la portada", () => {
    expect(safeNextPath("https://sitio-falso.com")).toBe("/");
    expect(safeNextPath("http://sitio-falso.com/login")).toBe("/");
    // `//host` es una URL sin protocolo: el navegador la resuelve como OTRO
    // sitio, aunque empiece por barra.
    expect(safeNextPath("//sitio-falso.com")).toBe("/");
    expect(safeNextPath("/\\sitio-falso.com")).toBe("/");
  });

  it("rechaza lo que no es una ruta", () => {
    expect(safeNextPath(null)).toBe("/");
    expect(safeNextPath("")).toBe("/");
    expect(safeNextPath("dashboard/pay")).toBe("/");
    expect(safeNextPath("javascript:alert(1)")).toBe("/");
  });
});
