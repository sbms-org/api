# SBMS API Contract (v1)

> **Status:** revision 2 aligned. Auth/session, booking, showcase, support, trust, hiring and platform APIs are implemented; web, admin and mobile migrations are pending.
> **Base URL:** `/api/v1` (existing `API_BASE`).
> **Sources:** [`SBMS-REQUIREMENTS-EXTRACT.md`](./SBMS-REQUIREMENTS-EXTRACT.md), [`ROLES-MATRIX.md`](./ROLES-MATRIX.md), [`SCHEMA.md`](./SCHEMA.md), [`DECISIONS.md`](./DECISIONS.md), [`REVISION-2-DELTA.md`](./REVISION-2-DELTA.md).
> **Nature of this document:** the human-readable contract of record. OpenAPI generation and route-parity validation remain outstanding.
>
> **Revision 2 scope:** exactly **4 roles** (client, provider, support_agent, administrator) and **18 permissions** with **42 grants**. Payment settlement, invoices, receipts, platform fees, commissions and payouts are **out of scope**; their routes are not mounted unless `SBMS_PAYMENTS_ENABLED=true`. Broker and company surfaces are retired and not mounted unless `SBMS_BROKER_ENABLED=true` / `SBMS_COMPANIES_ENABLED=true`. Hiring remains in scope and is served by the hiring router. The legacy property-management API has been removed (ADR-004). Rows below that describe retired surfaces are retained for historical context and marked **[dormant]**. See [`REVISION-2-DELTA.md`](./REVISION-2-DELTA.md).

---

**Contents:** 1 Contract principles · 2 Global conventions · 3 Auth and sessions · 4 Error model · 5 Pagination · 6 Idempotency and concurrency · 7 Rate limits · 8 Resource representations · 9 Uploads · 10 Endpoint catalogue · 11 Critical flows · 12 Realtime · 13 Webhooks · 14 OpenAPI governance · 15 Client migration · 16 Compatibility · 17 Open-question interpretations · 18 FR coverage · 19 Verification and risks.

---

## 1. Contract Principles

| Principle | Rule |
|---|---|
| One contract | Web, admin, and mobile use the same `/api/v1` contract. Platform differences are presentation only. |
| API is authoritative | No client reads MySQL or Supabase. No client-side authorization decision is trusted. |
| Explicit versions | Major version in the path (`/api/v1`). Additive changes do not bump the major. |
| Stable identifiers | `operationId` and error `code` are permanent. Renaming either is a breaking change. |
| Schema-first | OpenAPI 3.1 is written before handlers; types and clients are generated from it. |
| Deny by default | Every operation declares an authentication mode and (except public operations) a permission. |
| Traceability | Every operation carries `x-fr` with the FR IDs it serves. |
| No secrets in URLs | Tokens, codes, and signed URLs are never logged or placed in query strings except one-time QR tokens with a short TTL. |
| Money is exact | Integer minor units and ISO currency; no floats anywhere in the contract. |
| Errors are actionable | Stable machine code, human message, field-level details, request ID. |

---

## 2. Global Conventions

### 2.1 Transport and encoding

- HTTPS only outside local development. TLS 1.2+.
- JSON requests and responses: `Content-Type: application/json; charset=utf-8`.
- Binary uploads: `application/octet-stream` per part, or `multipart/form-data` only for small single-shot images.
- Responses are UTF-8. Amharic is fully supported.
- `Content-Encoding: gzip`/`br` is negotiated by the reverse proxy for responses over 1 KB.
- Request bodies are limited to **1 MB** for JSON; media uses the upload session flow. Payment webhooks use a raw-body parser with a **256 KB** limit.

### 2.2 Request headers

| Header | Required | Purpose |
|---|---|---|
| `Authorization: Bearer <jwt>` | Protected operations | Access token. |
| `X-Request-ID` | Optional | Client correlation ID (UUID); server generates one if absent. Echoed in the response. |
| `Idempotency-Key` | Required on specified writes | 8–120 printable characters. Scoped to actor + method + path. |
| `If-Match` | Conditional writes | ETag/version precondition for mutable aggregates and settings. |
| `Accept-Language` | Optional | `en` (default) or `am`; unknown values fall back to `en`. |
| `X-Device-ID` | Login, OTP verification, MFA challenge, refresh | Stable per-install identifier; binds refresh tokens to a device. |
| `X-Client-Version` | Optional | App/build version for diagnostics and minimum-version enforcement. |
| `X-Client-Platform` | Optional | `web`, `android`, `ios`, `admin`. |

### 2.3 Response headers

| Header | Purpose |
|---|---|
| `X-Request-ID` | Correlation ID for support and logs. |
| `Content-Language` | Locale used to render human messages. |
| `ETag` | Version of the returned aggregate. |
| `Retry-After` | Seconds, on `429` and `503`. |
| `Deprecation` / `Sunset` | RFC 8594/9745 deprecation signalling. |
| `X-RateLimit-Limit` / `X-RateLimit-Remaining` / `X-RateLimit-Reset` | Rate-limit state on limited routes. |

### 2.4 Success envelope

```json
{
  "data": { "id": "018f4c2a-..." },
  "meta": {
    "request_id": "4f1c...",
    "pagination": null
  }
}
```

- `data` is the resource, an array, or an action result.
- `meta` always contains `request_id`; `pagination` is present only on lists.
- `204 No Content` has no body and is used for deletes and revokes.
- `201 Created` includes a `Location` header for the new resource.

### 2.5 Error envelope

```json
{
  "error": {
    "code": "SLOT_UNAVAILABLE",
    "message": "The selected time is no longer available.",
    "details": [
      { "field": "starts_at", "code": "overlap", "message": "Conflicts with an existing booking." }
    ],
    "request_id": "4f1c..."
  }
}
```

`details` is optional. `message` is localized; `code` is never localized.

### 2.6 Identifiers and types

| Type | Convention |
|---|---|
| IDs | UUID string, lowercase hyphenated. |
| Instants | ISO 8601 UTC with milliseconds: `2026-12-01T09:30:00.000Z`. |
| Local dates | `YYYY-MM-DD` in the user's timezone for date-only fields. |
| Durations | Integer minutes (`duration_min`) or seconds (`duration_sec`). |
| Money | Integer minor units: `price_minor: 125000` with `currency: "ETB"`. |
| Rates | Basis points: `platform_rate_bps: 250` (2.5%). |
| Coordinates | Decimal degrees: `lat: 9.0192`, `lng: 38.7525`. |
| Booleans | JSON `true`/`false`, never `0`/`1`. |
| Enumerations | Lowercase `snake_case` strings; unknown values must be tolerated by clients on read. |
| Nullability | `null` means “known to be empty”; an absent field means “not provided/unchanged”. |
| Unknown request fields | Rejected with `VALIDATION_FAILED` (strict input). Unknown **response** fields must be ignored by clients. |

### 2.7 Response shaping and privacy

- Phone numbers are returned masked (`+251 9•• ••• ••12`) unless a `contact_share_consents` grant is active or the caller is that user/an administrator.
- Exact addresses and coordinates are omitted or coarsened until a booking is `confirmed` (BR-04).
- Verification documents and consent media are never returned as public URLs; only short-lived signed URLs for authorized callers.
- `activity_events`, internal issue notes, broker margin, and risk evidence are never included in client projections.
- List endpoints return projections, not full records. A `GET /resource/:id` may return more fields than the list item.

### 2.8 Caching

| Resource | Policy |
|---|---|
| Auth, bookings, payments, location, consent, issues | `Cache-Control: private, no-store` |
| Categories, public config, meeting places, KB articles | `public, max-age=300`, ETag |
| Provider public profile, published post | `public, max-age=60`, ETag |
| Feeds/search | `private, max-age=15` |
| Signed URLs | Never cached; `Cache-Control: no-store` |

### 2.9 Compression and payload limits

- JSON requests over 1 MB → `413 PAYLOAD_TOO_LARGE`.
- Images: max 10 MB each; videos: max 100 MB and 60 s each; max 10 items and 3 videos per post.
- Upload parts: 5 MB recommended, 10 MB maximum.

---

## 3. Authentication and Session Contract

### 3.1 Token model

| Token | Lifetime | Storage | Notes |
|---|---|---|---|
| Access JWT | **15 minutes** | In memory (web/admin) / secure storage (mobile) | Never in localStorage on browser clients. |
| Refresh token | **30 days**, rotating | `HttpOnly; Secure; SameSite=Strict` cookie on web/admin; OS secure storage on mobile | One active token per session/device; reuse revokes the chain. |

Access token claims:

```json
{
  "iss": "https://api.servicebook.example",
  "aud": "servicebook-clients",
  "sub": "018f4c2a-...",
  "sid": "018f4c2b-...",
  "role": "provider",
  "roles": ["provider", "client"],
  "ver": 7,
  "jti": "018f4c2c-...",
  "iat": 1796117400,
  "exp": 1796118300
}
```

- `role` is the **active** role for UI/audit; `roles` lists all active roles.
- Permissions are **not** embedded. The server resolves effective permissions from `role_permissions` and the per-request cache keyed by `ver`.
- A role change or permission grant increments the user's authorization version; old access tokens remain valid until expiry but their `ver` mismatch forces a fresh lookup.

### 3.2 Authentication modes

| Mode | Used by |
|---|---|
| `public` | Registration, login, OTP, password reset, public catalog, provider search, published posts, health. |
| `bearer` | All account, booking, consent, payment, chat, admin operations. |
| `refresh` | `POST /auth/refresh` only (cookie or body token). |
| `webhook` | Payment gateway callback (signature, not bearer). |

### 3.3 Login, lockout and MFA

- Password hashing: Argon2id preferred, bcrypt cost ≥ 12 as the fallback.
- **Five failed logins** for the same account within 15 minutes → `ACCOUNT_LOCKED` for 15 minutes; the counter resets on success.
- Failed attempts are recorded with IP and device, and raise a security activity event.
- If MFA is enabled, a correct password returns `401 MFA_REQUIRED` with a short-lived `mfa_challenge_id` instead of tokens. `POST /auth/mfa/challenge` exchanges the challenge + TOTP/recovery code for tokens.
- Providers and administrators may enable MFA (revision 2 FREQ-6); the API never forces it in v1, but policy can require it per role later.
- TOTP secrets are AES-256-GCM encrypted at rest using `MFA_ENCRYPTION_KEY` (64 hexadecimal characters / 32 bytes). Keep this key stable and back it up separately from `JWT_SECRET`; changing it requires re-enrolling MFA.

### 3.4 Refresh rotation

1. Client calls `POST /auth/refresh` with the refresh token (cookie on web/admin, body on mobile) and `X-Device-ID`.
2. Server verifies the hash, device, expiry, and revocation state.
3. Old session row is revoked; a new refresh token is issued and linked via `rotated_from`.
4. Reuse of an already-rotated token revokes the entire chain and returns `401 TOKEN_REVOKED`.

### 3.5 Authorization rules

- Every protected operation declares exactly one `x-permission` from the 18-row catalog, plus `x-scope` when the matrix row is scoped.
- `x-scope` documents the **narrowest grant the operation is designed for**; it is not an equality check against the caller's grant. Authorization succeeds when any of the caller's grants for that permission satisfies the object policy, and `any` satisfies every scope.
- Route permission is necessary but not sufficient. The handler applies the object policy:
  - `own` — `client_id`, `user_id`, `author_id`, `reporter_id`, or `provider_profiles.user_id` matches.
  - `any` — administrator/support per the matrix.
  - `limited` — explicit policy allow-list; defaults to no access.
  - `team`, `assigned` and `for_client` remain valid CHECK values for dormant revision-1 data but are **not seeded** in revision 2.
- To avoid resource enumeration, a caller who is authenticated but not a party to a private resource receives **`404 NOT_FOUND`**, not `403`. `403 FORBIDDEN` is used when the resource type or action itself is outside the role's matrix.
- A suspended or banned account receives `403 ACCOUNT_SUSPENDED` on every protected operation except logout, appeal/issue creation, and data export.

### 3.6 Session management endpoints

- `GET /auth/sessions` lists the caller's sessions with device, platform, last use, and current marker.
- `DELETE /auth/sessions/:sessionId` revokes one session.
- `POST /auth/logout` revokes the current session.
- `POST /auth/logout-all` revokes every session for the user.

---

## 4. Error Model

### 4.1 HTTP status usage

| Status | When |
|---|---|
| `200` | Successful read or action. |
| `201` | Resource created; `Location` header present. |
| `202` | Accepted for asynchronous work (export, media processing, payment initiation). |
| `204` | Deleted/revoked; no body. |
| `400` | Malformed JSON, bad cursor, unsupported parameter shape. |
| `401` | Missing/invalid/expired token, bad credentials, MFA challenge required. |
| `403` | Matrix denies the action, account suspended, ownership policy denies a public action. |
| `404` | Resource absent or caller not permitted to know it exists. |
| `409` | State conflict, slot conflict, duplicate resource, idempotency mismatch. |
| `412` | `If-Match`/version precondition failed. |
| `413` | Payload too large. |
| `415` | Unsupported media type. |
| `422` | Semantic validation failure (valid JSON, invalid values). |
| `423` | Reserved; not used in v1 (lockout is `403 ACCOUNT_LOCKED`). |
| `429` | Rate limited; `Retry-After` present. |
| `500` | Unexpected server error; request ID logged. |
| `502` | Upstream dependency (routing, SMS, gateway, FCM) failed. |
| `503` | Database/readiness unavailable; `Retry-After` present. |

### 4.2 Error code catalog

| Code | Status | Meaning |
|---|---|---|
| `MALFORMED_REQUEST` | 400 | Unparseable body or invalid query encoding. |
| `INVALID_CURSOR` | 400 | Cursor is malformed or expired. |
| `UNAUTHENTICATED` | 401 | No bearer token. |
| `TOKEN_EXPIRED` | 401 | Access token expired; refresh and retry. |
| `TOKEN_REVOKED` | 401 | Refresh chain revoked; log in again. |
| `TOKEN_ROLE_STALE` | 401 | Session active role changed; refresh the access token. |
| `INVALID_CREDENTIALS` | 401 | Wrong identifier/password. |
| `MFA_REQUIRED` | 401 | Password accepted; complete MFA with `mfa_challenge_id`. |
| `MFA_INVALID` | 401 | Wrong TOTP/recovery code. |
| `ACCOUNT_LOCKED` | 403 | Temporary lockout after failed logins. |
| `FORBIDDEN` | 403 | Role/permission matrix denies the action. |
| `ACCOUNT_SUSPENDED` | 403 | Suspended/banned account. |
| `PROVIDER_NOT_VERIFIED` | 403 | `provider_comes` requires verification level ≥ 1. |
| `NOT_FOUND` | 404 | Resource does not exist or is not visible to the caller. |
| `CONFLICT` | 409 | Generic duplicate or concurrent change. |
| `STATE_CONFLICT` | 409 | Action is invalid for the current state; `details.current_state` present. |
| `SLOT_UNAVAILABLE` | 409 | Booking time conflicts after travel buffers; `details.alternatives` present. |
| `DUPLICATE_RESOURCE` | 409 | Unique field already exists (phone, email, slug, etc.). |
| `IDEMPOTENCY_MISMATCH` | 409 | Same key, different request body. |
| `CONSENT_REQUIRED` | 409 | Publish attempted without an effective grant. |
| `VERSION_CONFLICT` | 412 | `If-Match`/`expected_version` failed. |
| `PAYLOAD_TOO_LARGE` | 413 | Body or media exceeds the limit. |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | MIME type not allowed for the purpose. |
| `VALIDATION_FAILED` | 422 | Field-level semantic errors; see `details`. |
| `UNSUPPORTED_LOCALE` | 422 | Locale is not `en`/`am`. |
| `OUTSIDE_SERVICE_AREA` | 422 | Location is outside the provider's area. |
| `MEDIA_LIMIT_EXCEEDED` | 422 | Item/video/duration count exceeded. |
| `UNPROCESSABLE_STATE` | 422 | Request is well-formed but cannot be applied. |
| `RATE_LIMITED` | 429 | Too many requests; `Retry-After`. |
| `INTERNAL_ERROR` | 500 | Unexpected failure. |
| `DEPENDENCY_FAILED` | 502 | Routing/SMS/email/push/gateway failure. |
| `SERVICE_UNAVAILABLE` | 503 | Database or required subsystem unavailable. |

