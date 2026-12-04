# SBMS Requirements Extract — Revision 2

> **Status:** current source-of-truth extraction (revision 2).
> **Source:** `ServiceBook Management(SBMS) Requirement Analysis and Design Report-1.pdf` (88 pages, Bahir Dar University / Bahir Dar Institute of Technology, 2019 E.C.).
> **Supersedes:** [`SBMS-REQUIREMENTS-EXTRACT-V1.md`](./SBMS-REQUIREMENTS-EXTRACT-V1.md) (93-page `Design Doc-3.pdf`).
> **Extraction method:** `pdftotext -layout`, full review of pages 1–88 including all requirement, use-case, business-rule, state, persistence, screen and access-control tables.
> **Conflict policy:** the PDF wins on product features and scope. The existing `/api` architecture wins on framework and deployment layering (ADR-001, ADR-002). Every ambiguity is recorded in §15 with the conservative interpretation used.

---

## Document Control

| Item | Value |
|---|---|
| Product | ServiceBook Management System (SBMS) |
| Product description | A web and mobile platform for booking, managing and showcasing nearby skill services |
| Source document | `ServiceBook Management(SBMS) Requirement Analysis and Design Report-1.pdf` |
| Source chapters | Ch. 1 Introduction, Ch. 2 System Features, Ch. 3 System Design |
| Extraction date | 2026-12-04 |
| Downstream consumers | `ROLES-MATRIX.md`, `SCHEMA.md`, `API-CONTRACT.md`, `MIGRATION-PLAN.md`, `REVISION-2-DELTA.md` |

### Requirement ID conventions in revision 2

| Prefix | Meaning | Defined in PDF | Notes |
|---|---|---|---|
| `FREQ-n` | Functional requirement | 72 | FREQ-1…47 and FREQ-51…75; FREQ-48, 49 and 50 are referenced by use cases but not defined |
| `NFR-n` | Non-functional requirement | 21 | NFR-1…21 |
| `BR-n` | Business rule | 24 | BR-01…16, BR-18, BR-20…26; BR-17 and BR-19 are absent |
| `UC-nn` | Use case | 27 | UC-01…30 with UC-03, UC-20 and UC-23 referenced outside Table 2.5 |
| `S-nn` | UI screen | 19 | S-01…17, S-19, S-20; S-18 is absent |
| `CC-n` | Change case | 6 | CC-1, CC-3, CC-4, CC-6…CC-10 |
| `P-n` | Problem in current practice | 11 | P1…P11 |
| `D-n` | Drawback of existing system | 11 | D1…D11 |

The PDF uses FREQ-76…FREQ-83 inside the use-case table without defining them in Table 2.3. They are treated as dangling references, not new requirements (§15, OQ-R2-01).

---

## 1. Product Summary

SBMS replaces the informal way people find and hire local service providers. A client discovers verified providers nearby, books directly or posts a request, agrees one of three meeting modes, follows the provider's arrival, checks in with a one-time code, completes the service, reviews the provider, and — if needed — reports a problem. Payments are settled **outside the system** in cash or through an external service. Providers manage their profile, services, availability and bookings, and can publish finished work as photo/video posts **only with the client's recorded consent**. Support agents and administrators verify users, moderate content and resolve issues. Reports are available to every role.

### Mission, vision and values

- **Mission:** make skilled people easy to find, book and trust, and give every provider a fair way to show their work and grow their income.
- **Vision:** become the first place people in a neighbourhood look when they need a skilled person.
- **Values:** trust, safety, fairness, transparency, privacy, local relevance.

### Service categories (exactly four)

| Category | Examples |
|---|---|
| Personal & Beauty | Barbers, makeup artists, hairstylists, mobile spa services |
| Home & Technical | IT/electronics/plumbing technicians, cleaners, home repair workers |
| Professional & Educational | Tutors, trainers, photographers, graphic designers (on-site or online) |
| Creative & Custom | Tailors, cooks, custom furniture makers |

Every provider lists services inside one of these categories and declares a price model: `fixed`, `hourly`, `per_item` or `quote`.

### Remote / online services

For online services (for example tutoring), GPS is disabled. Start and end are confirmed through time-based digital check-in/check-out, and the parties upload evidence (a screenshot or completed-work photo) to close the transaction (BR-26).

---

## 2. Scope

### In scope (Table 1.8)

