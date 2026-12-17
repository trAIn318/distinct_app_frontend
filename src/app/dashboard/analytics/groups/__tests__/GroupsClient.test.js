import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent, within } from "@testing-library/react";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
const isAuthenticated = vi.fn();
vi.mock("../../../../../lib/session", () => ({ isAuthenticated: (...a) => isAuthenticated(...a) }));

const getGroups = vi.fn();
const createGroup = vi.fn();
const renameGroup = vi.fn();
const deleteGroup = vi.fn();
const assignCompany = vi.fn();
const unassignCompany = vi.fn();
vi.mock("../../../../../lib/api", () => ({
  getGroups: (...a) => getGroups(...a),
  createGroup: (...a) => createGroup(...a),
  renameGroup: (...a) => renameGroup(...a),
  deleteGroup: (...a) => deleteGroup(...a),
  assignCompany: (...a) => assignCompany(...a),
  unassignCompany: (...a) => unassignCompany(...a),
}));

import GroupsClient from "../GroupsClient";

const INITIAL = {
  groups: [
    { id: 1, name: "Grupo Andino", companies: [{ comp_id: 10, company_name: "Hotel Sol" }] },
  ],
  unassigned: [{ comp_id: 20, company_name: "Hotel Luna" }],
};

afterEach(cleanup);
beforeEach(() => {
  replace.mockClear();
  isAuthenticated.mockReset();
  isAuthenticated.mockReturnValue(true);
  [getGroups, createGroup, renameGroup, deleteGroup, assignCompany, unassignCompany].forEach((m) =>
    m.mockReset()
  );
});