### 4.3 Validation details

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "One or more fields are invalid.",
    "details": [
      { "field": "phone", "code": "format", "message": "Use E.164 format, e.g. +251911234567." },
      { "field": "mode", "code": "enum", "message": "Must be one of provider_comes, client_goes, third_location." }
    ],
    "request_id": "4f1c..."
  }
}
```

`field` uses dotted/bracket JSON paths (`items[0].media_type`). Error details never echo secrets or full document numbers.

---

## 5. Pagination, Filtering and Sorting

### 5.1 Cursor pagination (default)

```http
GET /api/v1/work-posts?limit=20&cursor=eyJrIjpbIjIwMjYtMTItMDFUMDk6MzA6MDAuMDAwWiIsIjAxOGY0YzJhLi4uIl19
```

Response:

```json
{
  "data": [ { "id": "018f4c2a-..." } ],
  "meta": {
    "request_id": "4f1c...",
    "pagination": {
      "limit": 20,
      "next_cursor": "eyJrIjpbIjIwMjYtMTItMDFUMDk6Mjk6MDAuMDAwWiIsIjAxOGY0YzJiLi4uIl19",
      "has_more": true
    }
  }
}
```

- `limit` default 20, max 100.
- Cursor is opaque base64url of the sort key + `id`; it is not a security boundary.
- Sort keys are whitelisted per endpoint. Default: `-created_at` for transactional lists, `-published_at` for feeds.
- Keyset pagination is required for feeds, messages, activity, and notifications; offset pagination is allowed only for admin tables with bounded size.

### 5.2 Offset pagination (admin only)

`?page=1&per_page=50`; response `meta.pagination = {page, per_page, total, total_pages}`. `per_page` max 100. Offset beyond 10,000 is rejected with `VALIDATION_FAILED`.

### 5.3 Filtering

- Query parameters are explicit and documented per operation; no generic filter language.
- Multi-value filters use comma-separated values: `?status=requested,offered`.
- Date filters use `from`/`to` (inclusive start, exclusive end) in ISO 8601.
- Geo filters use `lat`, `lng`, `radius_m` (max 50,000) and optional `category_id`, `service_id`, `mode`, `min_rating`, `max_price_minor`, `available_today`, `verified_only`.
- Full-text uses `q` with a minimum of 2 characters and a maximum of 100.

### 5.4 Sorting

- `sort=field` ascending, `sort=-field` descending.
- Only documented fields are accepted; anything else returns `VALIDATION_FAILED`.
- Ties are always broken by `id` ascending to keep cursors stable.

---

## 6. Idempotency and Concurrency

### 6.1 Required idempotency

`Idempotency-Key` is **required** on:

- `POST /bookings`
- `POST /bookings/:id/payments`
- `POST /payments/:id/refunds`
- `POST /payouts`
- `POST /reports/insights/export`
- `POST /uploads/:id/complete`

It is optional elsewhere. The server stores `actor_id + scope + key + request_hash` for 24 hours.

| Case | Result |
|---|---|
| Same key, same body hash, completed | Stored status/body returned with `Idempotent-Replayed: true` |
| Same key, same body hash, still running | `409 CONFLICT` with `details.status = "in_progress"` |
| Same key, different body hash | `409 IDEMPOTENCY_MISMATCH` |
| Key reused by another actor | Treated as a new key (scope is per actor) |

### 6.2 State transitions

Bookings, posts, issues, payments, and payouts change state only through explicit action endpoints (`/confirm`, `/cancel`, `/approve`, …). There is no general `PATCH /bookings/:id {status}`. This keeps the state machine and its side effects in one place.

### 6.3 Optimistic concurrency

- Mutable aggregates expose `version` (integer) and an `ETag` of the same value.
- `PATCH`/`PUT` accept `If-Match: "<version>"` or an `expected_version` body field.
- A mismatch returns `412 VERSION_CONFLICT` with the current representation in `details.current`.
- Settings and feature flags require `If-Match` on every update.
- Booking actions accept `expected_version` to make double-taps safe; a duplicate tap returns the current state and `409 STATE_CONFLICT` rather than applying twice.

---

## 7. Rate Limits

| Bucket | Limit | Scope |
|---|---|---|
| Login | 5 / 15 min | IP + identifier |
| Register | 5 / hour | IP |
| OTP send | 3 / 10 min | destination |
| OTP verify | 10 / 10 min | destination + IP |
| Password reset | 3 / hour | destination |
| Authenticated reads | 300 / min | user |
| Authenticated writes | 120 / min | user |
| Search/near-me | 60 / min | user or IP |
| Chat send | 60 / min | user |
| Location ping | 30 / min | user per active booking |
| Upload initiation | 20 / hour | user |
| Report export | 10 / hour | user |
| SOS | 10 / min, never silently dropped | user |

Safety-critical requests (SOS, check-in verification) are prioritized and are not blocked by the general write bucket. `429` always includes `Retry-After`.

---
---

## 8. Core Resource Representations

The shapes below are the canonical projections. OpenAPI components are named exactly as the headings.

### 8.1 `User`

```json
{
  "id": "018f4c2a-7b1e-7c3a-9d21-4a5b6c7d8e9f",
  "full_name": "Abebe Bekele",
  "phone": "+251911234567",
  "phone_verified": true,
  "email": "abebe@example.com",
  "email_verified": false,
  "locale": "am",
  "timezone": "Africa/Addis_Ababa",
  "status": "active",
  "roles": [
    { "code": "client", "company_id": null },
    { "code": "provider", "company_id": null }
  ],
  "active_role": "provider",
  "preferred_role": "provider",
  "created_at": "2026-11-01T07:00:00.000Z"
}
```

Password hashes, OTPs, MFA secrets, failed-login counters, and deletion internals never appear.

### 8.2 `AuthTokens`

```json
{
  "access_token": "eyJhbGciOi...",
  "token_type": "Bearer",
  "expires_in": 900,
  "refresh_token": "rt_...",
  "session": {
    "id": "018f4c2b-...",
    "device_id": "web-...",
    "platform": "web",
    "expires_at": "2027-01-01T07:00:00.000Z"
  },
  "user": { "id": "018f4c2a-...", "active_role": "client" }
}
```

On browser clients (`web` and `admin`), `refresh_token` is set as an `HttpOnly` cookie and omitted from the body. Mobile receives and stores the refresh token in OS secure storage.

### 8.3 `ProviderSummary` and `ProviderProfile`

`ProviderSummary` (search/list):

```json
{
  "id": "018f4c30-...",
  "display_name": "Selam Cleaning",
  "avatar_url": "https://cdn.../signed",
  "bio": "Home and office cleaning",
  "categories": ["home_technical"],
  "skills": ["deep_cleaning", "sofa_cleaning"],
  "rating_avg": 4.82,
  "rating_count": 126,
  "verification_level": 2,
  "badges": ["id_verified", "top_rated"],
  "distance_m": 1840,
  "service_radius_m": 7000,
  "min_price_minor": 45000,
  "currency": "ETB",
  "available_today": true,
  "modes": ["provider_comes", "client_goes"],
  "is_following": false,
  "is_favorite": false
}
```

`ProviderProfile` adds `languages`, `years_experience`, `company`, `work_posts_preview`, `services`, `working_hours_summary`, and `response_score`. Exact home coordinates are never public; distance is computed from the caller's origin. `map_pin` is a coarse neighbourhood-level point (area centroid or rounded to ~250 m) used only to place a pin; it is not the provider's home or the booking location.

### 8.4 `Service`

```json
{
  "id": "018f4c31-...",
  "provider_id": "018f4c30-...",
  "category_id": "018f4c32-...",
  "title": "Deep cleaning — 2 bedroom",
  "description": "…",
  "pricing_model": "fixed",
  "base_price_minor": 85000,
  "currency": "ETB",
  "duration_min": 120,
  "modes_allowed": ["provider_comes", "client_goes"],
  "is_remote": false,
  "free_radius_m": 3000,
  "fee_per_km_minor": 2500,
  "media": [{ "id": "…", "url": "…", "is_cover": true }],
  "active": true,
  "version": 4,
  "created_at": "2026-11-02T08:00:00.000Z"
}
```

### 8.5 `Booking`

```json
{
  "id": "018f4c40-...",
  "client_id": "018f4c2a-...",
  "provider": { "id": "018f4c30-...", "display_name": "Selam Cleaning" },
  "provider_user_id": "018f4c2b-...",
  "assigned_staff_id": null,
  "broker_id": null,
  "service": { "id": "018f4c31-...", "title": "Deep cleaning — 2 bedroom", "duration_min": 120 },
  "mode": "provider_comes",
  "is_remote": false,
  "status": "confirmed",
  "location": { "lat": 9.0192, "lng": 38.7525, "landmark": "Bole Medhanialem", "address_text": "…" },
  "meeting_place": null,
  "starts_at": "2026-12-05T06:00:00.000Z",
  "ends_at": "2026-12-05T08:00:00.000Z",
  "price_minor": 85000,
  "travel_fee_minor": 5000,
  "total_minor": 90000,
  "currency": "ETB",
  "cancellation": { "free_until": "2026-12-04T06:00:00.000Z", "fee_minor": 0 },
  "source_post_id": null,
  "version": 3,
  "created_at": "2026-12-01T09:30:00.000Z",
  "updated_at": "2026-12-01T10:00:00.000Z"
}
```

Address fields are present only for the booking parties, assigned staff, broker, support, and administrator, and only from `confirmed` onward.

### 8.6 `BookingOffer`

```json
{
  "id": "018f4c41-...",
  "booking_id": "018f4c40-...",
  "created_by": { "id": "018f4c2b-...", "display_name": "Selam Cleaning" },
  "offer_type": "provider_quote",
  "amount_minor": 95000,
  "currency": "ETB",
  "terms": "Includes supplies.",
  "price_visible_to_client": true,
  "status": "pending",
  "expires_at": "2026-12-02T09:30:00.000Z",
  "created_at": "2026-12-01T09:30:00.000Z"
}
```

Broker quotes hide the broker margin from the client when `price_visible_to_client` is false; the client sees only the final amount.

### 8.7 `WorkPost`

```json
{
  "id": "018f4c50-...",
  "provider": { "id": "018f4c30-...", "display_name": "Selam Cleaning" },
  "type": "verified_job",
  "caption": "Deep clean in Bole",
  "service": { "id": "018f4c31-...", "title": "Deep cleaning" },
  "tags": ["cleaning", "bole"],
  "area": "Bole",
  "price_range_minor": { "min": 50000, "max": 120000, "currency": "ETB" },
  "status": "published",
  "media": [
    { "id": "…", "type": "photo", "url": "…", "thumbnail_url": "…", "is_cover": true, "position": 1 }
  ],
  "consent": { "required": true, "decision": "limited", "limits": { "blur_face": true } },
  "counts": { "likes": 12, "saves": 4, "comments": 3, "shares": 1, "bookings": 2 },
  "is_liked": false,
  "is_saved": false,
  "published_at": "2026-11-20T12:00:00.000Z",
  "version": 2
}
```

Sample posts have `type="sample"`, no booking, no consent block, and no verified badge.

### 8.8 `ConsentRecord`

```json
{
  "id": "018f4c60-...",
  "post_id": "018f4c50-...",
  "client_id": "018f4c2a-...",
  "media_version": 3,
  "decision": "limited",
  "limits": { "blur_face": true, "hide_name": false, "photos_only": true, "no_video": true },
  "method": "in_app",
  "supersedes_id": "018f4c5f-...",
  "decided_at": "2026-11-20T11:55:00.000Z",
  "expires_at": null,
  "created_at": "2026-11-20T11:55:00.000Z"
}
```

The record is immutable. A later decision is a new record with `supersedes_id` pointing at this one.

### 8.9 `Issue`

```json
{
  "id": "018f4c70-...",
  "booking_id": "018f4c40-...",
  "reporter": { "id": "018f4c2a-...", "display_name": "Abebe B." },
  "type": "problem",
  "priority": "high",
  "status": "in_review",
  "assignee": { "id": "018f4c71-...", "display_name": "Support — Hana" },
  "due_at": "2026-12-02T09:30:00.000Z",
  "outcome": null,
  "timeline_preview": [
    { "at": "2026-12-01T09:30:00.000Z", "type": "created" },
    { "at": "2026-12-01T09:31:00.000Z", "type": "assigned" }
  ],
  "created_at": "2026-12-01T09:30:00.000Z"
}
```

Internal notes and internal attachments are excluded unless the caller holds `handle_issues_reports`.

### 8.10 `Payment` and `LedgerEntry`

```json
{
  "id": "018f4c80-...",
  "booking_id": "018f4c40-...",
  "amount_minor": 90000,
  "currency": "ETB",
  "method": "cash",
  "status": "paid",
  "refunded_minor": 0,
  "split": {
    "platform_fee_minor": 9000,
    "broker_commission_minor": 0,
    "provider_earning_minor": 81000
  },
  "gateway_ref": null,
  "paid_at": "2026-12-05T10:00:00.000Z"
}
```

```json
{
  "id": 1042,
  "owner_type": "provider",
  "owner_id": "018f4c2b-...",
  "booking_id": "018f4c40-...",
  "payment_id": "018f4c80-...",
  "type": "earning",
  "direction": "C",
  "amount_minor": 81000,
  "currency": "ETB",
  "balance_after_minor": 210000,
  "created_at": "2026-12-05T10:00:00.000Z"
}
```

The split is shown only to the provider for their own booking and to the broker for their own commission; administrators see all. Clients see only the total.

### 8.11 `Conversation` and `Message`

```json
{
  "id": "018f4c90-...",
  "context": { "type": "booking", "id": "018f4c40-..." },
  "participants": [
    { "user_id": "018f4c2a-...", "role": "client", "last_read_message_id": 42 },
    { "user_id": "018f4c2b-...", "role": "provider", "last_read_message_id": 41 }
  ],
  "last_message": { "id": 42, "preview": "See you at 9.", "created_at": "2026-12-01T09:40:00.000Z" },
  "unread_count": 1,
  "muted_until": null
}
```

```json
{
  "id": 42,
  "conversation_id": "018f4c90-...",
  "sender_id": "018f4c2b-...",
  "type": "text",
  "body": "See you at 9.",
  "media_url": null,
  "created_at": "2026-12-01T09:40:00.000Z"
}
```

### 8.12 `Notification`

```json
{
  "id": "018f4cA0-...",
  "channel": "push",
  "type": "booking.confirmed",
  "title": "Booking confirmed",
  "body": "Selam Cleaning confirmed your booking for 5 Dec.",
  "data": { "booking_id": "018f4c40-..." },
  "critical": false,
  "status": "delivered",
  "read_at": null,
  "created_at": "2026-12-01T10:00:00.000Z"
}
```

### 8.13 `Verification`

```json
{
  "id": "018f4cB0-...",
  "user_id": "018f4c2b-...",
  "level_requested": 2,
  "status": "pending",
  "documents": [{ "type": "national_id", "signed_url": "https://...", "expires_at": "..." }],
  "submitted_at": "2026-12-01T08:00:00.000Z",
  "reviewed_by": null,
  "rejection_reason": null
}
```

Signed document URLs are issued to the owner and to reviewers only.

### 8.14 `ReportSummary`

```json
{
  "from": "2026-11-01",
  "to": "2026-11-30",
  "scope": { "type": "provider", "id": "018f4c30-..." },
  "totals": {
    "bookings": 42,
    "completed": 38,
    "cancelled": 3,
    "no_shows": 1,
    "revenue_minor": 3420000,
    "currency": "ETB"
  },
  "series": [{ "day": "2026-11-30", "bookings": 2, "revenue_minor": 170000 }],
  "post_metrics": { "views": 820, "likes": 64, "saves": 18, "comments": 9, "shares": 4, "enquiries": 22, "bookings": 6 }
}
```

Totals must reconcile exactly with the raw tables; `reconciliation` metadata states the source row counts.

---

## 9. File Upload and Signed Delivery

### 9.1 Upload session flow

1. `POST /uploads`

```json
{
  "purpose": "work_post",
  "filename": "before.jpg",
  "mime": "image/jpeg",
  "size_bytes": 1843200,
  "checksum_sha256": "…"
}
```

Response `201`:

```json
{
  "data": {
    "id": "018f4cC0-...",
    "upload_id": "018f4cC0-...",
    "chunk_size": 5242880,
    "received_bytes": 0,
    "expires_at": "2026-12-01T10:00:00.000Z"
  }
}
```

2. `PUT /uploads/:uploadId/parts/:partNumber` with raw bytes (`Content-Type: application/octet-stream`). Part numbers start at 1. Idempotent for the same part number and checksum.
3. `POST /uploads/:uploadId/complete` with `{ "parts": [ { "part_number": 1, "etag": "..." } ] }`; returns `202` with a file object in `processing` state. Image compression, thumbnail generation, and video transcoding run as jobs.
4. `GET /files/:fileId` returns metadata and `processing_status`.
5. `POST /files/:fileId/signed-url` returns `{ "url": "...", "expires_at": "..." }` after an authorization check. URLs live for **5 minutes** for private documents and **60 minutes** for published post media.
6. `DELETE /uploads/:uploadId` aborts an incomplete session.

### 9.1a Direct single-shot upload

Small files (≤ 50 MB) use one multipart request instead of the resumable session:

```
POST /uploads/direct
Content-Type: multipart/form-data

