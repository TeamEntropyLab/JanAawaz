"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, X } from "@phosphor-icons/react";
import { getCitizenPhoto } from "@/lib/api";
import type { ComplaintPhoto } from "@/lib/types";
import { useI18n } from "./Providers";

interface PreviewSource {
  id: string;
  url: string;
  alt?: string;
}

interface CitizenPhotoGridProps {
  label: string;
  /** Local preview URLs (used in Review & SubmitSuccess before reloading). */
  previews?: PreviewSource[];
  /** Saved complaint photo metadata (loaded via authenticated citizen photo route). */
  token?: string | null;
  photos?: ComplaintPhoto[];
  compact?: boolean;
}

export function CitizenPhotoGrid({
  label,
  previews,
  token,
  photos,
  compact = false,
}: CitizenPhotoGridProps) {
  const { t } = useI18n();
  const [loadedUrls, setLoadedUrls] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const [active, setActive] = useState<number | null>(null);

  const remotePhotos = previews ? [] : (photos ?? []);
  const photoSignature = remotePhotos.map((p) => p.id).join(",");

  useEffect(() => {
    if (!token || !remotePhotos.length) {
      setLoadedUrls({});
      setFailed({});
      return;
    }
    let cancelled = false;
    const created: string[] = [];
    setFailed({});
    Promise.allSettled(
      remotePhotos.map(async (photo) => {
        const blob = await getCitizenPhoto(token, photo.id);
        const url = URL.createObjectURL(blob);
        created.push(url);
        return [photo.id, url] as const;
      }),
    ).then((results) => {
      if (cancelled) return;
      const nextUrls: Record<string, string> = {};
      const nextFailed: Record<string, boolean> = {};
      results.forEach((result, index) => {
        const id = remotePhotos[index].id;
        if (result.status === "fulfilled") {
          nextUrls[id] = result.value[1];
        } else {
          nextFailed[id] = true;
        }
      });
      setLoadedUrls(nextUrls);
      setFailed(nextFailed);
    });
    return () => {
      cancelled = true;
      created.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [token, photoSignature]); // eslint-disable-line react-hooks/exhaustive-deps

  const items: { id: string; url?: string; failed?: boolean; alt: string }[] = previews
    ? previews.map((p, index) => ({
        id: p.id,
        url: p.url,
        alt: p.alt || `${t("report.photoPreviewAlt")} ${index + 1}`,
      }))
    : remotePhotos.map((p, index) => ({
        id: p.id,
        url: loadedUrls[p.id],
        failed: failed[p.id],
        alt: `${t("report.photoPreviewAlt")} ${index + 1}`,
      }));

  useEffect(() => {
    if (active === null || !items.length) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActive(null);
      if (event.key === "ArrowLeft") {
        setActive((index) => (index === null ? null : (index - 1 + items.length) % items.length));
      }
      if (event.key === "ArrowRight") {
        setActive((index) => (index === null ? null : (index + 1) % items.length));
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [active, items.length]);

  if (!items.length) return null;

  return (
    <>
      <div
        className={compact ? "staff-photo-grid citizen-photo-grid-compact" : "staff-photo-grid"}
        aria-label={label}
      >
        {items.map((item, index) => (
          <button
            type="button"
            className="staff-photo-thumb"
            key={item.id}
            onClick={() => {
              if (item.url) setActive(index);
            }}
            aria-label={`${t("report.photoEnlarge")} ${index + 1}`}
            disabled={!item.url}
          >
            {item.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.url} alt={item.alt} />
            ) : item.failed ? (
              <span role="status">{t("report.photoUnavailable")}</span>
            ) : (
              <span role="status">{t("common.loading")}</span>
            )}
          </button>
        ))}
      </div>
      {active !== null && items[active] && typeof document !== "undefined"
        ? createPortal(
            <div
              className="photo-modal"
              role="dialog"
              aria-modal="true"
              aria-label={label}
              onClick={(event) => {
                if (event.target === event.currentTarget) setActive(null);
              }}
            >
              <button
                type="button"
                className="photo-modal-close"
                onClick={() => setActive(null)}
                aria-label={t("report.photoClose")}
              >
                <X size={22} weight="bold" aria-hidden="true" />
              </button>
              {items.length > 1 ? (
                <button
                  type="button"
                  className="photo-modal-prev"
                  onClick={() => setActive((active - 1 + items.length) % items.length)}
                  aria-label={t("report.photoPrev")}
                >
                  <ArrowLeft size={22} weight="bold" aria-hidden="true" />
                </button>
              ) : null}
              {items[active].url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={items[active].url} alt={items[active].alt} />
              ) : null}
              {items.length > 1 ? (
                <button
                  type="button"
                  className="photo-modal-next"
                  onClick={() => setActive((active + 1) % items.length)}
                  aria-label={t("report.photoNext")}
                >
                  <ArrowRight size={22} weight="bold" aria-hidden="true" />
                </button>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
