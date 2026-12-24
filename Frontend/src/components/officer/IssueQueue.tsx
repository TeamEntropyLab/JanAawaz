"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { formatDateTime } from "@/lib/format";
import {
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
  const [open, setOpen] = useState<string | null>(null);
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
  const urgent = groups.filter((g) => g.urgent);
  const others = groups.filter((g) => !g.urgent);

  function select(id: string) {
    setOpen(id);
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
          expanded={open === g.group_id}
          onToggle={() => setOpen(open === g.group_id ? null : g.group_id)}
          onUnmerge={(id) => act(() => unmerge(token, id))}
          onUndo={(id) => act(() => undoMove(token, id))}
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
          {section("Urgent", urgent)}
          {section("Other issues", others)}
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
  expanded: boolean;
  onToggle: () => void;
  onUnmerge: (id: string) => void;
  onUndo: (id: string) => void;
  onMerge: (into: string) => void;
  onStatus: (status: string, note: string) => void;
}

function Issue(props: IssueProps) {
  const { group: g, params, busy, closed } = props;
  const [status, setNext] = useState("");
  const [note, setNote] = useState("");
  const [into, setInto] = useState("");
  const target = props.others.some((o) => o.group_id === into) ? into : "";

  return (
    <article id={g.group_id} className="issue" data-urgent={g.urgent}>
      <button type="button" className="issue-head" aria-expanded={props.expanded} onClick={props.onToggle}>
        <span className="issue-rank">{g.rank}</span>
        <span className="issue-text">
          <strong>{g.headline}</strong>
          <span>
            {words(g.category)}, {g.place}. {g.report_count} report(s) from {g.reporters} person(s).{" "}
            {words(g.status)}
          </span>
        </span>
        <span className="issue-score">
          <strong>{g.score}</strong>
          <span>
            {g.severity} × {g.multiplier}
          </span>
        </span>
      </button>

      {props.expanded ? (
        <div className="issue-body">
          <p className="issue-math">
            Priority = severity {g.severity} × crowd min({params.crowd_cap}, 1 + {params.crowd_step} × (
            {g.reporters} − 1)) = {g.severity} × {g.multiplier} = {g.score}
          </p>
          <ul>
            {g.members.map((m) => (
              <li key={m.id} className="member">
                <p>
                  <strong className="mono-id">{m.id}</strong> {LINKS[m.link]}
                  {m.is_anchor ? ", anchor" : ""}
                </p>
                <p>{m.transcript}</p>
                <p className="field-hint">
                  Severity {m.severity} ({words(m.category)}).{" "}
                  {m.matched.length
                    ? `Keywords: ${m.matched.map((k) => `${k.word} ${k.severity}`).join(", ")}.`
                    : "No keyword matched, please review."}
                </p>
                <p className="field-hint">
                  {m.is_anchor
                    ? "Others are measured from this report."
                    : `From anchor: ${m.distance_m} m (limit ${params.radius_m}), similarity ${
                        m.similarity ?? "not available"
                      } (minimum ${params.similarity_threshold}).`}{" "}
                  {m.place}. {formatDateTime(m.created_at, "en")}. Reporter {m.reporter}.
                </p>
                <div className="member-actions">
                  {g.report_count > 1 ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={busy}
                      onClick={() => props.onUnmerge(m.id)}
                    >
                      Unmerge
                    </button>
                  ) : null}
                  {m.can_undo ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={busy}
                      onClick={() => props.onUndo(m.id)}
                    >
                      Undo last move
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>

          {!closed && props.others.length ? (
            <div className="issue-actions">
              <label>
                Merge this issue into
                <select className="input" value={target} onChange={(e) => setInto(e.target.value)}>
                  <option value="">Choose an issue</option>
                  {props.others.map((o) => (
                    <option key={o.group_id} value={o.group_id}>
                      #{o.rank} {o.category}: {o.headline.slice(0, 50)}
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
      ) : null}
    </article>
  );
}