| Subsystem | Services |
|---|---|
| Identity and access | Registration, OTP verification, login, roles |
| Provider profiles and verification | Profiles, service areas, availability, verification levels and badges |
| Service catalog | Services, pricing models, categories |
| Discovery and proximity | Near-me search, map view, saved places, favorites, work feed |
| Booking engine | Requests, offers, direct booking, rescheduling, cancellation, recurring bookings |
| Meeting and location logistics | Meeting modes, third-location suggestions, live status, check-in/check-out |
| Work showcase | Work posts, consent, media upload, moderation, engagement, attribution |
| Issues and troubleshooting | Issue tickets, knowledge base, outcomes |
| Hiring | Job posts, applications, agreements |
| Feedback and surveys | Automatic and custom surveys, reviews and ratings |
| Communication | Chat, notifications, masked contacts |
| Trust and safety | Risk flags, blocking and reporting |
| Reporting | Insight reports, exports, scheduled reports, incident reports |
| Administration | Verification queue, moderation, settings, platform reports |

### Explicitly out of scope

- In-app payment processing and real-money settlement
- Invoicing and receipts
- Platform fees and commissions
- Payouts
- Integration with national identity systems
- Government or institutional procurement
- Delivery of physical goods
- Video calling

Payments, invoices, fee rules and payouts are therefore **not part of the active revision-2 API surface** (ADR-009). Their tables and dormant code may remain for a later release.

---

## 3. Actors (exactly four)

| Actor | Description |
|---|---|
| **Client** | Searches, books, reviews, consents to posts and reports problems |
| **Individual provider** | Freelancer who offers services, manages bookings and publishes work posts |
| **Support agent** | Platform staff who handle issues, disputes and reports |
| **Administrator** | Platform owner who verifies users, moderates content and configures the platform |

There is **no company, company staff or broker actor** in revision 2. The seven-role model in the superseded PDF is retired (ADR-008). Hiring remains in scope, but it is an ordinary client/provider interaction, not a broker function.

The authorization design is in [`ROLES-MATRIX.md`](./ROLES-MATRIX.md): 4 roles, 18 permissions, 42 grants.

---

## 4. Functional Requirements

Priority: **H** high, **M** medium, **L** low.

