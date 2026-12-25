"use client";

import { useI18n } from "./Providers";
import type { TranslationKey } from "@/lib/i18n";

const STEPS: { key: TranslationKey }[] = [
  { key: "report.step.describe" },
  { key: "report.step.location" },
  { key: "report.step.photos" },
  { key: "report.step.review" },
  { key: "report.step.done" },
];

export function ReportStepper({ current }: { current: number }) {
  const { t } = useI18n();
  return (
    <ol className="stepper" aria-label={t("report.title")}>
      {STEPS.map((step, index) => {
        const state = index < current ? "done" : index === current ? "current" : "upcoming";
        return (
          <li
            key={step.key}
            data-state={state}
            aria-current={state === "current" ? "step" : undefined}
          >
            <span className="stepper-num" aria-hidden="true">
              {index + 1}
            </span>
            <span>{t(step.key)}</span>
            {state === "current" ? (
              <span className="sr-only">
                {t("report.stepProgress", {
                  current: index + 1,
                  total: STEPS.length,
                  label: t(step.key),
                })}
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
