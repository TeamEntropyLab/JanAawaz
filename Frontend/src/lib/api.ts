import type {
  Complaint,
  DuplicateCandidate,
  PublicStats,
  SubmitPayload,
  SubmitResult,
  TrackResult,
  TranscribeResult,
} from "./types";

/**
 * All browser requests go to the same-origin proxy route. The proxy forwards
 * them to the FastAPI backend using the server-only API_BASE_URL variable,
 * so the backend URL and tunnel are never exposed to the browser.
 */
const BASE = "/api/proxy";

export type ApiErrorCode =
  | "network"
  | "timeout"
  | "backend_unavailable"
  | "unauthorized"
  | "not_found"
  | "invalid"
  | "expired"
  | "server";

export class ApiError extends Error {
  status: number;
  code: ApiErrorCode;
  detail?: string;

  constructor(code: ApiErrorCode, status: number, message?: string, detail?: string) {
    super(message || code);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}

interface RequestOptions {
  method?: string;
  token?: string | null;
  body?: unknown;
  raw?: Blob;
  timeoutMs?: number;
  signal?: AbortSignal;
}

function codeFromStatus(status: number): ApiErrorCode {
  if (status === 401 || status === 403) return "unauthorized";
  if (status === 404) return "not_found";
  if (status === 410) return "expired";
  if (status === 400 || status === 422) return "invalid";
  if (status === 503) return "backend_unavailable";
  return "server";
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", token, body, raw, timeoutMs = 20000, signal } = options;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", onAbort, { once: true });
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  let payload: BodyInit | undefined;
  if (raw) {
    headers["Content-Type"] = "application/octet-stream";
    payload = raw;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: payload,
      signal: controller.signal,
      cache: "no-store",
    });
  } catch (error) {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
    if (error instanceof DOMException && error.name === "AbortError") {
      if (signal?.aborted) throw error;
      throw new ApiError("timeout", 0, "The request took too long.");
    }
    throw new ApiError("network", 0, "Could not reach the service.");
  }
  clearTimeout(timer);
  signal?.removeEventListener("abort", onAbort);

  let data: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    // Sessions are held in server memory, so a restart signs everyone out.
    if (response.status === 401 && token && !path.startsWith("/officer")) {
      localStorage.removeItem("ja_token");
      localStorage.removeItem("ja_phone");
      window.location.assign("/");
    }
    const detailObj =
      data && typeof data === "object" && "detail" in data
        ? (data as { detail?: unknown }).detail
        : undefined;
    const detail =
      typeof detailObj === "string"
        ? detailObj
        : detailObj && typeof detailObj === "object" && "message" in detailObj
          ? String((detailObj as { message: unknown }).message)
          : undefined;
    throw new ApiError(codeFromStatus(response.status), response.status, detail, detail);
  }

  return data as T;
}

/* ---------------- Normalizers ---------------- */

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function normalizeComplaint(raw: unknown): Complaint {
  const r = asRecord(raw);
  const id = asString(r.id ?? r.research_id ?? r.reference_id ?? r.complaint_id);
  const location =
    asString(r.location) ||
    [asString(r.address), asString(r.ward ? `Ward ${r.ward}` : ""), asString(r.municipality)]
      .filter(Boolean)
      .join(", ");
  const photos = Array.isArray(r.photos)
    ? r.photos
        .map((entry) => {
          const p = asRecord(entry);
          const photoId = asString(p.id);
          if (!photoId) return null;
          return {
            id: photoId,
            content_type: asString(p.content_type, "image/jpeg"),
            size_bytes: asNumber(p.size_bytes),
          };
        })
        .filter((p): p is NonNullable<typeof p> => p !== null)
    : undefined;
  return {
    id,
    description: asString(r.description ?? r.summary ?? r.transcript ?? r.title),
    location,
    status: (asString(r.status, "submitted") as Complaint["status"]) || "submitted",
    created_at: asString(r.created_at ?? r.submitted_at ?? r.created),
    municipality: asString(r.municipality) || undefined,
    ward: r.ward !== undefined && r.ward !== null ? String(r.ward) : undefined,
    photos,
    photo_count: typeof r.photo_count === "number" ? r.photo_count : photos?.length,
  };
}

/* ---------------- Auth ---------------- */

export async function sendOtp(phone: string): Promise<void> {
  await request("/auth/send-otp", {
    method: "POST",
    body: { phone },
    timeoutMs: 15000,
  });
}

