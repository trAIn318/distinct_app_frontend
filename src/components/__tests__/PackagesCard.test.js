/**
 * PackagesCard: la tienda de paquetes y lo que ya se compro.
 *
 * LAS DOS PETICIONES SON INDEPENDIENTES Y ESTE ARCHIVO LO PRUEBA EN LOS DOS
 * SENTIDOS: que la tienda este cerrada (404, que es el estado de HOY porque el
 * catalogo esta vacio) no puede esconder una compra ya pagada, y un fallo de lo
 * comprado no puede quedarse callado. Es el unico motivo por el que la tarjeta
 * tiene dos estados y no uno.
 *
 * Y LA OTRA COSA QUE SE PRUEBA AQUI ES QUE NO SE AFIRME LA ENTREGA. La
 * respuesta de elegir trae `entrega`, que es lo que Moodle CONFIRMO y no lo que
 * se le pidio: con faltantes, la pantalla NO puede decir que ya tiene sus
 * cursos. Es el fallo silencioso que todo el camino de entrega existe para
 * evitar, y en pantalla se comete con una sola frase optimista.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent } from "@testing-library/react";

import en from "../../i18n/messages/en.json";
import es from "../../i18n/messages/es.json";

const getPaquetes = vi.fn();
const getMisPaquetes = vi.fn();
const comprarPaquete = vi.fn();
const elegirCursosDePaquete = vi.fn();
vi.mock("../../lib/api", () => ({
  getPaquetes: (...a) => getPaquetes(...a),
  getMisPaquetes: (...a) => getMisPaquetes(...a),
  comprarPaquete: (...a) => comprarPaquete(...a),
  elegirCursosDePaquete: (...a) => elegirCursosDePaquete(...a),
}));

import PackagesCard from "../PackagesCard";

// Sin I18nProvider, useT cae al ingles de en.json: todo se asserta en ingles.
const T = en.pay.packages;

const TIENDA = {
  paquetes: [
    { pack_code: "pack_1c_3m", courses_included: 1, months_included: 3, precio_usd: 15 },
    { pack_code: "pack_3c_6m", courses_included: 3, months_included: 6, precio_usd: 59 },
  ],
  cursos_disponibles: 3,
  cupon: null,
};

const CURSOS = [
  { moodle_course_id: 11, nombre: "Bartender" },
  { moodle_course_id: 12, nombre: "House Keeping" },
  { moodle_course_id: 13, nombre: "Front Desk" },
];

function compra(extra = {}) {
  return {
    purchase_id: 5,
    pack_code: "pack_3c_6m",
    courses_included: 3,
    months_included: 6,
    purchased_at: "2027-01-15T08:00:00Z",
    expires_at: "2027-07-15T08:00:00Z",
    vencida: false,
    status: "paid",
    cursos: [],
    por_elegir: 3,
    ...extra,
  };
}

function error(status, motivo) {
  return Object.assign(new Error("fallo"), { status, motivo });
}

let locationFalso;

beforeEach(() => {
  getPaquetes.mockResolvedValue(TIENDA);
  getMisPaquetes.mockResolvedValue({ compras: [], cursos_disponibles: [] });
  locationFalso = { href: "http://localhost/dashboard/pay" };
  Object.defineProperty(window, "location",
    { value: locationFalso, writable: true, configurable: true });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("la tienda", () => {
  it("pinta un paquete por cada uno con su precio y lo que da", async () => {
    render(<PackagesCard />);

    expect(await screen.findByText("$15")).toBeTruthy();
    expect(screen.getByText("$59")).toBeTruthy();
    expect(screen.getByText("1 course for 3 months")).toBeTruthy();
    expect(screen.getByText("3 courses for 6 months")).toBeTruthy();
  });

  it("dice cuantos cursos hay para elegir", async () => {
    render(<PackagesCard />);

    expect(await screen.findByText("3 courses to choose from")).toBeTruthy();
  });

  it("avisa del descuento SIN nombrar ningun porcentaje", async () => {
    // El porcentaje lo define el cupon en Stripe y lo administra una persona a
    // mano: pintarlo aqui seria una cifra que el checkout puede contradecir.
    getPaquetes.mockResolvedValue({ ...TIENDA, cupon: "launch_50" });

    render(<PackagesCard />);

    expect(await screen.findByText(T.launchCoupon)).toBeTruthy();
    expect(T.launchCoupon).not.toMatch(/%|\d/);
    expect(es.pay.packages.launchCoupon).not.toMatch(/%|\d/);
  });

  it("sin cupon no avisa de ningun descuento", async () => {
    render(<PackagesCard />);

    await screen.findByText("$15");
    expect(screen.queryByText(T.launchCoupon)).toBeNull();
  });

  it("comprar manda el codigo del paquete y navega a Stripe", async () => {
    comprarPaquete.mockResolvedValue({ url: "https://checkout.stripe.com/c/pay/x" });

    render(<PackagesCard />);
    fireEvent.click((await screen.findAllByRole("button", { name: T.buy }))[0]);

    await waitFor(() => expect(comprarPaquete).toHaveBeenCalledWith("pack_1c_3m"));
    await waitFor(() => expect(locationFalso.href)
      .toBe("https://checkout.stripe.com/c/pay/x"));
  });

  it("el doble clic no crea dos sesiones de pago", async () => {
    comprarPaquete.mockResolvedValue({ url: "https://x/1" });

    render(<PackagesCard />);
    const botones = await screen.findAllByRole("button", { name: T.buy });
    fireEvent.click(botones[0]);
    fireEvent.click(botones[1]);

    await waitFor(() => expect(comprarPaquete).toHaveBeenCalledTimes(1));
  });

  it("una respuesta sin url no deja la pagina a medias", async () => {
    comprarPaquete.mockResolvedValue({});

    render(<PackagesCard />);
    fireEvent.click((await screen.findAllByRole("button", { name: T.buy }))[0]);

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(locationFalso.href).toBe("http://localhost/dashboard/pay");
  });

  it("el 409 del candado se dice como pago en curso, no como error generico", async () => {
    comprarPaquete.mockRejectedValue(error(409));

    render(<PackagesCard />);
    fireEvent.click((await screen.findAllByRole("button", { name: T.buy }))[0]);

    expect(await screen.findByText(T.errInProgress)).toBeTruthy();
  });

  it("el 503 de Stripe se dice como servicio de pagos caido", async () => {
    comprarPaquete.mockRejectedValue(error(503));

    render(<PackagesCard />);
    fireEvent.click((await screen.findAllByRole("button", { name: T.buy }))[0]);

    expect(await screen.findByText(T.errPaymentsDown)).toBeTruthy();
  });
});

describe("la tienda cerrada", () => {
  it("con la tienda cerrada y sin compras la tarjeta no pinta nada", async () => {
    // Es el estado de HOY: el catalogo esta vacio a proposito. Una tarjeta
    // vacia al lado de la membresia solo haria ruido.
    getPaquetes.mockRejectedValue(error(404));

    const { container } = render(<PackagesCard />);

    await waitFor(() => expect(container.textContent).toBe(""));
  });

  it("con la tienda cerrada pero con una compra, la compra SI se ve", async () => {
    // Cerrar la tienda no puede esconderle a nadie lo que ya pago.
    getPaquetes.mockRejectedValue(error(404));
    getMisPaquetes.mockResolvedValue({
      compras: [compra()], cursos_disponibles: CURSOS,
    });

    render(<PackagesCard />);

    expect(await screen.findByText(T.mineTitle)).toBeTruthy();
    expect(screen.queryByRole("button", { name: T.buy })).toBeNull();
  });

  it("si lo comprado no se puede leer, se dice y se puede reintentar", async () => {
    getMisPaquetes.mockRejectedValue(error(500));

    render(<PackagesCard />);

    expect(await screen.findByText(T.loadFailed)).toBeTruthy();

    getMisPaquetes.mockResolvedValue({ compras: [], cursos_disponibles: [] });
    fireEvent.click(screen.getByRole("button", { name: en.pay.retry }));

    expect(await screen.findByText(T.mineEmpty)).toBeTruthy();
  });
});

describe("elegir los cursos", () => {
  beforeEach(() => {
    getMisPaquetes.mockResolvedValue({
      compras: [compra()], cursos_disponibles: CURSOS,
    });
  });

  it("dice cuantos quedan por elegir y lista los cursos", async () => {
    render(<PackagesCard />);

    expect(await screen.findByText("3 courses left to choose")).toBeTruthy();
    expect(screen.getByLabelText("Bartender")).toBeTruthy();
    expect(screen.getByLabelText("Front Desk")).toBeTruthy();
  });

  it("confirmar manda los ids elegidos", async () => {
    elegirCursosDePaquete.mockResolvedValue({
      elegidos: [11], por_elegir: 2, cursos: [],
      entrega: { matriculados: [11], faltantes: [], motivo: null },
    });

    render(<PackagesCard />);
    fireEvent.click(await screen.findByLabelText("Bartender"));
    fireEvent.click(screen.getByRole("button", { name: T.confirm }));

    await waitFor(() => expect(elegirCursosDePaquete).toHaveBeenCalledWith(5, [11]));
  });

  it("sin nada marcado el boton no se puede pulsar", async () => {
    render(<PackagesCard />);

    const boton = await screen.findByRole("button", { name: T.confirm });
    expect(boton.disabled).toBe(true);
  });

  it("al llegar al tope se desactivan las casillas NO marcadas", async () => {
    getMisPaquetes.mockResolvedValue({
      compras: [compra({ courses_included: 1, por_elegir: 1 })],
      cursos_disponibles: CURSOS,
    });

    render(<PackagesCard />);
    fireEvent.click(await screen.findByLabelText("Bartender"));

    // La marcada sigue tocable (hay que poder cambiar de opinion); las otras no.
    expect(screen.getByLabelText("Bartender").disabled).toBe(false);
    expect(screen.getByLabelText("House Keeping").disabled).toBe(true);
  });

  it("un curso ya elegido no vuelve a ofrecerse en la misma compra", async () => {
    getMisPaquetes.mockResolvedValue({
      compras: [compra({
        cursos: [{ moodle_course_id: 11, nombre: "Bartender", started_at: null }],
        por_elegir: 2,
      })],
      cursos_disponibles: CURSOS,
    });

    render(<PackagesCard />);

    await screen.findByText(T.chosenCourses);
    expect(screen.queryByLabelText("Bartender")).toBeNull();
    expect(screen.getByLabelText("House Keeping")).toBeTruthy();
  });

  it("con todo elegido ya no hay selector", async () => {
    getMisPaquetes.mockResolvedValue({
      compras: [compra({
        cursos: [{ moodle_course_id: 11, nombre: "Bartender", started_at: null }],
        courses_included: 1, por_elegir: 0,
      })],
      cursos_disponibles: CURSOS,
    });

    render(<PackagesCard />);

    expect(await screen.findByText(T.allChosen)).toBeTruthy();
    expect(screen.queryByRole("button", { name: T.confirm })).toBeNull();
  });

  it("una compra vencida no ofrece elegir y lo dice", async () => {
    getMisPaquetes.mockResolvedValue({
      compras: [compra({ vencida: true })], cursos_disponibles: CURSOS,
    });

    render(<PackagesCard />);

    expect(await screen.findByText(T.expired)).toBeTruthy();
    expect(screen.queryByRole("button", { name: T.confirm })).toBeNull();
  });

  it("una compra reembolsada no ofrece elegir y lo dice", async () => {
    getMisPaquetes.mockResolvedValue({
      compras: [compra({ status: "refunded" })], cursos_disponibles: CURSOS,
    });

    render(<PackagesCard />);

    expect(await screen.findByText(T.refunded)).toBeTruthy();
    expect(screen.queryByRole("button", { name: T.confirm })).toBeNull();
  });

  it("sin cursos disponibles se avisa en vez de dejar un selector vacio", async () => {
    getMisPaquetes.mockResolvedValue({
      compras: [compra()], cursos_disponibles: [],
    });

    render(<PackagesCard />);

    expect(await screen.findByText(T.nothingToChoose)).toBeTruthy();
    expect(screen.queryByRole("button", { name: T.confirm })).toBeNull();
  });

  it("si Moodle no confirmo todos los cursos NO se dice que ya los tiene", async () => {
    // EL FALLO QUE ESTA PRUEBA EXISTE PARA QUE NO VUELVA. `entrega.faltantes`
    // son cursos elegidos y NO entregados: una frase optimista aqui es
    // exactamente como alguien que pago se queda sin su curso y nadie se entera.
    elegirCursosDePaquete.mockResolvedValue({
      elegidos: [11], por_elegir: 2, cursos: [],
      entrega: { matriculados: [], faltantes: [11], motivo: "apagado" },
    });

    render(<PackagesCard />);
    fireEvent.click(await screen.findByLabelText("Bartender"));
    fireEvent.click(screen.getByRole("button", { name: T.confirm }));

    expect(await screen.findByText(T.notDelivered)).toBeTruthy();
    expect(screen.queryByText(T.chosenOk)).toBeNull();
  });

  it("con la entrega confirmada si se dice que quedo guardado", async () => {
    elegirCursosDePaquete.mockResolvedValue({
      elegidos: [11], por_elegir: 2, cursos: [],
      entrega: { matriculados: [11], faltantes: [], motivo: null },
    });

    render(<PackagesCard />);
    fireEvent.click(await screen.findByLabelText("Bartender"));
    fireEvent.click(screen.getByRole("button", { name: T.confirm }));

    expect(await screen.findByText(T.chosenOk)).toBeTruthy();
    expect(screen.queryByText(T.notDelivered)).toBeNull();
  });

  it("el 409 del tope se dice como tope, no como error generico", async () => {
    elegirCursosDePaquete.mockRejectedValue(error(409, "tope"));

    render(<PackagesCard />);
    fireEvent.click(await screen.findByLabelText("Bartender"));
    fireEvent.click(screen.getByRole("button", { name: T.confirm }));

    expect(await screen.findByText(T.errCap)).toBeTruthy();
  });

  it("el 409 de vencida se dice como vencida", async () => {
    elegirCursosDePaquete.mockRejectedValue(error(409, "vencida"));

    render(<PackagesCard />);
    fireEvent.click(await screen.findByLabelText("Bartender"));
    fireEvent.click(screen.getByRole("button", { name: T.confirm }));

    expect(await screen.findByText(T.errExpired)).toBeTruthy();
  });

  it("el 400 de un curso desconocido se dice como tal", async () => {
    elegirCursosDePaquete.mockRejectedValue(error(400, "curso_desconocido"));

    render(<PackagesCard />);
    fireEvent.click(await screen.findByLabelText("Bartender"));
    fireEvent.click(screen.getByRole("button", { name: T.confirm }));

    expect(await screen.findByText(T.errUnknownCourse)).toBeTruthy();
  });
  it("si el refresco de la membresia falla, la eleccion NO se reporta como fallida", async () => {
    // La tarjeta de la membresia y esta comparten pantalla y se refrescan
    // juntas. Si ese refresco revienta, lo que fallo es la OTRA tarjeta: decir
    // aqui "no se pudo guardar" sobre una eleccion que el backend ya guardo
    // haria que la persona la repita, y lo que vera es que no cambia nada.
    elegirCursosDePaquete.mockResolvedValue({
      elegidos: [11], por_elegir: 2, cursos: [],
      entrega: { matriculados: [11], faltantes: [], motivo: null },
    });
    const onRefresh = vi.fn().mockRejectedValue(error(500));

    render(<PackagesCard onRefresh={onRefresh} />);
    fireEvent.click(await screen.findByLabelText("Bartender"));
    fireEvent.click(screen.getByRole("button", { name: T.confirm }));

    expect(await screen.findByText(T.chosenOk)).toBeTruthy();
    await waitFor(() => expect(onRefresh).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).toBeNull();
  });

});

describe("la vuelta de Stripe", () => {
  it("con ?compra=ok y sin compras todavia dice que aparecera", async () => {
    // El webhook puede no haber llegado: NO se afirma que ya este lista.
    render(<PackagesCard compra="ok" />);

    expect(await screen.findByText(T.payOk)).toBeTruthy();
  });

  it("con la compra ya guardada no dice que aparecera", async () => {
    getMisPaquetes.mockResolvedValue({
      compras: [compra()], cursos_disponibles: CURSOS,
    });

    render(<PackagesCard compra="ok" />);

    await screen.findByText(T.mineTitle);
    expect(screen.queryByText(T.payOk)).toBeNull();
  });

  it("con ?compra=cancelada lo dice y no culpa a nadie", async () => {
    render(<PackagesCard compra="cancelada" />);

    expect(await screen.findByText(T.payCancelled)).toBeTruthy();
  });
});

describe("las traducciones", () => {
  it("cada clave de packages existe en los dos idiomas", () => {
    expect(Object.keys(es.pay.packages).sort())
      .toEqual(Object.keys(en.pay.packages).sort());
  });

  it("ninguna frase en espanol quedo en ingles", () => {
    for (const [clave, valor] of Object.entries(es.pay.packages)) {
      expect(valor, clave).not.toBe(en.pay.packages[clave]);
    }
  });
});
