"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, MagnifyingGlass, Microphone } from "@phosphor-icons/react";
import { ComplaintList } from "@/components/ComplaintList";
import { DonutChart } from "@/components/DonutChart";
import { useAuth, useI18n } from "@/components/Providers";
import { getMyComplaints, getPublicStats } from "@/lib/api";
import type { Complaint, PublicStats } from "@/lib/types";

type StatsState =
  | { kind: "loading" }
  | { kind: "ready"; stats: PublicStats }
  | { kind: "error" };

interface ReportsState {
  state: "loading" | "ready" | "error";
  items: Complaint[];
}

export default function DashboardPage() {
  const { t } = useI18n();
  const { token } = useAuth();
  const [stats, setStats] = useState<StatsState>({ kind: "loading" });
  const [statsNonce, setStatsNonce] = useState(0);
  const [reports, setReports] = useState<ReportsState>({ state: "loading", items: [] });
  const [reportsNonce, setReportsNonce] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setStats({ kind: "loading" });
    getPublicStats(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setStats({ kind: "ready", stats: data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setStats({ kind: "error" });
      });
    return () => controller.abort();
  }, [statsNonce]);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    setReports((prev) => ({ ...prev, state: "loading" }));
    getMyComplaints(token, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setReports({ state: "ready", items });
      })
      .catch(() => {
        if (!controller.signal.aborted) setReports({ state: "error", items: [] });
      });
    return () => controller.abort();
  }, [token, reportsNonce]);

  const retryStats = useCallback(() => setStatsNonce((value) => value + 1), []);
  const retryReports = useCallback(() => setReportsNonce((value) => value + 1), []);

  return (
    <>
      <section className="greeting" aria-labelledby="greeting-title">
        <div>
          <h1 id="greeting-title">{t("dash.title")}</h1>
          <p style={{ marginTop: 12 }}>{t("dash.lead")}</p>
        </div>
        <div className="greeting-actions">
          <Link className="btn btn-primary btn-lg" href="/app/report">
            <Microphone size={20} weight="bold" aria-hidden="true" />
            {t("dash.reportCta")}
          </Link>
          <Link className="btn btn-secondary btn-lg" href="/app/track">
            <MagnifyingGlass size={20} aria-hidden="true" />
            {t("dash.trackCta")}
          </Link>
        </div>
      </section>

      <div className="dash-grid">
        <section aria-labelledby="progress-heading">
          <div className="dash-section-head">
            <h2 id="progress-heading">{t("dash.progressTitle")}</h2>
          </div>
          <DonutChart state={stats} onRetry={retryStats} />
        </section>

        <section aria-labelledby="recent-heading">
          <div className="dash-section-head">
            <h2 id="recent-heading">{t("dash.recentTitle")}</h2>
            <Link href="/app/reports">
              {t("dash.viewAll")}
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
          <ComplaintList
            items={reports.items}
            state={reports.state}
            onRetry={retryReports}
            limit={4}
          />
        </section>
      </div>
    </>
  );
}
