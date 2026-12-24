"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Microphone, Stop, WarningCircle } from "@phosphor-icons/react";
import { transcribeAudio } from "@/lib/api";
import { formatClock } from "@/lib/format";
import { useI18n } from "./Providers";

type Phase = "idle" | "requesting" | "recording" | "processing" | "pending";

export interface RecordedResult {
  transcript: string;
  originalTranscript: string | null;
  pendingProcessing: boolean;
  audio: Blob | null;
  audioKey: string | null;
}

interface VoiceRecorderProps {
  token: string;
  onDone: (result: RecordedResult) => void;
  onTypeInstead: () => void;
}

const BARS = 22;
const SILENT = Array.from({ length: BARS }, () => 0.05);

function pickMime(): { mime: string; ext: string } {
  if (typeof MediaRecorder === "undefined") return { mime: "", ext: "webm" };
  const candidates: { mime: string; ext: string }[] = [
    { mime: "audio/webm;codecs=opus", ext: "webm" },
    { mime: "audio/webm", ext: "webm" },
    { mime: "audio/mp4", ext: "m4a" },
    { mime: "audio/ogg;codecs=opus", ext: "ogg" },
  ];
  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate.mime)) return candidate;
  }
  return { mime: "", ext: "webm" };
}

function micErrorText(error: unknown, t: ReturnType<typeof useI18n>["t"]): string {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError") {
      return t("report.micDenied");
    }
    if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
      return t("report.micPermission");
    }
  }
  return t("report.micUnsupported");
}

