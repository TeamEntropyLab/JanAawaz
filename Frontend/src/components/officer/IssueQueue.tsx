"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { formatDateTime } from "@/lib/format";
import {
  confirmCandidate,
  deleteDuplicate,
  getQueue,
  mergeGroups,
  rejectCandidate,
  reprocessPending,
  setStatus,
  undoMove,
  unmerge,
  type CandidateReview,
  type Group,
  type Member,
  type Queue,
  type ScoringBreakdown,
} from "@/lib/officer-api";
import { StatusPill } from "../StatusPill";
import { useOfficerCall } from "./useOfficerCall";

const LeafletMap = dynamic(() => import("../LeafletMap"), { ssr: false });
const STATUSES = ["under_review", "in_progress", "resolved", "rejected"];
const words = (value: string) => value.replace(/_/g, " ");
const LINKS: Record<string, string> = {
  new: "First report of this issue",
  auto: "Merged automatically",
  citizen: "Citizen marked same issue (not merged)",
  officer_merged: "Merged by officer",
  officer_unmerged: "Unmerged by officer",
};
const DECISIONS: Record<string, string> = {
  pending: "Waiting for officer decision",
  confirmed: "Merge confirmed by officer",
  rejected: "Candidate rejected by officer",
};

export function IssueQueue({ token, onExpired }: { token: string; onExpired: () => void }) {
  const [queue, setQueue] = useState<Queue | null>(null);
  const [closed, setClosed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"priority" | "submissions" | "urgency">("priority");
  const [expandedIssue, setExpandedIssue] = useState<string | null>(null);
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

  // Calculate pending candidates for each group
  const groupsWithPending = useMemo(() => groups.map(group => ({
    ...group,
    pendingCandidates: group.members.reduce((count, member) =>
      count + member.candidates.filter(c => c.decision === "pending").length, 0
    )
  })), [groups]);

  // Filter and sort groups
  const filteredAndSortedGroups = useMemo(() => {
    let result = groupsWithPending;

    // Apply search filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase().trim();
      result = result.filter(g =>
        g.place.toLowerCase().includes(query) ||
        g.headline.toLowerCase().includes(query) ||
        g.members.some(m => m.id.toLowerCase().includes(query)) ||
        g.members.some(m => m.transcript.toLowerCase().includes(query))
      );
    }

    // Apply sorting
    result = [...result]; // Create a copy to sort
    switch (sortBy) {
      case "priority":
        // Default priority ordering from backend
        result.sort((a, b) => {
          if (a.level === "high" && b.level !== "high") return -1;
          if (a.level !== "high" && b.level === "high") return 1;
          if (a.level === "medium" && b.level === "low") return -1;
          if (a.level === "low" && b.level === "medium") return 1;
          if (b.score !== a.score) return b.score - a.score;
          if (b.severity !== a.severity) return b.severity - a.severity;
          if (b.reporters !== a.reporters) return b.reporters - a.reporters;
          return new Date(a.oldest_at).getTime() - new Date(b.oldest_at).getTime();
        });
        break;
      case "submissions":
        result.sort((a, b) => b.report_count - a.report_count);
        break;
      case "urgency":
        result.sort((a, b) => {
          const levelOrder = { high: 0, medium: 1, low: 2 };
          if (levelOrder[a.level] !== levelOrder[b.level]) return levelOrder[a.level] - levelOrder[b.level];
          if (b.severity !== a.severity) return b.severity - a.severity;
          return b.score - a.score;
        });
        break;
    }

    return result;
  }, [groupsWithPending, searchQuery, sortBy]);

  const points = useMemo(
    () => (queue?.groups ?? []).map((g) => ({ id: g.group_id, ...g.centroid, urgent: g.urgent })),
    [queue],
  );

  function select(id: string) {
    document.getElementById(id)?.scrollIntoView({ block: "center" });
    setExpandedIssue(id);
  }

  const toggleIssue = (groupId: string) => {
    setExpandedIssue(expandedIssue === groupId ? null : groupId);
  };

  const section = (title: string, list: typeof filteredAndSortedGroups) => (
    <section aria-label={title}>
      <h2 className="queue-title">
        {title} ({list.length})
      </h2>
      {list.length === 0 ? <p className="field-hint">Nothing here.</p> : null}
      {list.map((g) => (
        <Issue
          key={g.group_id}
          group={g}
<<<<<<< HEAD
          others={groups.filter((o) => o.group_id !== g.group_id)}
=======
          isExpanded={expandedIssue === g.group_id}
          onToggle={() => toggleIssue(g.group_id)}
          others={filteredAndSortedGroups.filter((o) => o.group_id !== g.group_id)}
          params={queue!.parameters}
>>>>>>> 9ca42a897af7a9fac01e99f8459f04686fc2867e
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
          onConfirmCandidate={(complaintId, candidateId) =>
            act(() => confirmCandidate(token, complaintId, candidateId))
          }
          onRejectCandidate={(complaintId, candidateId) =>
            act(() => rejectCandidate(token, complaintId, candidateId))
          }
        />
      ))}
    </section>
  );

  return (
    <>
      <div className="queue-bar">
        <h1 className="page-title">{closed ? "Closed issues" : "Open issues"}</h1>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={busy}
            onClick={() => act(() => reprocessPending(token))}
          >
            Retry pending AI work
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setClosed(!closed)}>
            {closed ? "Show open issues" : "Show closed issues"}
          </button>
        </div>
      </div>

      {/* Search and sorting controls */}
      <div className="officer-controls">
        <div className="search-box">
          <input
            type="search"
            placeholder="Search by address, ward, description, or Research ID"
            className="input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search complaints"
          />
        </div>
        <div className="sort-controls">
          <label className="field-label" htmlFor="sort-by">
            Sort by:
          </label>
          <select
            id="sort-by"
            className="input"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          >
            <option value="priority">Priority (default)</option>
            <option value="submissions">Most submissions</option>
            <option value="urgency">Highest urgency</option>
          </select>
        </div>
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
          {section("All issues", filteredAndSortedGroups)}
        </>
      )}
    </>
  );
}

