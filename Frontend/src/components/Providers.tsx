"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { isLang, translate, type TranslationKey } from "@/lib/i18n";
import type { Lang } from "@/lib/types";

/* ---------------- Language ---------------- */

interface I18nValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nValue | null>(null);
const LANG_KEY = "ja_lang";

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(LANG_KEY);
      if (isLang(stored)) setLangState(stored);
    } catch {
      /* storage can be blocked; the default language still works */
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      window.localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* ignore */
    }
  }, [lang]);

  const setLang = useCallback((next: Lang) => setLangState(next), []);
  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) => translate(lang, key, vars),
    [lang],
  );

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside I18nProvider");
  return value;
}

/* ---------------- Auth ---------------- */

interface AuthValue {
  token: string | null;
  phone: string | null;
  ready: boolean;
  signIn: (token: string, phone: string) => void;
  signOut: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);
const TOKEN_KEY = "ja_token";
const PHONE_KEY = "ja_phone";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [phone, setPhone] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      setToken(window.localStorage.getItem(TOKEN_KEY));
      setPhone(window.localStorage.getItem(PHONE_KEY));
    } catch {
      /* ignore */
    }
    setReady(true);
  }, []);

  const signIn = useCallback((nextToken: string, nextPhone: string) => {
    setToken(nextToken);
    setPhone(nextPhone);
    try {
      window.localStorage.setItem(TOKEN_KEY, nextToken);
      window.localStorage.setItem(PHONE_KEY, nextPhone);
    } catch {
      /* session still lives in memory */
    }
  }, []);

  const signOut = useCallback(() => {
    setToken(null);
    setPhone(null);
    try {
      window.localStorage.removeItem(TOKEN_KEY);
      window.localStorage.removeItem(PHONE_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo(
    () => ({ token, phone, ready, signIn, signOut }),
    [token, phone, ready, signIn, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <I18nProvider>
      <AuthProvider>{children}</AuthProvider>
    </I18nProvider>
  );
}
