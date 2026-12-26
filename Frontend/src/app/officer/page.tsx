"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Brand } from "@/components/Brand";
import { IssueQueue } from "@/components/officer/IssueQueue";
import { KeywordEditor } from "@/components/officer/KeywordEditor";
import { Formulas } from "@/components/officer/Formulas";
import { ApiError } from "@/lib/api";
import { officerLogin } from "@/lib/officer-api";

const KEY = "ja_officer";
const IDENTITY_KEY = "ja_officer_identity";
const TABS = ["Queue", "Keywords", "Formulas"] as const;

export default function OfficerPage() {
  const [token, setToken] = useState<string | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Queue");
  const [username, setUsername] = useState("");
  const [officerName, setOfficerName] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      setToken(sessionStorage.getItem(KEY));
      setOfficerName(sessionStorage.getItem(IDENTITY_KEY) || "");
    } catch {
      /* storage blocked: sign in each time */
    }
  }, []);

  const signOut = useCallback(() => {
    try {
      sessionStorage.removeItem(KEY);
      sessionStorage.removeItem(IDENTITY_KEY);
    } catch {
      /* ignore */
    }
    setToken(null);
    setOfficerName("");
  }, []);

  async function signIn(event: FormEvent) {
    event.preventDefault();
    setError("");
    const identity = username.trim();
    if (!identity) {
      setError("Enter a username.");
      return;
    }
    try {
      const { token: next, username: loggedInAs } = await officerLogin(identity);
      try {
        sessionStorage.setItem(KEY, next);
        sessionStorage.setItem(IDENTITY_KEY, loggedInAs);
      } catch {
        /* keep it in memory */
      }
      setUsername("");
      setOfficerName(loggedInAs);
      setToken(next);
    } catch (e) {
      setError((e instanceof ApiError && e.detail) || "Could not reach the service. Try again.");
    }
  }

  return (
    <div className="officer">
      <header className="topbar">
        <div className="topbar-inner">
          <Brand href="/officer" sub="Officer console" />
          {token ? (
            <>
              <nav className="topbar-nav" aria-label="Officer sections">
                {TABS.map((name) => (
                  <button
                    key={name}
                    type="button"
                    className="nav-link"
                    aria-current={tab === name ? "page" : undefined}
                    onClick={() => setTab(name)}
                  >
                    {name}
                  </button>
                ))}
              </nav>
              <div className="topbar-right">
                <span>{officerName || "Officer"}</span>
                {officerName ? <span className="field-hint">Hackathon demo · read-only</span> : null}
                <button type="button" className="btn btn-ghost btn-sm" onClick={signOut}>
                  Sign out
                </button>
              </div>
            </>
          ) : null}
        </div>
      </header>
      <main id="main" className="officer-main">
        {!token ? (
          <form className="officer-login" onSubmit={signIn}>
            <h1 className="page-title">Officer login</h1>
            <label className="field-label" htmlFor="username">
              Username
            </label>
            <input
              id="username"
              className="input"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
            {error ? (
              <p className="note note-error" role="alert">
                {error}
              </p>
            ) : null}
            <button type="submit" className="btn btn-primary">
              Login
            </button>
          </form>
        ) : tab === "Queue" ? (
          <IssueQueue token={token} onExpired={signOut} readOnly={Boolean(officerName)} />
        ) : tab === "Keywords" ? (
          <KeywordEditor token={token} onExpired={signOut} readOnly={Boolean(officerName)} />
        ) : (
          <Formulas token={token} onExpired={signOut} />
        )}
      </main>
    </div>
  );
}