file=<binary>
purpose=work_post|verification|service|message|evidence
```

The API validates MIME type and size, stores the bytes in object storage (Cloudinary in deployment), and records a `ready` row in `upload_sessions`. Response `201`:

```json
{
  "data": {
    "id": "018f4cC0-...",
    "filename": "before.jpg",
    "mime_type": "image/jpeg",
    "size_bytes": 1843200,
    "status": "ready",
    "public_url": "https://res.cloudinary.com/<cloud>/image/upload/v…/sbms/work_post/<user>/before.jpg",
    "expires_at": "2026-12-02T10:00:00.000Z",
    "created_at": "2026-12-01T10:00:00.000Z"
  }
}
```

Pass the returned `public_url` to `POST /work-posts/:postId/media`, `POST /services/:serviceId/media` or the verification submission. `DELETE /uploads/:uploadId` before completion removes any stored object.

### 9.2 Validation

| Purpose | Allowed MIME | Limits |
|---|---|---|
| `work_post` | `image/jpeg`, `image/png`, `image/webp`, `video/mp4`, `video/quicktime` | 10 items, 3 videos, video ≤ 60 s, image ≤ 10 MB, video ≤ 100 MB |
| `verification` | `image/jpeg`, `image/png`, `application/pdf` | 5 files, 10 MB each |
| `service` | images | 10 files, 10 MB each |
| `message` | images, `audio/m4a`, `audio/mpeg` | voice ≤ 5 min, 25 MB |
| `evidence` | images, PDF | 5 files, 10 MB each |

Magic-byte sniffing is mandatory; the declared MIME is not trusted. Executable/archives are rejected.

### 9.3 Privacy

- All objects are private by default.
- Verification documents and consent media are never on a public CDN path; delivery always goes through a signed URL.
- Signed URLs are single-purpose, short-lived, and never logged.
- Deleting a post or verification removes objects through a job; the database row keeps only the audit reference.

---
---

## 10. Endpoint Catalogue

Conventions for the tables:

- `Permission` is the `x-permission` value; `public` and `auth` mean no domain permission.
- Scope in parentheses is the `x-scope`; object ownership is still checked.
- `FRs` is the set of functional requirements the operation serves.
- Every operation has a stable `operationId` (listed in `docs/openapi`); the table omits it for brevity.
- A `DELETE` is soft delete unless stated otherwise.

### 10.0 Revision-2 active surface

Only the following groups are mounted by default:

| Group | Router | Status |
|---|---|---|
| Auth, account, sessions | `auth.routes.ts` | Active (client/provider registration; 4-role switching) |
| Provider profile, areas, availability, catalog | `providers.routes.ts`, `catalog.routes.ts` | Active |
| Discovery, saved places, work feed | `places.routes.ts` | Active |
| Bookings, offers, meeting, check-in | `bookings.routes.ts` | Active |
| Work posts, consent, moderation | `showcase.routes.ts` | Active |
| Issues, support, reviews, surveys | `support.routes.ts` | Active |
| Hiring | `hiring.routes.ts` | Active |
| Conversations, notifications | `communication.routes.ts` | Active |
| Trust and safety | `trust.routes.ts` | Active |
| Platform/admin/reporting | `platform.routes.ts` | Active |
| Uploads/files | `uploads.routes.ts` | Active |
| **Payments, invoices, ledger, payouts** | `payments.routes.ts` | **Dormant** — out of scope; `SBMS_PAYMENTS_ENABLED=false` |
| **Broker roster/requests/commissions** | `broker.routes.ts` | **Dormant** — actor retired; `SBMS_BROKER_ENABLED=false` |
| **Companies/team** | `companies.routes.ts` | **Dormant** — actor retired; `SBMS_COMPANIES_ENABLED=false` |
| Legacy property management | — | **Removed** — no routes, controllers, services or entities (ADR-004) |

Rows in §10.1, §10.7 and §10.8 that describe companies, broker or payment operations are retained for historical context and are marked **[dormant]**. They are not part of the revision-2 contract and must not be implemented by clients.

### 10.1 Authentication, Account and Companies **[companies dormant]**

| Methods and path | Permission (scope) | FRs | Notes |
|---|---|---|---|
| `POST /auth/register` | public | 1, 74 | Body includes `account_type` (`client` or `provider` only), name, phone/email, password, locale, `terms_accepted`, and `date_of_birth` for provider accounts. Enforces age ≥ 18. Sends OTP; returns `otp_challenge_id`. |
| `POST /auth/otp/send` | public | 2 | `{destination, channel, purpose: "login"}`; max 3 per destination/channel per 10 min. Registration, password reset and contact-change codes are issued by their respective flows. |
| `POST /auth/otp/verify` | public | 1, 2 | `{challenge_id, code}` plus `X-Device-ID`; activates account and returns tokens. |
| `POST /auth/login` | public | 3 | `{identifier, password}` plus `X-Device-ID`; may return `MFA_REQUIRED`. |
| `POST /auth/refresh` | refresh | 3 | Rotates the refresh token; reuse revokes the chain. |
| `POST /auth/logout` | auth | 3 | Revokes the current session. |
| `POST /auth/logout-all` | auth | 3 | Revokes every session. |
| `POST /auth/password/forgot` | public | 4 | Sends reset OTP. The message is identical for unknown identifiers; when an account exists the response also includes `otp_challenge_id` because `/password/reset` requires it. The UUID alone cannot reset a password without the 6-digit code. |
| `POST /auth/password/reset` | public | 4 | `{destination, otp_challenge_id, code, new_password}`; revokes all sessions. |
| `GET /auth/me` | auth | 5 | User, roles, active role, effective permissions, locale, verification summary. |
| `PATCH /auth/me` | auth | 1, 84 | Name, locale, timezone, avatar and profile fields. |
| `POST /auth/me/email/change` | auth | 1 | Requests a verification code for the new email; the current email is unchanged until verification succeeds. |
| `POST /auth/me/email/verify` | auth | 1 | Verifies the challenge and atomically changes the caller's email. |
| `POST /auth/role` | auth | 5 | Switches active role; returns a new access token. Rejects roles the user does not hold. |
| `GET /auth/sessions` | auth | 3 | Device list with current-session marker. |
| `DELETE /auth/sessions/:sessionId` | auth | 3 | Revokes one owned session. |
| `POST /auth/mfa/enrol` | auth | 7 | Returns TOTP secret, `otpauth` URI, and one-time recovery codes. |
| `POST /auth/mfa/challenge` | public (challenge token) | 7 | Completes login after `MFA_REQUIRED`; exchanges `mfa_challenge_id` + code and `X-Device-ID` for tokens. |
| `POST /auth/mfa/verify` | auth | 7 | Enables MFA after a valid code. |
| `POST /auth/mfa/disable` | auth | 7 | Requires password + current TOTP/recovery code. |
| `GET /companies/:companyId` | `manage_profile_services` (team) | 6 | Company profile and members. |
| `PATCH /companies/:companyId` | `manage_profile_services` (team) | 6 | Owner/manager only. |
| `POST /companies/:companyId/invites` | `manage_profile_services` (team) | 6 | Creates a signed, expiring invite token. |
| `POST /companies/invites/:token/accept` | auth | 6 | Adds the caller to `company_members`. |
| `GET /companies/:companyId/members` | `manage_profile_services` (team) | 6 | Roster and assignment availability. |
| `PATCH /companies/:companyId/members/:userId` | `manage_profile_services` (team) | 6 | Role/status changes; owner only. |
| `DELETE /companies/:companyId/members/:userId` | `manage_profile_services` (team) | 6 | Removes membership; reassigns or blocks open jobs. |

### 10.2 Provider Profile, Areas, Availability and Catalog

| Methods and path | Permission (scope) | FRs | Notes |
|---|---|---|---|
| `GET /providers` | `search_providers_browse_feed` (any) | 17, 18 | Near-me search. Requires `lat`/`lng` or `saved_place_id`; supports all filters in §5.3. |
| `GET /providers/:providerId` | `search_providers_browse_feed` (any) | 12 | Public projection; includes services and Work preview. |
| `GET /providers/:providerId/work-posts` | `search_providers_browse_feed` (any) | 12, 21 | Published only. |
| `GET /providers/:providerId/reviews` | `search_providers_browse_feed` (any) | 12, 61 | Cursor list; author name masked. |
| `POST /providers/:providerId/follow` | `engage_posts` (own) | 20 | Idempotent. |
| `DELETE /providers/:providerId/follow` | `engage_posts` (own) | 20 | Idempotent. |
| `PATCH /providers/:providerId/follow` | `engage_posts` (own) | 20 | `{is_favorite}`; independent of follow. |
| `GET /me/provider-profile` | `manage_profile_services` (own) | 8 | Full private profile. |
| `PUT /me/provider-profile` | `manage_profile_services` (own) | 8 | Bio, skills, languages, experience, home point, radius, buffers. |
| `PUT /me/provider-profile/skills` | `manage_profile_services` (own) | 8 | Replace set; max 30. |
| `GET /me/service-areas` | `manage_profile_services` (own) | 9 | Radius and polygon areas. |
| `POST /me/service-areas` | `manage_profile_services` (own) | 9 | One default required before publishing services. |
| `PATCH /me/service-areas/:areaId` | `manage_profile_services` (own) | 9 | Geometry or default flag. |
| `DELETE /me/service-areas/:areaId` | `manage_profile_services` (own) | 9 | Rejects deleting the last area if active services exist. |
| `GET /me/working-hours` | `manage_profile_services` (own) | 10 | Weekly recurring hours. |
| `PUT /me/working-hours` | `manage_profile_services` (own) | 10 | Replace all rows atomically; validates overlaps. |
| `GET /me/schedule-exceptions` | `manage_profile_services` (own) | 10 | Days off, holidays, extra open, breaks. |
| `POST /me/schedule-exceptions` | `manage_profile_services` (own) | 10 | Range + kind. |
| `DELETE /me/schedule-exceptions/:exceptionId` | `manage_profile_services` (own) | 10 | Removes an exception. |
| `GET /me/availability` | `manage_profile_services` (own) | 10 | Generated open slots + blocks for a date range. |
| `POST /me/availability/blocks` | `manage_profile_services` (own) | 10 | Manual block; fails if an active booking overlaps. |
| `DELETE /me/availability/blocks/:blockId` | `manage_profile_services` (own) | 10 | Removes a manual block. |
| `GET /me/ready-to-post` | `create_work_posts` (own) | 38 | Completed bookings within 30 days not yet posted. |
| `GET /services` | `search_providers_browse_feed` (any) | 13, 17 | Filter by provider/category/service type/price/mode. |
| `POST /services` | `manage_profile_services` (own) | 13, 14 | Creates a listing from a curated `service_type_id`; price and duration are optional. |
| `GET /services/:serviceId` | public | 13 | Public projection with bilingual catalog name and description. |
| `PATCH /services/:serviceId` | `manage_profile_services` (own) | 13, 14 | Change service type, price, duration, or mode; snapshots are not retroactive. |
| `DELETE /services/:serviceId` | `manage_profile_services` (own) | 13 | Soft delete; deactivates future booking. |
| `POST /services/:serviceId/media` | `manage_profile_services` (own) | 13 | Attach completed uploads; max 10. |
| `DELETE /services/:serviceId/media/:mediaId` | `manage_profile_services` (own) | 13 | Removes media and object. |
| `GET /services/:serviceId/travel-bands` | `manage_profile_services` (own) | 14 | Bands + free radius. |
| `PUT /services/:serviceId/travel-bands` | `manage_profile_services` (own) | 14 | Replace bands atomically; no gaps/overlaps. |
| `GET /services/:serviceId/packages` | public | 15 | Active packages. |
| `POST /services/:serviceId/packages` | `manage_profile_services` (own) | 15 | Package CRUD. |
| `PATCH /services/:serviceId/packages/:packageId` | `manage_profile_services` (own) | 15 | Price/duration/title. |
| `DELETE /services/:serviceId/packages/:packageId` | `manage_profile_services` (own) | 15 | Soft delete. |
| `GET /services/:serviceId/addons` | public | 15 | Active add-ons. |
| `POST /services/:serviceId/addons` | `manage_profile_services` (own) | 15 | Add-on CRUD. |
| `PATCH /services/:serviceId/addons/:addonId` | `manage_profile_services` (own) | 15 | Price/duration. |
| `DELETE /services/:serviceId/addons/:addonId` | `manage_profile_services` (own) | 15 | Soft delete. |
| `GET /categories` | public | 16, 17 | Tree in requested locale, including an active service-type count. |
| `GET /service-types` | public | 16, 17 | Curated bilingual service catalog; optional `category_id` filter. |
| `GET /service-types/:serviceTypeId` | public | 16, 17 | One catalog entry with English and Amharic name and description. |
| `POST /verifications` | `manage_profile_services` (own) | 11 | Submit document uploads + level requested. |
| `GET /verifications/me` | `manage_profile_services` (own) | 11 | Status, history, rejection reason. |
| `GET /me/badges` | `manage_profile_services` (own) | 11, 63 | Active badges and their rules. |

### 10.3 Discovery, Saved Places and Work Feed

| Methods and path | Permission (scope) | FRs | Notes |
|---|---|---|---|
| `GET /saved-places` | `search_providers_browse_feed` (own) | 19 | Caller's places only. |
| `POST /saved-places` | `search_providers_browse_feed` (own) | 19 | Label, point, landmark; max 20. |
| `PATCH /saved-places/:placeId` | `search_providers_browse_feed` (own) | 19 | Ownership checked; 404 otherwise. |
| `DELETE /saved-places/:placeId` | `search_providers_browse_feed` (own) | 19 | Soft delete. |
| `GET /meeting-places` | public | 32 | `lat`, `lng`, `radius_m` (max 1.5 km by default), `category`. |
| `GET /meeting-places/:placeId` | public | 32 | Safety notes included. |
| `GET /work-posts` | `search_providers_browse_feed` (any) | 21, 46 | Feed; filters by category, area, distance, provider, following. |
| `GET /work-posts/:postId` | public | 21, 46 | Published only unless caller is owner/staff/admin. |
| `POST /work-posts/:postId/engagements` | `engage_posts` (own) | 47, 50 | `{type}` for like/save/share or `{type:"comment", body}`. |
| `DELETE /work-posts/:postId/engagements/:engagementId` | `engage_posts` (own) | 47 | Removes own like/save/comment. |
| `POST /work-posts/:postId/reports` | `create_issues_reports` (own) | 73, 78 | Report a post; optional reason/evidence. |
| `GET /config` | public | 82, 84 | Public settings, locales, supported modes, limits, minimum client version. |
| `GET /i18n/:locale` | public | 84 | Namespaced strings with English fallback and ETag. |

---
### 10.4 Bookings, Offers, Meeting and Check-in

| Methods and path | Permission (scope) | FRs | Notes |
|---|---|---|---|
| `POST /bookings` | `book_service` (own) | 21, 23, 25 | Requires `Idempotency-Key`. Creates `requested`; holds the slot under the resource mutex. |
| `GET /bookings` | auth | 21, 29 | Role-scoped: client sees own, provider sees own, support/admin see the permitted scope. |
| `GET /bookings/:bookingId` | auth | 21, 29 | Party/support projection; hides exact address until confirmed. |
| `GET /bookings/:bookingId/timeline` | auth | 31 | Ordered append-only status history, party-only. |
| `GET /bookings/:bookingId/available-actions` | auth | 28 | Computed actions for the caller and current state; never authoritative. |
| `POST /bookings/:bookingId/offers` | `book_service` (own) or `confirm_decline_bookings` (own) | 24, 54 | Provider quote, broker quote, or client counter-offer. Multiple pending offers allowed. |
| `GET /bookings/:bookingId/offers` | auth | 24 | Party view; broker margin filtered. |
| `POST /bookings/:bookingId/offers/:offerId/accept` | `book_service` (own) | 24 | Accept one, reject others, move booking to `confirmed` in one transaction. |
| `POST /bookings/:bookingId/offers/:offerId/reject` | `book_service` (own) | 24 | Client rejection; provider can withdraw via `DELETE`. |
| `DELETE /bookings/:bookingId/offers/:offerId` | `book_service` (own) / `confirm_decline_bookings` (own) | 24 | Withdraw a pending offer. |
| `POST /bookings/:bookingId/confirm` | `confirm_decline_bookings` (own) | 30 | Provider/staff confirmation; locks the slot. |
| `POST /bookings/:bookingId/decline` | `confirm_decline_bookings` (own) | 30 | Releases the slot; optional reason. |
| `POST /bookings/:bookingId/no-show` | `confirm_decline_bookings` (own) | 37 | Records `no_show` after the grace window; releases the slot; raises a risk signal. Late arrival itself is detected by a job, not this endpoint. |
| `POST /bookings/:bookingId/reschedule` | `book_service` (own) / `confirm_decline_bookings` (own) | 28 | Both-party rule; re-runs overlap check with buffers; may return `SLOT_UNAVAILABLE`. |
| `POST /bookings/:bookingId/cancel` | `book_service` (own) / `confirm_decline_bookings` (own) | 28 | Applies cancellation window/fee snapshot; releases slot. |
| `POST /bookings/:bookingId/mode-proposals` | `book_service` (own) / `confirm_decline_bookings` (own) | 26 | Proposes a different meeting mode; requires a reason and, for `provider_comes`, a location. |
| `POST /bookings/:bookingId/mode-proposals/:proposalId/accept` | `book_service` (own) / `confirm_decline_bookings` (own) | 26 | Counterparty accepts; the mode changes only when both accept; travel fee is recomputed and the slot re-validated. |
| `POST /bookings/:bookingId/mode-proposals/:proposalId/reject` | `book_service` (own) / `confirm_decline_bookings` (own) | 26 | Rejects; the current mode stands. |
| `POST /bookings/:bookingId/on-the-way` | `check_in_check_out` (own) | 35 | Starts live location; computes ETA; notifies client. |
| `POST /bookings/:bookingId/check-in-codes` | `check_in_check_out` (own) | 36 | `{type:"arrive"}` or `{type:"finish"}`; returns plaintext code/QR **once**. Rotates any existing unused code. |
| `POST /bookings/:bookingId/check-ins` | `check_in_check_out` (own) | 36 | `{type, code}`; verifies hash/expiry/one-time use; advances state; 3 failures alert support. |
| `POST /bookings/:bookingId/third-location-proposals` | `book_service` (own) / `confirm_decline_bookings` (own) | 33 | Propose a meeting place/point; both parties must accept. |
| `GET /bookings/:bookingId/third-location-proposals` | auth | 33 | Proposal history and current accepted place. |
| `GET /bookings/:bookingId/suggested-meeting-places` | auth | 32 | Server-computed midpoint (coarsened) plus ranked verified public places within the configured radius; never exposes either party's exact point. |
| `POST /bookings/:bookingId/third-location-proposals/:proposalId/accept` | `book_service` (own) / `confirm_decline_bookings` (own) | 33 | Accepts a proposal; locks only when both accept. |
| `POST /bookings/:bookingId/third-location-proposals/:proposalId/reject` | `book_service` (own) / `confirm_decline_bookings` (own) | 33 | Rejection; another round may follow. |
| `POST /bookings/:bookingId/location-shares` | `check_in_check_out` (own) | 35, 71 | Starts a trip share; one active share per user per booking. |
| `PATCH /bookings/:bookingId/location-shares/:shareId` | `check_in_check_out` (own) | 35 | `{lat,lng,accuracy_m}`; rate-limited; stops at check-in. |
| `DELETE /bookings/:bookingId/location-shares/:shareId` | `check_in_check_out` (own) | 35, 71 | Stops sharing and clears the last point. |
| `GET /bookings/:bookingId/location` | auth | 35 | Latest point only while a share is active; never history. |
| `GET /bookings/:bookingId/eta` | auth | 34 | Routing adapter result; `{eta_min, distance_m, source, stale}`. |
| `POST /bookings/:bookingId/issues` | `create_issues_reports` (own) | 56, 57, 70 | Creates an issue and moves the booking to `disputed` atomically. |
| `GET /bookings/:bookingId/reviews` | auth | 61 | Reviews for this booking. |
| `POST /bookings/:bookingId/reviews` | auth | 61 | Completed/settled only; one per party; 14-day window; 1–5 scores. |
| `POST /bookings/:bookingId/payments` | `book_service` (own) or `check_in_check_out` (own) | 67, 68 | Cash/mobile-money/deposit record; `kind: deposit \| balance \| full`, `amount_minor` must not exceed the outstanding balance; requires `Idempotency-Key`; 12 h cash rule. |
| `GET /bookings/:bookingId/payments` | auth | 67, 68 | Party view; provider sees split, client sees total. |
| `GET /bookings/:bookingId/invoice` | auth | 68 | Latest invoice; signed PDF URL. |
| `GET /recurring-bookings` | `book_service` (own) | 29 | Client's recurrence rules. |
| `POST /recurring-bookings` | `book_service` (own) | 29 | RRULE + first window; validates the first occurrence. |
| `PATCH /recurring-bookings/:recurringId` | `book_service` (own) | 29 | Pause/resume/update rule; existing bookings unaffected. |
| `DELETE /recurring-bookings/:recurringId` | `book_service` (own) | 29 | Cancels future occurrences. |
| `GET /waiting-list` | `book_service` (own) | 29 | Caller's entries. |
| `POST /waiting-list` | `book_service` (own) | 29 | Desired window + service/provider. |
| `DELETE /waiting-list/:entryId` | `book_service` (own) | 29 | Cancels an entry. |

### 10.5 Work Posts, Consent and Moderation

| Methods and path | Permission (scope) | FRs | Notes |
|---|---|---|---|
| `POST /work-posts` | `create_work_posts` (own) | 38, 40, 49 | Draft or sample; `booking_id` required for verified jobs. |
| `GET /me/work-posts` | `create_work_posts` (own) | 38, 48 | Drafts, consent pending, published, flagged, hidden. |
| `PATCH /work-posts/:postId` | `create_work_posts` (own) | 40, 48 | Caption/tags/area/price/cover; media changes bump `media_version` and reset consent. |
| `DELETE /work-posts/:postId` | `create_work_posts` (own) | 48 | Soft remove; keeps consent history. |
| `POST /work-posts/:postId/media` | `create_work_posts` (own) | 39 | Attach completed uploads; validates 1–10 items, ≤3 videos, ≤60 s. |
| `DELETE /work-posts/:postId/media/:mediaId` | `create_work_posts` (own) | 39, 44 | Removes media, bumps version, resets consent. |
| `POST /work-posts/:postId/request-consent` | `request_consent` (own) | 41, 44 | Freezes media version; creates pending consent; notifies client. |
| `POST /work-posts/:postId/publish` | `create_work_posts` (own) | 46, 49 | Sample posts only; verified jobs go through consent + checks. |
| `POST /work-posts/:postId/hide` | `create_work_posts` (own) | 48 | Reversible; removes from feeds/search. |
| `POST /work-posts/:postId/unhide` | `create_work_posts` (own) | 48 | Re-index only if consent is still valid. |
| `PATCH /work-posts/:postId/comments/:commentId` | `hide_comments` (own/any) | 48 | `{status:"hidden"}`; author of the comment can delete own. |
| `GET /work-posts/:postId/performance` | `view_own_reports` (own) | 79 | Per-post views/likes/saves/comments/shares/enquiries/bookings. |
| `GET /me/consents` | `decide_withdraw_consent` (own) | 42, 43 | Client's pending and decided consents. |
| `GET /consents/:consentId` | `decide_withdraw_consent` (own) / `request_consent` (own) | 42, 44 | Party view of the exact frozen media/caption. |
| `POST /consents/:consentId/decide` | `decide_withdraw_consent` (own) | 42 | `{decision, limits?}`; allow/limited/decline; appends a new record. |
| `POST /consents/:consentId/withdraw` | `decide_withdraw_consent` (own) | 43 | Appends `revoked`; unpublishes transactionally. |
| `POST /consent-qr` | `request_consent` (own) | 41, 42 | Creates a short-lived QR token for on-the-spot consent. |
| `GET /consent-qr/:token` | public (signed token) | 42 | Shows the frozen media/caption; token is single-use and expires in 10 min. |
| `POST /consent-qr/:token/decide` | public (signed token) | 42 | Records the client decision; requires the client to be authenticated or to verify by OTP. |
| `GET /company/work-posts` | `create_work_posts` (team) | 51 | Owner review queue when company review is enabled. |
| `POST /company/work-posts/:postId/approve` | `create_work_posts` (team) | 51 | Approves a staff post for consent/publish. |
| `POST /company/work-posts/:postId/reject` | `create_work_posts` (team) | 51 | Returns it to the staff member with a reason. |
| `GET /admin/moderation/work-posts` | `moderate_posts_comments` (any) | 45, 81 | Flagged queue; filter by reason/date. |
| `POST /admin/moderation/work-posts/:postId/approve` | `moderate_posts_comments` (any) | 45, 46 | Publishes and records a moderation action. |
| `POST /admin/moderation/work-posts/:postId/reject` | `moderate_posts_comments` (any) | 45, 48 | Removes and records a moderation action. |
| `GET /admin/moderation/comments` | `moderate_posts_comments` (any) | 45, 81 | Reported/hidden comments queue. |
| `POST /admin/moderation/comments/:commentId/hide` | `moderate_posts_comments` (any) | 45, 48 | Hides a comment and records the action. |
| `GET /admin/moderation/reports` | `moderate_posts_comments` (any) | 45, 78 | Content reports queue. |

---
### 10.6 Issues, Support, Reviews and Surveys

| Methods and path | Permission (scope) | FRs | Notes |
|---|---|---|---|
| `POST /issues` | `create_issues_reports` (own) | 56, 78 | Booking optional; type/priority; attachment uploads; links the booking timeline. |
| `GET /issues` | auth | 51, 52 | Reporter sees own; support/admin see the queue. |
| `GET /issues/:issueId` | auth | 56, 57 | Party/support projection; internal notes only with `handle_issues_reports`. |
| `PATCH /issues/:issueId` | `handle_issues_reports` (any) | 57, 59 | Assign, priority, status, due date; state transitions validated. |
| `GET /issues/:issueId/messages` | auth | 57 | Public thread for the reporter; internal notes for support. |
| `POST /issues/:issueId/messages` | auth / `handle_issues_reports` | 57 | Reporter replies publicly; support may post `{visibility:"internal"}`. |
| `POST /issues/:issueId/resolve` | `handle_issues_reports` (any) | 57, 70 | Outcome: resolved/refund/partial_refund/warning/suspension; optional refund amount. |
| `POST /issues/:issueId/close` | `handle_issues_reports` (any) | 57 | Reporter confirm or time passage. |
| `POST /issues/:issueId/reopen` | `create_issues_reports` (own) | 57 | Reporter disagreement; returns to `in_review`. |
| `GET /issues/:issueId/sla` | `handle_issues_reports` (any) | 59 | Due time, 80 % reminder state, escalation state. |
| `GET /kb-articles` | public | 58 | Search `q`, category; published only. |
| `GET /kb-articles/:slug` | public | 58 | Localized article; ETag. |
| `GET /reviews/me` | auth | 61 | Reviews authored by the caller. |
| `POST /reviews/:reviewId/report` | `create_issues_reports` (own) | 73, 78 | Report a review. |
| `GET /surveys` | auth | 62 | Active surveys available to the caller. |
| `GET /me/surveys` | auth | 62 | Pending and completed surveys. |
| `POST /surveys/:surveyId/responses` | auth | 62 | Answers validated against question types; one response per trigger/booking. |
| `POST /surveys` | `manage_profile_services` (own) | 56 | Provider-built custom survey. |
| `GET /surveys/:surveyId` | auth | 62 | Owner sees questions; respondents see the active form. |
| `PATCH /surveys/:surveyId` | `manage_profile_services` (own) | 62 | Draft only; activates/closes. |
| `POST /surveys/:surveyId/questions` | `manage_profile_services` (own) | 62 | Add/reorder questions. |
| `PATCH /surveys/:surveyId/questions/:questionId` | `manage_profile_services` (own) | 62 | Edit while draft; not after responses exist. |
| `DELETE /surveys/:surveyId/questions/:questionId` | `manage_profile_services` (own) | 62 | Draft only. |
| `GET /surveys/:surveyId/results` | `view_own_reports` (own) | 62, 75 | Aggregated answers; no respondent identity unless consented. |

### 10.7 Broker **[dormant]** and Hiring **[active]**

| Methods and path | Permission (scope) | FRs | Notes |
|---|---|---|---|
| `GET /broker/roster` | `manage_broker_roster_quotes` (own) | 52 | Active/paused links for the caller. |
| `POST /broker/roster` | `manage_broker_roster_quotes` (own) | 52 | Invite a provider with a commission rate. |
| `PATCH /broker/roster/:linkId` | `manage_broker_roster_quotes` (own) | 52 | Rate/status; future bookings only. |
| `DELETE /broker/roster/:linkId` | `manage_broker_roster_quotes` (own) | 52 | Ends the link; existing bookings keep their snapshot. |
| `POST /broker/requests` | `book_service` (own) | 53 | Client asks a broker to find and arrange a provider; category, service, window and location are optional. |
| `GET /broker/requests` | `book_service` (own) / `manage_broker_roster_quotes` (for_client) | 53 | Role-scoped: clients see their requests, brokers see requests routed to them. |
| `GET /broker/requests/:requestId` | `book_service` (own) / `manage_broker_roster_quotes` (for_client) | 53, 54 | Request details + suggested providers. |
| `POST /broker/requests/:requestId/accept` | `manage_broker_roster_quotes` (own) | 53 | Broker claims the request; only one broker may hold it. |
| `POST /broker/requests/:requestId/decline` | `manage_broker_roster_quotes` (own) | 53 | Returns the request to the client with a reason. |
| `GET /broker/requests/:requestId/suggestions` | `manage_broker_roster_quotes` (own) | 53 | Ranked by skill, distance, rating, workload, availability. |
| `POST /broker/requests/:requestId/offers` | `manage_broker_roster_quotes` (for_client) | 54 | Creates the booking (if absent) and the `broker_quote` atomically; markup or flat fee; `price_visible_to_client`. |
| `GET /broker/commissions` | `view_own_reports` (own) | 55 | Commission ledger, totals, pending payouts. |
| `GET /job-posts` | public | 60 | Open gigs; filters by category/area/budget. |
| `POST /job-posts` | auth | 60 | Any authenticated user/company may post a gig. |
| `GET /job-posts/:jobPostId` | public | 60 | Detail; applications only for the poster. |
| `PATCH /job-posts/:jobPostId` | auth (poster) | 60 | Status, budget, description. |
| `POST /job-posts/:jobPostId/applications` | auth | 60 | One per applicant; cover note. |
| `GET /job-posts/:jobPostId/applications` | auth (poster) | 60 | Shortlist view; applicant identity per privacy policy. |
| `PATCH /applications/:applicationId` | `create_work_posts` / auth (poster) | 60 | Shortlist/interview/offer/reject; state machine. |
| `POST /applications/:applicationId/agreement` | auth (poster/applicant) | 60 | Creates the agreement draft. |
| `GET /agreements/:agreementId` | auth (party) | 60 | Terms and signature state. |
| `POST /agreements/:agreementId/sign` | auth (party) | 60 | Stores signature timestamp; active when both sign. |

### 10.8 Payments, Invoices, Ledger and Payouts **[dormant — out of scope]**

| Methods and path | Permission (scope) | FRs | Notes |
|---|---|---|---|
| `GET /payments/me` | auth | 67 | Caller's payment history. |
| `GET /payments/:paymentId` | auth | 67, 70 | Party/support view. |
| `POST /payments/:paymentId/refunds` | `handle_issues_reports` (any) | 70 | Full/partial refund tied to an issue outcome; requires `Idempotency-Key`; ledger reversal. |
| `POST /payments/webhooks/:provider` | webhook | 67 | Raw body + signature; idempotent by provider event ID; returns 200 quickly. |
| `GET /invoices/:invoiceId` | auth | 68 | Invoice metadata and signed PDF URL. |
| `GET /me/ledger` | `view_own_reports` (own) | 69 | Credits/debits and running balance. |
| `GET /me/earnings` | `view_own_reports` (own) | 69 | Summary: available, pending, paid. |
| `POST /payouts` | `view_own_reports` (own) | 69 | Requires `Idempotency-Key`; amount ≤ available balance. |
| `GET /payouts` | auth | 69 | Caller's payout requests; admin sees all with `configure_platform`. |
| `GET /payouts/:payoutId` | auth | 69 | Party/admin view. |
| `POST /payouts/:payoutId/cancel` | `view_own_reports` (own) | 69 | Requested only. |
| `GET /admin/payouts` | `configure_platform` (any) | 69, 81 | Approval queue. |
| `POST /admin/payouts/:payoutId/approve` | `configure_platform` (any) | 69 | Administrator only until `OQ-23` resolves. |
| `POST /admin/payouts/:payoutId/reject` | `configure_platform` (any) | 69 | Reason required; balance unchanged. |
| `POST /admin/payouts/:payoutId/mark-paid` | `configure_platform` (any) | 69 | Reference/method; writes the ledger payout entry. |
| `GET /admin/fee-rules` | `configure_platform` (any) | 69, 82 | Effective rules by scope. |
| `POST /admin/fee-rules` | `configure_platform` (any) | 69, 82 | New rule; effective date; no retroactive change. |
| `PATCH /admin/fee-rules/:ruleId` | `configure_platform` (any) | 69, 82 | Deactivate or change effective date. |

---
### 10.9 Conversations, Contact Sharing and Notifications

| Methods and path | Permission (scope) | FRs | Notes |
|---|---|---|---|
| `GET /conversations` | auth | 64 | Caller's threads, latest message, unread count. |
| `POST /conversations` | auth | 64 | `{context_type, context_id}`; idempotent per context/participant set. |
| `GET /conversations/:conversationId` | auth | 64 | Participants and metadata; outsider gets 404. |
| `GET /conversations/:conversationId/messages` | auth | 64 | Keyset by `id`; `before_id`/`after_id`; returns `items`, `has_more`, `next_before_id`. Deleted messages are omitted. |
| `POST /conversations/:conversationId/messages` | auth | 64 | `{body \| content, media_url?, media_type?}`; REST is authoritative; Socket.IO fans out `message:new`. |
| `PATCH /conversations/:conversationId/messages/:messageId` | auth (sender) | 64 | `{content}`; sets `edited_at` and broadcasts `message:updated`. |
| `DELETE /conversations/:conversationId/messages/:messageId` | auth (sender or platform) | 64 | Soft delete; broadcasts `message:deleted`. |
| `POST /conversations/:conversationId/read` | auth | 64 | `{last_read_message_id}`; updates read receipt and broadcasts `conversation:read`. |
| `PATCH /conversations/:conversationId/participants/me` | auth | 64 | Mute until a timestamp. |
| `POST /bookings/:bookingId/contact-share-requests` | auth | 65 | Request phone reveal; one per pair per booking. |
| `POST /contact-share-requests/:requestId/grant` | auth (target) | 65 | Reveals both numbers. |
| `POST /contact-share-requests/:requestId/decline` | auth (target) | 65 | Keeps masking. |
| `POST /contact-share-requests/:requestId/revoke` | auth (either party) | 65 | Re-masks immediately. |
| `GET /notifications` | auth | 66 | Cursor list; filters `unread`, `channel`, `type`. Returns bilingual `title_en/title_am`, `body_en/body_am` and parsed `data`. |
| `GET /notifications/unread-count` | auth | 66 | `{count}` for the bell badge. |
| `PATCH /notifications/:notificationId/read` | auth | 66 | Marks one read. |
| `POST /notifications/read-all` | auth | 66 | Marks all visible notifications read. |
| `GET /notification-preferences` | auth | 66 | Per-channel enablement, quiet hours, per-type toggles. |
| `PUT /notification-preferences` | auth | 66 | Replace preferences; validates quiet-hours shape/timezone. |
| `POST /devices` | auth | 66 | Register/refresh an FCM token; idempotent by token. `platform` is one of `android`, `ios`, `web`, `admin`, `api`. |
| `DELETE /devices/:deviceId` | auth | 66 | Revoke a push token. |
| `GET /admin/notification-templates` | `configure_platform` (any) | 82 | Template catalog. |
| `POST /admin/notification-templates` | `configure_platform` (any) | 82 | Create localized template. |
| `PATCH /admin/notification-templates/:templateId` | `configure_platform` (any) | 82 | Edit; validates placeholders. |

Push fan-out: every persisted notification is also sent through Firebase Cloud Messaging to the user's active `user_devices` rows (subject to `push_enabled`). Invalid/unregistered tokens are revoked automatically. The push data payload includes `notification_id`, `type`, and any event keys such as `booking_id` or `path`, so clients can deep-link and de-duplicate against the in-app inbox. When Firebase credentials are absent, rows are still stored and returned by `GET /notifications`; delivery is skipped with a warning.

### 10.10 Trust, Safety and Risk

| Methods and path | Permission (scope) | FRs | Notes |
|---|---|---|---|
| `GET /trusted-contacts` | auth | 71, 72 | Caller's contacts; max 5. |
| `POST /trusted-contacts` | auth | 71 | Name, phone, relationship. |
| `PATCH /trusted-contacts/:contactId` | auth | 71 | Update/disable notifications. |
| `DELETE /trusted-contacts/:contactId` | auth | 71 | Removes contact. |
| `POST /sos` | auth | 72 | `{booking_id?, lat, lng, message?}`; not rate-blocked; alerts contacts + support. |
| `GET /sos/:sosId` | auth | 72 | Triggerer/support view; location and status. |
| `PATCH /sos/:sosId` | `handle_issues_reports` (any) | 72 | Acknowledge/resolve/false alarm; records responder. |
| `GET /user-blocks` | auth | 73 | Caller's block list. |
| `POST /user-blocks` | auth | 73 | `{blocked_id, reason?}`; idempotent. |
| `DELETE /user-blocks/:blockedUserId` | auth | 73 | Unblock. |
| `POST /reports` | `create_issues_reports` (own) | 73, 78 | Report a user/post/comment/listing/review. |
| `GET /reports/me` | `create_issues_reports` (own) | 73, 78 | Caller's reports and status. |
| `GET /admin/reports` | `handle_issues_reports` (any) | 78 | Incident/report queue. |
| `PATCH /admin/reports/:reportId` | `handle_issues_reports` (any) | 78 | Assign, status, outcome. |
| `GET /admin/risk-flags` | `handle_issues_reports` (any) | 74 | Open flags and evidence. |
| `POST /admin/risk-flags/:flagId/review` | `handle_issues_reports` (any) | 74 | Review/dismiss/action; records reviewer. |
| `POST /admin/users/:userId/suspend` | `handle_issues_reports` (any) | 74 | Temporary/permanent/penalty; reason required. |
| `POST /admin/users/:userId/unsuspend` | `handle_issues_reports` (any) | 74 | Lift suspension; records actor. |
| `GET /admin/blacklist` | `handle_issues_reports` (any) | 74 | Hashed identifiers only. |
| `POST /admin/blacklist` | `handle_issues_reports` (any) | 74 | Add hashed ID/phone with reason. |
| `DELETE /admin/blacklist/:entryId` | `handle_issues_reports` (any) | 74 | Remove with audit. |

### 10.11 Reports, Administration and Configuration

| Methods and path | Permission (scope) | FRs | Notes |
|---|---|---|---|
| `GET /reports/insights` | `view_own_reports` (own) or `view_platform_reports` (any) | 75, 79, 80 | Role-scoped totals and series; filters date/category/provider/location/mode. |
| `POST /reports/insights/export` | `view_own_reports` / `view_platform_reports` | 76 | `{format:"pdf"\|"csv", filters}`; requires `Idempotency-Key`; returns `202` job. |
| `GET /reports/exports/:exportId` | auth | 76 | Export status and signed download URL. |
| `GET /reports/schedules` | `view_own_reports` (own) | 77 | Caller's schedules. |
| `POST /reports/schedules` | `view_own_reports` (own) | 77 | Cron/frequency + channel (email/Telegram) + filters. |
| `PATCH /reports/schedules/:scheduleId` | `view_own_reports` (own) | 77 | Pause/resume/change delivery. |
| `DELETE /reports/schedules/:scheduleId` | `view_own_reports` (own) | 77 | Cancel. |
| `GET /reports/bookings/:bookingId` | `view_own_reports` (own/any) | 76 | Printable single-booking report. |
| `GET /admin/dashboard` | `view_platform_reports` (any) | 80 | Platform totals and health indicators. |
| `GET /admin/reports/platform` | `view_platform_reports` (any) | 80 | Supply/demand heat map data at neighbourhood/grid level. |
| `GET /admin/users` | `configure_platform` (any) | 81 | Search/filter/paginate users. |
| `GET /admin/users/:userId` | `configure_platform` (any) | 81 | Full profile, roles, risk/suspension summary. |
| `PATCH /admin/users/:userId` | `configure_platform` (any) | 81 | Profile/verification-level administrative changes. Account status changes only through `/suspend` and `/unsuspend` so they cannot bypass the audit trail. |
| `PUT /admin/users/:userId/roles` | `configure_platform` (any) | 5, 81 | Replace role grants; cannot remove the last administrator. |
| `GET /admin/verifications` | `verify_providers` (any/limited) | 11, 81 | Pending/approved/rejected queue. |
| `GET /admin/verifications/:verificationId` | `verify_providers` (any/limited) | 11 | Documents via signed URLs. |
| `POST /admin/verifications/:verificationId/approve` | `verify_providers` (any) | 11, 81 | Sets level, grants badges, notifies provider. |
| `POST /admin/verifications/:verificationId/reject` | `verify_providers` (any) | 11, 81 | Reason required. |
| `GET /admin/categories` | `configure_platform` (any) | 16, 81 | Full tree including inactive. |
| `POST /admin/categories` | `configure_platform` (any) | 16 | Create root/child. |
| `PATCH /admin/categories/:categoryId` | `configure_platform` (any) | 16 | Rename/disable/sort. |
| `POST /admin/categories/:categoryId/move` | `configure_platform` (any) | 16 | Re-parent; cycle check. |
| `DELETE /admin/categories/:categoryId` | `configure_platform` (any) | 16 | Disable only if services exist. |
| `GET /admin/meeting-places` | `configure_platform` (any) | 32 | Curated places. |
| `POST /admin/meeting-places` | `configure_platform` (any) | 32 | Add verified safe place. |
| `PATCH /admin/meeting-places/:placeId` | `configure_platform` (any) | 32 | Safety notes/active. |
| `DELETE /admin/meeting-places/:placeId` | `configure_platform` (any) | 32 | Deactivate. |
| `GET /admin/settings` | `configure_platform` (any) | 82 | All platform settings. |
| `PUT /admin/settings/:key` | `configure_platform` (any) | 82 | Requires `If-Match`; JSON value validated by key. |
| `GET /admin/feature-flags` | `configure_platform` (any) | 82 | Flags and rollout. |
| `PUT /admin/feature-flags/:key` | `configure_platform` (any) | 82 | Requires `If-Match`. |
| `GET /admin/localization-strings` | `configure_platform` (any) | 82, 84 | Filter by locale/namespace. |
| `PUT /admin/localization-strings/:locale/:namespace/:key` | `configure_platform` (any) | 82, 84 | Upsert one string; requires `If-Match`. |
| `GET /admin/activity-events` | `view_activity_log` (any/limited) | 83 | Append-only log; filters actor/type/entity/date. |
| `GET /admin/badges` | `configure_platform` (any) | 11, 63 | Badge catalog. |
| `POST /admin/providers/:providerId/badges` | `verify_providers` (any) | 11, 63 | Grant badge. |
| `DELETE /admin/providers/:providerId/badges/:badgeId` | `verify_providers` (any) | 11, 63 | Revoke badge with reason. |

### 10.12 Uploads, Files and Meta

| Methods and path | Permission (scope) | FRs | Notes |
|---|---|---|---|
| `POST /uploads` | auth | 12, 39, 57, 85 | Initiate resumable upload; validates purpose/MIME/size. |
| `POST /uploads/direct` | auth | 12, 39, 57, 85 | Single-shot multipart upload; stores bytes and returns a ready file with `public_url`. |
| `GET /config/maps` | public | 17, 18, 32 | Public map configuration: MapTiler key, style URL and raster tile URL. The key must be referrer-restricted; secrets are never returned. |
| `PUT /uploads/:uploadId/parts/:partNumber` | auth (owner) | 39, 85 | Raw chunk; idempotent per part. |
| `POST /uploads/:uploadId/complete` | auth (owner) | 39, 85 | Verifies size/checksum; enqueues processing; requires `Idempotency-Key`. |
| `GET /uploads/:uploadId` | auth (owner) | 39, 85 | Resume state. |
| `DELETE /uploads/:uploadId` | auth (owner) | 39 | Abort. |
| `GET /files/:fileId` | auth (authorized) | 11, 39 | Metadata and processing status. |
| `POST /files/:fileId/signed-url` | auth (authorized) | 11, 39 | Short-lived private URL. |
| `GET /health` | public | — | Liveness only; no dependency details. |
| `GET /ready` | public | — | Readiness: database reachable and no pending TypeORM migrations. Returns `503` with `reason` otherwise. |
| `GET /openapi.json` | public | — | Serves the SBMS OpenAPI 3.1 document. Enabled unless `API_DOCS_ENABLED=false`. |
| `GET /api-docs` | public | — | Swagger UI for the same document. Enabled unless `API_DOCS_ENABLED=false`. |

---
---

## 11. Critical Flow Examples

### 11.1 Register, verify OTP, open a session

```http
POST /api/v1/auth/register
Content-Type: application/json

