"use client";

import { useEffect, useState } from "react";
import { getPublicStats } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { PublicStats as Stats } from "@/lib/types";
import { useI18n } from "./Providers";

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; stats: Stats }
  | { kind: "error" };

export function PublicStatsBlock({ light = false }: { light?: boolean }) {
  const { t, lang } = useI18n();
  const [state, setState] = useState<LoadState>({ kind: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    getPublicStats(controller.signal)
      .then((stats) => {
        if (!controller.signal.aborted) setState({ kind: "ready", stats });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ kind: "error" });
      });
    return () => controller.abort();
  }, []);

  if (state.kind === "loading") {
    return (
      <div className="auth-stats" aria-hidden="true">
        <div className="sk-line" style={{ width: "45%", marginBottom: 14 }} />
        <div className="sk-line" style={{ width: "100%", marginBottom: 10 }} />
        <div className="sk-line" style={{ width: "82%", marginBottom: 10 }} />
        <div className="sk-line" style={{ width: "64%" }} />
        <span className="sr-only">{t("common.loading")}</span>
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div className="auth-stats">
        <p className="auth-stats-title" style={{ marginBottom: 8 }}>
          {t("auth.statsTitle")}
        </p>
        <p className="auth-stats-empty">{t("auth.statsUnavailable")}</p>
      </div>
    );
  }

  const { stats } = state;
  if (stats.total <= 0) {
    return (
      <div className="auth-stats">
        <div className="auth-stats-head">
          <p className="auth-stats-title">{t("auth.statsTitle")}</p>
        </div>
        <p className="auth-stats-empty">{t("dash.chartEmptyText")}</p>
        <p className="auth-stats-note">{t("auth.statsNote")}</p>
      </div>
    );
  }

  const rows = [
    { key: "done", label: t("auth.statDone"), value: stats.completed },
    { key: "delayed", label: t("auth.statDelayed"), value: stats.delayed },
    { key: "unaddressed", label: t("auth.statUnaddressed"), value: stats.unaddressed },
  ];

  return (
    <div className={light ? "auth-stats" : "auth-stats"}>
      <div className="auth-stats-head">
        <p className="auth-stats-title">{t("auth.statsTitle")}</p>
        {stats.updated_at ? (
          <span className="auth-stats-updated">
            {t("auth.statsUpdated", { time: formatDateTime(stats.updated_at, lang) })}
          </span>
        ) : null}
      </div>
      <ul className="mini-bars">
        {rows.map((row) => (
          <li key={row.key}>
            <span className="mini-bars-label">{row.label}</span>
            <span className="mini-bars-track" aria-hidden="true">
              <span
                className={`mini-bars-fill ${row.key}`}
                style={{
                  width: `${Math.max(stats.total ? (row.value / stats.total) * 100 : 0, row.value > 0 ? 3 : 0)}%`,
                }}
              />
            </span>
            <span className="mini-bars-value">{row.value}</span>
          </li>
        ))}
      </ul>
      <p className="auth-stats-note">{t("auth.statsNote")}</p>
    </div>
  );
}
