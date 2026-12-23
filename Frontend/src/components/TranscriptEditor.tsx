"use client";

import { useEffect, useRef } from "react";
import { ArrowRight, ArrowCounterClockwise, WarningCircle } from "@phosphor-icons/react";
import { useI18n } from "./Providers";

interface TranscriptEditorProps {
  transcript: string;
  originalTranscript: string | null;
  pendingProcessing: boolean;
  hasAudio: boolean;
  error: string | null;
  onChange: (value: string) => void;
  onContinue: () => void;
  onRetake: () => void;
}

export function TranscriptEditor({
  transcript,
  originalTranscript,
  pendingProcessing,
  hasAudio,
  error,
  onChange,
  onContinue,
  onRetake,
}: TranscriptEditorProps) {
  const { t } = useI18n();
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (error) textareaRef.current?.focus();
  }, [error]);

  return (
    <div className="wizard-step">
      <div className="wizard-step-head">
        <h2>{t("report.typeTitle")}</h2>
        <p>{t("report.typeLead")}</p>
      </div>

      {pendingProcessing ? (
        <p className="note note-warn transcript-pending" role="status">
          <WarningCircle size={18} weight="fill" aria-hidden="true" />
          <span>{t("report.transcribeFailedText")}</span>
        </p>
      ) : null}

      <div className="field">
        <label className="field-label" htmlFor="transcript-input">
          {t("report.transcriptLabel")}
        </label>
        <textarea
          ref={textareaRef}
          id="transcript-input"
          className="input"
          value={transcript}
          placeholder={t("report.transcriptPlaceholder")}
          aria-describedby="transcript-hint"
          aria-invalid={Boolean(error)}
          onChange={(event) => onChange(event.target.value)}
        />
        <p className="field-hint" id="transcript-hint">
          {t("report.transcriptHint")}
        </p>
        <div className="transcript-meta">
          <span>{transcript.length.toString()}</span>
          {originalTranscript !== null ? (
            <span>{pendingProcessing ? t("report.reviewStatusPending") : t("report.reviewStatusReady")}</span>
          ) : (
            <span>{t("report.noAudioNote")}</span>
          )}
        </div>
        {error ? (
          <p className="field-error" role="alert">
            <WarningCircle size={18} weight="fill" aria-hidden="true" />
            <span>{error}</span>
          </p>
        ) : null}
      </div>

      <div className="wizard-actions">
        <button type="button" className="btn btn-secondary" onClick={onRetake}>
          <ArrowCounterClockwise size={18} aria-hidden="true" />
          {t("report.retake")}
        </button>
        <span className="spacer" />
        <button type="button" className="btn btn-primary btn-lg" onClick={onContinue}>
          {t("report.continue")}
          <ArrowRight size={18} weight="bold" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
