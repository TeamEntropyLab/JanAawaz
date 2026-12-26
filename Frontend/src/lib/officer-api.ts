/*
 * Officer endpoints. Path: browser -> /api/proxy -> backend (main.py) -> service.py -> store.py
 */
import { request } from "./api";

export interface Category {
  id: string;
  label_en: string;
  base_severity: number;
  merge_radius_m: number;
  merge_window_hours: number;
  auto_merge?: boolean;
}

export interface ScoringBreakdown {
  base_severity: number;
  modifier_bonuses: { name: string; label: string; term: string; bonus: number }[];
  modifiers_triggered: string[];
  matched_terms: string[];
  effective_severity: number;
  report_count: number;
  crowd_multiplier: number;
  staleness_multiplier: number;
  priority_score: number;
}

export interface Keyword {
  id: number;
  word: string;
  category: string;
  severity: number;
}

export type Level = "high" | "medium" | "low";

export interface CandidateReview {
  id: string;
  similarity: number | null;
  distance_m: number | null;
  citizen_choice: "same" | "different" | null;
  decision: "pending" | "confirmed" | "rejected";
  same_group: boolean;
  candidate: {
    id: string;
    transcript: string;
    status: string;
    place: string;
    created_at: string;
    photos?: PhotoReference[];
  };
}

export interface PhotoReference {
  id: string;
  content_type: string;
  size_bytes: number;
}

export interface Member {
  id: string;
  transcript: string;
  original_transcript: string;
  text_en: string;
  level: Level;
  category: string;
  severity: number;
  matched: { word: string; severity: number; via?: "exact" | "spelling" | "meaning"; original?: string }[];
  merged: boolean;
  location_source: "gps" | "map_pin";
  possible_duplicate_of: string | null;
  duplicate_score: number | null;
  needs_review: boolean;
  status: string;
  processing_status: string;
  has_audio?: boolean;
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
  candidates: CandidateReview[];
  photos?: PhotoReference[];
  photo_count?: number;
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
  scoring_breakdown: ScoringBreakdown;
  status: string;
  centroid: { lat: number; lng: number };
  place: string;
  headline: string;
  oldest_at: string;
  members: Member[];
}

export interface Parameters {
  weights: { cosine: number; proximity: number; keywords: number };
  auto_threshold: number;
  review_threshold: number;
  location_weights: { gps: number; map_pin: number };
  crowd_factor: number;
  staleness_hours: number;
  staleness_cap: number;
  crowd_counts: "reports" | "people";
  urgent_severity: number;
  medium_severity: number;
  delay_days: number;
  categories: Category[];
}

export interface Queue {
  groups: Group[];
  parameters: Parameters;
  generated_at: string;
}

const post = (path: string, token: string, body?: unknown) =>
  request(path, { method: "POST", token, body });

export const officerLogin = (username: string) =>
  request<{ token: string; username: string }>("/officer/demo-login", {
    method: "POST",
    body: { username },
  });
export const getQueue = (token: string, closed: boolean) =>
  request<Queue>(`/officer/queue?closed=${closed}`, { token });
export const unmerge = (token: string, id: string) => post(`/officer/reports/${id}/unmerge`, token);
export const undoMove = (token: string, id: string) => post(`/officer/reports/${id}/undo`, token);
export const deleteDuplicate = (token: string, id: string) =>
  request(`/officer/reports/${id}`, { method: "DELETE", token });
export const confirmCandidate = (token: string, complaintId: string, candidateId: string) =>
  post(`/officer/candidates/${complaintId}/${candidateId}/confirm`, token);
export const rejectCandidate = (token: string, complaintId: string, candidateId: string) =>
  post(`/officer/candidates/${complaintId}/${candidateId}/reject`, token);
export const reprocessPending = (token: string) => post(`/officer/reprocess`, token);
export const mergeGroups = (token: string, from: string, into: string) =>
  post(`/officer/groups/${from}/merge`, token, { target_group_id: into });
export const setStatus = (token: string, group: string, status: string, note: string) =>
  post(`/officer/groups/${group}/status`, token, { status, note });

export async function getOfficerPhoto(token: string, photoId: string): Promise<Blob> {
  const response = await fetch(`/api/proxy/officer/photos/${encodeURIComponent(photoId)}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Photo could not be loaded.");
  return response.blob();
}

export const getCategories = (token: string) => request<Category[]>("/officer/categories", { token });
export const getKeywords = (token: string) => request<Keyword[]>("/officer/keywords", { token });
export const saveKeyword = (token: string, k: Omit<Keyword, "id">, id?: number) =>
  request<{ rescored: number }>(id ? `/officer/keywords/${id}` : "/officer/keywords", {
    method: id ? "PUT" : "POST",
    token,
    body: k,
  });
export const deleteKeyword = (token: string, id: number) =>
  request<{ rescored: number }>(`/officer/keywords/${id}`, { method: "DELETE", token });