{
  "account_type": "provider",
  "full_name": "Selam Tesfaye",
  "phone": "+251911234567",
  "email": "selam@example.com",
  "password": "correct horse battery staple",
  "date_of_birth": "1994-04-12",
  "locale": "am",
  "terms_accepted": true
}
```

`201`:

```json
{
  "data": {
    "user_id": "018f4c2a-...",
    "status": "pending",
    "otp_challenge_id": "018f4c2b-...",
    "otp_expires_at": "2026-12-01T09:40:00.000Z"
  },
  "meta": { "request_id": "4f1c..." }
}
```

```http
POST /api/v1/auth/otp/verify
Content-Type: application/json
X-Device-ID: android-7f3c2a

{
  "challenge_id": "018f4c2b-...",
  "code": "482913"
}
```

`200` returns `AuthTokens` (`access_token`, `refresh_token`, `expires_in`, `session`, `user`). The provider profile is created in `draft` state and must be completed before services can be published.

### 11.2 Near-me search

```http
GET /api/v1/providers?lat=9.0192&lng=38.7525&radius_m=5000&category_id=018f4c32-...&mode=provider_comes&min_rating=4&available_today=true&verified_only=true&sort=-score&limit=20
```

`200`:

```json
{
  "data": [
    {
      "id": "018f4c30-...",
      "display_name": "Selam Cleaning",
      "distance_m": 1840,
      "rating_avg": 4.82,
      "verification_level": 2,
      "min_price_minor": 45000,
      "currency": "ETB",
      "available_today": true,
      "modes": ["provider_comes", "client_goes"]
    }
  ],
  "meta": {
    "request_id": "4f1c...",
    "pagination": { "limit": 20, "next_cursor": null, "has_more": false }
  }
}
```

The `score` is computed with L-1; the contract does not expose the raw weights as client input. Clients may sort by `score`, `distance`, `rating`, or `price`.

### 11.3 Create a booking (idempotent, conflict-aware)

```http
POST /api/v1/bookings
Authorization: Bearer <token>
Idempotency-Key: 018f4c44-6a5f-4a2e-9b7c-2d1e0f3a4b5c
Content-Type: application/json

