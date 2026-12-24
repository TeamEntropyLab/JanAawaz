# API Reference

Complete documentation of all JanAawaz backend endpoints.

**Base URL:** `http://localhost:8000` (or your configured `API_BASE_URL`)

**Authentication:** All endpoints (except `/health`) require `X-API-Key` header with the API key from `ai-worker/.env`.

**Interactive docs:** Visit **http://localhost:8000/docs** (Swagger UI) or **http://localhost:8000/redoc** (ReDoc) for an interactive API explorer.

---

## Health & Status

### GET /health

Check if the backend is running and models are loaded.

**Authentication:** Not required

**Response:**
```json
{
  "status": "ok",
  "asr_model": "DOAIxILPRL-KU/nepalienglish-codemix-model-small",
  "offline_mode": false,
  "database": "supabase"
}
```

**Fields:**
- `status` — Always `"ok"` if endpoint responds
- `asr_model` — Speech-to-text model in use
- `offline_mode` — Whether models are cached offline
- `database` — Storage backend (`"supabase"` or `"memory"`)

---

## Authentication (Citizen)

### POST /auth/send-otp

Request an OTP code for citizen login.

**Request:**
```json
{
  "phone": "+9779841234567"
}
```

**Response (mock mode):**
```json
{
  "ok": true
}
```

**Errors:**
- `422` — Invalid phone number (must be 10-digit Nepali number)
- `503` — SMS not set up (if `OTP_MODE ≠ "mock"`)

**Notes:**
- In mock mode (`OTP_MODE=mock`), the code is `DEMO_OTP` (default: `111111`)
- In production, integrate with an SMS provider

### POST /auth/verify-otp

Verify OTP code and get authentication token.

**Request:**
```json
{
  "phone": "+9779841234567",
  "code": "111111"
}
```

**Response:**
```json
{
  "token": "SflKxwRJSM...",
  "phone": "+9779841234567"
}
```

**Errors:**
- `400` — Wrong code
- `410` — Code expired or too many attempts

**Notes:**
- Code expires after 5 minutes
- Maximum 5 attempts per code
- Use the returned `token` as `Authorization: Bearer {token}` for citizen endpoints

---

## Complaints (Citizen)

All citizen endpoints require `Authorization: Bearer {token}` header.

### POST /complaints/transcribe

Convert audio recording to text.

**Request:**
Raw audio bytes as the request body (no JSON). Browser will send:
- WebM (default)
- MP4
- OGG
- Other browser-supported formats

**Response:**
```json
{
  "transcript": "Road को पक्को काम गरिएको छैन",
  "original_transcript": "Road को पक्को काम गरिएको छैन",
  "pending_processing": false
}
```

**Fields:**
- `transcript` — Cleaned transcribed text
- `original_transcript` — Original transcription (before cleaning)
- `pending_processing` — `true` if embedding failed and needs retry

**Errors:**
- `400` — Empty recording
- `413` — Recording too large (>15 MB)
- `422` — Not a readable recording or too long (>180 seconds)
- `503` — Speech model is not available

**Notes:**
- Audio is NOT stored (transcribed and discarded immediately)
- Transcription happens synchronously (may take 10–30 seconds)
- First run loads the model (~1–2 minutes)

### POST /complaints/duplicates

Find potential duplicate complaints.

**Request:**
```json
{
  "transcript": "Road को पक्को काम गरिएको छैन",
  "lat": 27.7172,
  "lng": 85.3240
}
```

**Response:**
```json
{
  "candidates": [
    {
      "id": "JA-ABC123",
      "description": "Road has potholes near my house",
      "status": "submitted",
      "location": "Ward 5, Kathmandu",
      "similarity": 0.8234,
      "reason": "Same category, 150 m away, 82% similar wording"
    }
  ]
}
```

**Fields:**
- `id` — Research ID (unique complaint identifier)
- `description` — Original complaint text
- `status` — Current status (submitted, under_review, etc.)
- `location` — Readable location string
- `similarity` — Cosine similarity (0–1, where 1 is identical)
- `reason` — Human-readable explanation

**Errors:**
- `422` — Invalid request (missing fields, coordinates outside Nepal, etc.)

