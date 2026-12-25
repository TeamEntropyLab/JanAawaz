"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Image as ImageIcon,
  MapPin,
  PencilSimple,
  WarningCircle,
} from "@phosphor-icons/react";
import { CitizenPhotoGrid } from "@/components/CitizenPhotoGrid";
import { DuplicateCheck, type DuplicateSelection } from "@/components/DuplicateCheck";
import { LocationPicker, type LocationErrors } from "@/components/LocationPicker";
import { ReportStepper } from "@/components/ReportStepper";
import { SubmitSuccess } from "@/components/SubmitSuccess";
import { TranscriptEditor } from "@/components/TranscriptEditor";
import { VoiceRecorder, type RecordedResult } from "@/components/VoiceRecorder";
import { PhotoCapture, type PhotoItem } from "@/components/PhotoCapture";
import { useAuth, useI18n } from "@/components/Providers";
import { ApiError, submitComplaint } from "@/lib/api";
import type { LocationValue, SubmitResult } from "@/lib/types";

type Step = "describe" | "location" | "photos" | "review" | "done";
type DescribeMode = "record" | "transcript";

const STEP_INDEX: Record<Step, number> = {
  describe: 0,
  location: 1,
  photos: 2,
  review: 3,
  done: 4,
};

const EMPTY_LOCATION: LocationValue = {
  address: "",
  municipality: "",
  ward: "",
  lat: null,
  lng: null,
};

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export default function ReportPage() {
  const { t } = useI18n();
  const { token } = useAuth();

  const [step, setStep] = useState<Step>("describe");
  const [mode, setMode] = useState<DescribeMode>("record");

  const [transcript, setTranscript] = useState("");
  const [originalTranscript, setOriginalTranscript] = useState<string | null>(null);
  const [pendingProcessing, setPendingProcessing] = useState(false);
  const [hasAudio, setHasAudio] = useState(false);
  const [audioKey, setAudioKey] = useState<string | null>(null);
  const [transcriptError, setTranscriptError] = useState<string | null>(null);

  const [location, setLocation] = useState<LocationValue>(EMPTY_LOCATION);
  const [locationErrors, setLocationErrors] = useState<LocationErrors>({});

  const [duplicateSelection, setDuplicateSelection] = useState<DuplicateSelection | null>(null);
  const [photoItems, setPhotoItems] = useState<PhotoItem[]>([]);
  const photoItemsRef = useRef<PhotoItem[]>([]);
  photoItemsRef.current = photoItems;

  const photoIds = useMemo(
    () =>
      photoItems
        .filter((item) => item.status === "uploaded" && item.photoId)
        .map((item) => item.photoId as string),
    [photoItems],
  );

  const photoPreviews = useMemo(
    () =>
      photoItems
        .filter((item) => item.status !== "error")
        .map((item) => ({ id: item.localId, url: item.previewUrl })),
    [photoItems],
  );

  useEffect(() => {
    return () => {
      photoItemsRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, []);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [resultPending, setResultPending] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [step]);

  function handleRecorded(recorded: RecordedResult) {
    setTranscript(recorded.transcript);
    setOriginalTranscript(recorded.originalTranscript);
    setPendingProcessing(recorded.pendingProcessing);
    setHasAudio(recorded.audio !== null);
    setAudioKey(recorded.audioKey);
    setTranscriptError(null);
    setMode("transcript");
  }

  function handleTypeInstead() {
    setOriginalTranscript(null);
    setPendingProcessing(false);
    setHasAudio(false);
    setAudioKey(null);
    setTranscriptError(null);
    setMode("transcript");
  }

  function handleRetake() {
    setTranscript("");
    setOriginalTranscript(null);
    setPendingProcessing(false);
    setHasAudio(false);
    setAudioKey(null);
    setTranscriptError(null);
    setMode("record");
  }

  function handleTranscriptContinue() {
    // A stored recording can be submitted even without a transcript.
    if (!transcript.trim() && !(pendingProcessing && audioKey)) {
      setTranscriptError(t("report.transcriptRequired"));
      return;
    }
    setTranscriptError(null);
    setStep("location");
  }

  function handleLocationContinue() {
    const errors: LocationErrors = {};
    if (location.lat === null || location.lng === null) errors.pin = t("report.locationRequired");
    setLocationErrors(errors);
    if (Object.keys(errors).length > 0) return;
    setStep("photos");
  }

  const handleSubmit = useCallback(async () => {
    if (!token || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const submitted = await submitComplaint(token, {
        transcript: transcript.trim(),
        originalTranscript,
        pendingProcessing,
        audioKey,
        address: location.address.trim(),
        municipality: location.municipality.trim(),
        ward: location.ward.trim(),
        lat: location.lat,
        lng: location.lng,
        locationSource: location.source ?? "map_pin",
        duplicateChoice: duplicateSelection?.choice ?? null,
        duplicateId: duplicateSelection?.id ?? null,
        photoIds,
      });
      setResult(submitted);
      setResultPending(Boolean(submitted.processing_pending ?? pendingProcessing));
      setStep("done");
    } catch (error) {
      if (error instanceof ApiError) {
        if (
          error.code === "network" ||
          error.code === "timeout" ||
          error.code === "backend_unavailable" ||
          error.code === "server"
        ) {
          setSubmitError(t("report.submitErrorText"));
        } else if (error.detail) {
          setSubmitError(error.detail);
        } else {
          setSubmitError(t("report.submitErrorText"));
        }
      } else {
        setSubmitError(t("report.submitErrorText"));
      }
    } finally {
      setSubmitting(false);
    }
  }, [
    audioKey,
    duplicateSelection,
    location,
    originalTranscript,
    pendingProcessing,
    photoIds,
    submitting,
    t,
    token,
    transcript,
  ]);

  if (!token) return null;

  if (step === "done" && result) {
    return (
      <div className="wizard">
        <SubmitSuccess
          result={result}
          pendingProcessing={resultPending}
          location={location}
          photoPreviews={photoPreviews}
        />
      </div>
    );
  }

  return (
    <div className="wizard">
      <div style={{ marginBottom: 20 }}>
        <Link className="back-link" href="/app">
          <ArrowLeft size={16} weight="bold" aria-hidden="true" />
          {t("success.backDashboard")}
        </Link>
      </div>

      <h1 className="page-title" style={{ marginBottom: 24 }}>
        {t("report.title")}
      </h1>

      <ReportStepper current={STEP_INDEX[step]} />

      <div className="wizard-card">
        {step === "describe" && mode === "record" ? (
          <div className="wizard-step">
            <div className="wizard-step-head">
              <h2>{t("report.describeTitle")}</h2>
              <p>{t("report.describeLead")}</p>
            </div>
            <VoiceRecorder
              token={token}
              onDone={handleRecorded}
              onTypeInstead={handleTypeInstead}
            />
          </div>
        ) : null}

        {step === "describe" && mode === "transcript" ? (
          <TranscriptEditor
            transcript={transcript}
            originalTranscript={originalTranscript}
            pendingProcessing={pendingProcessing}
            hasAudio={hasAudio}
            error={transcriptError}
            onChange={(value) => {
              setTranscript(value);
              if (transcriptError) setTranscriptError(null);
            }}
            onContinue={handleTranscriptContinue}
            onRetake={handleRetake}
          />
        ) : null}

        {step === "location" ? (
          <div className="wizard-step">
            <div className="wizard-step-head">
              <h2>{t("report.locationTitle")}</h2>
              <p>{t("report.locationLead")}</p>
            </div>

            <LocationPicker
              value={location}
              onChange={(next) => {
                setLocation(next);
                if (Object.keys(locationErrors).length > 0) setLocationErrors({});
              }}
              errors={locationErrors}
            />

            <div className="wizard-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setMode("transcript");
                  setStep("describe");
                }}
              >
                <ArrowLeft size={16} weight="bold" aria-hidden="true" />
                {t("common.back")}
              </button>
              <span className="spacer" />
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={handleLocationContinue}
              >
                {t("report.continueReview")}
                <ArrowRight size={18} weight="bold" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}

        {step === "photos" ? (
          <div className="wizard-step">
            <div className="wizard-step-head">
              <h2>{t("report.photosTitle")}</h2>
              <p>{t("report.photosLead")}</p>
            </div>
            <PhotoCapture
              token={token}
              items={photoItems}
              onItemsChange={setPhotoItems}
            />
            <div className="wizard-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setStep("location")}>
                <ArrowLeft size={16} weight="bold" aria-hidden="true" />
                {t("common.back")}
              </button>
              <span className="spacer" />
              <button type="button" className="btn btn-primary btn-lg" onClick={() => setStep("review")}>
                {t("report.continueReview")}
                <ArrowRight size={18} weight="bold" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}

        {step === "review" ? (
          <div className="wizard-step">
            <div className="wizard-step-head">
              <h2>{t("report.reviewTitle")}</h2>
              <p>{t("report.reviewLead")}</p>
            </div>

            <section aria-labelledby="review-transcript-heading">
              <div className="dash-section-head">
                <h3 id="review-transcript-heading" style={{ fontSize: "var(--text-lg)" }}>
                  {t("report.reviewTranscriptLabel")}
                </h3>
                <button
                  type="button"
                  className="text-link"
                  onClick={() => {
                    setMode("transcript");
                    setStep("describe");
                  }}
                >
                  <PencilSimple size={16} aria-hidden="true" />
                  {t("report.editTranscript")}
                </button>
              </div>
              <p style={{ whiteSpace: "pre-wrap", lineHeight: 1.7 }}>
                {transcript || t("report.reviewStatusPending")}
              </p>
              {pendingProcessing ? (
                <p className="note note-warn" role="status" style={{ marginTop: 12 }}>
                  <WarningCircle size={18} weight="fill" aria-hidden="true" />
                  <span>{t("report.processingPendingNote")}</span>
                </p>
              ) : null}
            </section>

            <section
              aria-labelledby="review-location-heading"
              style={{ marginTop: 24, paddingTop: 24, borderTop: "1px solid var(--line)" }}
            >
              <div className="dash-section-head">
                <h3 id="review-location-heading" style={{ fontSize: "var(--text-lg)" }}>
                  {t("report.reviewLocationLabel")}
                </h3>
                <button
                  type="button"
                  className="text-link"
                  onClick={() => setStep("location")}
                >
                  <MapPin size={16} aria-hidden="true" />
                  {t("report.editLocation")}
                </button>
              </div>
              <p style={{ fontWeight: 600 }}>{location.address}</p>
              <p style={{ color: "var(--ink-2)", marginTop: 2 }}>
                {location.municipality}
                {location.municipality && location.ward ? " · " : ""}
                {location.ward ? `${t("report.wardLabel")} ${location.ward}` : ""}
              </p>
              {location.lat !== null && location.lng !== null ? (
                <p className="field-hint" style={{ marginTop: 4 }}>
                  {location.lat.toFixed(5)}, {location.lng.toFixed(5)}
                </p>
              ) : null}
            </section>

            <section
              aria-labelledby="review-photos-heading"
              style={{ marginTop: 24, paddingTop: 24, borderTop: "1px solid var(--line)" }}
            >
              <div className="dash-section-head">
                <h3 id="review-photos-heading" style={{ fontSize: "var(--text-lg)" }}>
                  {t("report.reviewPhotosLabel")}
                </h3>
                <button
                  type="button"
                  className="text-link"
                  onClick={() => setStep("photos")}
                >
                  <ImageIcon size={16} aria-hidden="true" />
                  {t("report.editPhotos")}
                </button>
              </div>
              {photoPreviews.length ? (
                <CitizenPhotoGrid
                  label={t("report.reviewPhotosLabel")}
                  previews={photoPreviews}
                />
              ) : (
                <p className="field-hint">{t("report.noPhotosAdded")}</p>
              )}
            </section>

            <DuplicateCheck
              token={token}
              transcript={transcript}
              location={location}
              selected={duplicateSelection}
              onChange={setDuplicateSelection}
            />

            {submitError ? (
              <div className="note note-error" role="alert" style={{ marginTop: 24 }}>
                <WarningCircle size={20} weight="fill" aria-hidden="true" />
                <div>
                  <strong style={{ display: "block", marginBottom: 2 }}>
                    {t("report.submitErrorTitle")}
                  </strong>
                  <span>{submitError}</span>
                </div>
              </div>
            ) : null}

            <div className="wizard-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setStep("photos")}
                disabled={submitting}
              >
                <ArrowLeft size={16} weight="bold" aria-hidden="true" />
                {t("common.back")}
              </button>
              <span className="spacer" />
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={handleSubmit}
                disabled={submitting}
              >
                {submitting ? (
                  <>
                    <span className="spinner" aria-hidden="true" />
                    {t("report.submitting")}
                  </>
                ) : (
                  t("report.submit")
                )}
              </button>
            </div>
            <p className="field-hint" style={{ marginTop: 12 }}>
              {t("report.unsavedNote")}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