{
  "service_id": "018f4c31-...",
  "starts_at": "2026-12-05T06:00:00.000Z",
  "mode": "provider_comes",
  "location": {
    "lat": 9.0192,
    "lng": 38.7525,
    "landmark": "Bole Medhanialem",
    "address_text": "Bole, near the church"
  },
  "client_note": "Second floor, no elevator.",
  "source_post_id": "018f4c50-..."
}
```

`201 Created`:

```json
{
  "data": {
    "id": "018f4c40-...",
    "status": "requested",
    "mode": "provider_comes",
    "starts_at": "2026-12-05T06:00:00.000Z",
    "ends_at": "2026-12-05T08:00:00.000Z",
    "price_minor": 85000,
    "travel_fee_minor": 5000,
    "total_minor": 90000,
    "currency": "ETB",
    "cancellation": { "free_until": "2026-12-04T06:00:00.000Z", "fee_minor": 0 },
    "version": 1
  },
  "meta": { "request_id": "4f1c..." }
}
```

Conflict (`409`):

```json
{
  "error": {
    "code": "SLOT_UNAVAILABLE",
    "message": "That time was just taken. These times are still free.",
    "details": {
      "alternatives": [
        { "starts_at": "2026-12-05T10:00:00.000Z", "ends_at": "2026-12-05T12:00:00.000Z" },
        { "starts_at": "2026-12-06T06:00:00.000Z", "ends_at": "2026-12-06T08:00:00.000Z" }
      ]
    },
    "request_id": "4f1c..."
  }
}
```

The same `Idempotency-Key` returns the original `201` body with `Idempotent-Replayed: true`; a different body with the same key returns `409 IDEMPOTENCY_MISMATCH`.

### 11.4 Provider confirms

```http
POST /api/v1/bookings/018f4c40-.../confirm
Authorization: Bearer <provider-token>
Content-Type: application/json

