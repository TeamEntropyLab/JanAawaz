"use client";

import Link from "next/link";
import { ArrowRight, CalendarBlank, Image as ImageIcon, MapPin } from "@phosphor-icons/react";
import { formatDate } from "@/lib/format";
import type { Complaint } from "@/lib/types";
import { CitizenPhotoGrid } from "./CitizenPhotoGrid";
import { useAuth, useI18n } from "./Providers";
import { StatusPill } from "./StatusPill";

interface ComplaintListProps {
  items: Complaint[];
  state: "loading" | "ready" | "error";
  onRetry?: () => void;
  limit?: number;
}

export function ComplaintList({ items, state, onRetry, limit }: ComplaintListProps) {
  const { t, lang } = useI18n();
  const { token } = useAuth();

  if (state === "loading") {
    return (
      <div role="status" aria-live="polite">
        <div className="sk-line" style={{ width: "100%", marginBottom: 14 }} />
        <div className="sk-line" style={{ width: "86%", marginBottom: 14 }} />
        <div className="sk-line" style={{ width: "70%" }} />
        <span className="sr-only">{t("dash.loadingReports")}</span>
      </div>
    );
  }

  if (state === "error") {
    return (
      <div className="empty-state" role="alert">
        <h3>{t("dash.reportsUnavailableTitle")}</h3>
        <p>{t("dash.reportsUnavailableText")}</p>
        {onRetry ? (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
            {t("common.retry")}
          </button>
        ) : null}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="empty-state">
        <h3>{t("dash.noReportsTitle")}</h3>
        <p>{t("dash.noReportsText")}</p>
      </div>
    );
  }

  const visible = typeof limit === "number" ? items.slice(0, limit) : items;

  return (
    <ul className="report-list">
      {visible.map((item) => {
        const photoCount = item.photo_count ?? item.photos?.length ?? 0;
        return (
          <li key={item.id} className="report-row-wrap">
            <Link className="report-row" href={`/track?id=${encodeURIComponent(item.id)}`}>
              <div>
                <div className="report-row-top">
                  <span className="report-id mono-id">{item.id}</span>
                  <StatusPill status={item.status} />
                </div>
                <p className="report-desc">{item.description || "—"}</p>
                <div className="report-meta">
                  {item.location ? (
                    <span>
                      <MapPin size={14} aria-hidden="true" />
                      {item.location}
                    </span>
                  ) : null}
                  {item.created_at ? (
                    <span>
                      <CalendarBlank size={14} aria-hidden="true" />
                      {formatDate(item.created_at, lang)}
                    </span>
                  ) : null}
                  {photoCount > 0 ? (
                    <span>
                      <ImageIcon size={14} aria-hidden="true" />
                      {t("report.photoCount", { count: photoCount })}
                    </span>
                  ) : null}
                </div>
              </div>
              <span className="report-row-end">
                <ArrowRight size={18} aria-hidden="true" />
                <span className="sr-only">{t("dash.viewDetails")}</span>
              </span>
            </Link>
            {item.photos?.length ? (
              <CitizenPhotoGrid
                label={`${t("report.reviewPhotosLabel")} — ${item.id}`}
                token={token}
                photos={item.photos}
                compact
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
