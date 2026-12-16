/**
 * safeNextPath — de donde se saca el destino al que se vuelve tras el login.
 *
 * El parametro `next` lo escribe quien arma el enlace, y en las pantallas
 * publicas de login y registro eso es cualquiera. Pasarlo tal cual a
 * `router.push` deja un redirector abierto: la persona ve nuestro dominio en
 * la barra, escribe su contrasena y termina en una copia del sitio. Es
 * justamente la pieza que le falta a una suplantacion para ser creible.
 *
 * Asi que solo se acepta una ruta de esta misma aplicacion: empieza por una
 * barra y no por dos. `//host` y `/\host` empiezan por barra pero el
 * navegador los resuelve como OTRO sitio, y son la forma en que este filtro
 * se burla cuando solo se comprueba la primera letra.
 *
 * Cualquier otra cosa vale la portada. No se avisa de nada: quien llega con un
 * `next` manipulado no es a quien hay que explicarle esto.
 */
export function safeNextPath(valor) {
  if (typeof valor !== "string" || valor === "") return "/";
  if (valor[0] !== "/") return "/";
  if (valor[1] === "/" || valor[1] === "\\") return "/";
  return valor;
}