| ID | Requirement | Priority |
|---|---|---|
| FREQ-1 | Let a user register with phone or email and choose an account type (client, provider) | H |
| FREQ-2 | Verify the phone number or email with a one-time password | H |
| FREQ-3 | Log in and out with secure, device-bound sessions | H |
| FREQ-4 | Reset a forgotten password | H |
| FREQ-5 | Let one account hold several roles (for example client and provider) | H |
| FREQ-6 | Support optional two-factor authentication for providers and administrators | M |
| FREQ-7 | Let a provider create and edit a profile with bio, skills, languages, experience and certificates | H |
| FREQ-8 | Let a provider define a service area (home pin with radius or drawn zones) and supported meeting modes | H |
| FREQ-9 | Let a provider set working hours, breaks and days off | H |
| FREQ-10 | Let a provider upload identity and skill documents, and an administrator grant verification levels and badges | H |
| FREQ-11 | Show a public provider profile with ratings, badges, services and a Work tab | H |
| FREQ-12 | Let a provider create, edit and deactivate service listings under the main categories, with description, photos, pricing model, duration and allowed meeting modes | H |
| FREQ-13 | Let a provider offer packages, add-ons and recurring services | M |
| FREQ-14 | Let an administrator manage the category tree and moderate listings | M |
| FREQ-15 | Let a client search providers near a location with filters (category, price, rating, availability today, verified only, meeting mode) | H |
| FREQ-16 | Show results on a map and as a list sorted by a blended score of distance, rating, response time and completion rate | H |
| FREQ-17 | Let a client save places such as home, work and favorite meeting spots | H |
| FREQ-18 | Let a client favorite and follow providers | M |
| FREQ-19 | Show a nearby work feed of published posts ranked by distance, recency, engagement and reputation | H |
| FREQ-20 | Optionally convert a natural-language request into search filters | L |
| FREQ-21 | Let a client book a provider directly when a suitable slot is open | H |
| FREQ-22 | Let a client post a request and receive offers from providers and accept one | H |
| FREQ-23 | Prevent double booking | H |
| FREQ-24 | Require exactly one meeting mode per booking and allow it to be changed by agreement | H |
| FREQ-25 | Let the client choose the location by map pin (client place, provider place or third location) | H |
| FREQ-26 | Support rescheduling and cancellation with a configurable window and policy | H |
| FREQ-27 | Support recurring bookings and waiting lists | M |
| FREQ-28 | Let a provider confirm or decline a booking | H |
| FREQ-29 | Show every party a booking timeline with its current state | H |
| FREQ-30 | Compute the midpoint between two parties and suggest public meeting places near it | H |
| FREQ-31 | Let either party propose, accept or counter a third location, and lock the booking only when both confirm | H |
| FREQ-32 | Let a provider start "on my way" and let the client see live location only during that trip | H |
| FREQ-33 | Confirm arrival and completion with a one-time code or QR code | H |
| FREQ-34 | Detect late arrivals and no-shows, notify the parties and record the outcome | M |
| FREQ-35 | List completed jobs without a post under "Ready to post" for 30 days | H |
| FREQ-36 | Let a provider create a work post with at least one photo and up to ten items (at most three videos of up to 60 seconds) | H |
| FREQ-37 | Let a provider add a caption, service tag, tags, neighborhood-level area, cover image, optional price range and a Book this button | H |
| FREQ-38 | Let a provider request the client's consent per post, showing exactly the media and caption | H |
| FREQ-39 | Let the client allow, allow with limits (blur face, hide name, photos only, no video), decline or decide later, including by QR code | H |
| FREQ-40 | Let the client withdraw consent at any time, unpublish the post immediately and keep the consent record | H |
| FREQ-41 | Prevent publication of a verified-job post without granted consent and request new consent if media change | H |
| FREQ-42 | Run automatic unsafe-content and duplicate checks and send flagged posts to a moderation queue | H |
| FREQ-43 | Publish approved posts to the provider profile, work feed, category feeds and search results | H |
| FREQ-44 | Let users like, save, comment, share, follow, message the provider and book from a post | H |
| FREQ-45 | Let providers edit captions, hide or delete their posts and hide comments | H |
| FREQ-46 | Let providers publish portfolio samples without a booking, without a verified-job badge | M |
| FREQ-47 | Attribute bookings and messages that start from a post to that post | H |
| FREQ-51 | Let a user create an issue ticket for a booking or for the platform | H |
| FREQ-52 | Let support agents reply, add internal notes and record an outcome (resolved, refund, warning, suspension) | H |
| FREQ-53 | Provide a knowledge base and suggest articles while an issue is written | M |
| FREQ-54 | Apply response-time targets with reminders and escalation | M |
| FREQ-55 | Let both parties rate and review each other after a completed booking | H |
| FREQ-56 | Send an automatic short survey after a completed booking or closed issue and let providers build custom surveys | M |
| FREQ-57 | Compute aggregated scores and show a verified-job badge on qualifying posts | M |
| FREQ-58 | Provide real-time chat per booking, issue and post enquiry with photos and voice notes | H |
| FREQ-59 | Hide phone numbers and route calls and messages through the app until both sides agree to share | H |
| FREQ-60 | Send notifications by push (Firebase Cloud Messaging) and SMS according to preferences and quiet hours | H |
| FREQ-61 | Treat payment settlement as out of scope, allowing cash or external payment services outside the platform | H |
| FREQ-62 | Let users define trusted contacts and share trip details with them | H |
| FREQ-63 | Let users block and report other users | H |
| FREQ-64 | Raise automatic risk flags (repeated cancellations, many complaints, unusual price patterns) | M |
| FREQ-65 | Provide role-specific insight reports with date, category, provider, location and meeting-mode filters | H |
| FREQ-66 | Export reports as PDF and CSV and produce a printable report for a single booking | H |
| FREQ-67 | Send scheduled reports by email only | M |
| FREQ-68 | Accept incident reports (booking problem, user, listing, review, post, comment, safety, no-show, consent withdrawal) and track their status | H |
| FREQ-69 | Report post performance (views, likes, saves, comments, shares, messages and bookings per post) | H |
| FREQ-70 | Provide administrators with platform-wide reports including supply and demand heat maps | M |
| FREQ-71 | Provide an administrator console with a verification queue, user management and moderation queues | H |
| FREQ-72 | Let administrators configure notification templates, feature flags and localization strings | M |
| FREQ-73 | Keep an activity log of sensitive actions | M |
| FREQ-74 | Provide Amharic and English interfaces | H |
| FREQ-75 | Let the mobile application keep drafts and queue actions while offline and synchronize later | M |

**Dangling references:** FREQ-48, FREQ-49 and FREQ-50 are used in Table 2.5 but are not defined. They are treated as covered by FREQ-36…47 (post management, portfolio samples, comments) and are not separately implemented (§15).

---

## 5. Use Cases

