import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "@phosphor-icons/react/dist/ssr";
import { Brand } from "@/components/Brand";
import { LanguageSelector } from "@/components/LanguageSelector";
import { TrackPanel } from "@/components/TrackPanel";
import { TrackIntro } from "@/components/TrackIntro";

export const metadata: Metadata = {
  title: "Track a complaint",
};

export default function TrackPage() {
  return (
    <div className="track-page">
      <header className="track-topbar">
        <div className="track-topbar-inner">
          <Brand href="/" />
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <LanguageSelector />
            <Link className="back-link" href="/" style={{ marginLeft: 0 }}>
              <ArrowLeft size={16} weight="bold" aria-hidden="true" />
              <span className="track-back-label">JanAawaz</span>
            </Link>
          </div>
        </div>
      </header>

      <main id="main" className="track-main">
        <TrackIntro />
        <Suspense
          fallback={
            <div className="track-form" aria-hidden="true">
              <div className="sk-line" style={{ width: "100%", height: 56 }} />
              <div className="sk-line" style={{ width: 160, height: 52 }} />
            </div>
          }
        >
          <TrackPanel variant="public" />
        </Suspense>
      </main>
    </div>
  );
}