**Notes:**
- Returns up to 3 candidates, sorted by similarity (highest first)
- Matching criteria: same category, within CLUSTER_RADIUS_M, similarity ≥ SIMILARITY_THRESHOLD
- Uses semantic similarity (embeddings), not keyword matching

### POST /complaints

Submit a complaint.

**Request:**
```json
{
  "transcript": "Road ko pakko kam garieako chaena",
  "original_transcript": "Road को पक्को काम गरिएको छैन",
  "lat": 27.7172,
  "lng": 85.3240,
  "address": "Bagmati Bridge",
  "municipality": "Kathmandu",
  "ward": "5",
  "duplicate_choice": "different",
  "duplicate_of": "JA-ABC123",
  "pending_processing": false
}
```

**Fields:**
- `transcript` — Complaint text (required; 2–5000 characters)
- `original_transcript` — Original before cleaning (optional; becomes immutable)
- `lat`, `lng` — Location coordinates (required; must be in Nepal)
- `address` — Manual address (optional)
- `municipality`, `ward` — Administrative divisions (optional)
- `duplicate_choice` — `"same"`, `"different"`, or omit (optional)
- `duplicate_of` — Research ID of chosen duplicate (optional)
- `pending_processing` — Whether embedding is still being generated (optional)

**Response:**
```json
{
  "id": "JA-ABC123",
  "status": "submitted",
  "submitted_at": "2026-01-15T14:23:45Z",
  "location": "Ward 5, Kathmandu",
  "processing_pending": false
}
```

**Fields:**
- `id` — Unique Research ID (use for tracking)
- `status` — `"submitted"` or `"pending_processing"`
- `submitted_at` — ISO 8601 timestamp
- `location` — Readable location
- `processing_pending` — `true` if embedding is still being generated

**Errors:**
- `422` — Invalid coordinates, missing location, or text outside character range
- `503` — Database is not available

**Notes:**
- Text must be between 2 and 5000 characters
- Coordinates must be inside Nepal
- Complaint is automatically merged if it matches an existing one (based on similarity and distance)
- If embedding failed during transcription, `processing_pending` will be `true` and the complaint will be retried in the background

### GET /complaints/mine

List all complaints submitted by the current citizen.

**Response:**
```json
[
  {
    "id": "JA-ABC123",
    "description": "Road has potholes",
    "location": "Ward 5, Kathmandu",
    "status": "in_progress",
    "created_at": "2026-01-15T14:23:45Z",
    "municipality": "Kathmandu",
    "ward": "5"
  }
]
```

**Fields:**
- `id` — Research ID
- `description` — Complaint text
- `location` — Readable location
- `status` — Current status
- `created_at` — When submitted
- `municipality`, `ward` — Administrative info

**Notes:**
- Sorted by creation date (newest first)
- Does not include full transcripts or personal data
- Includes both original complaints and duplicates the citizen submitted

### GET /complaints/track/{report_id}

Track a specific complaint by Research ID (public, no authentication required).

**Example:** `GET /complaints/track/JA-ABC123`

**Response:**
```json
{
  "id": "JA-ABC123",
  "status": "in_progress",
  "location": "Ward 5, Kathmandu",
  "created_at": "2026-01-15T14:23:45Z",
  "updated_at": "2026-01-16T10:00:00Z",
  "history": [
    {
      "status": "submitted",
      "at": "2026-01-15T14:23:45Z"
    },
    {
      "status": "under_review",
      "at": "2026-01-15T15:00:00Z"
    },
    {
      "status": "in_progress",
      "at": "2026-01-16T10:00:00Z"
    }
  ]
}
```

**Fields:**
- `id` — Research ID
- `status` — Current status
- `location` — Readable location
- `created_at` — When submitted
- `updated_at` — When last updated
- `history` — Array of status changes over time

**Errors:**
- `404` — Research ID not found

**Notes:**
- **Public endpoint** (no authentication)
- Does not expose phone, transcripts, or personal names
- Shows status history with timestamps (but not officer notes or internal fields)
- Can be accessed by anyone with the Research ID

### GET /stats/public

Get public statistics about the platform.

**Response:**
```json
{
  "completed": 42,
  "delayed": 5,
  "unaddressed": 128,
  "total": 175,
  "updated_at": "2026-01-16T10:00:00Z"
}
```