| ID | Use case | Primary actor | Requirements |
|---|---|---|---|
| UC-01 | Register and log in | All users | FREQ-1…5 |
| UC-02 | Manage provider profile and verification | Provider | FREQ-8…12 |
| UC-03 | Manage services | Provider | FREQ-12 (referenced in Figure 2.1, absent from Table 2.5) |
| UC-04 | Manage availability | Provider | FREQ-10 |
| UC-05 | Search nearby providers | Client | FREQ-17…20 |
| UC-06 | Browse work feed | Client | FREQ-21 |
| UC-07 | Book a service | Client | FREQ-23, FREQ-25…31 |
| UC-08 | Post a request and compare offers | Client | FREQ-24 |
| UC-09 | Choose meeting mode and location | Client, Provider | FREQ-26, 27, 32…34 |
| UC-10 | Handle booking (confirm, decline, reschedule, cancel) | Provider, Client | FREQ-28, 30 |
| UC-11 | Check in and check out | Provider, Client | FREQ-35…37 |
| UC-12 | Pay and receive receipt (out of scope) | Client | Out of scope |
| UC-13 | Rate and review | Client | FREQ-61…63 |
| UC-14 | Create work post | Provider | FREQ-38…40, 49 |
| UC-15 | Request consent | Provider | FREQ-41, 44 |
| UC-16 | Decide on or withdraw consent | Client | FREQ-42, 43 |
| UC-17 | Review and moderate posts | Administrator, Support agent | FREQ-45, 78 |
| UC-18 | Engage with a work post | Client | FREQ-47, 50 |
| UC-19 | Manage own posts and comments | Provider | FREQ-48, 51 |
| UC-20 | Chat and notifications | All users | Referenced in Figure 2.1 |
| UC-21 | Report an issue or user | Client, Provider | FREQ-56, 73, 78 |
| UC-22 | Handle issues and disputes | Support agent | FREQ-57…59 |
| UC-23 | Safety settings and trip sharing | All users | Referenced by screen S-20 |
| UC-24 | Chat and receive notifications | All users | FREQ-64…66 |
| UC-25 | Post and fill a gig | Client, Provider | FREQ-60 |
| UC-26 | Answer surveys and build custom surveys | Client, Provider | FREQ-62 |
| UC-27 | View insight reports | All roles | FREQ-75…77, 79 |
| UC-28 | Verify providers | Administrator | FREQ-11, 81 |
| UC-29 | Configure platform | Administrator | FREQ-16, 82, 83 |
| UC-30 | View platform reports | Administrator | FREQ-80 |

The PDF's UC numbering and FREQ references are internally inconsistent. Feature coverage is tracked by the requirement table above, not by these cross-references (§15, OQ-R2-02).

---

## 6. Business Rules

| ID | Name | Rule |
|---|---|---|
| BR-01 | One meeting mode | Every booking has exactly one meeting mode (`provider_comes`, `client_goes`, `third_location`), changeable only by agreement of both parties |
| BR-02 | No double booking | A provider cannot hold two overlapping bookings; the slot is locked atomically at confirmation |
| BR-03 | Third-location confirmation | A third-location booking is locked only after both parties confirm the place |
| BR-04 | Address protection | The exact home or workplace location is shown to the other party only after the booking is confirmed |
| BR-05 | Live location limit | Live location is shared only from "on my way" until check-in or cancellation |
| BR-06 | Check-in codes | Check-in and check-out codes are one-time, valid only for that booking and time window |
| BR-07 | Cancellation and no-show | Free cancellation until the configured window (default 24 hours before start); later cancellation or client no-show requires external settlement; provider no-show affects reputation |
| BR-08 | Reviews | Only parties of a completed booking can review, once each, within 14 days |
| BR-09 | Verified-job post | A verified-job post requires a completed booking, granted consent and passing safety checks |
| BR-10 | Media limits | A post has at least one photo, at most ten items, at most three videos, each up to 60 seconds |
| BR-11 | Per-post consent | Consent is requested per post; no answer is never consent; a request expires after 14 days |
| BR-12 | Withdrawal | Consent can be withdrawn at any time; the post is unpublished immediately and the record is kept |
| BR-13 | Media change | Changing media after consent requires a new consent request |
| BR-14 | Posting window | A completed job can be turned into a post within 30 days; an administrator may extend it |
| BR-15 | Portfolio samples | Portfolio samples carry no verified-job badge and must not show identifiable clients |
| BR-16 | Post privacy | Posts show only a neighborhood-level area and never an exact address or client contact |
| BR-18 | Provider verification | A provider must be ID verified before offering the provider-comes-to-client mode |
| BR-20 | Issue response | The first response to an issue is due within a configurable time (default 24 hours), after which it escalates |
| BR-21 | Repeated complaints | Three confirmed complaints trigger temporary suspension pending review |
| BR-22 | Comment control | Providers can hide comments on their posts; hidden comments stay visible to administrators |
| BR-23 | Report visibility | Users see only their own data, companies see their team, administrators see everything (the "companies" clause is inherited text and is not implemented in revision 2) |
| BR-24 | Minimum age | Provider accounts require users aged 18 or older |
| BR-25 | Contact masking | Phone numbers stay hidden until both parties agree to share them |
| BR-26 | Remote service check-in | For online/remote services, GPS is disabled; provider and client use time-based digital check-in and upload completion evidence |

