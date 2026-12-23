"use client";

import { Suspense } from "react";
import { TrackIntro } from "@/components/TrackIntro";
import { TrackPanel } from "@/components/TrackPanel";

export default function AppTrackPage() {
  return (
    <div style={{ maxWidth: 720 }}>
      <TrackIntro />
      <Suspense
        fallback={
          <div className="track-form" aria-hidden="true">
            <div className="sk-line" style={{ width: "100%", height: 56 }} />
            <div className="sk-line" style={{ width: 160, height: 52 }} />
          </div>
        }
      >
        <TrackPanel variant="app" />
      </Suspense>
    </div>
  );
}