**Fields:**
- `completed` — Complaints marked resolved
- `delayed` — Open complaints older than DELAY_DAYS (default: 7 days)
- `unaddressed` — Open complaints newer than DELAY_DAYS
- `total` — Sum of above (rejected complaints not included)
- `updated_at` — When stats were last calculated

**Notes:**
- **Public endpoint** (no authentication)
- Used for dashboard homepage
- Excludes rejected complaints and soft-deleted duplicates

---

## Officer Console

All officer endpoints require:
1. `Authorization: Bearer {token}` header (from `/officer/login`)
2. `X-API-Key` header with the API key

### POST /officer/login

Sign in to the officer console.

**Request:**
```json
{
  "passcode": "your-passcode"
}
```

**Response:**
```json
{
  "token": "SflKxwRJSM..."
}
```

**Errors:**
- `401` — Wrong passcode
- `429` — Too many attempts (wait 5 minutes)

**Notes:**
- Passcode is from `OFFICER_PASSCODE` in `.env`
- Token expires after 12 hours
- Use returned `token` as `Authorization: Bearer {token}` for officer endpoints

### GET /officer/queue

Get the complaint queue (all complaints sorted by priority).

**Query parameters:**
- `closed=false` (default) — Show open complaints
- `closed=true` — Show resolved/rejected complaints

**Response:**
```json
{
  "groups": [
    {
      "group_id": "g_a1b2c3",
      "level": "high",
      "score": 9.0,
      "severity": 9,
      "reporters": 1,
      "oldest_at": "2026-01-15T14:23:45Z",
      "members": [
        {
          "id": "JA-ABC123",
          "transcript": "Live wire down in Ward 5",
          "original_transcript": "तार झुन्डिएको छ",
          "category": "electricity",
          "severity": 9,
          "status": "submitted",
          "location": "Ward 5, Kathmandu",
          "created_at": "2026-01-15T14:23:45Z",
          "lat": 27.7172,
          "lng": 85.3240
        }
      ]
    }
  ]
}
```

**Fields:**
- `group_id` — Unique group identifier (groups complaints that are merged)
- `level` — Urgency level (`"high"`, `"medium"`, `"low"`)
- `score` — Priority score (severity × crowd multiplier)
- `severity` — Highest severity in the group
- `reporters` — Number of unique people who reported
- `oldest_at` — When the first complaint in this group was submitted
- `members` — Array of individual complaints in the group

**Notes:**
- Sorted by: level (high→medium→low), then score (descending), then severity, then reporter count, then creation time
- Each group represents complaints that have been auto-merged or manually merged
- Officers can drill down into groups to see all merged complaints

### POST /officer/groups/{group_id}/status

Update the status of a complaint group.

**URL:** `/officer/groups/g_a1b2c3/status`

**Request:**
```json
{
  "status": "in_progress",
  "note": "Sent electrician to assess the situation"
}
```

**Fields:**
- `status` — New status: `"under_review"`, `"in_progress"`, `"resolved"`, or `"rejected"`
- `note` — Optional public note (visible to citizens on tracking page)

**Response:**
```json
{
  "ok": true
}
```

**Errors:**
- `404` — Group not found
- `422` — Invalid status

**Notes:**
- Status change is recorded in the audit trail
- Changes apply to all complaints in the group
- Note is visible to citizens

### POST /officer/groups/{group_id}/merge

Merge two complaint groups.

**URL:** `/officer/groups/g_a1b2c3/merge`

**Request:**
```json
{
  "target_group_id": "g_x9y8z7"
}
```

**Response:**
```json
{
  "ok": true
}
```

**Errors:**
- `404` — Source or target group not found
- `422` — Invalid merge operation

**Notes:**
- Moves all complaints from source group to target group
- Target group's status and other properties are preserved
- Operation is recorded in audit trail

### POST /officer/reports/{report_id}/unmerge

Unmerge a complaint from its group (split it back out).

**URL:** `/officer/reports/JA-ABC123/unmerge`

**Request:** Empty JSON object `{}`

**Response:**
```json
{
  "ok": true
}
```

**Errors:**
- `404` — Report not found
- `422` — Can't unmerge (e.g., it's the anchor of the group)

**Notes:**
- Creates a new group containing just this complaint
- Previous group's status is preserved

### DELETE /officer/reports/{report_id}

Delete a duplicate complaint from the system (soft-delete).