{ "expected_version": 1 }
```

`200`:

```json
{
  "data": {
    "id": "018f4c40-...",
    "status": "confirmed",
    "version": 2,
    "confirmed_at": "2026-12-01T10:05:00.000Z"
  },
  "meta": { "request_id": "4f1c..." }
}
```

Both parties receive `booking.updated` over Socket.IO and a notification. The slot is locked in the same transaction; confirmation is idempotent only when `expected_version` matches, otherwise `409 STATE_CONFLICT` with the current state.

### 11.5 On the way, check-in and check-out

```http
POST /api/v1/bookings/018f4c40-.../on-the-way
Authorization: Bearer <provider-token>
```

```http
POST /api/v1/bookings/018f4c40-.../check-in-codes
Authorization: Bearer <client-token>
Content-Type: application/json

{ "type": "arrive" }
```

`201`:

```json
{
  "data": {
    "type": "arrive",
    "code": "482913",
    "expires_at": "2026-12-05T08:00:00.000Z",
    "qr_payload": "sbms://checkin/018f4c40-.../arrive?token=..."
  },
  "meta": { "request_id": "4f1c..." }
}
```

The plaintext code is returned **once**; only the hash is stored. The provider verifies it:

```http
POST /api/v1/bookings/018f4c40-.../check-ins
Authorization: Bearer <provider-token>
Content-Type: application/json

{ "type": "arrive", "code": "482913" }
```

`200` returns `{status:"in_progress"}` after `arrived`. After the work, the client issues a `finish` code and the provider verifies it; the booking becomes `completed`, location sharing stops, and payment/review/survey/Ready-to-post prompts are queued. Three wrong attempts return `422 VALIDATION_FAILED` and raise a support alert. Remote bookings use the same endpoints without GPS and require an `evidence` upload for completion.

### 11.6 Consent decision and withdrawal

```http
POST /api/v1/consents/018f4c60-.../decide
Authorization: Bearer <client-token>
Content-Type: application/json

{
  "decision": "limited",
  "limits": { "blur_face": true, "photos_only": true, "no_video": true }
}
```

`201` returns the new immutable `ConsentRecord` with `supersedes_id`. If the post was pending, the server applies limits, runs checks, and publishes or flags it.

```http
POST /api/v1/consents/018f4c61-.../withdraw
Authorization: Bearer <client-token>
```

`201` returns a `revoked` record; the post becomes `consent_revoked`, is removed from profile/feed/search immediately, and the provider is notified. The grant remains in history.

### 11.7 Payment, settlement and ledger

```http
POST /api/v1/bookings/018f4c40-.../payments
Authorization: Bearer <provider-token>
Idempotency-Key: 018f4c81-9a2b-4c3d-8e4f-5a6b7c8d9e0f
Content-Type: application/json

{ "method": "cash" }
```

`201`:

```json
{
  "data": {
    "id": "018f4c80-...",
    "status": "paid",
    "amount_minor": 90000,
    "currency": "ETB",
    "split": {
      "platform_fee_minor": 9000,
      "broker_commission_minor": 0,
      "provider_earning_minor": 81000
    },
    "ledger_entries": [
      { "owner_type": "provider", "type": "earning", "direction": "C", "amount_minor": 81000 },
      { "owner_type": "platform", "type": "platform_fee", "direction": "C", "amount_minor": 9000 }
    ]
  },
  "meta": { "request_id": "4f1c..." }
}
```

The server derives the amount from the booking, never from the client. A cash record later than 12 hours after completion is rejected and raises a risk flag. Settlement marks the booking `settled` in the same transaction.

### 11.8 Issue outcome and refund

```http
POST /api/v1/issues/018f4c70-.../resolve
Authorization: Bearer <support-token>
Content-Type: application/json

{
  "outcome": "partial_refund",
  "refund": {
    "payment_id": "018f4c80-...",
    "amount_minor": 20000,
    "reason": "Work was incomplete."
  },
  "note": "Customer and provider agreed on 20,000 ETB."
}
```

`200` returns the issue with `status="resolved"`, `outcome="partial_refund"`, and the refund instruction. The refund is posted as a balanced ledger reversal; the payment becomes `partially_refunded`. Standalone refunds use `POST /payments/:paymentId/refunds` with the same idempotency rules.

### 11.9 Report request and export

```http
GET /api/v1/reports/insights?from=2026-11-01&to=2026-11-30&category_id=018f4c32-...&mode=provider_comes
Authorization: Bearer <provider-token>
```

```http
POST /api/v1/reports/insights/export
Authorization: Bearer <provider-token>
Idempotency-Key: 018f4cD0-...
Content-Type: application/json

{ "format": "pdf", "filters": { "from": "2026-11-01", "to": "2026-11-30" } }
```

`202 Accepted`:

```json
{
  "data": { "export_id": "018f4cE0-...", "status": "queued" },
  "meta": { "request_id": "4f1c..." }
}
```

`GET /reports/exports/:exportId` returns `{status:"ready", download_url, expires_at}` when the job finishes. Totals must match the raw ledger/booking counts; the report includes a `reconciliation` block.

### 11.10 Standard error examples

`401`:

```json
{
  "error": {
    "code": "TOKEN_EXPIRED",
    "message": "Your session has expired. Refresh and try again.",
    "request_id": "4f1c..."
  }
}
```

`403`:

```json
{
  "error": {
    "code": "PROVIDER_NOT_VERIFIED",
    "message": "Verify your identity before offering provider-comes services.",
    "details": { "required_level": 1, "current_level": 0 },
    "request_id": "4f1c..."
  }
}
```

`422`:

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "One or more fields are invalid.",
    "details": [
      { "field": "mode", "code": "allowed", "message": "This service does not allow provider_comes." }
    ],
    "request_id": "4f1c..."
  }
}
```

---
---

## 12. Realtime Contract (Socket.IO)

### 12.1 Connection and authentication

```js
const socket = io("https://api.servicebook.example", {
  path: "/socket.io",
  transports: ["websocket"],
  auth: { token: accessToken },
  reconnection: true,
  reconnectionDelayMax: 10000
});
```

- The handshake requires a valid access token in `auth.token` or `Authorization: Bearer`. The token is validated with the same session/role resolver as HTTP, so a revoked session or suspended account cannot keep a socket open.
- On success the server joins the socket to `user:{userId}` automatically.
- A rejected handshake fails with `connect_error` (`UNAUTHORIZED`); there is no in-band `auth.expired` event. The client refreshes through the normal REST 401/refresh flow and reconnects with the new token.
- Realtime is an accelerator, not a source of truth. Every persisted change is available through REST.

### 12.2 Rooms and authorization

| Room | Join rule | Status |
|---|---|---|
| `user:{userId}` | Automatic for the authenticated user. | Implemented |
| `conversation:{conversationId}` | Active participants (platform staff may also join). | Implemented |

Clients join a conversation with `conversation:join` and leave with `conversation:leave`. The server applies the same object policy as `GET /conversations/:id` and returns an ack:

```json
{ "ok": true, "conversation_id": "018f4c40-..." }
```

A denied join returns `{ok:false, error:{code:"CONVERSATION_NOT_FOUND"}}` and does not disclose whether the conversation exists. Membership is re-checked whenever the client re-joins after a reconnect.

Chat and notification events are also delivered to each participant's `user:{userId}` room, so conversation lists and unread badges update even when a thread is not open. Additional rooms (`booking:*`, `issue:*`, `provider:*`, `admin:*`) are planned; when added they follow the same policy-checked join pattern.

### 12.3 Event payloads

Events carry the persisted projection directly (no extra envelope). Message events use the message row:

```json
{
  "id": "018f4cf0-...",
  "conversation_id": "018f4c40-...",
  "sender_id": "018f4c00-...",
  "content": "On my way",
  "media_url": null,
  "media_type": null,
  "edited_at": null,
  "created_at": "2026-12-01T10:05:00.000Z",
  "client_id": "optional-optimistic-id"
}
```

Clients dedupe by `id` (and reconcile optimistic rows by `client_id`). Delete payloads use `{id, conversation_id, deleted:true}`.

