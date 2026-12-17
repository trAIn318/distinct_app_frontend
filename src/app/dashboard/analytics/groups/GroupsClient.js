"use client";

/**
 * GroupsClient — pantalla "Grupos de compañías" (Dashboard Analítico).
 * Solo el dueño la usa (el backend responde 403 a cualquier otro rol): meter
 * compañías en un grupo ensancha lo que los admins del grupo ven en analítica.
 *
 * Mismo patrón que PropertiesClient.js: guard de auth con
 * useEffect/router.replace, useT() por namespace y errorMessageFor(err, tr,
 * { safe: true }) para que el texto crudo del backend (español escrito a mano)
 * NO se pinte. La membresía SOLO se lee de getGroups(): las respuestas de
 * POST/PATCH traen `companies: []` siempre, así que cada mutación recarga la
 * lista y se pinta desde ahí.
 */

import { useEffect, useState, useSyncExternalStore } from "react";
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
  const [busyId, setBusyId] = useState(null);
  const [rowError, setRowError] = useState(null); // { id, message }
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");
  const [pick, setPick] = useState({}); // groupId -> comp_id elegido

  useEffect(() => {
    if (!isAuthenticated()) {
      router.replace("/login?next=/dashboard/analytics/groups");
    }
  }, [router]);

  // Un 409 aquí es un conflicto de grupos (nombre repetido, compañía ya en otro
  // grupo, grupo con compañías); el 409 genérico de `errorMessageFor` habla de
  // personas en un equipo y sería falso.
  function messageFor(err) {
    if (err && err.status === 409) return t("groupConflict");
    return errorMessageFor(err, tr, { safe: true });
  }

  async function loadGroups() {
    try {
      setData(await getGroups());
      setListError(null);
    } catch (err) {
      setListError(messageFor(err));
      setData({ groups: [], unassigned: [] });
    }
  }

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    getGroups()
      .then((d) => {
        if (!cancelled) {
          setData(d);
          setListError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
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
    if (!newName.trim()) return;
    setCreating(true);
    try {
      await createGroup({ name: newName });
      await loadGroups();
      setNewName("");
    } catch (err) {
      setCreateError(messageFor(err));
    } finally {
      setCreating(false);
    }
  }

  // Ejecuta una mutación sobre la fila `id`, recarga y deja el error en la fila.
  async function mutate(id, action, onDone) {
    setRowError(null);
    setBusyId(id);
    try {
      await action();
      await loadGroups();
      if (onDone) onDone();
    } catch (err) {
      setRowError({ id, message: messageFor(err) });
    } finally {
      setBusyId(null);
    }
  }

  function startRename(g) {
    setEditingId(g.id);
    setEditName(g.name);
    setRowError(null);
  }

  function handleRenameSave(g) {
    if (!editName.trim()) return;
    mutate(g.id, () => renameGroup(g.id, editName), () => setEditingId(null));
  }

  function handleAssign(g) {
    const compId = Number(pick[g.id]);
    if (!compId) return;
    mutate(g.id, () => assignCompany(g.id, compId), () =>
      setPick((p) => ({ ...p, [g.id]: "" }))
    );
  }

  return (
    <section className={styles.card}>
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
                    <span className={styles.propName}>{g.name}</span>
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
                            disabled={busyId === g.id}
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
                        disabled={busyId === g.id || !pick[g.id]}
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
                          disabled={busyId === g.id}
                        >
                          {t("saveName")}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className={styles.ghostButton}
                        onClick={() => startRename(g)}
                      >
                        {t("rename")}
                      </button>
                    )}
                    <button
                      type="button"
                      className={styles.ghostButton}
                      onClick={() => mutate(g.id, () => deleteGroup(g.id))}
                      disabled={busyId === g.id}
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