**URL:** `DELETE /officer/reports/JA-ABC123`

**Response:**
```json
{
  "ok": true
}
```

**Errors:**
- `404` — Report not found
- `422` — Can't delete (e.g., it's the last complaint in a group)

**Notes:**
- Soft-delete: complaint is marked as deleted but can be recovered
- Citizen who submitted it still counts toward reporter count
- Tracking page shows "Duplicate of an existing report"

### POST /officer/reports/{report_id}/undo

Undo the last status change for a complaint.

**URL:** `/officer/reports/JA-ABC123/undo`

**Request:** Empty JSON object `{}`

**Response:**
```json
{
  "ok": true
}
```

**Errors:**
- `404` — Report not found
- `422` — Nothing to undo

**Notes:**
- Reverts to the previous status
- Removes the last entry from the status history

---

## Keyword Management

Officer endpoints for managing complaint categories and severity.

### GET /officer/keywords

List all keywords (categories and severity).

**Response:**
```json
[
  {
    "id": 1,
    "word": "pothole",
    "category": "road",
    "severity": 5
  },
  {
    "id": 2,
    "word": "live wire",
    "category": "electricity",
    "severity": 9
  }
]
```

**Fields:**
- `id` — Keyword ID
- `word` — The keyword or phrase
- `category` — Classification (safety, electricity, water, road, sanitation, other)
- `severity` — Severity level (1–10)

### POST /officer/keywords

Add a new keyword.

**Request:**
```json
{
  "word": "flooded",
  "category": "water",
  "severity": 7
}
```

**Response:**
```json
{
  "keyword": {
    "id": 42,
    "word": "flooded",
    "category": "water",
    "severity": 7
  },
  "rescored": 15
}
```

**Fields:**
- `keyword` — The newly created keyword
- `rescored` — Number of existing complaints re-scored based on this new keyword

**Errors:**
- `422` — Duplicate keyword, invalid category, or severity out of range

**Notes:**
- Adding a keyword automatically re-scores existing complaints
- New keyword may cause some complaints to change category or severity

### PUT /officer/keywords/{keyword_id}

Update a keyword.

**URL:** `/officer/keywords/42`

**Request:**
```json
{
  "word": "flood",
  "category": "water",
  "severity": 8
}
```

**Response:**
```json
{
  "keyword": {
    "id": 42,
    "word": "flood",
    "category": "water",
    "severity": 8
  },
  "rescored": 23
}
```

**Notes:**
- Changing a keyword automatically re-scores matching complaints
- More complaints may be affected than when adding a keyword

### DELETE /officer/keywords/{keyword_id}

Delete a keyword.

**URL:** `DELETE /officer/keywords/42`

**Response:**
```json
{
  "ok": true,
  "rescored": 8
}
```

**Notes:**
- Deleting a keyword automatically re-scores complaints that matched it
- Affected complaints may change category or severity

---

## Error Responses

All errors follow this format:

```json
{
  "detail": "Human-readable error message"
}
```

**Common HTTP status codes:**

| Code | Meaning |
|------|---------|
| `200` | Success |
| `400` | Bad request (invalid data) |
| `401` | Unauthorized (missing or invalid token/API key) |
| `403` | Forbidden (not allowed for this role) |
| `404` | Not found |
| `410` | Gone (e.g., expired OTP) |
| `413` | Payload too large |
| `422` | Unprocessable entity (validation error) |
| `429` | Too many requests |
| `500` | Server error |
| `503` | Service unavailable (database or model not ready) |

---

## Rate Limiting

Currently not implemented. Coming soon:

- OTP code requests: X per hour per phone
- Officer login attempts: 10 per 5 minutes (per IP)
- API requests: Configurable per key

---

## Webhooks

Currently not implemented. Planned for:

- Complaint status changes
- New complaints in certain categories
- Officer queue updates

---

## Pagination

Currently not implemented. All list endpoints return all results (capped at ~1000 for practical reasons).

**Future:** Add `limit` and `offset` query parameters.

---

## Versioning

API version: `0.2.0` (shown in `/health` response under `version` field)

**Changelog:**
- v0.1.0 — Initial release
- v0.2.0 — Added translation, improved duplicate matching

**Deprecation policy:** Breaking changes will bump the major version. Minor changes are backward compatible.
