"use client";

import { useI18n } from "./Providers";

export function TrackIntro() {
  const { t } = useI18n();
  return (
    <>
      <h1 className="page-title">{t("track.title")}</h1>
      <p className="page-lead">{t("track.lead")}</p>
    </>
  );
}