BR-17 and BR-19 are absent from the PDF.

---

## 7. State Machines

### 7.1 Booking (Table 2.20)

`requested → offered → confirmed → on_the_way → arrived → in_progress → completed → closed`

Alternate transitions: `requested → declined|expired`, `confirmed → cancelled|no_show`, `in_progress|completed → disputed → closed`.

### 7.2 Work post (Table 2.21)

`draft → consent_requested → consent_granted → checking → published`

Alternate transitions: `consent_requested → consent_declined|draft` (expired or media changed), `checking → flagged → published|removed`, `published → hidden → published`, `published → consent_revoked`, `published|hidden → removed`.

### 7.3 Issue ticket (Table 2.22)

`new → in_review → waiting_for_user → in_review`

Alternate transitions: `in_review → escalated → in_review`, `in_review → resolved|dismissed`, `resolved → closed|reopened → in_review`.

### 7.4 Booking states

| State | Meaning | Entered when |
|---|---|---|
| `requested` | Waiting for the provider | Client confirms the booking form |
| `offered` | A quote is waiting for the client | Provider sends a quote |
| `confirmed` | Slot and place are locked | Provider confirms (and both confirm the place for third location) |
| `on_the_way` | Provider is travelling | Provider taps "On my way" |
| `arrived` | Both parties are together | Check-in code accepted |
| `in_progress` | Work is being done | Arrival confirmed |
| `completed` | Work is finished | Check-out code accepted |
| `closed` | Records and lifecycle closed | Work finalized (payment settled externally) |
| `declined`, `expired`, `cancelled`, `no_show` | Closed without service | Decline, response window end, cancellation, missed arrival |
| `disputed` | Issue under review | Issue raised on the booking |

---

## 8. Non-Functional Requirements

| ID | Category | Requirement |
|---|---|---|
| NFR-1 | Performance | ≥95% of API calls respond within 500 ms under normal load |
| NFR-2 | Performance | Near-me search returns results within one second for a city-sized dataset |
| NFR-3 | Performance | First work-feed screen loads within three seconds on a typical mobile connection |
| NFR-4 | Capacity | Handle ≥500 concurrent users in load tests |
| NFR-5 | Reliability | ≥99% availability during pilot; daily backups; restore within four hours |
| NFR-6 | Accuracy | Report totals match raw bookings and activity logs exactly |
| NFR-7 | Security | HTTPS/TLS; Argon2 or bcrypt password hashes; short-lived rotated tokens |
| NFR-8 | Security | Role and ownership checks on every API route |
| NFR-9 | Privacy | Exact addresses hidden until confirmation; live location only during trips; phone numbers masked |
| NFR-10 | Privacy | Users can export and delete personal data, except consent and incident records that may be kept |
| NFR-11 | Content safety | A withdrawn consent removes the post from all feeds and search within one minute |
| NFR-12 | Media | Photos compressed on device; videos ≤60 s and transcoded; uploads resume |
| NFR-13 | Accessibility | Sufficient color contrast; touch targets ≥44 px |
| NFR-14 | Localization | Amharic and English; locale-formatted dates, numbers and ETB currency |
| NFR-15 | Connectivity | Offline drafts and queued actions; compressed uploads; SMS fallback |
| NFR-16 | Battery | Location updates only during active trips with adaptive interval |
| NFR-17 | Compatibility | Android 8.0+; latest two Chrome, Edge, Firefox and Safari; responsive from 360 px |
| NFR-18 | Scalability | Stateless API, horizontally scalable; modules can later split into services |
| NFR-19 | Maintainability | Modular code, linting, ≥70% domain-logic unit coverage, OpenAPI documentation |
| NFR-20 | Portability | Backend deployable to a cloud hosting provider |
| NFR-21 | Auditability | Sensitive actions written to the activity log |

---

## 9. Screens (Table 2.19 / Table 3.30)

