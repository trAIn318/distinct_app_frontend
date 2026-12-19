"use client";

/**
 * GroupsClient — pantalla "Grupos de compañías" (Dashboard Analítico).
 * Solo el dueño la usa (el backend responde 403 a cualquier otro rol): meter
 * compañías en un grupo ensancha lo que los admins del grupo ven en analítica.
 *
 * Parecido a PropertiesClient.js (useT() por namespace y errorMessageFor(err,
 * tr, { safe: true }) para que el texto crudo del backend, escrito a mano en
 * español, NO se pinte), pero DIVERGE a propósito en el guard de auth: aquí la
 * sesión se lee con useSyncExternalStore y no con setState dentro de un
 * useEffect, que es lo que dispara react-hooks/set-state-in-effect (el error
 * que PropertiesClient.js arrastra en la línea base de lint). La membresía SOLO se lee de getGroups(): las respuestas de
 * POST/PATCH traen `companies: []` siempre, así que cada mutación recarga la
 * lista y se pinta desde ahí.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  getGroups,
  createGroup,
  renameGroup,
  deleteGroup,
  assignCompany,
  unassignCompany,
} from "../../../../lib/api";
import { isAuthenticated } from "../../../../lib/session";
import { useT } from "../../../../i18n/client";
import { errorMessageFor } from "../../../../lib/companyAdmin";
import styles from "./page.module.css";

function subscribeNoop() {
  return () => {};
}

export default function GroupsClient() {
  const t = useT("analytics");
  // `tr` traduce los ERRORES (claves `errors.*` en `companyAdmin`).
  const tr = useT("companyAdmin");
  const router = useRouter();
  // Sin setState en un efecto: la sesión se lee como fuente externa (en el
  // servidor, y en la hidratación, es false; el cliente lo corrige solo).
  const ready = useSyncExternalStore(subscribeNoop, isAuthenticated, () => false);
  const [data, setData] = useState(null);
  const [listError, setListError] = useState(null);

  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState(null);

  // Estado por fila: qué grupo está ocupado y de cuál es el error visible.
  // `busyId` pinta (deshabilita todas las filas mientras algo vuela); `busyRef`
  // es la guarda real, porque dos clics en el mismo render leerían el mismo
  // estado. `loadSeq` descarta una lista vieja que llega después de una nueva.
  const [busyId, setBusyId] = useState(null);
  const busyRef = useRef(false);
  const loadSeq = useRef(0);
  const [rowError, setRowError] = useState(null); // { id, message }
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");
  const [pick, setPick] = useState({}); // groupId -> comp_id elegido

  useEffect(() => {
    if (!isAuthenticated()) {
      router.replace("/login?next=/dashboard/analytics/groups");
    }
  }, [router]);

  // Un 409 aquí es un conflicto de grupos y cada acción tiene el suyo (nombre
  // repetido, compañía ya en otro grupo, grupo con compañías): quien llama dice
  // cuál. El 409 genérico de `errorMessageFor` habla de personas en un equipo y
  // sería falso.
  function messageFor(err, conflictKey) {
    if (conflictKey && err && err.status === 409) return t(conflictKey);
    return errorMessageFor(err, tr, { safe: true });
  }

  async function loadGroups() {
    const mine = ++loadSeq.current;
    try {
      const d = await getGroups();
      if (mine !== loadSeq.current) return;
      setData(d);
      setListError(null);
    } catch (err) {
      if (mine !== loadSeq.current) return;
      setListError(messageFor(err));
      setData({ groups: [], unassigned: [] });
    }
  }

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const mine = ++loadSeq.current;
    getGroups()
      .then((d) => {
        if (!cancelled && mine === loadSeq.current) {
          setData(d);
          setListError(null);
        }
      })
      .catch((err) => {
        if (!cancelled && mine === loadSeq.current) {
          setListError(messageFor(err));
          setData({ groups: [], unassigned: [] });
        }
      });
    return () => {
      cancelled = true;
    };
    // `t`/`tr` de useT() cambian en cada render; ver PropertiesClient.js.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  if (!ready) return null;

  async function handleCreate(e) {
    e.preventDefault();
    setCreateError(null);
    if (!newName.trim()) {
      setCreateError(tr("errors.nameRequired"));
      return;
    }
    setCreating(true);
    try {
      await createGroup({ name: newName });
      await loadGroups();
      setNewName("");
    } catch (err) {
      setCreateError(messageFor(err, "groupNameTaken"));
    } finally {
      setCreating(false);
    }
  }

  // Ejecuta una mutación sobre la fila `id`, recarga y deja el error en la fila.
  // Una a la vez: mientras una vuela no entra otra (si no, la que termina
  // primero libera a la otra fila y las recargas pueden llegar desordenadas).
  async function mutate(id, action, conflictKey, onDone) {
    if (busyRef.current) return;
    busyRef.current = true;
    setRowError(null);
    setBusyId(id);
    try {
      await action();
      await loadGroups();
      if (onDone) onDone();
    } catch (err) {
      setRowError({ id, message: messageFor(err, conflictKey) });
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
  }

  function startRename(g) {
    setEditingId(g.id);
    setEditName(g.name);
    setRowError(null);
  }

  function handleRenameSave(g) {
    if (!editName.trim()) {
      setRowError({ id: g.id, message: tr("errors.nameRequired") });
      return;
    }
    mutate(g.id, () => renameGroup(g.id, editName), "groupNameTaken", () =>
      setEditingId(null)
    );
  }

  function handleAssign(g) {
    const compId = Number(pick[g.id]);
    if (!compId) return;
    mutate(g.id, () => assignCompany(g.id, compId), "groupCompanyTaken", () =>
      setPick((p) => ({ ...p, [g.id]: "" }))
    );
  }

  return (
    <section className={styles.card}>
      <p className={styles.muted}>{t("groupsMetaDescription")}</p>
      <form className={styles.newForm} onSubmit={handleCreate}>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{t("groupName")}</span>
          <input
            className={styles.input}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            required
          />
        </label>
        {createError && (
          <div className={styles.error} role="alert">
            {createError}
          </div>
        )}
        <div className={styles.actionsRow}>
          <button type="submit" className="btn-primary" disabled={creating}>
            {creating ? t("loading") : t("createGroup")}
          </button>
        </div>
      </form>

      {data === null ? (
        <p className={styles.muted}>{t("loading")}</p>
      ) : listError ? (
        <div className={styles.error} role="alert">
          {listError}
        </div>
      ) : (
        <>
          {data.groups.length === 0 ? (
            <p className={styles.muted}>{t("noGroups")}</p>
          ) : (
            <ul className={styles.propList}>
              {data.groups.map((g) => (
                <li key={g.id} className={styles.propItem}>
                  {editingId === g.id ? (
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>{t("groupName")}</span>
                      <input
                        className={styles.input}
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                      />
                    </label>
                  ) : (
                    <h3 className={styles.propName}>{g.name}</h3>
                  )}

                  {g.companies.length === 0 ? (
                    <p className={styles.muted}>{t("groupNoCompanies")}</p>
                  ) : (
                    <ul className={styles.companyList}>
                      {g.companies.map((c) => (
                        <li key={c.comp_id} className={styles.companyRow}>
                          <span>{c.company_name}</span>
                          <button
                            type="button"
                            className={styles.ghostButton}
                            onClick={() =>
                              mutate(g.id, () => unassignCompany(g.id, c.comp_id))
                            }
                            disabled={busyId !== null}
                            aria-label={`${t("unassign")} ${c.company_name}`}
                          >
                            {t("unassign")}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  {data.unassigned.length > 0 && (
                    <div className={styles.assignRow}>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>{t("assignCompany")}</span>
                        <select
                          className={styles.select}
                          value={pick[g.id] || ""}
                          onChange={(e) =>
                            setPick((p) => ({ ...p, [g.id]: e.target.value }))
                          }
                        >
                          <option value="">{t("company")}</option>
                          {data.unassigned.map((c) => (
                            <option key={c.comp_id} value={c.comp_id}>
                              {c.company_name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        className={styles.ghostButton}
                        onClick={() => handleAssign(g)}
                        disabled={busyId !== null || !pick[g.id]}
                        aria-label={`${t("assign")} ${g.name}`}
                      >
                        {t("assign")}
                      </button>
                    </div>
                  )}

                  {rowError && rowError.id === g.id && (
                    <div className={styles.error} role="alert">
                      {rowError.message}
                    </div>
                  )}

                  <div className={styles.actionsRow}>
                    {editingId === g.id ? (
                      <>
                        <button
                          type="button"
                          className={styles.ghostButton}
                          onClick={() => setEditingId(null)}
                        >
                          {t("cancel")}
                        </button>
                        <button
                          type="button"
                          className="btn-primary"
                          onClick={() => handleRenameSave(g)}
                          disabled={busyId !== null}
                          aria-label={`${t("saveName")} ${g.name}`}
                        >
                          {t("saveName")}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className={styles.ghostButton}
                        onClick={() => startRename(g)}
                        aria-label={`${t("rename")} ${g.name}`}
                      >
                        {t("rename")}
                      </button>
                    )}
                    <button
                      type="button"
                      className={styles.ghostButton}
                      onClick={() =>
                        mutate(g.id, () => deleteGroup(g.id), "groupHasCompanies")
                      }
                      disabled={busyId !== null}
                      aria-label={`${t("deleteGroup")} ${g.name}`}
                    >
                      {t("deleteGroup")}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <section className={styles.groupsSection} aria-labelledby="unassigned-title">
            <h2 id="unassigned-title" className={styles.sectionTitle}>
              {t("unassignedTitle")}
            </h2>
            {data.unassigned.length === 0 ? (
              <p className={styles.muted}>{t("unassignedEmpty")}</p>
            ) : (
              <ul className={styles.companyList}>
                {data.unassigned.map((c) => (
                  <li key={c.comp_id} className={styles.companyRow}>
                    {c.company_name}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <div className={styles.selectFooter}>
        <a className={styles.link} href="/dashboard/analytics">
          {t("backToPanel")}
        </a>
      </div>
    </section>
  );
}
