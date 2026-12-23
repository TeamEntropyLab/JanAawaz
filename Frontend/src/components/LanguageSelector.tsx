"use client";

import { useI18n } from "./Providers";
import type { Lang } from "@/lib/types";

const OPTIONS: { value: Lang; label: string; aria: string }[] = [
  { value: "ne", label: "नेपाली", aria: "नेपाली" },
  { value: "en", label: "EN", aria: "English" },
];

export function LanguageSelector({ dark = false }: { dark?: boolean }) {
  const { lang, setLang } = useI18n();
  return (
    <div
      className={dark ? "lang-switch on-dark" : "lang-switch"}
      role="group"
      aria-label="Language / भाषा"
    >
      {OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={lang === option.value}
          aria-label={option.aria}
          lang={option.value}
          onClick={() => setLang(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
