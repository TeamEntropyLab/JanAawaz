"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { formatDateTime } from "@/lib/format";
import {
  deleteDuplicate,
  getQueue,
  mergeGroups,
  setStatus,
  undoMove,
  unmerge,
  type Group,
  type Parameters,
  type Queue,
} from "@/lib/officer-api";
import { useOfficerCall } from "./useOfficerCall";

const LeafletMap = dynamic(() => import("../LeafletMap"), { ssr: false });
const STATUSES = ["under_review", "in_progress", "resolved", "rejected"];
const words = (value: string) => value.replace(/_/g, " ");
const LINKS: Record<string, string> = {
  new: "First report",
  auto: "Merged automatically",
  citizen: "Citizen confirmed",
  officer_merged: "Merged by officer",
  officer_unmerged: "Unmerged by officer",
};

export function IssueQueue({ token, onExpired }: { token: string; onExpired: () => void }) {
  const [queue, setQueue] = useState<Queue | null>(null);
  const [closed, setClosed] = useState(false);
  const [busy, setBusy] = useState(false);
  const { error, call } = useOfficerCall(onExpired);

  const load = useCallback(async () => {
    const next = await call(() => getQueue(token, closed));
    if (next) setQueue(next);
  }, [call, token, closed]);

  // Refresh every 8 s so new citizen reports appear without reloading.
  useEffect(() => {
    void load();
    const timer = window.setInterval(load, 8000);
    return () => window.clearInterval(timer);
  }, [load]);

  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    const ok = await call(async () => (await work(), true));
    if (ok) await load();
    setBusy(false);
  };

  const groups = queue?.groups ?? [];
  const points = useMemo(
    () => (queue?.groups ?? []).map((g) => ({ id: g.group_id, ...g.centroid, urgent: g.urgent })),
    [queue],
  );

  function select(id: string) {
    document.getElementById(id)?.scrollIntoView({ block: "center" });
  }

  const section = (title: string, list: Group[]) => (
    <section aria-label={title}>
      <h2 className="queue-title">
        {title} ({list.length})
      </h2>
      {list.length === 0 ? <p className="field-hint">Nothing here.</p> : null}
      {list.map((g) => (
        <Issue
          key={g.group_id}
          group={g}
          others={groups.filter((o) => o.group_id !== g.group_id)}
          params={queue!.parameters}
          closed={closed}
          busy={busy}
          onUnmerge={(id) => act(() => unmerge(token, id))}
          onUndo={(id) => act(() => undoMove(token, id))}
          onDelete={(id) => {
            if (window.confirm(`Permanently delete duplicate ${id}? This cannot be undone.`)) {
              void act(() => deleteDuplicate(token, id));
            }
          }}
          onMerge={(into) => act(() => mergeGroups(token, g.group_id, into))}
          onStatus={(status, note) => act(() => setStatus(token, g.group_id, status, note))}
        />
      ))}
    </section>
  );

  return (
    <>
      <div className="queue-bar">
        <h1 className="page-title">{closed ? "Closed issues" : "Open issues"}</h1>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setClosed(!closed)}>
          {closed ? "Show open issues" : "Show closed issues"}
        </button>
      </div>
      {error ? (
        <p className="note note-error" role="alert">
          {error}
        </p>
      ) : null}
      {!queue ? (
        <p role="status">Loading issues…</p>
      ) : (
        <>
          <div className="queue-map">
            <LeafletMap points={points} onSelect={select} />
          </div>
          {section("High urgency", groups.filter((g) => g.level === "high"))}
          {section("Medium urgency", groups.filter((g) => g.level === "medium"))}
          {section("Low urgency", groups.filter((g) => g.level === "low"))}
        </>
      )}
    </>
  );
}

interface IssueProps {
  group: Group;
  others: Group[];
  params: Parameters;
  closed: boolean;
  busy: boolean;
  onUnmerge: (id: string) => void;
  onUndo: (id: string) => void;
  onDelete: (id: string) => void;
  onMerge: (into: string) => void;
  onStatus: (status: string, note: string) => void;
}

