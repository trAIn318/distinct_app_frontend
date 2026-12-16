# Enroll & Pay lleva a la tienda de paquetes — diseno corto

**Fecha:** 2026-12-16
**Repo:** distinct_app_frontend
**Tamano:** cambio pequeno

## Intencion y por que

Hoy el boton "Enroll & Pay" de la ficha de curso no cobra: abre un menu para
mandarle un correo a los tres owners. El pago por paquetes de cursos ya existe,
esta mergeado (PR #12 en los dos repos) y los siete precios estan creados en
Stripe. El boton tiene que llevar a ese cobro, no a pedir informacion.

La ficha de curso sirve a dos personas y las dos siguen atendidas: la que se
paga su propio curso (boton de pago) y el hotel que forma a su equipo (boton
"I'm Interested", que se queda como esta — una cuenta con compania recibe 403 de
la tienda de paquetes y no puede comprar).

## Objetivos

- Los dos botones "Enroll & Pay" de `/courses/[id]` llevan a `/dashboard/pay`,
  que es donde esta la tienda de paquetes.
- Quien no tiene sesion termina en la tienda despues de iniciar sesion o de
  registrarse, sin perder el destino por el camino.

## No objetivos

- Pagina publica de precios. No entra aqui.
- Checkout de invitado (pagar sin cuenta). La sesion de Stripe lleva el `usr_id`
  en los metadatos: no hay pago anonimo, y crear la cuenta desde el webhook es
  otro proyecto.
- Preseleccionar el curso que la persona estaba leyendo. No se puede: la web usa
  `moodle_course.mcourse_id` (nuestro espejo) y la entrega usa el id real de
  Moodle, y esta medido que no coinciden y que `idnumber` esta vacio. Quien
  compra elige su curso en la tienda, por nombre.
- Tocar el camino de la empresa ni el boton "I'm Interested".
- Escribir copy nuevo. Las etiquetas existentes no cambian.

## Restricciones

- La tienda exige sesion iniciada y cuenta SIN compania (`pay.manage` en alcance
  `self`). Un empleado de una compania recibe 403.
- La tienda responde 404 ("Todavia no hay cursos para elegir") mientras falten
  los pasos de despliegue: correr `paquetes_individuales.sql` (las tablas
  `user_purchase` y `user_purchase_course` NO existen hoy en la base),
  `PACKAGES_ENABLED=true`, y sembrar el catalogo con `MEMBERSHIP_CUTOFF_ENABLED
  =false` puesto antes. Con la tienda cerrada, `PackagesCard` no se pinta: la
  persona llega a `/dashboard/pay` y ve su panel sin tienda. Es un estado
  correcto y ya esta construido; no se agrega ningun aviso nuevo.
- Moodle sigue sin `enrol_manual_enrol_users` y sin `MOODLE_STUDENT_ROLEID`: se
  puede cobrar y todavia no entregar.

## Enfoques considerados

1. **Enlace a `/dashboard/pay`** (el elegido). `PayClient` ya manda a
   `/login?next=/dashboard/pay` cuando no hay sesion, asi que el boton no
   necesita saber nada de la sesion y no hay logica nueva que mantener.
2. **Disparar el checkout desde la ficha** (POST a comprar y redirigir a
   Stripe). Un clic menos, pero le quita a la persona elegir entre 3, 6 y 12
   meses, y revienta con 403 si la cuenta tiene compania. Descartado.
3. **Pagina publica de precios.** Es la unica que ensena precios sin iniciar
   sesion, pero hoy el catalogo tiene 0 filas: seria una pagina de precios
   vacia. Queda para cuando haya que vender de verdad.

## Lo decidido

- En `src/app/courses/[id]/page.js`, los dos `ContactOwnersButton` con la
  etiqueta `enrollPay` (hero y CTA del pie) pasan a ser un `Link` a
  `/dashboard/pay` con la misma etiqueta y la misma clase `btn-primary`. Los dos
  cambian: la misma etiqueta no puede hacer dos cosas distintas en una pagina.
- `src/app/register/RegisterForm.js` respeta `?next=` igual que
  `LoginForm.js:27` (hoy siempre vuelve a `/`), y el enlace "registrate" del
  login arrastra su `next`. Sin esto, quien no tiene cuenta se pierde en la home
  justo despues de registrarse.
- El objeto `pago` (asunto y cuerpo del correo "Enrollment & Payment") se borra:
  deja de usarse.
- `ContactOwnersButton` no se toca; lo sigue usando "I'm Interested" aqui y en
  la tarjeta del listado.

## Lo que queda al constructor

- La prueba de `courses/[id]` que hoy espera dos veces el texto "Enroll & Pay"
  pasa a comprobar que son enlaces a `/dashboard/pay`.
- Prueba nueva de que el registro con `?next=` aterriza en ese destino.
- Copy del CTA del pie ("Ready to bring this training to your team?"): queda
  sirviendo al boton de contacto. Si hay que reescribirlo, lo firma Veronica.

## Agregado durante la construccion

- **`next` se filtra, no se usa crudo** (`src/lib/nextPath.js`). El valor lo
  escribe quien arma el enlace y el login es publico: un
  `/login?next=https://sitio-falso.com` convertia nuestra pantalla de inicio de
  sesion en un redirector, que es la pieza que le falta a una suplantacion para
  ser creible. Solo se acepta una ruta interna (una barra, no dos); el resto
  vale la portada. El agujero ya existia en el login y este cambio lo habria
  copiado al registro.
- **El destino viaja en los dos sentidos**: el enlace "Sign in" del registro
  tambien arrastra su `next`.
- **`/register` se envuelve en `Suspense`**, igual que `/login`. `next build`
  falla si no: `useSearchParams()` impide prerenderizar la pagina. Lo cazo el
  build, no una prueba.