| ID | Screen | Platform | Main components |
|---|---|---|---|
| S-01 | Sign up and login | Web, mobile | Account type, phone/email, OTP, language switch |
| S-02 | Home and explore | Web, mobile | Search box, category chips, nearby work feed, saved places |
| S-03 | Search results | Web, mobile | Map with provider pins, ranked list, filter panel |
| S-04 | Provider profile | Web, mobile | Photo, badges, rating, services, Work tab, Follow and Message |
| S-05 | Booking form and summary | Web, mobile | Service, slots, notes, photos, cancellation terms |
| S-06 | Meeting mode and location picker | Web, mobile | Mode selector, map pin, landmark, midpoint and public-place suggestions, counter-proposal |
| S-07 | Booking details and timeline | Web, mobile | State timeline, chat link, reschedule/cancel, documents |
| S-08 | Check-in and check-out | Mobile (web view) | On-my-way, live map, ETA, code or QR |
| S-09 | Provider dashboard | Web, mobile | Today's jobs, requests, post performance, Work Posts shortcut |
| S-10 | Calendar and availability | Web, mobile | Calendar views, working hours, days off |
| S-11 | Work Posts area | Web, mobile | Ready to post, drafts, waiting for consent, published, needs attention, performance |
| S-12 | Post composer | Web, mobile | Camera/gallery, ordered media, cover, caption, tags, preview |
| S-13 | Consent request | Web, mobile | Exact media preview, caption, allow, limits, decline, later, QR |
| S-14 | Post view | Web, mobile | Swipeable media, like, save, comment, share, Book this |
| S-15 | Chat | Web, mobile | Conversation list, messages, photos, voice notes |
| S-16 | Report and issue form | Web, mobile | Type selector, description, evidence, status tracker |
| S-17 | Reports dashboard | Web, mobile (summary) | Report selector, filters, charts, drill-down, export, schedule |
| S-19 | Administrator console | Web | Verification queue, moderation queue, settings, platform reports |
| S-20 | Safety settings | Web, mobile | Trusted contacts, trip-sharing options |

S-18 is absent. The web and mobile clients must provide the same screens and navigation; mobile additionally supports camera, GPS, QR scanning and push notifications.

### Design tokens (Table 3.28)

- Primary: Teal `#0F766E`
- Accent: Amber `#F59E0B`
- Status: green success/confirmed, orange waiting, red error/cancellation/risk
- Neutral: slate grays
- Typography: sans-serif with Ethiopic support (Noto Sans / Noto Sans Ethiopic), 16 px base
- Spacing: 4 px grid, rounded corners, ≥44 px touch targets

---

## 10. Data Model (Tables 3.9–3.27)

### 10.1 Core tables

| Table | Key columns |
|---|---|
| `users` | id, name, phone, email, password_hash, roles JSON, locale, status |
| `provider_profiles` | id, user_id, bio, skills, home_location point, service_radius_m, verification_level 0–3, rating, completion_rate |
| `services` | id, provider_id, category_id, title, description, pricing_model, base_price, duration_min, modes_allowed JSON |
| `availability_slots` | id, provider_id, time_range, type (`open`, `blocked`, `booked`), booking_id |
| `bookings` | id, client_id, provider_id, service_id, mode, location point, landmark, time_range, status, source_post_id |
| `check_ins` | id, booking_id, type (`arrive`, `finish`), code_hash, expires_at, attempts, used_at, point |
| `work_posts` | id, provider_id, booking_id (null for sample), type (`verified_job`, `sample`), caption, service_id, tags, area, status, media_version, published_at |
| `work_post_media` | id, post_id, media_type, position 1–10, is_cover, duration_sec ≤60, storage_key, thumbnail_key |
| `consent_records` | id, post_id, client_id, media_version, decision, limits JSON, method, decided_at, expires_at; never deleted |
| `post_engagements` | id, post_id, user_id, type (`like`, `save`, `comment`, `share`), text, status (`visible`, `hidden`, `reported`); unique (post_id, user_id, type) for like/save |
| `provider_follows` | user_id, provider_id, created_at |
| `reviews` | id, booking_id, author_id, subject_id, quality, punctuality, communication, value, text; unique (booking_id, author_id) |
| `issues` | id, booking_id, reporter_id, type, priority, status, assignee_id, due_at, outcome |
| `reports` | id, type, reporter_id, subject_type, subject_id, status, outcome |
| `payments` | **Out of scope** — retained only as a dormant table |
| `messages` | id, conversation_id, sender_id, type (`text`, `photo`, `voice`), body, media_key, read_at |
| `activity_events` | id, type, actor_id, entity_type, entity_id, metadata, occurred_at; append-only |
| `report_summaries` | day, provider_id, category_id, area, bookings, completed, cancelled, no_shows, post_views, post_likes, post_saves, enquiries, post_bookings |

