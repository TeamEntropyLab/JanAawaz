"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, MagnifyingGlass, WarningCircle } from "@phosphor-icons/react";
import { ApiError, trackComplaint } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { TrackResult } from "@/lib/types";
import { statusKey } from "@/lib/i18n";
import { useI18n } from "./Providers";
import { StatusPill } from "./StatusPill";
import { NotFound } from "./NotFound";

const ID_BODY_RE = /^[A-Z0-9]{4,10}$/;

type ResultState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ready"; result: TrackResult }
  | { kind: "error"; error: "invalid" | "not_found" | "network" | "generic" };

function normalizeBody(raw: string): string {
  let value = raw.toUpperCase().replace(/[^A-Z0-9-]/g, "");
  if (value.startsWith("JA-")) value = value.slice(3);
  return value.replace(/-/g, "").slice(0, 10);
}

export function TrackPanel({ variant = "public" }: { variant?: "public" | "app" }) {
  const { t, lang } = useI18n();
  const searchParams = useSearchParams();
  const initialParam = searchParams.get("id");
  const [body, setBody] = useState(() => (initialParam ? normalizeBody(initialParam) : ""));
  const [focused, setFocused] = useState(false);
  const [state, setState] = useState<ResultState>({ kind: "idle" });
  const inputRef = useRef<HTMLInputElement>(null);
  const autoRan = useRef(false);

  const runTrack = useCallback(
    async (candidate: string) => {
      const normalized = normalizeBody(candidate);
      if (!normalized) {
        setState({ kind: "error", error: "invalid" });
        inputRef.current?.focus();
        return;
      }
      if (!ID_BODY_RE.test(normalized)) {
        setState({ kind: "error", error: "invalid" });
        inputRef.current?.focus();
        return;
      }
      const fullId = `JA-${normalized}`;
      setState({ kind: "loading" });
      try {
        const result = await trackComplaint(fullId);
        setState({ kind: "ready", result });
      } catch (error) {
        if (error instanceof ApiError) {
          if (error.code === "not_found") {
            setState({ kind: "error", error: "not_found" });
          } else if (error.code === "network" || error.code === "timeout") {
            setState({ kind: "error", error: "network" });
          } else {
            setState({ kind: "error", error: "generic" });
          }
        } else {
          setState({ kind: "error", error: "generic" });
        }
      }
    },
    [],
  );

  // If a link contains ?id=JA-XXXXXX, fill and track it once.
  useEffect(() => {
    if (autoRan.current) return;
    if (initialParam) {
      autoRan.current = true;
      const normalized = normalizeBody(initialParam);
      setBody(normalized);
      if (normalized) void runTrack(normalized);
    }
  }, [initialParam, runTrack]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.kind === "loading") return;
    void runTrack(body);
  }

  const errorText =
    state.kind === "error"
      ? state.error === "invalid"
        ? t("track.idInvalid")
        : state.error === "not_found"
          ? t("track.notFound")
          : state.error === "network"
            ? t("track.error")
            : t("common.error")
      : null;

  const loading = state.kind === "loading";
  const showChips = focused || body.length > 0;
  const chipCount = focused ? Math.max(body.length + 1, 1) : body.length;

  // Show not-found screen for not_found errors
  if (state.kind === "error" && state.error === "not_found") {
    return (
      <NotFound
        title={t("track.notFound")}
        message={t("track.idInvalid")}
        actionHref={variant === "public" ? "/" : "/app"}
        actionLabel={variant === "public" ? t("track.backHome") : t("common.back")}
      />
    );
  }

  return (
    <>
      <form className="track-form" onSubmit={handleSubmit} noValidate>
        <div className="field">
          <label className="field-label" htmlFor="track-id-input">
            {t("track.idLabel")}
          </label>
          <div
            className="id-input-field"
            data-invalid={state.kind === "error" && state.error === "invalid" ? "true" : "false"}
          >
            <span className="id-prefix" aria-hidden="true">
              JA-
            </span>
            <input
              ref={inputRef}
              id="track-id-input"
              name="research-id"
              type="text"
              inputMode="text"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={10}
              placeholder={t("track.idPlaceholder")}
              value={body}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              aria-invalid={state.kind === "error" && state.error === "invalid"}
              aria-describedby="track-id-hint"
              onChange={(event) => {
                setBody(normalizeBody(event.target.value));
                if (state.kind === "error" && state.error === "invalid") {
                  setState({ kind: "idle" });
                }
              }}
            />
          </div>

          {showChips ? (
            <div className="id-char-reveal" aria-hidden="true">
              {Array.from({ length: chipCount }).map((_, index) => {
                const char = body[index];
                if (char) {
                  return (
                    <span key={`${index}-${char}`} className="id-char-chip">
                      {char}
                    </span>
                  );
                }
                return (
                  <span
                    key={index}
                    className="id-char-chip"
                    data-empty="true"
                    data-current={index === body.length ? "true" : "false"}
                  >
                    ·
                  </span>
                );
              })}
            </div>
          ) : null}

          <p className="field-hint" id="track-id-hint">
            {t("track.idHint")}
          </p>
          {errorText ? (
            <p className="field-error" role="alert">
              <WarningCircle size={18} weight="fill" aria-hidden="true" />
              <span>{errorText}</span>
            </p>
          ) : null}
        </div>

        <div>
          <button className="btn btn-primary btn-lg" type="submit" disabled={loading}>
            {loading ? (
              <>
                <span className="spinner" aria-hidden="true" />
                {t("track.tracking")}
              </>
            ) : (
              <>
                <MagnifyingGlass size={20} aria-hidden="true" />
                {t("track.button")}
              </>
            )}
          </button>
        </div>
      </form>

      <div aria-live="polite">
        {state.kind === "loading" ? (
          <div className="track-result" role="status">
            <div className="sk-line" style={{ width: "38%", marginBottom: 14 }} />
            <div className="sk-line" style={{ width: "72%", marginBottom: 14 }} />
            <div className="sk-line" style={{ width: "56%" }} />
            <span className="sr-only">{t("track.tracking")}</span>
          </div>
        ) : null}
      </div>

      {state.kind === "ready" ? (
        <TrackResultView
          result={state.result}
          variant={variant}
          onReset={() => {
            setBody("");
            setState({ kind: "idle" });
            window.setTimeout(() => inputRef.current?.focus(), 40);
          }}
        />
      ) : null}

      <p className="auth-foot" style={{ marginTop: 28 }}>
        {t("track.privacyNote")}
      </p>
    </>
  );
}

