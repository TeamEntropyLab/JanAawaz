"use client";

import { statusKey } from "@/lib/i18n";
import { useI18n } from "./Providers";
import type { ComplaintStatus } from "@/lib/types";

function tone(status: string): string {
  if (status === "merged") return "status-neutral";
  if (status === "resolved") return "status-done";
  if (status === "rejected") return "status-rejected";
  if (status === "under_review" || status === "in_progress" || status === "pending_processing") {
    return "status-progress";
  }
  return "status-neutral";
}

export function StatusPill({ status }: { status: ComplaintStatus | string }) {
  const { t } = useI18n();
  return <span className={`status-pill ${tone(status)}`}>{t(statusKey(status))}</span>;
}
