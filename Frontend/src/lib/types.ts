export type Lang = "en" | "ne";

export type ComplaintStatus =
  | "submitted"
  | "pending_processing"
  | "under_review"
  | "merged"
  | "in_progress"
  | "resolved"
  | "rejected";

export interface ComplaintPhoto {
  id: string;
  content_type: string;
  size_bytes: number;
}

export interface Complaint {
  id: string;
  description: string;
  location: string;
  status: ComplaintStatus;
  created_at: string;
  municipality?: string;
  ward?: string;
  photos?: ComplaintPhoto[];
  photo_count?: number;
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
  audioKey?: string | null;
}

export interface SubmitResult {
  id: string;
  status: ComplaintStatus;
  submitted_at: string;
  location?: string;
  processing_pending?: boolean;
  duplicates?: DuplicateCandidate[];
}

export interface LocationValue {
  address: string;
  municipality: string;
  ward: string;
  lat: number | null;
  lng: number | null;
  source?: "gps" | "map_pin";
}

export interface SubmitPayload {
  transcript: string;
  originalTranscript: string | null;
  pendingProcessing: boolean;
  audioKey: string | null;
  address: string;
  municipality: string;
  ward: string;
  lat: number | null;
  lng: number | null;
  duplicateChoice: "same" | "different" | null;
  duplicateId: string | null;
  locationSource?: "gps" | "map_pin";
  photoIds: string[];
}
