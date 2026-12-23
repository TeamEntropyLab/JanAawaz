import type { Lang } from "./types";

const LOCALES: Record<Lang, string> = {
  en: "en-GB",
  ne: "ne-NP",
};

export function formatDateTime(value: string | null | undefined, lang: Lang): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  try {
    return new Intl.DateTimeFormat(LOCALES[lang], {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      numberingSystem: "latn",
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

export function formatDate(value: string | null | undefined, lang: Lang): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  try {
    return new Intl.DateTimeFormat(LOCALES[lang], {
      day: "numeric",
      month: "short",
      year: "numeric",
      numberingSystem: "latn",
    }).format(date);
  } catch {
    return date.toLocaleDateString();
  }
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function formatPercent(part: number, whole: number): string {
  if (!whole) return "0%";
  return `${Math.round((part / whole) * 100)}%`;
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  // Keep the last 4 digits out of the visible mask; the requested visual is a cipher mask.
  return digits.slice(0, 2) + "##########".slice(0, Math.max(0, digits.length - 2));
}

export function initialsFromPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.slice(-2) || "JA";
}
