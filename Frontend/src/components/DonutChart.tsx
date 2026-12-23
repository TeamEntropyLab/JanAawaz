"use client";

import { useState } from "react";
import { formatDateTime, formatPercent } from "@/lib/format";
import type { PublicStats } from "@/lib/types";
import { useI18n } from "./Providers";

type State =
  | { kind: "loading" }
  | { kind: "ready"; stats: PublicStats }
  | { kind: "error" };

type SegmentKey = "completed" | "delayed" | "unaddressed";

const RADIUS = 74;
const CIRC = 2 * Math.PI * RADIUS;
const COLORS: Record<SegmentKey, string> = {
  completed: "#0c6e65",
  delayed: "#d07a22",
  unaddressed: "#b42318",
};

export function DonutChart({ state, onRetry }: { state: State; onRetry?: () => void }) {
  const { t, lang } = useI18n();
  const [active, setActive] = useState<SegmentKey | null>(null);

  if (state.kind === "loading") {
    return (
      <div className="progress-block" role="status" aria-live="polite">
        <div className="chart-skeleton" aria-hidden="true">
          <div className="sk-circle" />
          <div className="sk-lines">
            <div className="sk-line" />
            <div className="sk-line" />
            <div className="sk-line" />
          </div>
        </div>
        <span className="sr-only">{t("common.loading")}</span>
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div className="progress-block">
        <div className="chart-state" role="alert">
          <h3>{t("dash.chartUnavailableTitle")}</h3>
          <p>{t("dash.chartUnavailableText")}</p>
          {onRetry ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
              {t("common.retry")}
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  const { stats } = state;
  if (stats.total <= 0) {
    return (
      <div className="progress-block">
        <div className="chart-state">
          <h3>{t("dash.chartEmptyTitle")}</h3>
          <p>{t("dash.chartEmptyText")}</p>
        </div>
      </div>
    );
  }

  const rows: { key: SegmentKey; label: string; value: number }[] = [
    { key: "completed", label: t("auth.statDone"), value: stats.completed },
    { key: "delayed", label: t("auth.statDelayed"), value: stats.delayed },
    { key: "unaddressed", label: t("auth.statUnaddressed"), value: stats.unaddressed },
  ];

  let offset = 0;
  const segments = rows
    .filter((row) => row.value > 0)
    .map((row) => {
      const length = (row.value / stats.total) * CIRC;
      const segment = { ...row, length, offset };
      offset += length;
      return segment;
    });

  const activeRow = active ? rows.find((row) => row.key === active) ?? null : null;

  return (
    <div className="progress-block">
      <div className="chart-layout">
        <div className="donut-wrap">
          <svg
            className="donut-svg"
            viewBox="0 0 200 200"
            role="img"
            aria-label={t("dash.chartAria", {
              total: stats.total,
              done: stats.completed,
              delayed: stats.delayed,
              unaddressed: stats.unaddressed,
            })}
          >
            <circle
              cx="100"
              cy="100"
              r={RADIUS}
              fill="none"
              stroke="var(--paper-deep)"
              strokeWidth="22"
            />
            {segments.map((segment) => (
              <circle
                key={segment.key}
                className="donut-segment"
                cx="100"
                cy="100"
                r={RADIUS}
                stroke={COLORS[segment.key]}
                strokeDasharray={`${Math.max(segment.length - 2, 0)} ${CIRC}`}
                strokeDashoffset={-segment.offset}
                data-dim={active !== null && active !== segment.key ? "true" : "false"}
                onMouseEnter={() => setActive(segment.key)}
                onMouseLeave={() => setActive(null)}
              />
            ))}
          </svg>
          <div className="donut-center">
            <span className="donut-total">{stats.total}</span>
            <span className="donut-total-label">{t("dash.totalRecords")}</span>
          </div>
        </div>

        <div>
          <ul className="chart-legend">
            {rows.map((row) => (
              <li key={row.key}>
                <button
                  type="button"
                  className="legend-row"
                  data-active={active === row.key ? "true" : "false"}
                  onMouseEnter={() => setActive(row.key)}
                  onMouseLeave={() => setActive(null)}
                  onFocus={() => setActive(row.key)}
                  onBlur={() => setActive(null)}
                >
                  <span className={`legend-swatch ${row.key === "completed" ? "done" : row.key}`} aria-hidden="true" />
                  <span className="legend-label">{row.label}</span>
                  <span className="legend-count">{row.value}</span>
                  <span className="legend-pct">{formatPercent(row.value, stats.total)}</span>
                </button>
              </li>
            ))}
          </ul>
          <div aria-live="polite">
            {activeRow ? (
              <div className="chart-tooltip">
                <span>
                  {activeRow.label} · {formatPercent(activeRow.value, stats.total)}
                </span>
                <strong>
                  {activeRow.value} / {stats.total}
                </strong>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <div className="chart-foot">
        {stats.updated_at ? (
          <span>{t("dash.lastUpdated", { time: formatDateTime(stats.updated_at, lang) })}</span>
        ) : null}
        <span>{t("dash.chartNote")}</span>
      </div>
    </div>
  );
}
