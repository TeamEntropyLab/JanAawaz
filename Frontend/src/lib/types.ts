export type Lang = "en" | "ne";

export type ComplaintStatus =
  | "submitted"
  | "pending_processing"
  | "under_review"
  | "in_progress"
  | "resolved"
  | "rejected";

export interface Complaint {
  id: string;
  description: string;
  location: string;
  status: ComplaintStatus;
  created_at: string;
  municipality?: string;
  ward?: string;
}

export interface PublicStats {
  total: number;
  completed: number;
  delayed: number;
  unaddressed: number;
  updated_at: string | null;
}

export interface TrackEvent {
  status: ComplaintStatus;
  at: string;
  note?: string;
}

export interface TrackResult {
  id: string;
  status: ComplaintStatus;
  description?: string;
  location?: string;
  created_at?: string;
  updated_at?: string;
  history?: TrackEvent[];
}

export interface DuplicateCandidate {
  id: string;
  description: string;
  status?: ComplaintStatus;
  location?: string;
  reason?: string;
  similarity?: number;
}

export interface TranscribeResult {
  transcript: string;
  original_transcript?: string;
  pending_processing: boolean;
}

export interface SubmitResult {
  id: string;
  status: ComplaintStatus;
  submitted_at: string;
  location?: string;
  processing_pending?: boolean;
  duplicates?: DuplicateCandidate[];
}

export interface PlaceOption {
  id: string;
  name: string;
  lat?: number;
  lng?: number;
  address?: string;
}

export interface LocationValue {
  address: string;
  municipality: string;
  municipalityId: string;
  ward: string;
  wardId: string;
  lat: number | null;
  lng: number | null;
}

export interface SubmitPayload {
  transcript: string;
  originalTranscript: string | null;
  pendingProcessing: boolean;
  address: string;
  municipality: string;
  ward: string;
  municipalityId?: string;
  wardId?: string;
  lat: number | null;
  lng: number | null;
  audio: Blob | null;
  duplicateChoice: "same" | "different" | null;
  duplicateId: string | null;
}