function Issue(props: IssueProps) {
  const { group: g, params, busy, closed } = props;
  const [status, setNext] = useState("");
  const [note, setNote] = useState("");
  const [into, setInto] = useState("");
  const target = props.others.some((o) => o.group_id === into) ? into : "";
  const merged = g.report_count > 1;

  return (
    <article id={g.group_id} className="issue" data-level={g.level}>
      <header className="issue-top">
        <span className="level" data-level={g.level}>
          {g.level} urgency
        </span>
        <h3>
          #{g.rank} {words(g.category)}
        </h3>
        <span className="issue-meta">
          {merged ? `${g.report_count} merged reports from ${g.reporters} person(s)` : "1 report"}
          {g.deleted_count ? ` (${g.deleted_count} duplicate(s) deleted)` : ""}. Status:{" "}
          {words(g.status)}. Priority {g.severity} × {g.multiplier} = {g.score}
        </span>
      </header>

      <div className="issue-body">
        {g.members.map((m) => (
          <section key={m.id} className="report-box">
            <div className="report-box-head">
              <strong className="mono-id">{m.id}</strong>
              <span className="level" data-level={m.level}>
                {m.level}
              </span>
              <span className="issue-meta">{formatDateTime(m.created_at, "en")}</span>
            </div>
            <dl className="report-grid">
              <div className="wide">
                <dt>Issue in English</dt>
                <dd>{m.text_en || "Translating…"}</dd>
              </div>
              <div className="wide">
                <dt>Original report</dt>
                <dd>{m.transcript}</dd>
                {m.original_transcript !== m.transcript ? (
                  <dd className="field-hint">As first heard: {m.original_transcript}</dd>
                ) : null}
              </div>
              <div>
                <dt>Location</dt>
                <dd>{m.place}</dd>
                <dd>
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${m.lat}&mlon=${m.lng}#map=18/${m.lat}/${m.lng}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {m.lat.toFixed(5)}, {m.lng.toFixed(5)}
                  </a>
                </dd>
              </div>
              <div>
                <dt>Category and severity</dt>
                <dd>
                  {words(m.category)}, {m.severity} of 10
                </dd>
                <dd className="field-hint">
                  {m.matched.length
                    ? `Keywords: ${m.matched.map((k) => k.word).join(", ")}`
                    : "No keyword matched, please review"}
                </dd>
              </div>
            </dl>
            <p className="field-hint">
              {LINKS[m.link]}
              {merged && !m.is_anchor
                ? `. ${m.distance_m} m from first report (limit ${params.radius_m}), similarity ${
                    m.similarity ?? "not available"
                  } (minimum ${params.similarity_threshold})`
                : ""}
              . Reporter {m.reporter}.
            </p>
            <div className="member-actions">
              {merged ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={busy}
                  onClick={() => props.onUnmerge(m.id)}
                >
                  Unmerge this report
                </button>
              ) : null}
              {merged && !m.is_anchor ? (
                <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => props.onDelete(m.id)}>
                  Delete duplicate
                </button>
              ) : null}
              {m.can_undo ? (
                <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => props.onUndo(m.id)}>
                  Undo last move
                </button>
              ) : null}
            </div>
          </section>
        ))}

        {!closed ? (
          <div className="issue-actions">
            <label>
              Merge this issue into
              <select
                className="input"
                value={target}
                disabled={!props.others.length}
                onChange={(e) => setInto(e.target.value)}
              >
                <option value="">{props.others.length ? "Choose an issue" : "No other open issue yet"}</option>
                {props.others.map((o) => (
                  <option key={o.group_id} value={o.group_id}>
                    #{o.rank} {words(o.category)}: {o.members[0].transcript.slice(0, 50)}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy || !target}
              onClick={() => props.onMerge(target)}
            >
              Merge
            </button>
          </div>
        ) : null}

        <div className="issue-actions">
          <label>
            New status
            <select className="input" value={status} onChange={(e) => setNext(e.target.value)}>
              <option value="">Choose a status</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {words(s)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Note to citizens (optional)
            <input className="input" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
          </label>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !status}
            onClick={() => {
              props.onStatus(status, note);
              setNext("");
              setNote("");
            }}
          >
            Save status
          </button>
        </div>
      </div>
    </article>
  );
}