describe("GroupsClient", () => {
  it("redirige a login sin sesión", () => {
    isAuthenticated.mockReturnValue(false);
    render(<GroupsClient />);
    expect(replace).toHaveBeenCalledWith("/login?next=/dashboard/analytics/groups");
  });

  it("lista los grupos con sus companias y las companias sin grupo", async () => {
    getGroups.mockResolvedValue(INITIAL);
    render(<GroupsClient />);
    await waitFor(() => expect(screen.getByText("Grupo Andino")).toBeInTheDocument());
    expect(screen.getByText("Hotel Sol")).toBeInTheDocument();
    const unassigned = screen.getByRole("region", { name: /sin grupo|without a group|unassigned/i });
    expect(within(unassigned).getByText("Hotel Luna")).toBeInTheDocument();
  });

  it("crea un grupo y recarga la lista", async () => {
    getGroups
      .mockResolvedValueOnce(INITIAL)
      .mockResolvedValueOnce({
        ...INITIAL,
        groups: [...INITIAL.groups, { id: 2, name: "Grupo Caribe", companies: [] }],
      });
    createGroup.mockResolvedValue({ group: { id: 2, name: "Grupo Caribe", companies: [] } });
    render(<GroupsClient />);
    await waitFor(() => expect(screen.getByText("Grupo Andino")).toBeInTheDocument());
    fireEvent.change(screen.getByRole("textbox", { name: /nombre|name/i }), {
      target: { value: "Grupo Caribe" },
    });
    fireEvent.click(screen.getByRole("button", { name: /crear grupo|create group/i }));
    await waitFor(() => expect(createGroup).toHaveBeenCalledWith({ name: "Grupo Caribe" }));
    await waitFor(() => expect(screen.getByText("Grupo Caribe")).toBeInTheDocument());
    expect(getGroups).toHaveBeenCalledTimes(2);
  });

  it("asigna una compania al grupo y recarga la lista", async () => {
    getGroups.mockResolvedValueOnce(INITIAL).mockResolvedValueOnce({
      groups: [
        {
          id: 1,
          name: "Grupo Andino",
          companies: [
            { comp_id: 10, company_name: "Hotel Sol" },
            { comp_id: 20, company_name: "Hotel Luna" },
          ],
        },
      ],
      unassigned: [],
    });
    assignCompany.mockResolvedValue({});
    render(<GroupsClient />);
    await waitFor(() => expect(screen.getByText("Grupo Andino")).toBeInTheDocument());
    const item = screen.getByText("Grupo Andino").closest("li");
    fireEvent.change(within(item).getByRole("combobox"), { target: { value: "20" } });
    fireEvent.click(within(item).getByRole("button", { name: /asignar|assign/i }));
    await waitFor(() => expect(assignCompany).toHaveBeenCalledWith(1, 20));
    await waitFor(() => expect(getGroups).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(within(item).getByText("Hotel Luna")).toBeInTheDocument());
  });

  it("muestra el mensaje de error traducido cuando el backend responde 409", async () => {
    getGroups.mockResolvedValue(INITIAL);
    const err = new Error("Ya existe un grupo con ese nombre.");
    err.status = 409;
    createGroup.mockRejectedValue(err);
    render(<GroupsClient />);
    await waitFor(() => expect(screen.getByText("Grupo Andino")).toBeInTheDocument());
    fireEvent.change(screen.getByRole("textbox", { name: /nombre|name/i }), {
      target: { value: "Grupo Andino" },
    });
    fireEvent.click(screen.getByRole("button", { name: /crear grupo|create group/i }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toMatch(/Ya existe un grupo con ese nombre/);
    expect(alert.textContent).toMatch(/nombre|name/i);
    expect(alert.textContent).not.toMatch(/persona|person|equipo|team/i);
  });

  it("asignar con 409 dice que la compania ya esta en otro grupo, no habla de nombres", async () => {
    getGroups.mockResolvedValue(INITIAL);
    const err = new Error("La compañía ya pertenece a otro grupo.");
    err.status = 409;
    assignCompany.mockRejectedValue(err);
    const item = await renderLoaded();
    fireEvent.change(within(item).getByRole("combobox"), { target: { value: "20" } });
    fireEvent.click(within(item).getByRole("button", { name: /asignar|assign/i }));
    const alert = await within(item).findByRole("alert");
    expect(alert.textContent).toMatch(/otro grupo|another group/i);
    expect(alert.textContent).not.toMatch(/nombre|name/i);
  });

  it("eliminar con 409 dice que el grupo aun tiene companias, no habla de nombres", async () => {
    getGroups.mockResolvedValue(INITIAL);
    const err = new Error("El grupo tiene compañías; quítalas primero.");
    err.status = 409;
    deleteGroup.mockRejectedValue(err);
    const item = await renderLoaded();
    fireEvent.click(within(item).getByRole("button", { name: /eliminar grupo|delete group/i }));
    const alert = await within(item).findByRole("alert");
    expect(alert.textContent).toMatch(/compa(ñ|n)ias|companies/i);
    expect(alert.textContent).not.toMatch(/nombre|name/i);
  });

  it("un 403 muestra el texto de permisos y no el generico", async () => {
    getGroups.mockResolvedValue(INITIAL);
    const err = new Error("No autorizado.");
    err.status = 403;
    createGroup.mockRejectedValue(err);
    render(<GroupsClient />);
    await waitFor(() => expect(screen.getByText("Grupo Andino")).toBeInTheDocument());
    fireEvent.change(screen.getByRole("textbox", { name: /nombre|name/i }), { target: { value: "X" } });
    fireEvent.click(screen.getByRole("button", { name: /crear grupo|create group/i }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/permiso|permission/i);
  });

  it("un nombre solo con espacios muestra el aviso en vez de callar", async () => {
    getGroups.mockResolvedValue(INITIAL);
    render(<GroupsClient />);
    await waitFor(() => expect(screen.getByText("Grupo Andino")).toBeInTheDocument());
    const input = screen.getByRole("textbox", { name: /nombre|name/i });
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.submit(input.closest("form"));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent.length).toBeGreaterThan(0);
    expect(createGroup).not.toHaveBeenCalled();
  });

  it("renombrar con espacios muestra el aviso en la fila", async () => {
    getGroups.mockResolvedValue(INITIAL);
    const item = await renderLoaded();
    fireEvent.click(within(item).getByRole("button", { name: /renombrar|rename/i }));
    fireEvent.change(within(item).getByRole("textbox"), { target: { value: "  " } });
    fireEvent.click(within(item).getByRole("button", { name: /guardar nombre|save name/i }));
    const alert = await within(item).findByRole("alert");
    expect(alert.textContent.length).toBeGreaterThan(0);
    expect(renameGroup).not.toHaveBeenCalled();
  });

  it("cada boton por fila nombra el grupo al que actua", async () => {
    getGroups.mockResolvedValue({
      groups: [
        { id: 1, name: "Grupo Andino", companies: [] },
        { id: 2, name: "Grupo Caribe", companies: [] },
      ],
      unassigned: INITIAL.unassigned,
    });
    render(<GroupsClient />);
    await waitFor(() => expect(screen.getByText("Grupo Andino")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /(eliminar grupo|delete group) grupo andino/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /(eliminar grupo|delete group) grupo caribe/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /(renombrar|rename) grupo caribe/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /(asignar|assign) grupo andino/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Grupo Caribe" })).toBeInTheDocument();
  });

  it("mientras una accion vuela no deja lanzar otra en otro grupo", async () => {
    getGroups.mockResolvedValue({
      groups: [
        { id: 1, name: "Grupo Andino", companies: [] },
        { id: 2, name: "Grupo Caribe", companies: [] },
      ],
      unassigned: [],
    });
    let release;
    deleteGroup.mockImplementation(() => new Promise((res) => { release = res; }));
    render(<GroupsClient />);
    await waitFor(() => expect(screen.getByText("Grupo Andino")).toBeInTheDocument());
    const [a, b] = screen.getAllByRole("button", { name: /eliminar grupo|delete group/i });
    fireEvent.click(a);
    await waitFor(() => expect(b).toBeDisabled());
    fireEvent.click(b);
    expect(deleteGroup).toHaveBeenCalledTimes(1);
    release({});
    await waitFor(() => expect(b).not.toBeDisabled());
  });

  it("muestra la explicacion de que agrupar abre los datos entre companias", async () => {
    getGroups.mockResolvedValue(INITIAL);
    render(<GroupsClient />);
    await waitFor(() => expect(screen.getByText("Grupo Andino")).toBeInTheDocument());
    expect(screen.getByText(/ver(lo|las)? juntas|together/i)).toBeInTheDocument();
  });

  it("no pinta el texto crudo del backend en el error", async () => {
    getGroups.mockResolvedValue(INITIAL);
    const err = new Error("Traceback crudo del servidor XYZ");
    err.status = 500;
    createGroup.mockRejectedValue(err);
    render(<GroupsClient />);
    await waitFor(() => expect(screen.getByText("Grupo Andino")).toBeInTheDocument());
    fireEvent.change(screen.getByRole("textbox", { name: /nombre|name/i }), {
      target: { value: "Otro" },
    });
    fireEvent.click(screen.getByRole("button", { name: /crear grupo|create group/i }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent.length).toBeGreaterThan(0);
    expect(screen.queryByText(/Traceback crudo/)).not.toBeInTheDocument();
  });

  async function renderLoaded() {
    render(<GroupsClient />);
    await waitFor(() => expect(screen.getByText("Grupo Andino")).toBeInTheDocument());
    return screen.getByText("Grupo Andino").closest("li");
  }

  it("renombra un grupo y recarga la lista", async () => {
    getGroups
      .mockResolvedValueOnce(INITIAL)
      .mockResolvedValueOnce({
        ...INITIAL,
        groups: [{ ...INITIAL.groups[0], name: "Grupo Pacifico" }],
      });
    renameGroup.mockResolvedValue({ group: { id: 1, name: "Grupo Pacifico", companies: [] } });
    const item = await renderLoaded();
    fireEvent.click(within(item).getByRole("button", { name: /renombrar|rename/i }));
    fireEvent.change(within(item).getByRole("textbox"), { target: { value: "Grupo Pacifico" } });
    fireEvent.click(within(item).getByRole("button", { name: /guardar nombre|save name/i }));
    await waitFor(() => expect(renameGroup).toHaveBeenCalledWith(1, "Grupo Pacifico"));
    await waitFor(() => expect(getGroups).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByText("Grupo Pacifico")).toBeInTheDocument());
    expect(within(screen.getByText("Grupo Pacifico").closest("li")).queryByRole("textbox")).toBeNull();
  });

  it("elimina un grupo y recarga la lista", async () => {
    getGroups
      .mockResolvedValueOnce(INITIAL)
      .mockResolvedValueOnce({ groups: [], unassigned: INITIAL.unassigned });
    deleteGroup.mockResolvedValue({});
    const item = await renderLoaded();
    fireEvent.click(within(item).getByRole("button", { name: /eliminar grupo|delete group/i }));
    await waitFor(() => expect(deleteGroup).toHaveBeenCalledWith(1));
    await waitFor(() => expect(getGroups).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText("Grupo Andino")).not.toBeInTheDocument());
  });

  it("saca una compania del grupo y recarga la lista", async () => {
    getGroups
      .mockResolvedValueOnce(INITIAL)
      .mockResolvedValueOnce({
        groups: [{ ...INITIAL.groups[0], companies: [] }],
        unassigned: [...INITIAL.unassigned, { comp_id: 10, company_name: "Hotel Sol" }],
      });
    unassignCompany.mockResolvedValue({});
    const item = await renderLoaded();
    fireEvent.click(within(item).getByRole("button", { name: /(quitar|remove) hotel sol/i }));
    await waitFor(() => expect(unassignCompany).toHaveBeenCalledWith(1, 10));
    await waitFor(() => expect(getGroups).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(within(item).getByText(/no tiene compa|has no companies/i)).toBeInTheDocument());
  });

  it("si renombrar responde 409 deja el editor abierto y muestra el error traducido", async () => {
    getGroups.mockResolvedValue(INITIAL);
    const err = new Error("Ya existe un grupo con ese nombre.");
    err.status = 409;
    renameGroup.mockRejectedValue(err);
    const item = await renderLoaded();
    fireEvent.click(within(item).getByRole("button", { name: /renombrar|rename/i }));
    fireEvent.change(within(item).getByRole("textbox"), { target: { value: "Repetido" } });
    fireEvent.click(within(item).getByRole("button", { name: /guardar nombre|save name/i }));
    const alert = await within(item).findByRole("alert");
    expect(alert.textContent).not.toMatch(/Ya existe un grupo con ese nombre/);
    expect(alert.textContent).toMatch(/nombre|name/i);
    expect(within(item).getByRole("textbox")).toHaveValue("Repetido");
    expect(getGroups).toHaveBeenCalledTimes(1);
  });
});