function TrackResultView({
  result,
  variant,
  onReset,
}: {
  result: TrackResult;
  variant: "public" | "app";
  onReset: () => void;
}) {
  const { t, lang } = useI18n();
  const history = result.history ?? [];

  return (
    <section className="track-result" aria-labelledby="track-result-title">
      <div className="track-result-head">
        <div>
          <div className="track-result-id mono-id">{result.id}</div>
          <h2 className="track-result-title" id="track-result-title">
            {t("track.resultTitle")}
          </h2>
        </div>
        <StatusPill status={result.status} />
      </div>

      {result.description ? (
        <p className="page-lead">{result.description}</p>
      ) : null}

      <dl className="track-meta">
        <div>
          <dt>{t("track.submittedOn")}</dt>
          <dd>{result.created_at ? formatDateTime(result.created_at, lang) : "—"}</dd>
        </div>
        <div>
          <dt>{t("track.location")}</dt>
          <dd>{result.location || "—"}</dd>
        </div>
        <div>
          <dt>{t("track.lastUpdated")}</dt>
          <dd>{result.updated_at ? formatDateTime(result.updated_at, lang) : "—"}</dd>
        </div>
      </dl>

      <h3 style={{ fontSize: "var(--text-lg)", marginBottom: 16 }}>{t("track.history")}</h3>
      {history.length > 0 ? (
        <ol className="history">
          {history.map((event, index) => (
            <li key={`${event.status}-${event.at}-${index}`} data-current={index === history.length - 1 ? "true" : "false"}>
              <span className="history-dot" aria-hidden="true" />
              <div className="history-label">{t(statusKey(event.status))}</div>
              {event.at ? <div className="history-time">{formatDateTime(event.at, lang)}</div> : null}
              {event.note ? <div className="history-time">{event.note}</div> : null}
            </li>
          ))}
        </ol>
      ) : (
        <p className="field-hint">{t("track.noHistory")}</p>
      )}

      <div className="wizard-actions">
        <button type="button" className="btn btn-secondary" onClick={onReset}>
          {t("track.trackAnother")}
        </button>
        {variant === "public" ? (
          <Link className="btn btn-ghost" href="/">
            {t("track.backHome")}
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        ) : null}
      </div>
    </section>
  );
}
