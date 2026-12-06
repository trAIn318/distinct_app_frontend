"use client";

/**
 * PanelClient — pantalla "Panel de ventas" (analytics del Dashboard
 * Analítico). Mismo patrón que AnalyticsUploadClient.js / EvalClient.js:
 * guard de auth con useEffect/router.replace, useT() por namespace,
 * useState, cancelled guard en el efecto de montaje, try/catch con
 * errorMessageFor(err, tr, { safe: true }) para los errores: el texto crudo
 * del backend NO se pinta, porque esta escrito a mano en un solo idioma.
 *
 * Muestra, por moneda presente en el reporte: 4 KPIs con delta vs. periodo
 * anterior; gráficas Recharts (tendencia de ventas, ventas por día de la
 * semana, tráfico órdenes/comensales y —con 2+ propiedades— comparativa por
 * propiedad); y una tabla de detalle diario con descarga CSV. Filtros de
 * fecha + propiedad recargan el reporte.
 */

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { getSalesReport, getProperties } from "../../../lib/api";
import { isAuthenticated } from "../../../lib/session";
import {
  buildSalesCsv,
  formatDeltaPct,
  salesByWeekday,
  monthlySales,
  monthOverMonthPct,
  buildPropertyRows,
  buildPropertyCsv,
} from "../../../lib/analytics";
import { useT } from "../../../i18n/client";
import { errorMessageFor } from "../../../lib/companyAdmin";
import SalesTrendChart from "../../../components/analytics/SalesTrendChart";
import SalesByPropertyChart from "../../../components/analytics/SalesByPropertyChart";
import SalesByWeekdayChart from "../../../components/analytics/SalesByWeekdayChart";
import TrafficTrendChart from "../../../components/analytics/TrafficTrendChart";
import SalesByMonthChart from "../../../components/analytics/SalesByMonthChart";
import { getChartPrefs, setChartPrefs, defaultChartPrefs, CHART_IDS } from "../../../lib/analyticsPrefs";
import styles from "./page.module.css";

const WD_KEYS = ["wdSun", "wdMon", "wdTue", "wdWed", "wdThu", "wdFri", "wdSat"];

// Mapa id de gráfica (CHART_IDS, ver src/lib/analyticsPrefs.js) -> clave i18n
// de su título, para etiquetar cada casilla de mostrar/ocultar.
const CHART_LABEL_KEYS = {
  trend: "trendTitle",
  weekday: "weekdayTitle",
  traffic: "trafficTitle",
  byProperty: "byPropertyTitle",
  monthly: "monthlyTitle",
};