interface IssueProps {
  group: Group & { pendingCandidates: number };
  isExpanded: boolean;
  onToggle: () => void;
  others: Group[];
  closed: boolean;
  busy: boolean;
  onUnmerge: (id: string) => void;
  onUndo: (id: string) => void;
  onDelete: (id: string) => void;
  onMerge: (into: string) => void;
  onStatus: (status: string, note: string) => void;
  onConfirmCandidate: (complaintId: string, candidateId: string) => void;
  onRejectCandidate: (complaintId: string, candidateId: string) => void;
}

function Issue(props: IssueProps) {
<<<<<<< HEAD
  const { group: g, busy, closed } = props;
=======
  const { group: g, params, busy, closed, isExpanded } = props;
>>>>>>> 9ca42a897af7a9fac01e99f8459f04686fc2867e
  const [status, setNext] = useState("");
  const [note, setNote] = useState("");
  const [into, setInto] = useState("");
  const [showMerged, setShowMerged] = useState(false);
  const target = props.others.some((o) => o.group_id === into) ? into : "";
  const merged = g.report_count > 1;

  // Calculate pending candidates for this group (should match parent calculation)
  const pendingCandidates = g.members.reduce((count, member) =>
    count + member.candidates.filter(c => c.decision === "pending").length, 0
  );

  const anchorReport = g.members.find(m => m.is_anchor) || g.members[0];

  return (
    <article id={g.group_id} className="issue" data-level={g.level}>
<<<<<<< HEAD
      <header className="issue-top">
        <span className="level" data-level={g.level}>
          {g.level} urgency
        </span>
        <h3>
          #{g.rank} {words(g.category)}
        </h3>
        <span className="issue-meta">
          {merged ? `${g.report_count} reports from ${g.reporters} person(s)` : "1 report"}
          {g.deleted_count ? ` (${g.deleted_count} duplicate(s) deleted)` : ""}. Status:{" "}
          {words(g.status)}. Priority {g.score}
        </span>
      </header>

      <div className="issue-body">
        <Explanation b={g.scoring_breakdown} />
        {[...g.members].sort((a, b) => Number(a.merged) - Number(b.merged)).map((m, i, list) => (
          <Fragment key={m.id}>
          {m.merged && !list[i - 1]?.merged ? <h4>Merged reports</h4> : null}
          <section className="report-box">
            <div className="report-box-head">
              <strong className="mono-id">{m.id}</strong>
              <span className="level" data-level={m.level}>
                {m.level}
              </span>
              {m.processing_status !== "processed" ? (
                <span className="status-pill status-progress" title="AI processing state">
                  AI: {words(m.processing_status)}
                </span>
              ) : null}
              {m.merged ? <StatusPill status="merged" /> : null}
              <span className="issue-meta">{formatDateTime(m.created_at, "en")}</span>
=======
      {/* Compact collapsed card */}
      <button
        type="button"
        className="issue-header"
        onClick={props.onToggle}
        aria-expanded={isExpanded}
        aria-controls={`issue-${g.group_id}-details`}
      >
        <div className="issue-header-main">
          <div className="issue-header-left">
            <span className="level" data-level={g.level}>
              {g.level} urgency
            </span>
            <div className="issue-title">
              <h3>{g.headline || anchorReport.transcript.slice(0, 80) + "..."}</h3>
              <div className="issue-meta-row">
                <span className="issue-meta">{words(g.category)}</span>
                <span className="issue-meta">{g.place}</span>
                <span className="issue-meta">{anchorReport.id}</span>
              </div>
>>>>>>> 9ca42a897af7a9fac01e99f8459f04686fc2867e
            </div>
          </div>
          <div className="issue-header-right">
            <div className="issue-stats">
              <div className="issue-stat">
                <span className="issue-stat-label">Reports</span>
                <span className="issue-stat-value">{g.report_count}</span>
              </div>
              <div className="issue-stat">
                <span className="issue-stat-label">Reporters</span>
                <span className="issue-stat-value">{g.reporters}</span>
              </div>
              {pendingCandidates > 0 && (
                <div className="issue-stat">
                  <span className="issue-stat-label">Pending</span>
                  <span className="issue-stat-value pending">{pendingCandidates}</span>
                </div>
              )}
            </div>
            <div className="issue-toggle">
              {isExpanded ? "▲" : "▼"}
            </div>
          </div>
        </div>
      </button>

      {/* Expanded details */}
      {isExpanded && (
        <div id={`issue-${g.group_id}-details`} className="issue-details">
          {/* Issue Overview */}
          <section className="issue-section">
            <h4 className="issue-section-title">Issue Overview</h4>
            <div className="issue-overview-grid">
              <div className="overview-item">
                <span className="overview-label">Category</span>
                <span className="overview-value">{words(g.category)}</span>
              </div>
              <div className="overview-item">
                <span className="overview-label">Urgency</span>
                <span className="overview-value level" data-level={g.level}>{g.level}</span>
              </div>
              <div className="overview-item">
                <span className="overview-label">Priority Score</span>
                <span className="overview-value">{g.score}</span>
              </div>
              <div className="overview-item">
                <span className="overview-label">Current Status</span>
                <span className="overview-value">{words(g.status)}</span>
              </div>
              <div className="overview-item">
                <span className="overview-label">Total Reports</span>
                <span className="overview-value">{g.report_count}</span>
              </div>
              <div className="overview-item">
                <span className="overview-label">Distinct Reporters</span>
                <span className="overview-value">{g.reporters}</span>
              </div>
            </div>
            <div className="issue-math">
              Priority: {g.severity} (severity) × {g.multiplier} (crowd multiplier) = {g.score}
            </div>
          </section>

          {/* Original Report Details */}
          <section className="issue-section">
            <h4 className="issue-section-title">Original Report Details</h4>
            <div className="report-details">
              <div className="detail-row">
                <span className="detail-label">Research ID:</span>
                <span className="detail-value mono-id">{anchorReport.id}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">Original Transcript:</span>
                <span className="detail-value">{anchorReport.transcript || "(No transcript yet — audio is stored for retry)"}</span>
              </div>
              {anchorReport.original_transcript && anchorReport.original_transcript !== anchorReport.transcript && (
                <div className="detail-row">
                  <span className="detail-label">As first heard:</span>
                  <span className="detail-value">{anchorReport.original_transcript}</span>
                </div>
              )}
              <div className="detail-row">
                <span className="detail-label">English Translation:</span>
                <span className="detail-value">{anchorReport.text_en || (anchorReport.processing_status === "processed" ? "—" : "Translation pending")}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">Location:</span>
                <span className="detail-value">{anchorReport.place}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">Coordinates:</span>
                <span className="detail-value">
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${anchorReport.lat}&mlon=${anchorReport.lng}#map=18/${anchorReport.lat}/${anchorReport.lng}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {anchorReport.lat.toFixed(5)}, {anchorReport.lng.toFixed(5)}
                  </a>
                </span>
              </div>
<<<<<<< HEAD
              <div>
                <dt>Category and severity</dt>
                <dd>
                  {words(m.category)}, {m.severity} of 10
                </dd>
                <dd className="field-hint">
                  {m.matched.length
                    ? `Keywords: ${m.matched
                        .map((k) => (k.original ? `${k.word} (read from “${k.original}”, ${k.via})` : k.word))
                        .join(", ")}`
=======
              <div className="detail-row">
                <span className="detail-label">Municipality & Ward:</span>
                <span className="detail-value">{anchorReport.place}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">Submitted:</span>
                <span className="detail-value">{formatDateTime(anchorReport.created_at, "en")}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">Category & Severity:</span>
                <span className="detail-value">{words(anchorReport.category)}, {anchorReport.severity} of 10</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">Matched Keywords:</span>
                <span className="detail-value">
                  {anchorReport.matched.length
                    ? anchorReport.matched.map((k) => k.word).join(", ")
>>>>>>> 9ca42a897af7a9fac01e99f8459f04686fc2867e
                    : "No keyword matched, please review"}
                </span>
              </div>
<<<<<<< HEAD
            </dl>
            <p className="field-hint">
              {LINKS[m.link] ?? m.link}
              {merged ? `. ${m.distance_m} m from the issue centre, similarity ${m.similarity ?? "not available"}` : ""}
              . Reporter {m.reporter}. Location from {m.location_source === "gps" ? "GPS" : "map pin"}.
              {m.duplicate_score !== null ? ` Flagged for review, merge score ${m.duplicate_score}.` : ""}
              {m.has_audio ? " Recording stored privately." : ""}
            </p>
            {m.candidates.some(isOpen) ? (
              <CandidateList
                member={m}
                busy={busy}
                onConfirm={props.onConfirmCandidate}
                onReject={props.onRejectCandidate}
              />
            ) : null}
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
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={busy}
                  onClick={() => props.onDelete(m.id)}
                >
                  Delete duplicate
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
          </section>
          </Fragment>
        ))}
=======
              {anchorReport.processing_status !== "processed" && (
                <div className="detail-row">
                  <span className="detail-label">AI Processing:</span>
                  <span className="detail-value status-pill status-progress">{words(anchorReport.processing_status)}</span>
                </div>
              )}
              {anchorReport.has_audio && (
                <div className="detail-row">
                  <span className="detail-label">Audio:</span>
                  <span className="detail-value">Recording stored privately</span>
                </div>
              )}
            </div>
          </section>
>>>>>>> 9ca42a897af7a9fac01e99f8459f04686fc2867e

          {/* Duplicate Candidates */}
          {g.members.some(m => m.candidates.length > 0) && (
            <section className="issue-section">
              <h4 className="issue-section-title">Duplicate Candidates</h4>
              <p className="field-hint">
                AI suggestions and citizen answers are signals only. Only an officer can confirm a merge.
              </p>
              {g.members.map((member) => (
                <div key={member.id}>
                  {member.candidates.map((c: CandidateReview) => (
                    <div key={c.id} className="candidate-item">
                      <div className="candidate-header">
                        <span className="candidate-id mono-id">{c.id}</span>
                        <span className="status-pill status-neutral">{c.candidate.status.replace(/_/g, " ")}</span>
                      </div>
                      <p className="candidate-description">{c.candidate.transcript || "(no transcript yet)"}</p>
                      <div className="candidate-meta">
                        <span className="candidate-meta-item">{c.candidate.place}</span>
                        <span className="candidate-meta-item">{c.distance_m ?? "?"} m away</span>
                        <span className="candidate-meta-item">similarity {c.similarity === null ? "not available" : `${Math.round(c.similarity * 100)}%`}</span>
                      </div>
                      <div className="candidate-meta">
                        <span className="candidate-meta-item">
                          {c.citizen_choice === "same"
                            ? "Citizen marked this as the same issue"
                            : c.citizen_choice === "different"
                              ? "Citizen marked this as a different issue"
                              : "No citizen answer yet"}
                        </span>
                        <span className="candidate-meta-item">{DECISIONS[c.decision] ?? c.decision}</span>
                      </div>
                      {c.decision === "pending" && (
                        <div className="candidate-actions">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busy}
                            onClick={() => props.onConfirmCandidate(member.id, c.id)}
                          >
                            Confirm merge
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={busy}
                            onClick={() => props.onRejectCandidate(member.id, c.id)}
                          >
                            Reject candidate
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </section>
          )}

<<<<<<< HEAD
const isOpen = (c: CandidateReview) => !c.same_group && c.decision !== "confirmed";

function Explanation({ b }: { b: ScoringBreakdown }) {
  const bonuses = b.modifier_bonuses
    .map((m) => ` ${m.bonus < 0 ? "−" : "+"} ${m.term} ${Math.abs(m.bonus)}`)
    .join("");
  return (
    <p className="field-hint">
      Severity: base {b.base_severity}
      {bonuses} = {b.effective_severity}/10. Priority: {b.effective_severity} × {b.crowd_multiplier} (crowd,{" "}
      {b.report_count}) × {b.staleness_multiplier} (waiting) = {b.priority_score}
    </p>
  );
}

function CandidateList({
  member,
  busy,
  onConfirm,
  onReject,
}: {
  member: Member;
  busy: boolean;
  onConfirm: (complaintId: string, candidateId: string) => void;
  onReject: (complaintId: string, candidateId: string) => void;
}) {
  return (
    <div className="duplicate-block" style={{ marginTop: 12 }}>
      <h3 style={{ fontSize: "var(--text-base)" }}>Possible duplicate candidates</h3>
      <p className="field-hint">
        These scored too low to merge automatically. Merge or dismiss each one.
      </p>
      <ul className="duplicate-list">
        {member.candidates.filter(isOpen).map((c: CandidateReview) => (
          <li key={c.id} className="duplicate-item">
            <div className="duplicate-item-top">
              <span className="duplicate-item-id mono-id">{c.id}</span>
              <span className="status-pill status-neutral">{c.candidate.status.replace(/_/g, " ")}</span>
            </div>
            <p>{c.candidate.transcript || "(no transcript yet)"}</p>
            <p className="duplicate-reason">
              {c.candidate.place} · {c.distance_m ?? "?"} m away · similarity{" "}
              {c.similarity === null ? "not available" : `${Math.round(c.similarity * 100)}%`}
            </p>
            <p className="duplicate-reason">
              {c.citizen_choice === "same"
                ? "Citizen marked this as the same issue."
                : c.citizen_choice === "different"
                  ? "Citizen marked this as a different issue."
                  : "No citizen answer yet."}
            </p>
            <p className="field-hint">
              {DECISIONS[c.decision] ?? c.decision}
            </p>
            {c.decision === "pending" ? (
              <div className="duplicate-choices" style={{ marginTop: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={busy}
                  onClick={() => onConfirm(member.id, c.id)}
                >
                  Merge
                </button>
=======
          {/* Merged Reports */}
          {merged && (
            <section className="issue-section">
              <h4 className="issue-section-title">
                Merged Reports
>>>>>>> 9ca42a897af7a9fac01e99f8459f04686fc2867e
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setShowMerged(!showMerged)}
                >
<<<<<<< HEAD
                  Dismiss
=======
                  {showMerged ? "Hide" : `View (${g.report_count - 1})`}
                </button>
              </h4>
              {showMerged && (
                <div className="merged-reports">
                  {g.members.filter(m => !m.is_anchor).map((member) => (
                    <div key={member.id} className="merged-report">
                      <div className="merged-report-header">
                        <span className="merged-report-id mono-id">{member.id}</span>
                        <span className="level" data-level={member.level}>{member.level}</span>
                        {member.processing_status !== "processed" && (
                          <span className="status-pill status-progress" title="AI processing state">
                            AI: {words(member.processing_status)}
                          </span>
                        )}
                        <span className="merged-report-meta">{formatDateTime(member.created_at, "en")}</span>
                      </div>
                      <div className="merged-report-details">
                        <p>{member.transcript || "(No transcript yet)"}</p>
                        <p className="merged-report-meta">{member.place}</p>
                        <p className="field-hint">
                          {LINKS[member.link] ?? member.link}
                          {`. ${member.distance_m} m from first report (limit ${params.radius_m}), similarity ${
                            member.similarity ?? "not available"
                          } (minimum ${params.similarity_threshold})`}
                        </p>
                      </div>
                      <div className="merged-report-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={busy}
                          onClick={() => props.onUnmerge(member.id)}
                        >
                          Unmerge this report
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={busy}
                          onClick={() => props.onDelete(member.id)}
                        >
                          Delete duplicate
                        </button>
                        {member.can_undo && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={busy}
                            onClick={() => props.onUndo(member.id)}
                          >
                            Undo last move
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Manual Merge */}
          {!closed && (
            <section className="issue-section">
              <h4 className="issue-section-title">Manual Merge</h4>
              <div className="merge-controls">
                <label>
                  Merge this issue into:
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
>>>>>>> 9ca42a897af7a9fac01e99f8459f04686fc2867e
                </button>
              </div>
            </section>
          )}

          {/* Respond to Citizens */}
          <section className="issue-section">
            <h4 className="issue-section-title">Respond to Citizens</h4>
            <div className="status-controls">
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
          </section>
        </div>
      )}
    </article>
  );
}