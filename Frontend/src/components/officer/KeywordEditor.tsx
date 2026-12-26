"use client";

/* URGENCY KEYWORD EDITOR. Keyword storage lives in backend/store.py. */
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  deleteKeyword,
  getCategories,
  getKeywords,
  saveKeyword,
  type Category,
  type Keyword,
} from "@/lib/officer-api";
import { useOfficerCall } from "./useOfficerCall";

const EMPTY = { word: "", category: "safety", severity: 8 };

export function KeywordEditor({ token, onExpired }: { token: string; onExpired: () => void }) {
  const [list, setList] = useState<Keyword[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [form, setForm] = useState<Omit<Keyword, "id">>(EMPTY);
  const [editing, setEditing] = useState<number>();
  const [removing, setRemoving] = useState<number>();
  const [filter, setFilter] = useState("");
  const [done, setDone] = useState("");
  const { error, call } = useOfficerCall(onExpired);

  const load = useCallback(async () => {
    const next = await call(() => getKeywords(token));
    if (next) setList(next);
  }, [call, token]);
  useEffect(() => {
    void load();
    void call(() => getCategories(token)).then((c) => c && setCategories(c));
  }, [load, call, token]);

  function reset() {
    setForm(EMPTY);
    setEditing(undefined);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setDone("");
    const result = await call(() => saveKeyword(token, form, editing));
    if (!result) return;
    setDone(`Saved “${form.word}”. ${result.rescored} open report(s) changed.`);
    reset();
    await load();
  }

  async function remove(k: Keyword) {
    const result = await call(() => deleteKeyword(token, k.id));
    setRemoving(undefined);
    if (!result) return;
    setDone(`Deleted “${k.word}”. ${result.rescored} open report(s) changed.`);
    if (editing === k.id) reset();
    await load();
  }

  return (
    <>
      <h1 className="page-title">Urgency keywords</h1>
      <p className="field-hint">
        A report’s severity comes from its strongest keyword, plus context bonuses. Misspellings are matched automatically. Saving re-scores open reports.
      </p>
      <form className="issue-actions" onSubmit={save}>
        <label>
          Keyword (English, romanised or नेपाली)
          <input
            className="input"
            value={form.word}
            required
            maxLength={60}
            onChange={(e) => setForm({ ...form, word: e.target.value })}
          />
        </label>
        <label>
          Category
          <select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label_en}
              </option>
            ))}
          </select>
        </label>
        <label>
          Severity (1 to 10)
          <input
            className="input"
            type="number"
            min={1}
            max={10}
            required
            value={form.severity}
            onChange={(e) => setForm({ ...form, severity: Number(e.target.value) })}
          />
        </label>
        <button type="submit" className="btn btn-primary">
          {editing ? "Save changes" : "Add keyword"}
        </button>
        {editing ? (
          <button type="button" className="btn btn-ghost" onClick={reset}>
            Cancel
          </button>
        ) : null}
      </form>
      {error ? (
        <p className="note note-error" role="alert">
          {error}
        </p>
      ) : null}
      {done ? (
        <p className="note note-success" role="status">
          {done}
        </p>
      ) : null}
      {list.length === 0 && !error ? (
        <div className="officer-keyword-loading" role="status" aria-label="Loading urgency keywords">
          <span className="skeleton-line skeleton-line-search" aria-hidden="true" />
          <div className="table-scroll" aria-hidden="true">
            <table className="officer-table">
              <thead>
                <tr>
                  <th>Keyword</th>
                  <th>Category</th>
                  <th>Severity</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: 5 }, (_, index) => (
                  <tr key={index}>
                    <td><span className="skeleton-line skeleton-line-table" /></td>
                    <td><span className="skeleton-line skeleton-line-table skeleton-line-table-short" /></td>
                    <td><span className="skeleton-line skeleton-line-table skeleton-line-table-number" /></td>
                    <td><span className="skeleton-line skeleton-line-table skeleton-line-table-actions" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <>
      <input
        className="input"
        aria-label="Search keywords"
        placeholder="Search keywords"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      <div className="table-scroll">
        <table className="officer-table">
          <thead>
            <tr>
              <th>Keyword</th>
              <th>Category</th>
              <th>Severity</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {list
              .filter((k) => `${k.word} ${k.category}`.includes(filter.toLowerCase()))
              .map((k) => (
                <tr key={k.id}>
                  <td>{k.word}</td>
                  <td>{k.category}</td>
                  <td>{k.severity}</td>
                  <td>
                    <button
                      type="button"
                      className="text-link"
                      onClick={() => {
                        setEditing(k.id);
                        setForm({ word: k.word, category: k.category, severity: k.severity });
                        window.scrollTo({ top: 0 });
                      }}
                    >
                      Edit
                    </button>{" "}
                    <button
                      type="button"
                      className="text-link"
                      onClick={() => (removing === k.id ? remove(k) : setRemoving(k.id))}
                    >
                      {removing === k.id ? "Confirm delete" : "Delete"}
                    </button>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
        </>
      )}
    </>
  );
}
