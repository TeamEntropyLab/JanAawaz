"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Copy, WarningCircle } from "@phosphor-icons/react";
import { formatDateTime } from "@/lib/format";
import type { LocationValue, SubmitResult } from "@/lib/types";
import { CitizenPhotoGrid } from "./CitizenPhotoGrid";
import { useI18n } from "./Providers";
import { StatusPill } from "./StatusPill";

interface SubmitSuccessProps {
  result: SubmitResult;
  pendingProcessing: boolean;
  location: LocationValue;
  photoPreviews?: { id: string; url: string }[];
}

export function SubmitSuccess({
  result,
  pendingProcessing,
  location,
  photoPreviews = [],
}: SubmitSuccessProps) {
  const { t, lang } = useI18n();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    },
    [],
  );

  async function copyId() {
    let ok = false;
    try {
      await navigator.clipboard.writeText(result.id);
      ok = true;
    } catch {
      try {
        const area = document.createElement("textarea");
        area.value = result.id;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        ok = document.execCommand("copy");
        document.body.removeChild(area);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopied(true);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 2000);
    }
  }

  const locationText =
    result.location ||
    [location.address, location.municipality, location.ward ? `Ward ${location.ward}` : ""]
      .filter(Boolean)
      .join(", ");
  const isPending = result.processing_pending ?? pendingProcessing;

  return (
    <div className="wizard-card success-panel" aria-labelledby="success-title">
      <span className="success-mark" aria-hidden="true">
        <svg width="30" height="30" viewBox="0 0 24 24" fill="none">
          <path
            d="M5 12.5l4.2 4.2L19 7"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <h2 id="success-title">{t("success.title")}</h2>
      <p>{t("success.lead")}</p>

      <div className="ref-id-box">
        <div>
          <div className="ref-id-label">{t("success.refLabel")}</div>
          <div className="ref-id-value mono-id">{result.id}</div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={copyId}>
          {copied ? (
            <Check size={18} weight="bold" aria-hidden="true" />
          ) : (
            <Copy size={18} aria-hidden="true" />
          )}
          {copied ? t("success.copiedId") : t("success.copyId")}
        </button>
      </div>

      <dl className="success-meta">
        <div>
          <dt>{t("success.submittedLabel")}</dt>
          <dd>{formatDateTime(result.submitted_at, lang)}</dd>
        </div>
        <div>
          <dt>{t("success.statusLabel")}</dt>
          <dd>
            <StatusPill status={result.status} />
          </dd>
        </div>
        <div>
          <dt>{t("success.locationLabel")}</dt>
          <dd>{locationText || "—"}</dd>
        </div>
      </dl>

      {photoPreviews.length ? (
        <div style={{ marginBottom: 24 }}>
          <p className="ref-id-label" style={{ marginBottom: 8 }}>
            {t("report.reviewPhotosLabel")}
          </p>
          <CitizenPhotoGrid
            label={t("report.reviewPhotosLabel")}
            previews={photoPreviews}
          />
        </div>
      ) : null}

      {isPending ? (
        <p className="note note-warn" role="status" style={{ marginBottom: 24 }}>
          <WarningCircle size={18} weight="fill" aria-hidden="true" />
          <span>{t("success.processingNote")}</span>
        </p>
      ) : null}

      <div className="wizard-actions" style={{ marginTop: 0 }}>
        <Link
          className="btn btn-primary btn-lg"
          href={`/track?id=${encodeURIComponent(result.id)}`}
        >
          {t("success.trackNow")}
          <ArrowRight size={18} weight="bold" aria-hidden="true" />
        </Link>
        <Link className="btn btn-secondary btn-lg" href="/app">
          {t("success.backDashboard")}
        </Link>
      </div>
    </div>
  );
}