export default function PanelClient() {
  const t = useT("analytics");
  // `tr` traduce los ERRORES, y apunta al namespace `companyAdmin` porque
  // es ahi donde viven las claves `errors.*` que devuelve
  // `errorMessageFor` (mismo precedente que accept-invitation). `t` sigue
  // siendo el de esta pantalla.
  const tr = useT("companyAdmin");
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [properties, setProperties] = useState([]);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [propertyId, setPropertyId] = useState("all");
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  // Sincronizado desde localStorage en el efecto de montaje (no en el
  // render inicial) para evitar desajustes SSR/hidratación.
  const [chartPrefs, setChartPrefsState] = useState(defaultChartPrefs());

  // Página privada: sin sesión, a login con ?next= (mismo patrón que
  // EvalClient.js / AnalyticsUploadClient.js).
  useEffect(() => {
    if (!isAuthenticated()) {
      router.replace("/login?next=/dashboard/analytics");
      return;
    }
    setReady(true);
  }, [router]);

  const load = useCallback(async (opts) => {
    setLoading(true);
    setError(null);
    try {
      const data = await getSalesReport(opts || {});
      setReport(data);
      if (data?.range?.start && !opts) {
        setStart(data.range.start);
        setEnd(data.range.end);
      }
    } catch (err) {
      setError(errorMessageFor(err, tr, { safe: true }));
    } finally {
      setLoading(false);
    }
    // `t` de useT() es una nueva función en cada render (no memoizada); ver
    // nota equivalente en EvalClient.js.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Propiedades (para el filtro) + reporte con rango por defecto al montar.
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    getProperties()
      .then((list) => {
        if (!cancelled) setProperties(list);
      })
      .catch(() => {});
    load();
    setChartPrefsState(getChartPrefs());
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  if (!ready) return null;

  function applyFilters() {
    load({ start: start || undefined, end: end || undefined, propertyId });
  }

  function toggleChart(id) {
    setChartPrefsState((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      setChartPrefs(next);
      return next;
    });
  }

  function downloadCsv(cur) {
    const csv = buildSalesCsv(cur.daily);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ventas_${cur.currency}_${report?.range?.start || ""}_${report?.range?.end || ""}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  /** CSV de la tabla por sede. Aparte del diario porque responden preguntas
   *  distintas: el diario es "cómo vengo en el tiempo", este es "cuánto pone
   *  cada sede". */
  function downloadPropertyCsv(cur) {
    const csv = buildPropertyCsv(buildPropertyRows(cur.by_property, cur.kpis));
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ventas_por_sede_${cur.currency}_${report?.range?.start || ""}_${report?.range?.end || ""}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const currencies = report?.currencies || [];

  return (
    <section className={styles.panel}>
      {/* Filtros */}
      <div className={styles.filters}>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{t("from")}</span>
          <input
            className={styles.input}
            type="date"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{t("to")}</span>
          <input
            className={styles.input}
            type="date"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{t("property")}</span>
          <select
            className={styles.select}
            value={propertyId}
            onChange={(e) => setPropertyId(e.target.value)}
          >
            <option value="all">{t("allProperties")}</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn-primary" onClick={applyFilters}>
          {t("apply")}
        </button>
      </div>

      {/* Mostrar/ocultar gráficas (preferencia por navegador, ver src/lib/analyticsPrefs.js) */}
      <fieldset className={styles.chartToggles}>
        <legend className={styles.fieldLabel}>{t("showCharts")}</legend>
        {CHART_IDS.map((id) => (
          <label key={id} className={styles.toggleItem}>
            <input
              type="checkbox"
              checked={chartPrefs[id]}
              onChange={() => toggleChart(id)}
            />
            <span>{t(CHART_LABEL_KEYS[id])}</span>
          </label>
        ))}
      </fieldset>

      {error ? (
        <div className={styles.error} role="alert">
          {error}
        </div>
      ) : loading ? (
        <p className={styles.muted}>{t("loading")}</p>
      ) : currencies.length === 0 ? (
        <p className={styles.muted}>{t("emptyPeriod")}</p>
      ) : (
        currencies.map((cur) => (
          <div key={cur.currency} className={styles.currencyBlock}>
            {currencies.length > 1 && (
              <h2 className={styles.cardTitle}>{cur.currency}</h2>
            )}

            {/* KPIs */}
            <div className={styles.kpiRow}>
              {[
                ["kpiNetSales", cur.kpis.net_sales, cur.delta_pct.net_sales],
                ["kpiOrders", cur.kpis.order_count, cur.delta_pct.order_count],
                ["kpiGuests", cur.kpis.guest_count, cur.delta_pct.guest_count],
                ["kpiAvgTicket", cur.kpis.avg_ticket, cur.delta_pct.avg_ticket],
              ].map(([labelKey, value, delta]) => (
                <div key={labelKey} className={styles.kpiCard}>
                  <span className={styles.kpiLabel}>{t(labelKey)}</span>
                  <span className={styles.kpiValue}>{value}</span>
                  {formatDeltaPct(delta) && (
                    <span
                      className={
                        delta > 0
                          ? styles.deltaUp
                          : delta < 0
                          ? styles.deltaDown
                          : styles.deltaFlat
                      }
                    >
                      {formatDeltaPct(delta)}{" "}
                      <span className={styles.muted}>{t("vsPrevPeriod")}</span>
                    </span>
                  )}
                </div>
              ))}
            </div>

            {/* Gráficas (cada bloque respeta su toggle de chartPrefs, ver
                fieldset .chartToggles arriba) */}
            {chartPrefs.trend && (
              <>
                <h3 className={styles.cardTitle}>{t("trendTitle")}</h3>
                <div className={styles.chart} data-testid={`trend-${cur.currency}`}>
                  <SalesTrendChart data={cur.daily} />
                </div>
              </>
            )}

            {chartPrefs.monthly && (() => {
              const monthly = monthlySales(cur.daily);
              const mom = monthOverMonthPct(monthly);
              return (
                <>
                  <h3 className={styles.cardTitle}>{t("monthlyTitle")}</h3>
                  {formatDeltaPct(mom) && (
                    <span
                      className={
                        mom > 0
                          ? styles.deltaUp
                          : mom < 0
                          ? styles.deltaDown
                          : styles.deltaFlat
                      }
                    >
                      {formatDeltaPct(mom)}{" "}
                      <span className={styles.muted}>{t("vsPrevMonth")}</span>
                    </span>
                  )}
                  <div className={styles.chart}>
                    <SalesByMonthChart data={monthly} />
                  </div>
                </>
              );
            })()}

            {chartPrefs.byProperty && cur.by_property.length > 1 && (
              <>
                <h3 className={styles.cardTitle}>{t("byPropertyTitle")}</h3>
                <div
                  className={styles.chart}
                  data-testid={`byprop-${cur.currency}`}
                >
                  <SalesByPropertyChart data={cur.by_property} />
                </div>
              </>
            )}

            {chartPrefs.weekday && (
              <>
                <h3 className={styles.cardTitle}>{t("weekdayTitle")}</h3>
                <div className={styles.chart}>
                  <SalesByWeekdayChart
                    data={salesByWeekday(cur.daily).map((b) => ({
                      label: t(WD_KEYS[b.dow]),
                      net: b.net,
                    }))}
                  />
                </div>
              </>
            )}

            {chartPrefs.traffic && (
              <>
                <h3 className={styles.cardTitle}>{t("trafficTitle")}</h3>
                <div className={styles.chart}>
                  <TrafficTrendChart
                    data={cur.daily}
                    ordersLabel={t("kpiOrders")}
                    guestsLabel={t("kpiGuests")}
                  />
                </div>
              </>
            )}

            {/* Tabla por sede. Una compañía como Mucura tiene varias sedes, y
                hasta aquí lo único por sede era una gráfica de barras detrás de
                una preferencia: el jefe no podía LEER cuánto puso cada una.
                NO va detrás de `chartPrefs`: esa preferencia esconde gráficas,
                y esto son los datos. Se muestra con 2+ sedes, porque con una
                sola la tabla repetiría los KPIs de arriba. */}
            {cur.by_property.length > 1 && (() => {
              const sedes = buildPropertyRows(cur.by_property, cur.kpis);
              return (
                <>
                  <div className={styles.tableHeader}>
                    <h3 className={styles.cardTitle}>{t("byLocationTitle")}</h3>
                    <button
                      type="button"
                      className={styles.ghostButton}
                      onClick={() => downloadPropertyCsv(cur)}
                    >
                      {t("downloadLocationCsv")}
                    </button>
                  </div>
                  <div className={styles.tableWrap}>
                    <table
                      className={styles.table}
                      data-testid={`bysede-${cur.currency}`}
                    >
                      <thead>
                        <tr>
                          <th>{t("locationCol")}</th>
                          <th>{t("kpiNetSales")}</th>
                          <th>{t("kpiOrders")}</th>
                          <th>{t("kpiGuests")}</th>
                          <th>{t("kpiAvgTicket")}</th>
                          <th>{t("shareCol")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sedes.map((f) => (
                          <tr
                            key={f.is_total ? "total" : f.property_id}
                            data-total={f.is_total ? "1" : undefined}
                          >
                            <th scope="row">
                              {f.is_total ? t("totalLabel") : f.property_name}
                            </th>
                            <td>{f.net_sales}</td>
                            <td>{f.order_count}</td>
                            <td>{f.guest_count}</td>
                            <td>{f.avg_ticket}</td>
                            <td>{f.share_pct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              );
            })()}

            {/* Tabla + CSV */}
            <div className={styles.tableHeader}>
              <h3 className={styles.cardTitle}>{t("detailTitle")}</h3>
              <button
                type="button"
                className={styles.ghostButton}
                onClick={() => downloadCsv(cur)}
              >
                {t("downloadCsv")}
              </button>
            </div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{t("date")}</th>
                    <th>{t("kpiNetSales")}</th>
                    <th>{t("kpiOrders")}</th>
                    <th>{t("kpiGuests")}</th>
                  </tr>
                </thead>
                <tbody>
                  {cur.daily.map((d) => (
                    <tr key={d.date}>
                      <td>{d.date}</td>
                      <td>{d.net_sales}</td>
                      <td>{d.order_count}</td>
                      <td>{d.guest_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))
      )}

      <div className={styles.panelFooter}>
        <a className={styles.link} href="/dashboard/analytics/upload">
          {t("uploadTitle")}
        </a>
        <a className={styles.link} href="/dashboard/analytics/properties">
          {t("managePropertiesLink")}
        </a>
      </div>
    </section>
  );
}