export async function verifyOtp(
  phone: string,
  code: string,
): Promise<{ token: string; phone: string }> {
  const data = asRecord(
    await request("/auth/verify-otp", {
      method: "POST",
      body: { phone, code },
      timeoutMs: 15000,
    }),
  );
  const token = asString(data.token ?? data.access_token);
  if (!token) {
    throw new ApiError("server", 500, "The service did not return a session.");
  }
  return { token, phone: asString(data.phone, phone) };
}

/* ---------------- Public data ---------------- */

export async function getPublicStats(signal?: AbortSignal): Promise<PublicStats> {
  const data = asRecord(await request<unknown>("/stats/public", { signal, timeoutMs: 12000 }));
  const source = data.stats ? asRecord(data.stats) : data;
  const completed = asNumber(source.completed ?? source.resolved ?? source.done);
  const delayed = asNumber(source.delayed);
  const unaddressed = asNumber(source.unaddressed ?? source.pending);
  const total = asNumber(source.total) || completed + delayed + unaddressed;
  const updated = source.updated_at ?? source.last_updated ?? null;
  return {
    total,
    completed,
    delayed,
    unaddressed,
    updated_at: typeof updated === "string" ? updated : null,
  };
}

export async function trackComplaint(id: string): Promise<TrackResult> {
  const raw = asRecord(
    await request<unknown>(`/complaints/track/${encodeURIComponent(id)}`, { timeoutMs: 15000 }),
  );
  const source = raw.complaint ? asRecord(raw.complaint) : raw;
  const historyRaw = Array.isArray(source.history)
    ? source.history
    : Array.isArray(raw.history)
      ? raw.history
      : [];
  const history = historyRaw.map((entry) => {
    const e = asRecord(entry);
    return {
      status: (asString(e.status, "submitted") as TrackResult["status"]) || "submitted",
      at: asString(e.at ?? e.created_at ?? e.updated_at),
      note: asString(e.note) || undefined,
    };
  });
  const created = asString(source.created_at ?? source.submitted_at) || undefined;
  return {
    id: asString(source.id ?? source.research_id, id),
    status: (asString(source.status, "submitted") as TrackResult["status"]) || "submitted",
    description: asString(source.description ?? source.summary) || undefined,
    location: asString(source.location ?? source.address) || undefined,
    created_at: created,
    updated_at: asString(source.updated_at ?? source.last_updated) || created,
    history,
  };
}

/* ---------------- Authenticated citizen data ---------------- */

export interface UploadedPhoto {
  id: string;
  content_type: string;
  size_bytes: number;
}

export function uploadComplaintPhoto(
  token: string,
  file: Blob,
  filename: string,
  onProgress: (percent: number) => void,
): Promise<UploadedPhoto> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const form = new FormData();
    form.append("file", file, filename);
    xhr.open("POST", `${BASE}/complaints/photos`);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onreadystatechange = () => {
      if (xhr.readyState !== XMLHttpRequest.DONE) return;
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as UploadedPhoto);
        } catch {
          reject(new ApiError("server", 500, "The photo upload response was invalid."));
        }
      } else {
        if (xhr.status === 401) {
          localStorage.removeItem("ja_token");
          localStorage.removeItem("ja_phone");
          window.location.assign("/");
        }
        let detail: string | undefined;
        if (xhr.responseText) {
          try {
            const parsed = JSON.parse(xhr.responseText) as { detail?: unknown };
            if (typeof parsed?.detail === "string") detail = parsed.detail;
          } catch {
            detail = undefined;
          }
        }
        reject(new ApiError(codeFromStatus(xhr.status), xhr.status, detail || "The photo could not be uploaded.", detail));
      }
    };
    xhr.onerror = () => reject(new ApiError("network", 0, "Could not upload the photo."));
    xhr.send(form);
  });
}

export async function deleteDraftPhoto(token: string, photoId: string): Promise<void> {
  await request(`/complaints/photos/${encodeURIComponent(photoId)}`, {
    method: "DELETE",
    token,
  });
}

