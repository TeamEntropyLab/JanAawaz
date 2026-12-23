"use client";

import { useCallback, useEffect, useState } from "react";
import { ComplaintList } from "@/components/ComplaintList";
import { useAuth, useI18n } from "@/components/Providers";
import { getMyComplaints } from "@/lib/api";
import type { Complaint } from "@/lib/types";

interface ReportsState {
  state: "loading" | "ready" | "error";
  items: Complaint[];
}

export default function MyReportsPage() {
  const { t } = useI18n();
  const { token } = useAuth();
  const [reports, setReports] = useState<ReportsState>({ state: "loading", items: [] });
  const [nonce, setNonce] = useState(0);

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
  }, [token, nonce]);

  const retry = useCallback(() => setNonce((value) => value + 1), []);

  return (
    <>
      <header className="page-head">
        <h1 className="page-title">{t("reports.title")}</h1>
        <p className="page-lead">{t("reports.lead")}</p>
      </header>
      <ComplaintList items={reports.items} state={reports.state} onRetry={retry} />
    </>
  );
}
