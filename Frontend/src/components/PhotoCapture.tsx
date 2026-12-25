"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { Camera, Trash, ArrowClockwise, WarningCircle } from "@phosphor-icons/react";
import { ApiError, deleteDraftPhoto, uploadComplaintPhoto } from "@/lib/api";
import { useI18n } from "./Providers";

export interface PhotoItem {
  localId: string;
  photoId?: string;
  previewUrl: string;
  progress: number;
  status: "uploading" | "uploaded" | "error";
  error?: string;
  file?: Blob;
  filename?: string;
}

export function PhotoCapture({
  token,
  items,
  onItemsChange,
}: {
  token: string;
  items: PhotoItem[];
  onItemsChange: Dispatch<SetStateAction<PhotoItem[]>>;
}) {
  const { t } = useI18n();
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const photoCountRef = useRef<number>(items.length);

  useEffect(() => {
    photoCountRef.current = items.length;
  }, [items.length]);

  useEffect(() => {
    if (!cameraOpen || !streamRef.current || !videoRef.current) return;
    const video = videoRef.current;
    video.srcObject = streamRef.current;
    void video.play().catch(() => {
      setCameraError(t("report.photoCameraPermission"));
    });
  }, [cameraOpen, t]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraOpen(false);
  }

  async function startCamera() {
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      cameraInputRef.current?.click();
      return;
    }
    if (window.location.protocol !== "https:" && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") {
      setCameraError(t("report.photoCameraSecure"));
      cameraInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
    } catch {
      setCameraError(t("report.photoCameraPermission"));
    }
  }

  async function takeCameraPhoto() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) return;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.82));
    if (!blob) return;
    const file = new File([blob], `complaint-${Date.now()}.jpg`, { type: "image/jpeg" });
    stopCamera();
    await handleFiles([file]);
  }

  async function compress(file: File): Promise<Blob> {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image processing is unavailable.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Could not compress photo.")),
        "image/jpeg", 0.82);
    });
  }

  async function upload(item: PhotoItem) {
    if (!item.file || !item.filename) return;
    onItemsChange((current) => current.map((photo) =>
      photo.localId === item.localId ? { ...photo, status: "uploading", progress: 0, error: undefined } : photo));
    try {
      const uploaded = await uploadComplaintPhoto(token, item.file, item.filename, (progress) => {
        onItemsChange((current) => current.map((photo) =>
          photo.localId === item.localId ? { ...photo, progress } : photo));
      });
      onItemsChange((current) => current.map((photo) =>
        photo.localId === item.localId
          ? { ...photo, photoId: uploaded.id, status: "uploaded", progress: 100 }
          : photo));
    } catch (err) {
      const detail = err instanceof ApiError && err.detail ? err.detail : t("report.photoUploadError");
      onItemsChange((current) => current.map((photo) =>
        photo.localId === item.localId
          ? { ...photo, status: "error", error: detail }
          : photo));
    }
  }

  async function handleFiles(files: FileList | File[] | null) {
    if (!files?.length) return;
    const available = 3 - photoCountRef.current;
    const selected = Array.from(files).slice(0, Math.max(0, available));
    photoCountRef.current += selected.length;
    for (const file of selected) {
      const localId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const previewUrl = URL.createObjectURL(file);
      let blob: Blob = file;
      try {
        blob = await compress(file);
      } catch {
        blob = file;
      }
      const item: PhotoItem = {
        localId,
        previewUrl,
        progress: 0,
        status: "uploading",
        file: blob,
        filename: file.name || "complaint-photo.jpg",
      };
      onItemsChange((current) => [...current, item]);
      void upload(item);
    }
  }

  async function remove(item: PhotoItem) {
    if (item.photoId) {
      try {
        await deleteDraftPhoto(token, item.photoId);
      } catch {
        // A failed remove leaves the server draft orphaned; the submission is not blocked.
      }
    }
    URL.revokeObjectURL(item.previewUrl);
    photoCountRef.current = Math.max(0, photoCountRef.current - 1);
    onItemsChange((current) => current.filter((photo) => photo.localId !== item.localId));
  }

  return (
    <div className="photo-capture">
      <input
        ref={cameraInputRef}
        className="photo-input"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        onChange={(event) => {
          void handleFiles(event.target.files);
          event.target.value = "";
        }}
      />
      <input
        ref={galleryInputRef}
        className="photo-input"
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        multiple
        onChange={(event) => {
          void handleFiles(event.target.files);
          event.target.value = "";
        }}
      />
      {items.length < 3 ? (
        <div className="photo-actions">
          <button type="button" className="btn btn-secondary" onClick={() => void startCamera()}>
            <Camera size={18} weight="bold" aria-hidden="true" />
            {t("report.photoTakeCamera")}
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => galleryInputRef.current?.click()}>
            {t("report.photoChooseGallery")}
          </button>
        </div>
      ) : null}
      <p className="field-hint">{t("report.photoLimit")}</p>
      {cameraError ? (
        <p className="note note-error" role="alert">{cameraError}</p>
      ) : null}
      {cameraOpen ? (
        <div className="camera-modal" role="dialog" aria-modal="true" aria-label={t("report.photoCameraTitle")}>
          {/* Live camera preview is only used locally and is never uploaded before capture. */}
          <video ref={videoRef} className="camera-preview" autoPlay playsInline muted />
          <div className="camera-actions">
            <button type="button" className="btn btn-ghost" onClick={stopCamera}>
              {t("common.cancel")}
            </button>
            <button type="button" className="camera-shutter" onClick={() => void takeCameraPhoto()} aria-label={t("report.photoTakeCamera")} />
          </div>
        </div>
      ) : null}
      {items.length ? (
        <div className="photo-grid" aria-live="polite">
          {items.map((photo) => (
            <div className="photo-preview" key={photo.localId}>
              {/* Preview stays local; staff uses the authenticated backend stream. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.previewUrl} alt={t("report.photoPreviewAlt")} />
              {photo.status === "uploading" ? (
                <div className="photo-progress" role="status">
                  <span>{t("report.photoUploading")} {photo.progress}%</span>
                  <div className="photo-progress-track">
                    <span style={{ width: `${photo.progress}%` }} />
                  </div>
                </div>
              ) : null}
              {photo.status === "error" ? (
                <div className="note note-error" role="alert">
                  <WarningCircle size={16} weight="fill" aria-hidden="true" />
                  <span>{photo.error}</span>
                </div>
              ) : null}
              <div className="photo-preview-actions">
                {photo.status === "error" ? (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void upload(photo)}>
                    <ArrowClockwise size={16} aria-hidden="true" />
                    {t("common.retry")}
                  </button>
                ) : null}
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => void remove(photo)}>
                  <Trash size={16} aria-hidden="true" />
                  {t("report.photoRemove")}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
