/*
 * Officer endpoints. Path: browser -> /api/proxy -> ai-worker (main.py) -> service.py -> store.py
 * URGENCY KEYWORD DATABASE CONNECTION: nothing here needs to change. Add it in ai-worker/store.py.
 */
import { request } from "./api";

export const CATEGORIES = ["safety", "electricity", "water", "road", "sanitation", "other"];

export interface Keyword {
  id: number;
  word: string;
  category: string;
  severity: number;
}

export type Level = "high" | "medium" | "low";

export interface Member {
  id: string;
  transcript: string;
  original_transcript: string;
  text_en: string;
  level: Level;
  category: string;
  severity: number;
  matched: { word: string; severity: number }[];
  needs_review: boolean;
  status: string;
  place: string;
  lat: number;
  lng: number;
  created_at: string;
  link: string;
  is_anchor: boolean;
  can_undo: boolean;
  distance_m: number;
  similarity: number | null;
  reporter: string;
}

export interface Group {
  group_id: string;
  rank: number;
  category: string;
  severity: number;
  urgent: boolean;
  level: Level;
  reporters: number;
  report_count: number;
  deleted_count: number;
  multiplier: number;
  score: number;
  status: string;
  centroid: { lat: number; lng: number };
  place: string;
  headline: string;
  oldest_at: string;
  members: Member[];
}

export interface Parameters {
  radius_m: number;
  similarity_threshold: number;
  crowd_step: number;
  crowd_cap: number;
  urgent_severity: number;
  delay_days: number;
}

export interface Queue {
  groups: Group[];
  parameters: Parameters;
  generated_at: string;
}

const post = (path: string, token: string, body?: unknown) =>
  request(path, { method: "POST", token, body });

export const officerLogin = (passcode: string) =>
  request<{ token: string }>("/officer/login", { method: "POST", body: { passcode } });
export const getQueue = (token: string, closed: boolean) =>
  request<Queue>(`/officer/queue?closed=${closed}`, { token });
export const unmerge = (token: string, id: string) => post(`/officer/reports/${id}/unmerge`, token);
export const undoMove = (token: string, id: string) => post(`/officer/reports/${id}/undo`, token);
export const deleteDuplicate = (token: string, id: string) =>
  request(`/officer/reports/${id}`, { method: "DELETE", token });
export const mergeGroups = (token: string, from: string, into: string) =>
  post(`/officer/groups/${from}/merge`, token, { target_group_id: into });
export const setStatus = (token: string, group: string, status: string, note: string) =>
  post(`/officer/groups/${group}/status`, token, { status, note });

export const getKeywords = (token: string) => request<Keyword[]>("/officer/keywords", { token });
export const saveKeyword = (token: string, k: Omit<Keyword, "id">, id?: number) =>
  request<{ rescored: number }>(id ? `/officer/keywords/${id}` : "/officer/keywords", {
    method: id ? "PUT" : "POST",
    token,
    body: k,
  });
export const deleteKeyword = (token: string, id: number) =>
  request<{ rescored: number }>(`/officer/keywords/${id}`, { method: "DELETE", token });
