"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CaretDown,
  ClipboardText,
  House,
  List,
  MagnifyingGlass,
  Microphone,
  SignOut,
  UserCircle,
  X,
} from "@phosphor-icons/react";
import { Brand } from "./Brand";
import { LanguageSelector } from "./LanguageSelector";
import { useAuth, useI18n } from "./Providers";
import type { TranslationKey } from "@/lib/i18n";

const NAV: { href: string; key: TranslationKey; icon: typeof House }[] = [
  { href: "/app", key: "nav.home", icon: House },
  { href: "/app/report", key: "nav.report", icon: Microphone },
  { href: "/app/reports", key: "nav.reports", icon: ClipboardText },
  { href: "/app/track", key: "nav.track", icon: MagnifyingGlass },
];

function isCurrent(pathname: string, href: string): boolean {
  if (href === "/app") return pathname === "/app";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function shortPhone(phone: string | null): string {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  return `+977 •••• ${digits.slice(-4)}`;
}

export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { token, phone, ready, signOut } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (ready && !token) router.replace("/");
  }, [ready, token, router]);

  useEffect(() => {
    setMenuOpen(false);
    setAccountOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!accountOpen) return;
    function onPointer(event: PointerEvent) {
      if (accountRef.current && !accountRef.current.contains(event.target as Node)) {
        setAccountOpen(false);
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setAccountOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [accountOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeBtnRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  function handleSignOut() {
    setMenuOpen(false);
    setAccountOpen(false);
    signOut();
    router.replace("/");
  }

  if (!ready || !token) {
    return (
      <div className="app-shell">
        <main id="main" className="app-main">
          <p role="status" aria-live="polite" style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="spinner" aria-hidden="true" />
            {t("common.loading")}
          </p>
        </main>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <Brand href="/app" sub={t("brand.tagline")} />
          <nav className="topbar-nav" aria-label={t("nav.primary")}>
            {NAV.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="nav-link"
                  aria-current={isCurrent(pathname, item.href) ? "page" : undefined}
                >
                  <Icon size={19} aria-hidden="true" />
                  {t(item.key)}
                </Link>
              );
            })}
          </nav>

          <div className="topbar-right">
            <div className="topbar-lang">
              <LanguageSelector />
            </div>

            <div className="account-wrap" ref={accountRef}>
              <button
                type="button"
                className="account-button"
                aria-haspopup="menu"
                aria-expanded={accountOpen}
                onClick={() => setAccountOpen((value) => !value)}
              >
                <UserCircle size={24} aria-hidden="true" />
                <span className="account-label">
                  {phone ? phone.replace(/\D/g, "").slice(-4) : t("nav.account")}
                </span>
                <CaretDown size={14} aria-hidden="true" />
              </button>
              {accountOpen ? (
                <div className="account-menu" role="menu">
                  <div className="account-menu-head">
                    <span>{t("nav.signedInWith")}</span>
                    <strong>{shortPhone(phone)}</strong>
                  </div>
                  <button type="button" role="menuitem" onClick={handleSignOut}>
                    <SignOut size={18} aria-hidden="true" />
                    {t("nav.signOut")}
                  </button>
                </div>
              ) : null}
            </div>

            <button
              type="button"
              className="icon-button mobile-menu-button"
              aria-label={t("nav.menuLabel")}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              <List size={22} />
            </button>
          </div>
        </div>
      </header>

      {menuOpen ? (
        <>
          <div
            className="drawer-backdrop"
            onClick={() => setMenuOpen(false)}
            aria-hidden="true"
          />
          <div
            className="drawer"
            role="dialog"
            aria-modal="true"
            aria-label={t("nav.menuLabel")}
          >
            <div className="drawer-head">
              <Brand href="/app" />
              <button
                ref={closeBtnRef}
                type="button"
                className="icon-button"
                aria-label={t("nav.closeMenu")}
                onClick={() => setMenuOpen(false)}
              >
                <X size={22} />
              </button>
            </div>
            <nav aria-label={t("nav.primary")}>
              {NAV.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="drawer-link"
                    aria-current={isCurrent(pathname, item.href) ? "page" : undefined}
                    onClick={() => setMenuOpen(false)}
                  >
                    <Icon size={20} aria-hidden="true" />
                    {t(item.key)}
                  </Link>
                );
              })}
            </nav>
            <div className="drawer-foot">
              <LanguageSelector />
              <p className="field-hint" style={{ margin: 0 }}>
                {shortPhone(phone)}
              </p>
              <button type="button" className="btn btn-secondary btn-block" onClick={handleSignOut}>
                <SignOut size={18} aria-hidden="true" />
                {t("nav.signOut")}
              </button>
            </div>
          </div>
        </>
      ) : null}

      <main id="main" className="app-main">
        {children}
      </main>

      <footer className="app-foot">{t("common.footer")}</footer>
    </div>
  );
}
