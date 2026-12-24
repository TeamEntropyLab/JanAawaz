"use client";

import Link from "next/link";
import { useI18n } from "./Providers";

interface NotFoundProps {
  title?: string;
  message?: string;
  actionHref?: string;
  actionLabel?: string;
}

export function NotFound({
  title,
  message,
  actionHref = "/",
  actionLabel,
}: NotFoundProps) {
  const { t } = useI18n();

  return (
    <div className="not-found-container">
      <div className="not-found-image">
        <img
          src="/assets/404-error-image.jpeg"
          alt="404 - Not found"
          loading="lazy"
        />
      </div>
      <div className="not-found-content">
        <h1 className="not-found-title">
          {title || t("common.error")}
        </h1>
        {message && (
          <p className="not-found-message">{message}</p>
        )}
        {actionHref && (
          <Link href={actionHref} className="btn btn-primary">
            {actionLabel || t("common.back")}
          </Link>
        )}
      </div>
    </div>
  );
}