### 12.4 Server-to-client events

| Event | Room | Data |
|---|---|---|
| `notification:new` | `user:{id}` | Notification projection (same shape as the list endpoint). |
| `message:new` | `conversation:{id}` plus participants' `user:{id}` | Message projection; includes `client_id` when the sender supplied one. |
| `message:updated` | same | Updated message projection including `edited_at`. |
| `message:deleted` | same | `{id, conversation_id, deleted:true}`. |
| `conversation:read` | same | `{conversation_id, user_id, last_read_at}`. |
| `typing` | `conversation:{id}` except sender | `{conversation_id, user_id, is_typing}`. Ephemeral. |

### 12.5 Client-to-server events

| Event | Ack | Rules |
|---|---|---|
| `conversation:join` | `{ok, conversation_id}` | Participant check; idempotent. |
| `conversation:leave` | none | Idempotent. |
| `message:send` | `{ok, message, client_id}` | `{conversation_id, content?, media_url?, media_type?, client_id?}`; content ≤ 4000 chars or an http(s) media URL. |
| `message:edit` | `{ok, message}` | `{conversation_id, message_id, content}`; sender only. |
| `message:delete` | `{ok, id, conversation_id, deleted}` | `{conversation_id, message_id}`; sender or platform staff. |
| `conversation:read` | `{ok, conversation}` | `{conversation_id, message_id?}`; updates the caller's receipt. |
| `typing` | none | `{conversation_id, is_typing}`; only after joining the room. |

Errors use `{ok:false, error:{code, message}}`. Write events are limited to roughly 20 per 10 seconds per socket and typing frames to 40 per 10 seconds; malformed frames are ignored.

### 12.6 Delivery semantics

- Chat messages are written through `POST /conversations/:id/messages` or the equivalent socket event. Both go through the same service, so the REST response and the fan-out carry the same row. The REST response is authoritative; clients dedupe by `message.id` and reconcile optimistic rows by `client_id`.
- Editing a message sets `edited_at`; deleting is a soft delete (`is_deleted = 1`, content cleared) and is broadcast as `message:deleted`.
- Read receipts are stored per participant (`last_read_at`) and broadcast as `conversation:read`.
- Ordering is not guaranteed across event types. For messages, clients order by `created_at` then `id` and ignore stale versions.
- Notifications are at-least-once. Missing a socket event is recovered by `GET /notifications`, `GET /conversations`, or the relevant message list on reconnect.
- On reconnect the client re-joins its open conversation and re-fetches the newest page to fill any gap.

### 12.7 Scaling note

The in-memory Socket.IO adapter supports a single realtime instance (ADR-001 consequence). Before multi-instance deployment, use sticky sessions or a shared adapter. The contract does not change when the adapter changes.

---

## 13. Webhooks

### 13.1 Payment gateway callback

```http
POST /api/v1/payments/webhooks/:provider
Content-Type: application/json
X-Provider-Signature: t=1796117400,v1=...
```

- The route uses a **raw body** parser (mounted before `express.json`) with a 256 KB limit.
- Signature verification uses the provider secret from environment/config; missing or invalid signature → `400 MALFORMED_REQUEST` and an audit event.
- The provider event ID is unique in `payment_webhook_events`; duplicates return `200 {received:true}` without reprocessing.
- The handler validates the referenced payment and amount against the database; it never trusts the payload amount.
- Work is queued; the endpoint returns `200` in under 500 ms. A signature-valid event that cannot be matched is stored with `processed_at=null` for admin review.
- Replay protection: timestamp tolerance of 5 minutes plus event-ID uniqueness.

### 13.2 Other inbound integrations

SMS delivery receipts, email bounces, and push receipts are ingested by adapters and recorded as notification status updates. They are internal, not public webhooks, unless a provider requires a callback; any public callback follows the same signature/idempotency rules.

---

## 14. OpenAPI Source of Truth and Governance

> **Implementation status (2026-12-08).** The machine-readable document is currently built in `src/openapi/sbms-openapi.ts` and describes every mounted SBMS route. It is served as OpenAPI 3.1 at `GET /openapi.json` and rendered by Swagger UI at `GET /api-docs`; both are enabled unless `API_DOCS_ENABLED=false`. The document build fails at startup if two operations share a method and path. The split YAML layout, Redocly pipeline and typed-client generation below remain the target for the full governance programme.

### 14.1 Structure

```text
api/docs/openapi/
  openapi.yaml                 # info, servers, tags, security, $ref index
  paths/
    auth.yaml
    providers.yaml
    services.yaml
    bookings.yaml
    work-posts.yaml
    consents.yaml
    issues.yaml
    payments.yaml
    conversations.yaml
    safety.yaml
    reports.yaml
    admin.yaml
    uploads.yaml
  components/
    schemas/*.yaml
    parameters/*.yaml
    responses/*.yaml
    securitySchemes.yaml
```

`openapi.yaml` is OpenAPI **3.1.0**. Every operation declares:

```yaml
operationId: bookings.create
tags: [Bookings]
security:
  - bearerAuth: []
x-permission: book_service
x-scope: own
x-fr: [FREQ-23, FREQ-25, FREQ-26, FREQ-27]
x-idempotent: true
x-rate-limit: writes
```

`x-permission`, `x-scope`, `x-fr`, `x-idempotent`, and `x-rate-limit` are mandatory for domain operations. CI fails if any operation is missing them.

### 14.2 Generation and validation pipeline

| Script | Tool | Purpose |
|---|---|---|
| `npm run openapi:lint` | `@redocly/cli` | Structural lint, no unused components, examples valid, operation IDs unique. |
| `npm run openapi:types` | `openapi-typescript` | Generates `src/generated/openapi.d.ts` from the contract. |
| `npm run openapi:docs` | Redocly | Human docs for the team and clients. |
| `npm run openapi:client:web` | `@hey-api/openapi-ts` (Phase 5) | Typed client for `web/`. |
| `npm run openapi:client:admin` | same | Typed client for `admin/`. |
| `npm run openapi:client:mobile` | `openapi-generator` (Dart) (Phase 5) | Typed client for `mobile/`. |
| `npm run test:contract` | Jest + Supertest + validator | Every operation has a happy path and an auth-failure test; responses validate. |

### 14.3 Runtime validation

- `express-openapi-validator` is mounted after the JSON parser and authentication context, before the domain routers.
- `validateRequests: true`; `validateResponses: true` in test/staging, and in production only behind a flag because response validation is expensive.
- Unknown query parameters and unknown request body fields are rejected, matching §2.6.
- Security handlers call the same permission/ownership policy as the controllers; the validator never replaces the domain check.
- The validator error is mapped to the SBMS error envelope by the central error handler.
- File upload routes configure `multipart` limits and bypass JSON validation only for the binary part.

### 14.4 Drift prevention

- CI fails if `src/generated/openapi.d.ts` differs after regeneration.
- CI fails if an operation has no `x-permission`/`x-fr`, or if a route exists in the Express router but not in the contract.
- A route inventory test compares `app._router.stack` with the OpenAPI paths and fails on either side.
- Contract examples are executed against a seeded test database in the integration suite.
- Client builds in Phase 5 fail on hand-written `/api/v1/...` URLs outside the generated client wrapper.

---

## 15. Client Migration Contract (ADR-002)

The contract is designed so each client can be migrated independently, per domain, without a second source of truth.

| Client | Auth | Data | Realtime | State |
|---|---|---|---|---|
| `admin/` | `/auth` login + HttpOnly refresh cookie; platform role required | Thin wrappers in `src/services/` | Socket.IO `admin:moderation`, `admin:support` | Rebuilt; no `@supabase`, `VITE_SUPABASE_*`, `pg` or Prisma client. |
| `web/` | `/auth` login + HttpOnly refresh cookie | Thin wrappers in `src/services/` | Socket.IO user/booking/conversation rooms | Rebuilt; no pharmacy or payment modules. |
| `mobile/` | `/auth` login + refresh in secure storage | Typed `SbmsApi` wrapper | Socket.IO + FCM device registration | Rebuilt; no Supabase init or pharmacy modules. |
| `landing/` | None | Public config/categories only | None | Public SBMS content only. |

Rules:

- Each frontend keeps a thin typed wrapper over `/api/v1`; `GET /openapi.json` is the bootstrap contract.
- A shared wrapper adds: base URL, access-token injection, refresh-on-401 with a single-flight lock, `Idempotency-Key` generation, cursor helpers, error-code mapping, and locale header.
- Endpoint paths live in the wrapper, never inline in a component.
- No client decides authorization; it hides UI it cannot use, but the server is authoritative.
- Web stores access tokens in memory and the refresh token in an HttpOnly cookie; mobile uses the OS secure store.
- Offline queue entries carry an `Idempotency-Key` and are replayed in order; conflicts are surfaced, never silently overwritten.

### 15.1 Authentication state

The Supabase migration is complete. Web, admin and mobile authenticate only
against the SBMS API.

- **Web and admin:** access token in memory, refresh token in the HttpOnly
  `sbms_refresh` cookie, `X-Device-ID` and `X-Client-Platform` (`web` or
  `admin`) on session routes, and role/permission gating from the API response.
- **Mobile:** both tokens in `flutter_secure_storage`, a stable device ID, the
  same headers with `android` or `ios`, envelope mapping and `204` logout
  handling.
- **Landing:** unauthenticated; it reads public endpoints only.
- **Federated sign-in:** not offered. The contract has no federation endpoints,
  and no client shows Google or Apple sign-in.
- **Retirement:** Supabase auth initialization, `@supabase` dependencies,
  `VITE_SUPABASE_*` variables and Supabase-backed service modules are deleted
  from every client.

---

## 16. Compatibility and Deprecation

### 16.1 Allowed changes within v1

- Adding a new endpoint.
- Adding an optional request field.
- Adding a response field (clients must ignore unknown fields).
- Adding a new enum value (clients must tolerate unknown values on read).
- Adding a new optional header.
- Relaxing a validation rule.

### 16.2 Breaking changes (require `/v2`)

- Removing or renaming a path, field, enum value, error code, or `operationId`.
- Changing a field type, nullability, or units.
- Making an optional request field required.
- Changing authentication or authorization semantics.
- Changing pagination or error envelope shape.

### 16.3 Deprecation process

1. Mark the operation/field `deprecated: true` in OpenAPI and add a `Deprecation` header to responses.
2. Announce the replacement and the sunset date (minimum **6 months** for public clients).
3. Keep both paths working during the overlap.
4. Add `Sunset` once the date is fixed.
5. Remove in the next major version.

### 16.4 Legacy property API

The property-management API has been removed (ADR-004). No legacy router is mounted and no `LEGACY_PM_ENABLED` flag exists; old paths such as `/buildings`, `/units`, `/tenants`, `/owner`, `/pm` and `/owner-payment-methods` are no longer reachable (they fall through after the standard authentication guard). The property tables and applied migrations remain for schema history and are not read by SBMS.

---
---

## 17. Contract-Level Interpretations of Open Questions

`SBMS-REQUIREMENTS-EXTRACT.md` §17 is authoritative. Only the OQs that change an HTTP shape, status code, or authorization decision are restated here.

| OQ | Contract decision |
|---|---|
| OQ-05 | Support gets read-only verification and moderation queues, redacted aggregate platform reports, and activity events filtered to issue/moderation/report actions. Admin gets full access. The OpenAPI uses `x-scope: limited` for support on those operations. |
| OQ-06 | Consent decision and withdrawal are client-only. A provider may call `request_consent` and read status for own bookings; a provider call to `/consents/:id/decide` or `/withdraw` returns `403 FORBIDDEN`. |
| OQ-07 | Company staff may manage team services/posts and read team reports; confirm/decline and check-in are allowed only when `assigned_staff_id` matches. Company-level settings and commission changes are owner-only. |
| OQ-09 | Multiple offers per booking are allowed while `requested`/`offered`; accepting one moves the booking to `confirmed` and rejects the rest in the same transaction. |
| OQ-10 | Slot-holding statuses are `requested`, `offered`, `confirmed`, `on_the_way`, `arrived`, `in_progress`, `disputed`; all others release the slot. |
| OQ-13 | The cancellation fee is `0` until an administrator sets a percentage; the booking stores the policy snapshot and the contract returns it in `cancellation`. |
| OQ-15 | OTP is 6 digits, 10-minute expiry, 3 sends per 10 minutes, 5 verify attempts; the 5th failure returns `429 RATE_LIMITED` with `Retry-After`, not a new error code. |
| OQ-17 | `response_score` is exposed as a 0–1 number only on the public profile; the raw response-time median is private. |
| OQ-18 | Feed weights are server-side configuration; clients may not send weights. `sort=-score` is the only ranking input. |
| OQ-19 | The verified-job badge is computed at publish time; `GET /work-posts/:id` returns `badges` so the client never infers qualification. |
| OQ-20 | Remote services set `is_remote=true`; for a remote booking, `mode` and `location` are `null`, `travel_fee_minor=0`, GPS endpoints return `422 UNPROCESSABLE_STATE`, and completion requires evidence media. No fourth mode exists. |
| OQ-23 | Payout statuses are `requested/approved/rejected/paid`; only an administrator may approve. Payouts are out of scope in revision 2: the routes exist only behind the default-off `SBMS_PAYMENTS_ENABLED` flag and are not part of this contract (`CQ-02`). |
| OQ-37 | `GET /admin/activity-events` never supports update/delete; support sees only issue/moderation/report events; login, role and configuration audit stay administrator-only. |
| OQ-38 | Quiet hours are `{start,end,timezone}`; OTP, SOS and safety notifications bypass them regardless of preferences. |
| OQ-41 | Report and heat-map responses use neighbourhood/grid identifiers, never coordinates or addresses. |
| OQ-42 | `available_today` and report day boundaries use the provider/caller timezone, default `Africa/Addis_Ababa`. |
| OQ-45 | There is no PSTN/SIP endpoint. A `call` action is a client deep link enabled only after `contact_share_requests` is `agreed`; the API returns the unmasked number only to an authorized party. |
| OQ-47 | In-app chat is available for any booking context, including before confirmation; phone and exact address remain masked/hidden per §2.7. |
| OQ-53 | A posting-window extension is an admin-only booking override with an audit event; it does not change the 30-day default. |

Additional contract-only decisions (no PDF row exists; conservative and reversible):

| ID | Decision |
|---|---|
| `CQ-01` | The property-management API has been removed (ADR-004). No legacy route is part of this contract and old property paths are no longer reachable. |
| `CQ-02` | Payouts, settlement, fees and invoicing are out of scope in revision 2. `POST /payouts`, `GET /me/earnings` and the admin payout decisions exist only inside the default-off `SBMS_PAYMENTS_ENABLED` router; they are not part of the active contract and need no RBAC row. No `finance` role exists. |
| `CQ-03` | `POST /job-posts` is open to any authenticated user because FREQ-60 grants gig posting to clients and company providers and the matrix has no gig row. Companies are retired, so the client clause is the active one. Object policy restricts edit/close to the poster. |
| `CQ-04` | `POST /bookings/:id/payments` is authorized by `book_service` (client) or `check_in_check_out` (provider/staff) because the matrix has no "record payment" row. The provider cannot record a payment for a booking they are not assigned to. |
| `CQ-05` | Anonymous callers may read published provider profiles, services, categories, work posts, meeting places, KB articles and public config, matching matrix row 1 ("Yes" for all roles). No anonymous write exists. |
| `CQ-06` | A user may hold several roles. `POST /auth/role` switches the active role used for UI and audit; the active role never narrows the account's effective grants. A role the user does not hold returns `403 FORBIDDEN`. |
| `CQ-07` | `Idempotency-Key` is mandatory on the six writes listed in §6.1; a missing key on those routes returns `400 MALFORMED_REQUEST` with `details.required_header`. |
| `CQ-08` | The administrator console (users, categories, settings, templates, localization) is authorized by matrix row 18 (`configure_platform`, any) because the PDF has no separate user-management row. Support's limited verification/moderation/report/activity access remains row 16/11/15/18 with `limited` scope; verification decisions, exports and configuration are administrator-only. |
| `CQ-09` | Reviews, surveys, conversations, device registration and company membership acceptance have no explicit matrix row; they require an authenticated party and apply the object policy. They never grant a domain action beyond what the caller's roles already allow. |