### 10.2 Supporting tables (Table 3.27)

`categories`, `saved_places`, `meeting_places`, `trusted_contacts`, `location_shares`, `verifications`, `notifications`, `notification_preferences`, `job_posts`, `applications`, `agreements`, `surveys`, `survey_questions`, `survey_responses`, `ledger_entries`, `payouts`, `report_schedules`.

`ledger_entries` and `payouts` are retained as dormant tables because the persistence model lists them, but no active revision-2 endpoint writes or reads them.

### 10.3 Verification

`verifications` holds `document_keys`, `level_requested`, `level_granted`, `status`, `reviewed_by`. Providers have verification levels 0–3 and badges. ID verification is required before offering `provider_comes` (BR-18).

---

## 11. Access Control Matrix (Table 3.31)

Legend: **Own** = records the actor owns or is a party to; **Any** = all records; **Limited** = the static read-only subset in `ROLES-MATRIX.md`; **No** = no access.

| Function | Client | Provider | Support | Admin |
|---|---|---|---|---|
| Search providers and browse the work feed | Yes | Yes | Yes | Yes |
| Book a service | Yes | Yes | No | No |
| Manage own profile and services | Own | Own | No | Any |
| Confirm or decline bookings | No | Own | No | No |
| Check in and check out | Own | Own | No | No |
| Create work posts | No | Own | No | No |
| Request consent | No | Own | No | No |
| Decide on or withdraw consent | Own bookings | Own bookings | No | No |
| Like, save, comment, follow | Yes | Yes | Yes | Yes |
| Hide comments on own posts | No | Own | Any | Any |
| Moderate posts and comments | No | No | Yes | Yes |
| Create issues and reports | Yes | Yes | Yes | Yes |
| Handle issues and incident reports | No | No | Yes | Yes |
| View own reports | Yes | Yes | Yes | Yes |
| View platform-wide reports | No | No | Limited | Yes |
| Verify providers | No | No | Limited | Yes |
| Configure platform | No | No | No | Yes |
| View activity log | No | No | Limited | Yes |

The matrix yields **18 permissions** and **42 grants**. The machine-readable seed is migration `0020` and is documented in [`ROLES-MATRIX.md`](./ROLES-MATRIX.md).

### Authentication and security

- Phone/email OTP registration; Argon2 or bcrypt password hashes.
- Short-lived JWT access tokens (15 minutes) and rotating refresh tokens bound to the device.
- Five failed logins lock the account temporarily.
- Optional 2FA for providers and administrators.
- Every route declares roles/permissions; domain modules check ownership.
- HTTPS/TLS; private documents through short-lived signed links; hashed check-in codes.
- Input validation, parameterized queries, output encoding, CORS restrictions, rate limiting, idempotency keys for bookings.
- Upload type/size limits and safety scanning.
- Sensitive actions (login, role change, verification, moderation, consent decisions, exports) written to the activity log; only administrators read it.

### Threats and mitigations (Table 3.32)

Account takeover, object-reference attacks, fake providers, stolen portfolio images, posting a client without agreement, live-location misuse, guessed check-in codes, injection/malicious uploads and harassment are mitigated by OTP, ownership checks, verification, duplicate detection, consent records, location limits, one-time codes, validation and moderation.

---

## 12. Architecture Constraints

The PDF describes a **modular monolith** (single Express deployment, REST + Socket.IO, MySQL, object storage). The project has an explicit product-owner requirement that the platform must **not** be monolithic: `api/`, `web/`, `admin/`, `technical/`, `guide-docs/` and `mobile/` are separate deliverables. The implementation therefore keeps the API internally modular (domain services/routers) while the repository remains a multi-project platform. This is a deliberate deviation recorded in ADR-001 and OQ-R2-03.

The PDF also names React + Tailwind (web), Flutter (mobile), ExpressJS, MySQL, Socket.IO, Cloudinary and FCM. Those match the existing project decisions; Supabase is not part of revision 2 and is being removed.

---

## 13. Revision-2 Deltas Applied

