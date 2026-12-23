"use client";

import { useEffect, useState } from "react";
import { WarningCircle } from "@phosphor-icons/react";
import { getDuplicateCandidates } from "@/lib/api";
import type { DuplicateCandidate, LocationValue } from "@/lib/types";
import { useI18n } from "./Providers";
import { StatusPill } from "./StatusPill";

export interface DuplicateSelection {
  id: string;
  choice: "same" | "different";
}

interface DuplicateCheckProps {
  token: string;
  transcript: string;
  location: LocationValue;
  selected: DuplicateSelection | null;
  onChange: (next: DuplicateSelection | null) => void;
}

type State =
  | { kind: "loading" }
  | { kind: "ready"; items: DuplicateCandidate[] }
  | { kind: "error" };

export function DuplicateCheck({
  token,
  transcript,
  location,
  selected,
  onChange,
}: DuplicateCheckProps) {
  const { t } = useI18n();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    onChange(null);
    setState({ kind: "loading" });
    getDuplicateCandidates(
      token,
      {
        transcript,
        lat: location.lat,
        lng: location.lng,
        municipality: location.municipality,
        ward: location.ward,
      },
      controller.signal,
    )
      .then((items) => {
        if (!controller.signal.aborted) setState({ kind: "ready", items });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === "AbortError") return;
        setState({ kind: "error" });
      });
    return () => controller.abort();
    // onChange is a stable state setter from the parent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    token,
    transcript,
    location.lat,
    location.lng,
    location.municipality,
    location.ward,
    nonce,
  ]);

  if (state.kind === "loading") {
    return (
      <p className="field-hint" role="status" style={{ marginTop: 24 }}>
        {t("report.duplicateLoading")}
      </p>
    );
  }

  if (state.kind === "error") {
    return (
      <div className="duplicate-block">
        <p className="note note-error" role="status">
          <WarningCircle size={18} weight="fill" aria-hidden="true" />
          <span>{t("report.duplicateCheckFailed")}</span>
        </p>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          style={{ marginTop: 12 }}
          onClick={() => setNonce((value) => value + 1)}
        >
          {t("common.retry")}
        </button>
      </div>
    );
  }

  if (state.items.length === 0) return null;

  return (
    <div className="duplicate-block">
      <h3>{t("report.duplicateTitle")}</h3>
      <p>{t("report.duplicateLead")}</p>

      <ul className="duplicate-list">
        {state.items.map((item) => {
          const isSelected = selected?.id === item.id;
          return (
            <li key={item.id} className="duplicate-item">
              <div className="duplicate-item-top">
                <span className="duplicate-item-id mono-id">{item.id}</span>
                {item.status ? <StatusPill status={item.status} /> : null}
              </div>
              {item.description ? <p>{item.description}</p> : null}
              {item.location ? <p className="duplicate-reason">{item.location}</p> : null}
              <p className="duplicate-reason">
                {item.reason || t("report.duplicateReason")}
              </p>

              {isSelected ? (
                <div className="duplicate-item-top" style={{ marginTop: 12, marginBottom: 0 }}>
                  <span className="status-pill status-neutral">
                    {selected.choice === "same"
                      ? t("report.duplicateChosenSame")
                      : t("report.duplicateChosenDifferent")}
                  </span>
                  <button type="button" className="text-link" onClick={() => onChange(null)}>
                    {t("report.undo")}
                  </button>
                </div>
              ) : (
                <div className="duplicate-choices" style={{ marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onChange({ id: item.id, choice: "same" })}
                  >
                    {t("report.duplicateSame")}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => onChange({ id: item.id, choice: "different" })}
                  >
                    {t("report.duplicateDifferent")}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {selected?.choice === "same" ? (
        <p className="note note-success" role="status">
          <span>{t("report.sameIssueNote")}</span>
        </p>
      ) : null}
      <p className="field-hint" style={{ marginTop: 12 }}>
        {t("report.duplicateNote")}
      </p>
    </div>
  );
}
