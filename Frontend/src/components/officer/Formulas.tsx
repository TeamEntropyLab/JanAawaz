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
  if (!p) {
    return (
      <div className="officer-loading formulas-loading" role="status" aria-label={error || "Loading formulas"}>
        {error ? <p className="note note-error">{error}</p> : null}
        <h1 className="page-title"><span className="skeleton-line skeleton-line-heading" /></h1>
        <dl className="formulas" aria-hidden="true">
          {Array.from({ length: 10 }, (_, index) => (
            <div key={index}>
              <dt><span className="skeleton-line skeleton-line-formula-label" /></dt>
              <dd><span className="skeleton-line skeleton-line-formula" /></dd>
            </div>
          ))}
        </dl>
      </div>
    );
  }

  const rows: [string, string][] = [
    ["Hard gates", "same category, open issue, inside the time window, inside the Kathmandu Valley, within the category radius"],
    [
      "Merge score",
      `${p.weights.cosine} × cosine + ${p.weights.proximity} × (1 − distance / radius) + ${p.weights.keywords} × keyword Jaccard`,
    ],
    ["Action", `≥ ${p.auto_threshold} merge automatically; ≥ ${p.review_threshold} ask an officer; lower starts a new issue`],
    ["Issue centre", `mean of report positions, GPS weighted ${p.location_weights.gps}, map pin ${p.location_weights.map_pin}`],
    ["Severity", "clamp(category base + bonuses, 1, 10); an issue takes its most severe report"],
    ["Crowd multiplier", `1 + ${p.crowd_factor} × ln(number of ${p.crowd_counts === "people" ? "people" : "reports"})`],
    ["Staleness multiplier", `1 + min(hours open / ${p.staleness_hours}, ${p.staleness_cap})`],
    ["Priority", "severity × crowd multiplier × staleness multiplier"],
    ["Queue order", `urgent (severity ≥ ${p.urgent_severity}) first, then medium, then low; priority inside each`],
    ["Category limits", p.categories.map((c) => `${c.label_en}: ${c.merge_radius_m} m, ${c.merge_window_hours} h`).join("; ")],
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