export async function getCitizenPhoto(token: string, photoId: string): Promise<Blob> {
  const response = await fetch(`${BASE}/complaints/photos/${encodeURIComponent(photoId)}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Photo could not be loaded.");
  return response.blob();
}

export async function getMyComplaints(
  token: string,
  signal?: AbortSignal,
): Promise<Complaint[]> {
  const data = await request<unknown>("/complaints/mine", { token, signal });
  const record = asRecord(data);
  const list = Array.isArray(data)
    ? data
    : Array.isArray(record.items)
      ? record.items
      : Array.isArray(record.complaints)
        ? record.complaints
        : [];
  return list.map(normalizeComplaint).filter((item) => Boolean(item.id));
}

export async function transcribeAudio(token: string, audio: Blob): Promise<TranscribeResult> {
  const data = asRecord(
    await request("/complaints/transcribe", {
      method: "POST",
      token,
      raw: audio,
      timeoutMs: 180000,
    }),
  );
  const transcript = asString(data.transcript ?? data.text);
  const pending = Boolean(data.pending_processing) || !transcript;
  const audioKey = asString(data.audio_key) || null;
  return {
    transcript,
    original_transcript: asString(data.original_transcript, transcript) || undefined,
    pending_processing: pending,
    audioKey,
  };
}

export async function getDuplicateCandidates(
  token: string,
  input: {
    transcript: string;
    lat: number | null;
    lng: number | null;
    municipality?: string;
    ward?: string;
  },
  signal?: AbortSignal,
): Promise<DuplicateCandidate[]> {
  const data = await request<unknown>("/complaints/duplicates", {
    method: "POST",
    token,
    body: {
      transcript: input.transcript,
      lat: input.lat,
      lng: input.lng,
      municipality: input.municipality,
      ward: input.ward,
    },
    signal,
    timeoutMs: 15000,
  });
  const record = asRecord(data);
  const list = Array.isArray(data)
    ? data
    : Array.isArray(record.candidates)
      ? record.candidates
      : Array.isArray(record.duplicates)
        ? record.duplicates
        : [];
  return list
    .map((item) => {
      const r = asRecord(item);
      const id = asString(r.id ?? r.research_id);
      if (!id) return null;
      const candidate: DuplicateCandidate = {
        id,
        description: asString(r.description ?? r.summary ?? r.transcript),
        status: asString(r.status) || undefined ? (asString(r.status) as DuplicateCandidate["status"]) : undefined,
        location: asString(r.location ?? r.address) || undefined,
        reason: asString(r.reason) || undefined,
        similarity: typeof r.similarity === "number" ? r.similarity : undefined,
      };
      return candidate;
    })
    .filter((item): item is DuplicateCandidate => item !== null);
}

export async function submitComplaint(
  token: string,
  payload: SubmitPayload,
): Promise<SubmitResult> {
  const data = asRecord(
    await request("/complaints", {
      method: "POST",
      token,
      body: {
        transcript: payload.transcript,
        original_transcript: payload.originalTranscript,
        pending_processing: payload.pendingProcessing,
        audio_key: payload.audioKey,
        address: payload.address,
        municipality: payload.municipality,
        ward: payload.ward,
        lat: payload.lat,
        lng: payload.lng,
        duplicate_choice: payload.duplicateChoice,
        duplicate_of: payload.duplicateId,
        location_source: payload.locationSource ?? "map_pin",
        photo_ids: payload.photoIds,
      },
      timeoutMs: 60000,
    }),
  );
  const source = data.complaint ? asRecord(data.complaint) : data;
  const id = asString(source.id ?? source.research_id ?? source.reference_id);
  if (!id) {
    throw new ApiError("server", 500, "The service did not return a Research ID.");
  }
  const rawDuplicates = Array.isArray(source.duplicates) ? source.duplicates : [];
  const duplicates: DuplicateCandidate[] = rawDuplicates
    .map((item): DuplicateCandidate | null => {
      const r = asRecord(item);
      const dupId = asString(r.id ?? r.research_id);
      if (!dupId) return null;
      return {
        id: dupId,
        description: asString(r.description ?? r.summary),
        location: asString(r.location ?? r.address) || undefined,
      };
    })
    .filter((item): item is DuplicateCandidate => item !== null);

  return {
    id,
    status: (asString(source.status, "submitted") as SubmitResult["status"]) || "submitted",
    submitted_at: asString(source.submitted_at ?? source.created_at, new Date().toISOString()),
    location: asString(source.location ?? source.address) || undefined,
    processing_pending:
      typeof source.processing_pending === "boolean"
        ? source.processing_pending
        : payload.pendingProcessing,
    duplicates,
  };
}
