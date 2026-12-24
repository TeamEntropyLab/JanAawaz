"use client";

import { useEffect, useState } from "react";
import { getQueue, type Parameters } from "@/lib/officer-api";
import { useOfficerCall } from "./useOfficerCall";

/** Shows the formulas with the values the server is actually using. */
export function Formulas({ token, onExpired }: { token: string; onExpired: () => void }) {
  const [p, setParams] = useState<Parameters>();
  const { error, call } = useOfficerCall(onExpired);
  useEffect(() => {
    void call(() => getQueue(token, false)).then((q) => q && setParams(q.parameters));
  }, [call, token]);
  if (!p) return <p role="status">{error || "Loading…"}</p>;

  const rows: [string, string][] = [
    ["Distance (haversine)", "a = sin²(Δφ/2) + cos φ1 · cos φ2 · sin²(Δλ/2);  d = 2 · 6371000 · asin(√a) metres"],
    ["Text similarity (cosine)", "s = (A · B) / (‖A‖ · ‖B‖)"],
    ["Merge rule", `same category AND d ≤ ${p.radius_m} m AND s ≥ ${p.similarity_threshold}, measured from the oldest report`],
    ["Report severity", "highest severity of the matched keywords in the chosen category; 3 if none match"],
    ["Issue severity", "S = highest report severity in the issue"],
    ["Crowd multiplier", `m = min(${p.crowd_cap}, 1 + ${p.crowd_step} × (n − 1)), n = different people`],
    ["Priority", "P = S × m"],
    ["Urgent", `S ≥ ${p.urgent_severity}`],
    ["Queue order", "urgent first, then P, then S, then n (all high to low), then oldest"],
  ];
  return (
    <>
      <h1 className="page-title">Formulas in use</h1>
      <dl className="formulas">
        {rows.map(([name, formula]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{formula}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
