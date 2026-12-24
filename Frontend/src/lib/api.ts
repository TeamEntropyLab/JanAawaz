import type {
  Complaint,
  DuplicateCandidate,
  PlaceOption,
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
  formData?: FormData;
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

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", token, body, formData, timeoutMs = 20000, signal } = options;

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
  if (formData) {
    payload = formData;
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
  return {
    id,
    description: asString(r.description ?? r.summary ?? r.transcript ?? r.title),
    location,
    status: (asString(r.status, "submitted") as Complaint["status"]) || "submitted",
    created_at: asString(r.created_at ?? r.submitted_at ?? r.created),
    municipality: asString(r.municipality) || undefined,
    ward: r.ward !== undefined && r.ward !== null ? String(r.ward) : undefined,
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

/**
 * Test authentication feature flag. Enabled only in development/staging.
 * Production builds must have NODE_ENV=production or explicitly disable this.
 */
function isTestAuthEnabled(): boolean {
  if (typeof window === "undefined") return false;
  // In production (NODE_ENV === "production"), test auth is always disabled.
  if (process.env.NODE_ENV === "production") return false;
  // Otherwise enabled for development/testing.
  return true;
}

/**
 * Check if credentials match the test user.
 * Test user: phone +977 9812345678, OTP 111111
 */
function isTestUser(phone: string, code: string): boolean {
  if (!isTestAuthEnabled()) return false;
  return phone === "+9779812345678" && code === "111111";
}

/**
 * Generate a mock token for test user.
 */
function generateTestToken(): string {
  return `test_token_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

export async function verifyOtp(
  phone: string,
  code: string,
): Promise<{ token: string; phone: string }> {
  // Check test authentication first (development-only bypass).
  if (isTestUser(phone, code)) {
    return { token: generateTestToken(), phone };
  }

  // Fall through to real API for production or mismatched credentials.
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

/**
 * Check if a token belongs to the test user (development-only).
 */
function isTestToken(token: string): boolean {
  if (!isTestAuthEnabled()) return false;
  return token.startsWith("test_token_");
}

/**
 * Get a test complaint for development/testing.
 */
function getTestComplaint(): Complaint {
  return {
    id: "JA-TEST001",
    description: "Water not coming in Bhaktapur",
    location: "Bhaktapur, Ward 10",
    status: "submitted",
    created_at: new Date().toISOString(),
    municipality: "Bhaktapur",
    ward: "10",
  };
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
  const complaints = list.map(normalizeComplaint).filter((item) => Boolean(item.id));

  // Inject test complaint for test user (development-only).
  if (isTestToken(token)) {
    return [getTestComplaint(), ...complaints];
  }

  return complaints;
}

export async function transcribeAudio(
  token: string,
  audio: Blob,
  fileName = "complaint.webm",
): Promise<TranscribeResult> {
  const form = new FormData();
  form.append("file", audio, fileName);
  const data = asRecord(
    await request("/complaints/transcribe", {
      method: "POST",
      token,
      formData: form,
      timeoutMs: 90000,
    }),
  );
  const transcript = asString(data.transcript ?? data.text);
  const pending = Boolean(data.pending_processing) || !transcript;
  return {
    transcript,
    original_transcript: asString(data.original_transcript, transcript) || undefined,
    pending_processing: pending,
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
  const form = new FormData();
  form.append("transcript", payload.transcript);
  if (payload.originalTranscript !== null) {
    form.append("original_transcript", payload.originalTranscript);
  }
  form.append("pending_processing", String(payload.pendingProcessing));
  form.append("address", payload.address);
  form.append("municipality", payload.municipality);
  form.append("ward", payload.ward);
  if (payload.municipalityId) form.append("municipality_id", payload.municipalityId);
  if (payload.wardId) form.append("ward_id", payload.wardId);
  if (payload.lat !== null) form.append("lat", String(payload.lat));
  if (payload.lng !== null) form.append("lng", String(payload.lng));
  if (payload.duplicateChoice) form.append("duplicate_choice", payload.duplicateChoice);
  if (payload.duplicateId) form.append("duplicate_of", payload.duplicateId);
  if (payload.audio) form.append("audio", payload.audio, "complaint.webm");

  const data = asRecord(
    await request("/complaints", {
      method: "POST",
      token,
      formData: form,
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

/* ---------------- Locations ---------------- */

export interface NamedOption {
  id: string;
  name: string;
}

function normalizeOptions(raw: unknown): NamedOption[] {
  const record = asRecord(raw);
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(record.items)
      ? record.items
      : Array.isArray(record.municipalities)
        ? record.municipalities
        : Array.isArray(record.wards)
          ? record.wards
          : [];
  return list
    .map((item) => {
      if (typeof item === "string") return { id: item, name: item };
      const r = asRecord(item);
      const name = asString(r.name ?? r.title);
      const id = String(r.id ?? r.code ?? name);
      return name ? { id, name } : null;
    })
    .filter((item): item is NamedOption => item !== null);
}

export async function getMunicipalities(signal?: AbortSignal): Promise<NamedOption[]> {
  return normalizeOptions(await request("/locations/municipalities", { signal, timeoutMs: 12000 }));
}

export async function getWards(
  municipalityId: string,
  signal?: AbortSignal,
): Promise<NamedOption[]> {
  return normalizeOptions(
    await request(`/locations/wards?municipality_id=${encodeURIComponent(municipalityId)}`, {
      signal,
      timeoutMs: 12000,
    }),
  );
}

export async function searchPlaces(query: string, signal?: AbortSignal): Promise<PlaceOption[]> {
  const data = await request<unknown>(
    `/locations/search?q=${encodeURIComponent(query)}`,
    { signal, timeoutMs: 12000 },
  );
  const record = asRecord(data);
  const list = Array.isArray(data) ? data : Array.isArray(record.items) ? record.items : [];
  return list
    .map((item): PlaceOption | null => {
      const r = asRecord(item);
      const name = asString(r.name ?? r.display_name ?? r.label);
      if (!name) return null;
      return {
        id: String(r.id ?? name),
        name,
        address: asString(r.address) || undefined,
        lat: typeof r.lat === "number" ? r.lat : typeof r.latitude === "number" ? r.latitude : undefined,
        lng: typeof r.lng === "number" ? r.lng : typeof r.longitude === "number" ? r.longitude : undefined,
      };
    })
    .filter((item): item is PlaceOption => item !== null);
}
