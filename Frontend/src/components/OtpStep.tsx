"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { ArrowLeft, ShieldCheck, WarningCircle, X } from "@phosphor-icons/react";
import { ApiError, sendOtp, verifyOtp } from "@/lib/api";
import { useI18n } from "./Providers";
import { CipherPhone, maskTarget } from "./CipherPhone";
import { OtpInput } from "./OtpInput";
import type { TranslationKey } from "@/lib/i18n";

type Phase = "input" | "verifying" | "error" | "success";
type ErrorKind = "wrong" | "expired" | "network" | "generic";

const RESEND_SECONDS = 30;

function errorKey(kind: ErrorKind): TranslationKey {
  switch (kind) {
    case "expired":
      return "auth.otpExpired";
    case "network":
      return "common.networkError";
    case "generic":
      return "auth.verifyFailed";
    default:
      return "auth.otpWrong";
  }
}

function classifyError(error: unknown): ErrorKind {
  if (error instanceof ApiError) {
    if (error.code === "expired" || error.status === 410) return "expired";
    if (error.code === "network" || error.code === "timeout" || error.code === "backend_unavailable") {
      return "network";
    }
    if (error.code === "invalid" || error.code === "unauthorized") return "wrong";
    const detail = (error.detail || "").toLowerCase();
    if (detail.includes("expire")) return "expired";
    if (detail.includes("code") || detail.includes("otp")) return "wrong";
  }
  return "generic";
}

interface OtpStepProps {
  phone: string;
  onBack: () => void;
  onVerified: (token: string) => void;
}

export function OtpStep({ phone, onBack, onVerified }: OtpStepProps) {
  const { t } = useI18n();
  const [code, setCode] = useState("");
  const [phase, setPhase] = useState<Phase>("input");
  const [errorKind, setErrorKind] = useState<ErrorKind>("wrong");
  const [inputError, setInputError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(RESEND_SECONDS);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastTriedRef = useRef("");
  const successTimer = useRef<number | null>(null);
  const errorId = useId();

  const focusInput = useCallback(() => {
    window.setTimeout(() => inputRef.current?.focus(), 40);
  }, []);

  useEffect(() => {
    focusInput();
    return () => {
      if (successTimer.current) window.clearTimeout(successTimer.current);
    };
  }, [focusInput]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const verifyCode = useCallback(
    async (value: string) => {
      lastTriedRef.current = value;
      setPhase("verifying");
      setInputError(null);
      try {
        const result = await verifyOtp(phone, value);
        setPhase("success");
        // Wait for the 2-second animation to complete (1920ms + 40ms delay = 1960ms, round to 2000ms)
        successTimer.current = window.setTimeout(() => onVerified(result.token), 2000);
      } catch (error) {
        setErrorKind(classifyError(error));
        setPhase("error");
      }
    },
    [phone, onVerified],
  );

  // Verify as soon as the 6th digit arrives (keyboard or paste).
  useEffect(() => {
    if (phase !== "input") return;
    if (code.length !== 6) return;
    if (lastTriedRef.current === code) return;
    void verifyCode(code);
  }, [code, phase, verifyCode]);

  function handleChange(next: string) {
    if (phase !== "input") return;
    lastTriedRef.current = "";
    setCode(next);
    setInputError(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase === "verifying") return;
    if (code.length !== 6) {
      setInputError(t("auth.otpInvalid"));
      inputRef.current?.focus();
      return;
    }
    if (lastTriedRef.current === code && phase === "input") {
      lastTriedRef.current = "";
    }
    void verifyCode(code);
  }

  function handleRetry() {
    setCode("");
    setInputError(null);
    lastTriedRef.current = "";
    setPhase("input");
    focusInput();
  }

  async function handleResend() {
    if (cooldown > 0 || resending) return;
    setResending(true);
    setResent(false);
    setInputError(null);
    try {
      await sendOtp(phone);
      setResent(true);
      setCooldown(RESEND_SECONDS);
      setCode("");
      lastTriedRef.current = "";
      setPhase("input");
      focusInput();
    } catch {
      setInputError(t("common.networkError"));
    } finally {
      setResending(false);
    }
  }

  if (phase === "success") {
    return (
      <div className="verify-state" role="status" aria-live="polite">
        <span className="verify-circle success" aria-hidden="true">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none">
            <path
              d="M5 12.5l4.2 4.2L19 7"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <h3>{t("auth.verified")}</h3>
        <p>{t("auth.verifiedText")}</p>
      </div>
    );
  }

  if (phase === "error") {
    return (
      <div className="verify-state" role="alert">
        <span className="verify-circle error" aria-hidden="true">
          <X size={32} weight="bold" />
        </span>
        <h3>{t("auth.otpTitle")}</h3>
        <p>{t(errorKey(errorKind))}</p>
        <div className="otp-actions" style={{ justifyContent: "center" }}>
          <button type="button" className="btn btn-primary" onClick={handleRetry}>
            {t("common.retry")}
          </button>
          <button type="button" className="btn btn-ghost" onClick={onBack}>
            {t("auth.changeNumber")}
          </button>
        </div>
      </div>
    );
  }

  const maskedTarget = maskTarget(phone);
  const verifying = phase === "verifying";

  return (
    <>
      <button type="button" className="otp-back" onClick={onBack}>
        <ArrowLeft size={16} weight="bold" aria-hidden="true" />
        {t("auth.changeNumber")}
      </button>
      <h1 className="otp-title">{t("auth.otpTitle")}</h1>
      <p className="otp-lead">{t("auth.otpLead")}</p>

      <div
        className="cipher-wrap"
        role="img"
        aria-label={`${t("auth.cipherLabel")}: ${maskedTarget}`}
      >
        <ShieldCheck size={22} weight="duotone" aria-hidden="true" />
        <CipherPhone phone={phone} />
      </div>

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <div className="field">
          <OtpInput
            value={code}
            onChange={handleChange}
            disabled={verifying}
            state={
              inputError ? "error" : verifying ? "success" : "idle"
            }
            inputRef={inputRef}
            labelledBy={t("auth.otpLabel")}
          />
          {inputError ? (
            <p className="field-error" id={errorId} role="alert">
              <WarningCircle size={18} weight="fill" aria-hidden="true" />
              <span>{inputError}</span>
            </p>
          ) : null}
          <span className="sr-only" role="status" aria-live="polite">
            {verifying ? t("auth.verifying") : resent ? t("auth.resent") : ""}
          </span>
        </div>

        <button
          className="btn btn-primary btn-lg btn-block"
          type="submit"
          disabled={verifying}
        >
          {verifying ? (
            <>
              <span className="spinner" aria-hidden="true" />
              {t("auth.verifying")}
            </>
          ) : (
            t("auth.verify")
          )}
        </button>
      </form>

      <div className="otp-actions">
        <span className="otp-timer">
          {resent && cooldown === RESEND_SECONDS ? t("auth.resent") : null}
          {cooldown > 0 ? t("auth.resendIn", { s: cooldown }) : ""}
        </span>
        <button
          type="button"
          className="text-link"
          onClick={handleResend}
          disabled={cooldown > 0 || resending || verifying}
          style={cooldown > 0 || resending || verifying ? { opacity: 0.55, cursor: "not-allowed" } : undefined}
        >
          {resending ? t("auth.resending") : t("auth.resend")}
        </button>
      </div>
    </>
  );
}