export function VoiceRecorder({ token, onDone, onTypeInstead }: VoiceRecorderProps) {
  const { t } = useI18n();
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [levels, setLevels] = useState<number[]>(SILENT);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef(0);
  const chunksRef = useRef<Blob[]>([]);
  const audioBlobRef = useRef<Blob | null>(null);
  const audioKeyRef = useRef<string | null>(null);
  const extRef = useRef("webm");
  const mountedRef = useRef(true);

  const stopMeters = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopStream = useCallback(() => {
    analyserRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    const ctx = audioCtxRef.current;
    audioCtxRef.current = null;
    if (ctx && ctx.state !== "closed") {
      void ctx.close().catch(() => undefined);
    }
  }, []);

  const cleanupAll = useCallback(
    (stopRecorder: boolean) => {
      stopMeters();
      const recorder = recorderRef.current;
      if (recorder) {
        if (stopRecorder) recorder.onstop = null;
        if (recorder.state !== "inactive") {
          try {
            recorder.stop();
          } catch {
            /* already stopped */
          }
        }
        recorder.ondataavailable = null;
        recorderRef.current = null;
      }
      stopStream();
      chunksRef.current = [];
    },
    [stopMeters, stopStream],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cleanupAll(true);
    };
  }, [cleanupAll]);

  const runTranscription = useCallback(
    async (blob: Blob) => {
      if (!mountedRef.current) return;
      setPhase("processing");
      setError(null);
      try {
        const result = await transcribeAudio(token, blob);
        if (!mountedRef.current) return;
        audioKeyRef.current = result.audioKey ?? null;
        if (result.pending_processing && !result.transcript) {
          setPhase("pending");
          return;
        }
        onDone({
          transcript: result.transcript,
          originalTranscript: result.original_transcript ?? result.transcript,
          pendingProcessing: result.pending_processing,
          audio: blob,
          audioKey: result.audioKey ?? null,
        });
      } catch {
        // The model or backend is unavailable. Keep the audio and the complaint,
        // and let the citizen continue. The backend marks this as pending_processing.
        if (!mountedRef.current) return;
        setPhase("pending");
      }
    },
    [onDone, token],
  );

  const startMeters = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser) return;
    const data = new Uint8Array(analyser.fftSize);
    let last = 0;
    const loop = (now: number) => {
      rafRef.current = requestAnimationFrame(loop);
      if (now - last < 70) return;
      last = now;
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i += 1) {
        const value = (data[i] - 128) / 128;
        sum += value * value;
      }
      const rms = Math.sqrt(sum / data.length);
      const level = Math.min(1, Math.max(0.06, rms * 6.5));
      setLevels((previous) => [...previous.slice(1), level]);
    };
    rafRef.current = requestAnimationFrame(loop);
  }, []);

  async function startRecording() {
    setError(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setError(t("report.micUnsupported"));
      return;
    }

    setPhase("requesting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;

      const AudioCtor: typeof AudioContext | undefined =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtor) {
        const ctx = new AudioCtor();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.7;
        source.connect(analyser);
        analyserRef.current = analyser;
      }

      const { mime, ext } = pickMime();
      extRef.current = ext;
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      audioBlobRef.current = null;
      audioKeyRef.current = null;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        stopMeters();
        stopStream();
        recorderRef.current = null;
        const type = chunksRef.current[0]?.type || recorder.mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type });
        chunksRef.current = [];
        audioBlobRef.current = blob;
        setLevels(SILENT);
        if (mountedRef.current) void runTranscription(blob);
      };

      recorderRef.current = recorder;
      recorder.start();
      startedAtRef.current = performance.now();
      setElapsed(0);
      setLevels(SILENT);
      setPhase("recording");
      startMeters();
      timerRef.current = window.setInterval(() => {
        setElapsed(Math.floor((performance.now() - startedAtRef.current) / 1000));
      }, 250);
    } catch (err) {
      stopMeters();
      stopStream();
      recorderRef.current = null;
      if (mountedRef.current) {
        setError(micErrorText(err, t));
        setPhase("idle");
      }
    }
  }

  function finishRecording() {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === "inactive") return;
    stopMeters();
    setPhase("processing");
    recorder.stop();
  }

  function cancelRecording() {
    cleanupAll(true);
    audioBlobRef.current = null;
    setLevels(SILENT);
    setElapsed(0);
    setPhase("idle");
  }

  function retryTranscription() {
    const blob = audioBlobRef.current;
    if (blob) void runTranscription(blob);
  }

  function continueWithoutTranscript() {
    onDone({
      transcript: "",
      originalTranscript: null,
      pendingProcessing: true,
      audio: audioBlobRef.current,
      audioKey: audioKeyRef.current,
    });
  }

  if (phase === "processing") {
    return (
      <div className="recorder">
        <div className="verify-state" role="status" aria-live="polite">
          <span className="spinner spinner-lg" style={{ color: "var(--teal)" }} aria-hidden="true" />
          <p className="rec-status">{t("report.processing")}</p>
          <p className="rec-hint">{t("report.processingHint")}</p>
        </div>
      </div>
    );
  }

  if (phase === "pending") {
    return (
      <div className="recorder">
        <div className="note note-warn rec-error" role="status">
          <WarningCircle size={20} weight="fill" aria-hidden="true" />
          <div>
            <strong style={{ display: "block", marginBottom: 2 }}>
              {t("report.transcribeFailedTitle")}
            </strong>
            <span>{t("report.transcribeFailedText")}</span>
          </div>
        </div>
        <div className="rec-actions">
          {audioBlobRef.current ? (
            <button type="button" className="btn btn-secondary" onClick={retryTranscription}>
              {t("report.retryTranscribe")}
            </button>
          ) : null}
          <button type="button" className="btn btn-primary" onClick={continueWithoutTranscript}>
            {t("report.continueWithText")}
          </button>
        </div>
        <button type="button" className="text-link" onClick={cancelRecording}>
          {t("report.cancelRec")}
        </button>
      </div>
    );
  }

  const recording = phase === "recording";
  const requesting = phase === "requesting";

  return (
    <div className="recorder">
      <button
        type="button"
        className="mic-button"
        data-recording={recording ? "true" : "false"}
        disabled={requesting}
        aria-label={recording ? t("report.finish") : t("report.mic")}
        onClick={recording ? finishRecording : startRecording}
      >
        <span className="mic-ring" aria-hidden="true" />
        {recording ? (
          <Microphone size={40} weight="fill" aria-hidden="true" />
        ) : requesting ? (
          <span className="spinner spinner-lg" aria-hidden="true" />
        ) : (
          <Microphone size={40} weight="fill" aria-hidden="true" />
        )}
      </button>

      {recording ? (
        <>
          <p className="rec-status" role="status" aria-live="polite">
            {t("report.micSpeakNow")}
          </p>
          <span className="rec-timer" aria-label={`${t("report.micRecording")} ${formatClock(elapsed)}`}>
            {formatClock(elapsed)}
          </span>
          <div className="waveform" aria-hidden="true">
            {levels.map((level, index) => (
              <span
                key={index}
                className="wave-bar"
                style={{ height: `${Math.round(4 + level * 48)}px` }}
              />
            ))}
          </div>
          <div className="rec-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={finishRecording}>
              <Stop size={18} weight="fill" aria-hidden="true" />
              {t("report.finish")}
            </button>
            <button type="button" className="btn btn-secondary btn-lg" onClick={cancelRecording}>
              {t("report.cancelRec")}
            </button>
          </div>
        </>
      ) : (
        <>
          <div>
            <p className="rec-status">
              {requesting ? t("report.micRequesting") : t("report.mic")}
            </p>
            <p className="rec-hint" style={{ marginTop: 6 }}>
              {t("report.micHint")}
            </p>
          </div>

          {error ? (
            <p className="note note-error rec-error" role="alert">
              <WarningCircle size={20} weight="fill" aria-hidden="true" />
              <span>{error}</span>
            </p>
          ) : null}

          <button
            type="button"
            className="text-link"
            onClick={onTypeInstead}
            disabled={requesting}
          >
            {t("report.typeInstead")}
          </button>
        </>
      )}
    </div>
  );
}