---

## 18. FR → Endpoint Coverage

Revision 2 defines 72 FREQ rows (FREQ-1…47 and FREQ-51…75). FREQ-48, 49 and 50, and FREQ-76…83, are dangling references in the source PDF and are not invented here; they are covered by the post, portfolio and comment behaviour of FREQ-36…47. In this appendix a bare `:id` abbreviates the canonical parameter name used in §10 (`:bookingId`, `:providerId`, `:postId`, …); the OpenAPI document always uses the explicit name.

| FR | Operations | Contract notes |
|---|---|---|
| FREQ-1 | `POST /auth/register`, `PATCH /auth/me` | Account type is `client` or `provider`; age ≥ 18 enforced for provider. |
| FREQ-2 | `POST /auth/otp/send`, `POST /auth/otp/verify` | Same challenge endpoint for registration and login-step verification. |
| FREQ-3 | `POST /auth/login`, `/refresh`, `/logout`, `/logout-all`, `GET /auth/sessions` | Device-bound rotating refresh; reuse revokes the chain. |
| FREQ-4 | `POST /auth/password/forgot`, `/reset` | Identical response for unknown identifiers; reset revokes all sessions. |
| FREQ-5 | `GET /auth/me`, `POST /auth/role`, `PUT /admin/users/:userId/roles` | Multi-role across the four canonical roles; active role in the token; last administrator cannot be demoted. |
| FREQ-6 | `/auth/mfa/*` | Optional TOTP for `provider` and `administrator`; recovery codes hashed. |
| FREQ-7 | `GET/PUT /me/provider-profile`, `PUT .../skills` | Private profile; public projection via `/providers/:id`. |
| FREQ-8 | `GET/POST/PATCH/DELETE /me/service-areas` | Radius or polygon; at least one default area; supported meeting modes. |
| FREQ-9 | `/me/working-hours`, `/me/schedule-exceptions`, `/me/availability`, `/me/availability/blocks` | Overlap-free replace; blocks rejected if an active booking overlaps. |
| FREQ-10 | `/verifications`, `/verifications/me`, `/admin/verifications/*`, `/admin/providers/:id/badges` | Signed document URLs; `level_granted` and badges only by authorized reviewers. |
| FREQ-11 | `GET /providers/:id`, `/providers/:id/work-posts`, `/providers/:id/reviews` | Public projection with ratings, badges, services and the Work tab; exact home coordinates never returned. |
| FREQ-12 | `/services` CRUD, `/services/:id/media` | One of the four categories, pricing model, duration, allowed modes; versioned updates. |
| FREQ-13 | `/services/:id/packages`, `/services/:id/addons`, `/recurring-bookings` | Packages, add-ons and recurring services. |
| FREQ-14 | `GET /categories`, `/admin/categories/*` | Four-category tree with cycle check; disable instead of delete when referenced. |
| FREQ-15 | `GET /providers`, `GET /services` | Filters: category, price, rating, available today, verified only, meeting mode. |
| FREQ-16 | `GET /providers?sort=score`, `?sort=distance\|rating\|price` | Server-side blended score; list and map use the same result set; `map_pin` is coarse. |
| FREQ-17 | `/saved-places` CRUD | Owner-only; max 20; 404 for another user's place. |
| FREQ-18 | `POST/DELETE/PATCH /providers/:id/follow` | Favorite and follow are independent of each other; idempotent. |
| FREQ-19 | `GET /work-posts` | Published only; feed ranked by distance, recency, engagement and reputation. |
| FREQ-20 | — | **Deferred.** Natural-language-to-filter conversion is low priority; no endpoint in revision 2. |
| FREQ-21 | `POST /bookings` | Direct booking requires an open slot; returns `SLOT_UNAVAILABLE` with alternatives. |
| FREQ-22 | `/bookings/:id/offers` | Request-and-offers flow; multiple pending offers; accept-one-rejects-others transaction. |
| FREQ-23 | `POST /bookings`, `/reschedule`, `/confirm` | Per-resource mutex + overlap check including travel buffers; 409 on conflict. |
| FREQ-24 | `/bookings/:id/mode-proposals` | Exactly one mode; change requires both parties; remote is not a mode. |
| FREQ-25 | `POST /bookings` (`location`), `.../third-location-proposals` | Client place, provider place or third location; pin stored once. |
| FREQ-26 | `/bookings/:id/reschedule`, `/cancel` | Window and fee from the stored snapshot; slot released on cancel. |
| FREQ-27 | `/recurring-bookings`, `/waiting-list` | RRULE validated; first occurrence checked; waiting list is not a hold. |
| FREQ-28 | `/bookings/:id/confirm`, `/decline` | Provider only, on own bookings; idempotent with `expected_version`. |
| FREQ-29 | `/bookings/:id/timeline`, `/available-actions` | Ordered party-visible history; actions are advisory. |
| FREQ-30 | `GET /bookings/:id/suggested-meeting-places` | Midpoint coarsened; verified public places only. |
| FREQ-31 | `/bookings/:id/third-location-proposals/*` | Lock only when both accept; counter-proposals allowed. |
| FREQ-32 | `/bookings/:id/on-the-way`, `/location-shares`, `GET .../location`, Socket.IO `booking.location.updated` | Live location only during the trip; cleared on check-in/stop; no history. |
| FREQ-33 | `/bookings/:id/check-in-codes`, `/check-ins` | Code returned once, stored hashed, one-time, expiry per OQ-12, 3 attempts. |
| FREQ-34 | `POST /bookings/:id/no-show` + expiry/no-show job | Grace window configurable (default 15 min); outcome recorded and risk-signalled. |
| FREQ-35 | `GET /me/ready-to-post` | Completed bookings in the last 30 days without a post; administrator override extends. |
| FREQ-36 | `POST /work-posts`, `POST .../media`, `/uploads` | 1–10 items, ≤3 videos, ≤60 s; resumable upload; magic-byte check. |
| FREQ-37 | `POST/PATCH /work-posts/:id` | Caption, service tag, tags, neighborhood area, cover, price range, `book_service` CTA. |
| FREQ-38 | `POST /work-posts/:id/request-consent`, `POST /consent-qr` | Freezes `media_version`; shows exact media and caption; QR single-use, 10 min. |
| FREQ-39 | `POST /consents/:id/decide`, `POST /consent-qr/:token/decide` | allow/limited/decline/later; limits object; append-only record. |
| FREQ-40 | `POST /consents/:id/withdraw` | New `revoked` record; unpublish in the same transaction; feed/search invalidation. |
| FREQ-41 | `POST /work-posts/:id/publish`, media add/remove | Publish blocked without effective consent; media change bumps version and resets consent. |
| FREQ-42 | `GET /admin/moderation/*` + moderation job | Automated unsafe/duplicate check enqueues flagged posts; reviewer decision audited. |
| FREQ-43 | `POST /work-posts/:id/publish`, `GET /work-posts`, `/providers/:id/work-posts` | Approved posts appear in profile, feed, category feeds and search. |
| FREQ-44 | `POST/DELETE /work-posts/:id/engagements`, follow, conversations, `POST /bookings` (`source_post_id`) | Like/save/comment/share/follow/message/book from a post. |
| FREQ-45 | `PATCH/DELETE /work-posts/:id`, `/hide`, `/unhide`, `PATCH .../comments/:id` | Hide is reversible; unhide re-checks consent; providers hide comments on own posts, support/admin any. |
| FREQ-46 | `POST /work-posts` (`type=sample`), `/publish` | No booking link, no verified-job badge, no identifiable clients. |
| FREQ-47 | `POST /bookings` (`source_post_id`), `POST /conversations` (`post_enquiry`), `GET /work-posts/:id/performance` | Attribution stored and reported per post. |
| FREQ-51 | `POST /issues`, `GET /issues`, `GET /issues/:id` | Booking-linked or platform-level; reporter sees own. |
| FREQ-52 | `/issues/:id/messages`, `PATCH`, `/resolve`, `/close`, `/reopen` | Public replies and internal notes separated; outcome recorded (resolved/refund/warning/suspension); audited. |
| FREQ-53 | `GET /kb-articles`, `GET /kb-articles/:slug` | Published and localized only; suggestions are a client query. |
| FREQ-54 | `GET /issues/:id/sla` + SLA job | Due time, 80 % reminder, escalation to an administrator flag. |
| FREQ-55 | `POST/GET /bookings/:id/reviews`, `GET /reviews/me` | Completed only, one per party, 14-day window; four dimensions quality/punctuality/communication/value. |
| FREQ-56 | `/surveys`, `/me/surveys`, `/surveys/:id/responses`, `/surveys/:id/results` | Automatic post-completion/issue surveys plus provider-built surveys; aggregated results. |
| FREQ-57 | `GET /me/badges`, `/admin/badges`, publish check | Aggregated scores and verified-job badge qualification; revocation audited. |
| FREQ-58 | `/conversations/*`, Socket.IO message events | REST authoritative; photos and voice notes; keyset pagination. |
| FREQ-59 | `POST /bookings/:id/contact-share-requests`, `/grant`, `/decline`, `/revoke` | Mutual agreement; either party can revoke; masking restored immediately. |
| FREQ-60 | `/notifications`, `/notification-preferences`, `/devices` | Push via FCM and SMS per preferences and quiet hours; critical bypass. |
| FREQ-61 | — | **Out of scope.** Settlement is cash or external; no payment endpoint is mounted. |
| FREQ-62 | `/trusted-contacts`, `/bookings/:id/location-shares` | Max 5 contacts; trip details shared only while a share is active. |
| FREQ-63 | `/user-blocks`, `POST /reports`, `GET /reports/me` | Block hides feed and chat interactions; report status visible to the reporter. |
| FREQ-64 | `GET /admin/risk-flags`, `/review`, `/admin/users/:id/suspend` | Automatic flags from cancellations, complaints and price patterns; hashed identifiers only. |
| FREQ-65 | `GET /reports/insights` | Role-scoped; filters date, category, provider, location (area) and meeting mode. |
| FREQ-66 | `POST /reports/insights/export`, `GET /reports/exports/:id`, `GET /reports/bookings/:id` | Async PDF and CSV; single-booking printable report. |
| FREQ-67 | `/reports/schedules` CRUD | Email delivery only in revision 2; pause/resume; filters stored. |
| FREQ-68 | `POST /reports`, `GET /admin/reports`, `PATCH /admin/reports/:id` | Incident reports across the listed types; `subject_type`/`subject_id` and `outcome` tracked. |
| FREQ-69 | `GET /work-posts/:id/performance`, `GET /reports/insights` | Views, likes, saves, comments, shares, messages and bookings per post. |
| FREQ-70 | `GET /admin/dashboard`, `GET /admin/reports/platform` | Platform totals and supply/demand heat map at area/grid level. |
| FREQ-71 | `/admin/users*`, `/admin/verifications*`, `/admin/moderation/*`, `/admin/categories*` | Administrator console operations; every mutation audited. |
| FREQ-72 | `/admin/settings`, `/admin/feature-flags`, `/admin/notification-templates`, `/admin/localization-strings` | `If-Match` required; validated by key. |
| FREQ-73 | `GET /admin/activity-events` | Append-only; support sees the issue/moderation/report subset only. |
| FREQ-74 | `GET /config`, `GET /i18n/:locale`, `Accept-Language` | English and Amharic mechanism; seeded English strings, Amharic content pending. |
| FREQ-75 | `POST/PUT/POST /uploads*`, `Idempotency-Key` | Resume-safe upload; offline queue replays idempotently and surfaces conflicts. |

**Revision-2 note.** Rows for FREQ-48…50 and FREQ-76…83 do not exist; their intended behaviour is covered by FREQ-36…47 and FREQ-58…60. Payment, invoice and payout endpoints are intentionally absent (ADR-009), not deferred.

---

## 19. Verification and Known Contract Risks

### 19.1 Consistency checks performed

| Check | Result |
|---|---|
| Permission keys used | Exactly the 18 revision-2 matrix keys; no invented key. |
| Roles referenced | Only the four revision-2 roles (`client`, `provider`, `support_agent`, `administrator`); no retired broker/company role. |
| FR coverage | Revision 2: 72 defined FREQ; 71 mapped, FREQ-20 deferred (low-priority natural-language search), FREQ-61 out of scope (payments); FREQ-48…50 and FREQ-76…83 are source-document gaps, not new requirements. |
| Operations catalogued | 307 path+method rows across 12 domains. |
| Money fields | All integer minor units with explicit `currency`; no float/string amounts. |
| Identifiers | UUID strings; no integer primary keys exposed. |
| State changes | Action endpoints only; no generic status `PATCH`. |
| Privacy | Phone masking, address gating, coarse map pins, area-level reports, signed URLs only. |
| Legacy surface | Removed from the codebase; property tables remain for migration history (ADR-004). |
| Socket.IO | Realtime never authoritative; REST recovery path for every event. |

### 19.2 Risks carried into later phases

| Risk | Impact | Mitigation |
|---|---|---|
| Booking overlap depends on the application mutex, not a DB constraint | Double booking under a bug or bypass | Mandatory 10-case concurrency suite (SCHEMA §9); integration test must run parallel transactions against MySQL 8. |
| 307 operations exceed the original 128-route surface | Implementation and test load | Generate handlers from OpenAPI; enforce the route-inventory test; deliver by domain in Phase 4 waves. |
| Job posts open to any authenticated user (`CQ-03`) | Spam/low-quality gigs | Object policy + report/moderation + rate limit. |
| Dormant payment tables remain in the schema | Accidental activation or confusion | Routes are not mounted; `SBMS_PAYMENTS_ENABLED=false`; ADR-009 records the intent. |
| Amharic content not supplied (`OQ-33`) | FREQ-74 partially met | Ship mechanism and English seed; flag as external dependency. |
| No PSTN integration (`OQ-45`) | "Route calls through the app" is only partially met | Masked numbers + consent-gated dialler; flag for future integration. |
| In-memory Socket.IO adapter | Single realtime instance | Documented deployment constraint; shared adapter before scale-out. |
| Response validation cost in production | Latency | Validate in test/staging; production behind a flag. |

### 19.3 Gate 1 status

`API-CONTRACT.md` is the contract deliverable. The Phase 1 design set is complete; Phase 2 starts only after the entry checklist in `MIGRATION-PLAN.md` §14 is satisfied. No application code, migration, or database change is part of this step.
