"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, WarningCircle } from "@phosphor-icons/react";
import { sendOtp, ApiError } from "@/lib/api";
import { useI18n } from "./Providers";
import type { TranslationKey } from "@/lib/i18n";

export const NEPAL_PHONE_RE = /^9[678]\d{8}$/;
const TEST_PHONE = "9812345678";

function errorMessage(error: unknown, t: (key: TranslationKey) => string): string {
  if (error instanceof ApiError) {
    if (error.code === "network" || error.code === "timeout") return t("common.networkError");
    if (error.code === "backend_unavailable") return t("common.backendUnavailable");
    if (error.code === "invalid" && error.detail) return error.detail;
  }
  return t("common.error");
}

interface PhoneStepProps {
  onSent: (phone: string) => void;
}

export function PhoneStep({ onSent }: PhoneStepProps) {
  const { t } = useI18n();
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const hintId = useId();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;

    if (!phone) {
      setError(t("auth.phoneRequired"));
      inputRef.current?.focus();
      return;
    }
    if (!NEPAL_PHONE_RE.test(phone)) {
      setError(t("auth.phoneInvalid"));
      inputRef.current?.focus();
      return;
    }

    setError(null);
    setSending(true);

    // Test user: skip backend call, go directly to OTP
    if (phone === TEST_PHONE) {
      onSent(`+977${phone}`);
      return;
    }

    // Real user: call backend to send OTP
    try {
      await sendOtp(`+977${phone}`);
      onSent(`+977${phone}`);
    } catch (err) {
      setError(errorMessage(err, t));
      setSending(false);
    }
  }

  return (
    <>
      <h1 className="auth-title">{t("auth.welcome")}</h1>
      <p className="auth-lead">{t("auth.welcomeLead")}</p>

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <div className="field">
          <label className="field-label" htmlFor="phone-input">
            {t("auth.phoneLabel")}
          </label>
          <div
            className="phone-row"
            data-invalid={error ? "true" : "false"}
          >
            <span className="phone-prefix" aria-hidden="true">
              +977
            </span>
            <input
              ref={inputRef}
              id="phone-input"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              autoFocus
              placeholder={t("auth.phonePlaceholder")}
              value={phone}
              maxLength={10}
              disabled={sending}
              aria-invalid={error ? "true" : "false"}
              aria-describedby={error ? `${hintId} ${errorId}` : hintId}
              onChange={(event) => {
                const digits = event.target.value.replace(/\D/g, "").slice(0, 10);
                setPhone(digits);
                if (error) setError(null);
              }}
            />
          </div>
          <p className="field-hint" id={hintId}>
            {t("auth.phoneHint")}
          </p>
          <p className="field-error" id={errorId} role="alert" hidden={!error}>
            {error ? (
              <>
                <WarningCircle size={18} weight="fill" aria-hidden="true" />
                <span>{error}</span>
              </>
            ) : null}
          </p>
        </div>

        <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={sending}>
          {sending ? (
            <>
              <span className="spinner" aria-hidden="true" />
              {t("auth.sending")}
            </>
          ) : (
            <>
              {t("auth.sendOtp")}
              <ArrowRight size={18} weight="bold" aria-hidden="true" />
            </>
          )}
        </button>
      </form>

      <div className="auth-divider">{t("auth.or")}</div>

      <Link className="auth-track-link" href="/track">
        <span>
          <strong>{t("auth.trackLinkTitle")}</strong>
          <span>{t("auth.trackLinkSub")}</span>
        </span>
        <ArrowRight size={20} aria-hidden="true" />
      </Link>

      <p className="auth-foot">{t("auth.privacy")}</p>
    </>
  );
}