| Area | Revision 1 | Revision 2 |
|---|---|---|
| Actors/roles | 7 (client, provider, company owner, company staff, broker, support, admin) | 4 (client, provider, support agent, administrator) |
| Permissions | 19 | 18 |
| Grants | 69 | 42 |
| Client check-in | Not granted | Granted (`own`) |
| Provider consent decisions | Not granted | Granted (`own` bookings) |
| Broker/company surface | Active | Retired; code retained behind opt-in flags |
| Payments/invoices/fees/payouts | Active | Out of scope; routes not mounted by default |
| Hiring | Part of broker surface | Own router, still in scope |
| Categories | 5 seeded, generic names | 4 primary categories with PDF names |
| Reviews | Single rating | Four dimensions (quality, punctuality, communication, value) |
| Issue states | open/in_progress/resolved/closed | new/in_review/waiting_for_user/escalated/resolved/dismissed/closed/reopened |
| Report states | pending/reviewed/resolved/dismissed | new/in_review/resolved/dismissed |
| Verification | `level_requested` only | `level_requested` + `level_granted`; `users.verification_level` |
| Requirements count | 85 FREQ, 29 BR, 30 UC, 20 screens | 72 defined FREQ, 24 BR, 27 UC, 19 screens |

The detailed change log is in [`REVISION-2-DELTA.md`](./REVISION-2-DELTA.md).

---

## 14. Implementation Mapping

| Requirement area | API surface | Frontend surface |
|---|---|---|
| Identity/access | `/auth/*`, `/admin/users/*` | web/admin auth, mobile auth |
| Profiles/verification | `/providers/*`, `/admin/verifications/*` | provider profile, admin verification queue |
| Catalog/discovery | `/categories`, `/providers`, `/work-posts` | explore, search, provider profile |
| Booking/logistics | `/bookings/*`, `/check-in-codes`, `/location-shares` | booking, meeting mode, check-in |
| Showcase | `/work-posts/*`, `/consents/*` | post composer, consent request, feed |
| Issues/support | `/issues/*`, `/kb/*`, `/reports/*` | report form, support console |
| Hiring | `/job-posts/*`, `/applications/*`, `/agreements/*` | hiring screens (web/mobile) |
| Feedback | `/reviews/*`, `/surveys/*` | review and survey screens |
| Communication | `/conversations/*`, `/notifications/*` | chat, notification centre |
| Trust/safety | `/trusted-contacts/*`, `/user-blocks/*`, `/risk-flags/*` | safety settings |
| Reporting | `/reports/*`, `/admin/dashboard` | reports dashboard |
| Administration | `/admin/*`, `/settings/*` | admin console |

The endpoint catalogue of record remains [`API-CONTRACT.md`](./API-CONTRACT.md) §10. Revision-2 removals and additions are marked there.

---

## 15. Open Questions (Revision 2)

| ID | Question | Conservative interpretation |
|---|---|---|
| OQ-R2-01 | FREQ-48, 49 and 50 are referenced but undefined; FREQ-76…83 are referenced only in use cases. | Do not invent requirements. Cover them through FREQ-36…47 and the post/comment/portfolio behaviour already specified. Record the gap for the product owner. |
| OQ-R2-02 | UC numbers and FREQ references do not line up (for example UC-11 points at FREQ-35…37, which are post requirements). | Track coverage by Table 2.3, not by the UC cross-references. |
| OQ-R2-03 | The PDF says "modular monolith", while the product owner requires a non-monolithic multi-project platform. | Keep the API internally modular but deploy it as the `api/` project; web, admin, mobile, technical and guide-docs remain separate deliverables. |
| OQ-R2-04 | BR-23 still mentions "companies see their team" although companies are no longer an actor. | Ignore the company clause; users see their own data and administrators see everything. |
| OQ-R2-05 | FREQ-52 lists "refund" as an issue outcome, while payments/refunds are out of scope. | Record the outcome as a decision only; any refund is settled externally. No in-app refund endpoint. |
| OQ-R2-06 | Table 3.27 still lists `ledger_entries` and `payouts` although payouts are out of scope. | Retain the tables as dormant, but do not expose active endpoints. |
| OQ-R2-07 | FREQ-6 allows 2FA for providers and administrators, not clients. | Enforce MFA enrolment only for `provider` and `administrator`; support agents use password + OTP/session controls. |
| OQ-R2-08 | The PDF says "one account hold several roles" but the actor list has four roles. | Multi-role is additive across the four canonical roles; the active role is a UI/audit context and never narrows permissions. |
| OQ-R2-09 | The PDF says "companies see their team" in BR-23 but no company entity is defined in the persistence model. | Treat company/team as retired. Existing company tables remain dormant. |
| OQ-R2-10 | The PDF says "at least 70 percent unit test coverage" but the project has deferred tests until the system is finalized. | Keep the target in the plan; do not claim coverage before the test phase. |
