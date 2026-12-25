"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X, ArrowLeft, ArrowRight } from "@phosphor-icons/react";
import { getOfficerPhoto, type PhotoReference } from "@/lib/officer-api";

export function PhotoGallery({
  token,
  reportId,
  photos,
}: {
  token: string;
  reportId: string;
  photos: PhotoReference[];
}) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const [active, setActive] = useState<number | null>(null);
  const photoSignature = photos.map((photo) => photo.id).join(",");

  useEffect(() => {
    let cancelled = false;
    const created: string[] = [];
    setFailed({});
    Promise.allSettled(photos.map(async (photo) => {
      const blob = await getOfficerPhoto(token, photo.id);
      const url = URL.createObjectURL(blob);
      created.push(url);
      return [photo.id, url] as const;
    })).then((results) => {
      if (cancelled) return;
      const nextUrls: Record<string, string> = {};
      const nextFailed: Record<string, boolean> = {};
      results.forEach((result, index) => {
        const photoId = photos[index].id;
        if (result.status === "fulfilled") {
          nextUrls[photoId] = result.value[1];
        } else {
          nextFailed[photoId] = true;
        }
      });
      setUrls(nextUrls);
      setFailed(nextFailed);
    });
    return () => {
      cancelled = true;
      created.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [token, photoSignature]); // Queue refreshes do not reload unchanged photos.

  useEffect(() => {
    if (active === null) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActive(null);
      if (event.key === "ArrowLeft") setActive((index) => index === null ? null : (index - 1 + photos.length) % photos.length);
      if (event.key === "ArrowRight") setActive((index) => index === null ? null : (index + 1) % photos.length);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [active, photos.length]);

  if (!photos.length) return null;
  return (
    <>
      <div className="staff-photo-grid" aria-label={`Photos for ${reportId}`}>
        {photos.map((photo, index) => (
          <button
            type="button"
            className="staff-photo-thumb"
            key={photo.id}
            onClick={() => setActive(index)}
            aria-label={`Enlarge photo ${index + 1} of report ${reportId}`}
          >
            {urls[photo.id] ? (
              // Staff-only blob URL loaded from the authenticated backend stream.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={urls[photo.id]} alt={`Photo ${index + 1} for report ${reportId}`} />
            ) : failed[photo.id] ? (
              <span role="status">Photo unavailable</span>
            ) : (
              <span role="status">Loading photo…</span>
            )}
          </button>
        ))}
      </div>
      {active !== null && typeof document !== "undefined"
        ? createPortal(
            <div
              className="photo-modal"
              role="dialog"
              aria-modal="true"
              aria-label={`Photo for ${reportId}`}
              onClick={(event) => {
                if (event.target === event.currentTarget) setActive(null);
              }}
            >
              <button type="button" className="photo-modal-close" onClick={() => setActive(null)} aria-label="Close photo">
                <X size={22} weight="bold" aria-hidden="true" />
              </button>
              {photos.length > 1 ? (
                <button type="button" className="photo-modal-prev" onClick={() => setActive((active - 1 + photos.length) % photos.length)} aria-label="Previous photo">
                  <ArrowLeft size={22} weight="bold" aria-hidden="true" />
                </button>
              ) : null}
              {urls[photos[active].id] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={urls[photos[active].id]} alt={`Enlarged photo ${active + 1} for report ${reportId}`} />
              ) : null}
              {photos.length > 1 ? (
                <button type="button" className="photo-modal-next" onClick={() => setActive((active + 1) % photos.length)} aria-label="Next photo">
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
