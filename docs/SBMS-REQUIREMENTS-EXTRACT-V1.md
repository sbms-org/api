# SBMS Requirements Extract

> **Status:** Phase 1, Step 1.1 deliverable. This document extracts the source PDF only. It intentionally contains no implementation decisions beyond the explicitly labelled conservative interpretations in [OPEN QUESTIONS](#17-open-questions).
>
> **Source of truth:** `ServiceBook Management(SBMS) Requirement Analysis and Design Doc-3.pdf` (93 pages, Bahir Dar University / Bahir Dar Institute of Technology, 2019 E.C.).
>
> **Extraction method:** Full-text extraction with `pdftotext -layout`, then line-by-line review of all 93 pages, including tables, Mermaid state/flow diagrams, class models, persistence model, access-control matrix, and security section.

---

## Document Control

| Item | Value |
|---|---|
| Product | ServiceBook Management System (SBMS) |
| Product description | A web and mobile system for booking, managing and showcasing nearby skill services |
| Source document | `ServiceBook Management(SBMS) Requirement Analysis and Design Doc-3.pdf` |
| Source chapters used | Ch. 1 Introduction, Ch. 2 System Features, Ch. 3 System Design, Ch. 5 Testing & Evaluation |
| Extraction date | 2026-12-01 |
| Downstream consumers | `SCHEMA.md`, `API-CONTRACT.md`, `ROLES-MATRIX.md`, `MIGRATION-PLAN.md`, implementation report |
| Conflict policy | PDF wins on product features. Existing `/api` architecture wins on layering/framework unless a PDF feature cannot be expressed. Every ambiguity is recorded in `## OPEN QUESTIONS` with the conservative interpretation used. |

### Requirement ID conventions used in the PDF

| Prefix | Meaning | Count in PDF |
|---|---|---|
| `FREQ-n` | Functional requirement | 85 |
| `NFR-n` | Non-functional requirement | 22 |
| `BR-n` / `BRn` | Business rule | 29 (BR-01 … BR-29; the PDF prints the last one as `BR29`) |
| `UC-nn` | Use case | 30 |
| `S-nn` | UI screen | 20 |
| `L-n` | Business logic algorithm | 9 |
| `CC-n` | Change case | 10 |
| `P-n` | Problem in the existing system | 11 |
| `D-n` | Drawback of the existing system | 11 |

---

## 1. Product Summary

SBMS connects **clients**, **individual providers**, **company providers (owners)**, **company staff**, **brokers**, **support agents**, and the **platform administrator**. A client discovers verified providers nearby, books them, and agrees on exactly one of three meeting modes:

1. **Provider comes to the client** (`provider_comes`)
2. **Client goes to the provider** (`client_goes`)
3. **Both meet at a third location** (`third_location`)

The platform manages scheduling with conflict prevention, live status and check-in codes, chat, payments and invoices, reviews, surveys, issue handling, hiring, and a safety toolkit with trip sharing and SOS. After a job, a provider can turn the finished work into a photo/video post **with the client's recorded consent**. Other clients see posts in a nearby work feed, react to them, and book directly from them. Reporting is built into every role.

### Mission, vision, values (PDF §1.1)

- **Mission:** make skilled people easy to find, book and trust, and give every provider a fair way to show their work and grow their income.
- **Vision:** become the first place people in their neighbourhood look when they need a skilled person.
- **Core values:** trust, safety, fairness, transparency, privacy, local relevance.

### End-to-end business process automated (PDF §1.1)

1. Discovery — finding suitable providers near a location.
2. Request and offer — describing the need, receiving quotes, or booking directly.
3. Scheduling — agreeing date/time without conflicts, including travel time.
4. Meeting arrangement — client place, provider place, or third location.
5. Delivery — travelling, checking in, performing work, confirming completion.
6. Payment — cash or electronic payment, receipts, commissions, provider earnings.
7. Feedback — ratings, reviews, short surveys.
8. Showcase — publishing finished work with client consent and attracting new clients.
9. Issue handling — reporting problems, resolving disputes, recording outcomes.
10. Reporting — summaries of bookings, earnings, spending, engagement, platform activity.

### Service categories (PDF §2.2)

Every provider must list services within one of four primary categories and define a price model (fixed, hourly, per item, or quote-based) and travel-fee rules.

| Category | Examples given in the PDF |
|---|---|
| Personal & Beauty | Barbers, makeup artists, hairstylists, mobile spa services |
| Home & Technical | IT/electronics/plumbing technicians, cleaners, home repair workers |
| Professional & Educational | Tutors, trainers, photographers, graphic designers (on-site or online) |
| Creative & Custom | Tailors, cooks, custom furniture makers |

### Remote / online services (PDF §2.2)

For services conducted online (e.g., tutoring via Zoom), the GPS requirement is disabled. The control is a **time-based digital check-in**: provider and client confirm the start and end of the session in-app and upload a screenshot of the session or completed work as evidence.

---

## 2. Scope

### 2.1 In scope (PDF §1.8, Table 1.8)

| Subsystem | Services provided |
|---|---|
| Identity and access | Registration, OTP verification, login, roles, team invitations |
| Provider profiles and verification | Profiles, service areas, availability, verification levels and badges |
| Service catalog | Services, pricing models, travel fees, packages, categories |
| Discovery and proximity | Near-me search, map view, saved places, favorites, work feed |
| Booking engine | Requests, offers, direct booking, rescheduling, cancellation, recurring bookings |
| Meeting and location logistics | Meeting modes, third-location suggestions, live status, check-in and check-out |
| Work showcase | Work posts, consent, media upload, moderation, engagement, attribution |
| Broker management | Roster, matching, quotes |
| Issues and troubleshooting | Issue tickets, knowledge base, outcomes |
| Hiring | Job posts, applications, agreements |
| Feedback and surveys | Automatic and custom surveys, reviews and ratings |
| Communication | Chat, notifications, masked contacts |
| Payments and invoicing | Physical cash, sandbox mobile-money gateway, invoices, payouts, platform-fee calculation, digital ledger, and the "Platform-Recorded Cash" enforcement system (12-hour warnings, suspensions, fines, permanent bans for off-app transactions) |
| Trust and safety | Trip sharing, risk flags, blocking and reporting |
| Reporting | Insight reports, exports, scheduled reports, incident reports |
| Administration | Verification queue, moderation, settings, platform reports |

### 2.2 Explicitly out of scope (PDF §1.8, §1.7)

- Real-money settlement and live card processing.
- Integration with national identity systems.
- Government or institutional procurement.
- Delivery of physical goods.
- Video calling.
- Full offline browsing of maps.
- Legal and tax operation of the marketplace.
- iOS build in the initial release (Android first; iOS depends on time/equipment).
- Advanced AI features (AI search assistant, learned matching) are optional and only if time allows.

### 2.3 MVP scope ordering stated by the PDF (PDF §1.5)

Minimum viable scope: authentication, catalog, near-me search, booking in the three meeting modes, check-in, issues, reviews, work posts with consent, and basic reports.

---

## 3. Actors and Roles

### 3.1 Actors (PDF Table 2.4)

| Actor | Description | Canonical role key used downstream |
|---|---|---|
| Client | Person who searches, books, pays, reviews, consents to posts and reports problems | `client` |
| Individual provider | Freelancer who offers services, manages bookings and publishes work posts | `provider` |
| Company provider (owner) | Small business owner who manages team members, services and team posts | `company_owner` |
| Company staff | Employee who receives assigned jobs, checks in and creates posts | `company_staff` |
| Broker | Agent who manages a roster and books on behalf of clients | `broker` |
| Support agent | Platform staff who handle issues, disputes and reports | `support_agent` |
| Administrator | Platform owner who verifies users, moderates content and configures the platform | `administrator` |

> **No other roles exist in the PDF.** The mission brief's example list (`super_admin`, `admin`, `manager`, `service_provider`, `technician`, `customer`, `finance`, `support`) is illustrative only. Roles such as `finance`, `technician`, `manager` and `super_admin` are **not invented**. See `OQ-01`.

### 3.2 Multi-role accounts (FREQ-5)

One account may hold several roles (for example, client and provider). The PDF models this as `users.roles varchar(20)[]`. The mission requires data-driven RBAC tables, so the physical model will normalise this (see `OQ-02`), while preserving the logical multi-role behaviour.

### 3.3 Company membership

- A company provider owner manages team members, services, and team posts.
- Company staff receive **assigned** jobs, check in, and create posts.
- The owner may review team posts before publication when review is enabled (FREQ-51).
- `company_members` links users to companies with a company role.

### 3.4 Verification levels

`provider_profiles.verification_level` is a `smallint` from **0 to 3**. The PDF does not define the meaning of each level or the exact badge names. BR-18 requires a provider to be **ID verified before offering `provider_comes`**. See `OQ-16`.

---

## 4. Role × Permission Matrix (PDF Table 3.31, transcribed exactly)

The PDF states: *"Every API route declares the roles that may call it, and domain modules check ownership."* Scopes in the table mean:

- **Own** — only records the actor owns / is a party to.
- **Team** — records belonging to the actor's company.
- **Assigned** — only bookings/jobs assigned to that staff member.
- **For client** — broker acts on behalf of the client.
- **Any** — any record of that type.
- **Limited** — restricted subset; the PDF does not quantify it (see `OQ-05`).
- **No** — not permitted.

| # | Function (PDF row) | Client | Provider | Company staff | Broker | Support | Admin |
|---|---|---|---|---|---|---|---|
| 1 | Search providers and browse the work feed | Yes | Yes | Yes | Yes | Yes | Yes |
| 2 | Book a service | Yes | Yes | No | For client | No | No |
| 3 | Manage own profile and services | Own | Own | Team | Own | No | Any |
| 4 | Confirm or decline bookings | No | Own | Assigned | No | No | No |
| 5 | Check in and check out | Own | Own | Assigned | No | No | No |
| 6 | Create work posts | No | Own | Team | No | No | No |
| 7 | Request consent | No | Own | Team | No | No | No |
| 8 | Decide on or withdraw consent | Own bookings | Own bookings | No | No | No | No |
| 9 | Like, save, comment, follow | Yes | Yes | Yes | Yes | Yes | Yes |
| 10 | Hide comments on own posts | No | Own | Team | No | Any | Any |
| 11 | Moderate posts and comments | No | No | No | No | Yes | Yes |
| 12 | Manage broker roster and quotes | No | No | No | Own | No | Any |
| 13 | Create issues and reports | Yes | Yes | Yes | Yes | Yes | Yes |
| 14 | Handle issues and incident reports | No | No | No | No | Yes | Yes |
| 15 | View own reports | Yes | Yes | Team | Yes | Yes | Yes |
| 16 | View platform-wide reports | No | No | No | No | Limited | Yes |
| 17 | Verify providers and brokers | No | No | No | No | Limited | Yes |
| 18 | Configure platform and fees | No | No | No | No | No | Yes |
| 19 | View activity log | No | No | No | No | Limited | Yes |

### 4.1 Permission catalog derived strictly from the matrix

These 19 permission keys are a direct translation of the matrix rows. They are **not new product features**. Scope is attached to the grant (own/team/assigned/any/limited).

| Key | Matrix row |
|---|---|
| `search_providers_browse_feed` | 1 |
| `book_service` | 2 |
| `manage_profile_services` | 3 |
| `confirm_decline_bookings` | 4 |
| `check_in_check_out` | 5 |
| `create_work_posts` | 6 |
| `request_consent` | 7 |
| `decide_withdraw_consent` | 8 |
| `engage_posts` | 9 |
| `hide_comments` | 10 |
| `moderate_posts_comments` | 11 |
| `manage_broker_roster_quotes` | 12 |
| `create_issues_reports` | 13 |
| `handle_issues_reports` | 14 |
| `view_own_reports` | 15 |
| `view_platform_reports` | 16 |
| `verify_providers_brokers` | 17 |
| `configure_platform_fees` | 18 |
| `view_activity_log` | 19 |

### 4.2 Authentication and authorization requirements (PDF §3.4)

- Registration with phone or email, verified by OTP.
- Passwords hashed with **Argon2 or bcrypt**.
- API issues **short-lived access tokens (JWT, 15 minutes)** and **rotating refresh tokens bound to the device**.
- **Five failed logins** lock the account temporarily.
- Providers, brokers and administrators may enable **optional two-factor authentication**.
- Every route declares allowed roles; domain modules additionally check ownership (object-level authorization).
- Sensitive actions (login, role change, verification, moderation, consent decisions, payouts, exports) are written to the activity log.
- Only the administrator can read the full activity log; support has limited access.
- Failed logins, repeated code failures, and unusual activity raise alerts.
---

## 5. Functional Requirements (FREQ-1 … FREQ-85)

Priority: **H** = High, **M** = Medium, **L** = Low. Wording is a faithful transcription/condensation of PDF Table 2.3.

### 5.1 Identity, access and accounts

| ID | Requirement | Priority |
|---|---|---|
| FREQ-1 | Let a user register with phone or email and choose an account type (client, provider or broker). | H |
| FREQ-2 | Verify the phone number or email with a one-time password (OTP). | H |
| FREQ-3 | Let users log in and log out with secure, device-bound sessions. | H |
| FREQ-4 | Let users reset a forgotten password. | H |
| FREQ-5 | Let one account hold several roles (for example client and provider). | H |
| FREQ-6 | Let a company provider invite staff members by link and assign them jobs. | M |
| FREQ-7 | Support optional two-factor authentication for providers, brokers and administrators. | M |

### 5.2 Provider profiles, verification and service catalog

| ID | Requirement | Priority |
|---|---|---|
| FREQ-8 | Let a provider create and edit a profile with bio, skills, languages, experience and certificates. | H |
| FREQ-9 | Let a provider define a service area (home pin with radius, or drawn zones) and the meeting modes supported. | H |
| FREQ-10 | Let a provider set working hours, breaks, days off and travel buffers. | H |
| FREQ-11 | Let a provider upload identity and skill documents, and let an administrator grant verification levels and badges. | H |
| FREQ-12 | Show a public provider profile with ratings, badges, services and a Work tab. | H |
| FREQ-13 | Let a provider create, edit and deactivate specific service listings under the main categories (e.g. "Men's Haircut" under Personal & Beauty, "Laptop Screen Repair" under Home & Technical), including description, photos, pricing model, duration and allowed meeting modes. | H |
| FREQ-14 | Let a provider define travel-fee rules for the provider-comes-to-client mode. | M |
| FREQ-15 | Let a provider offer packages, add-ons and recurring services. | M |
| FREQ-16 | Let an administrator manage the category tree and moderate listings. | M |

### 5.3 Discovery, proximity and saved places

| ID | Requirement | Priority |
|---|---|---|
| FREQ-17 | Let a client search providers near a location with filters: category, price, rating, availability today, verified only, meeting mode. | H |
| FREQ-18 | Show results on a map and as a list sorted by a blended score of distance, rating, response time and completion rate. | H |
| FREQ-19 | Let a client save places such as home, work and favourite meeting spots. | H |
| FREQ-20 | Let a client favourite and follow providers. | M |
| FREQ-21 | Show a nearby work feed of published posts ranked by distance, recency, engagement and reputation. | H |
| FREQ-22 | Optionally convert a natural-language request into search filters. | L |

### 5.4 Booking engine and meeting logistics

| ID | Requirement | Priority |
|---|---|---|
| FREQ-23 | Let a client book a provider directly when a suitable slot is open. | H |
| FREQ-24 | Let a client post a request and receive offers from providers or brokers, and accept one. | H |
| FREQ-25 | Prevent double booking, taking travel time into account. | H |
| FREQ-26 | Require exactly one meeting mode per booking and allow it to be changed by agreement. | H |
| FREQ-27 | Let the client choose the location by map pin (client place, provider place or third location). | H |
| FREQ-28 | Support rescheduling and cancellation with a configurable window and fee. | H |
| FREQ-29 | Support recurring bookings and waiting lists. | M |
| FREQ-30 | Let a provider confirm or decline a booking. | H |
| FREQ-31 | Show every party a booking timeline with its current state. | H |
| FREQ-32 | Compute the midpoint between two parties and suggest public meeting places near it. | H |
| FREQ-33 | Let either party propose, accept or counter a third location, and lock the booking only when both confirm. | H |
| FREQ-34 | Show each party the distance and estimated travel time and hand over navigation to the phone's maps application. | H |
| FREQ-35 | Let a provider start "on my way" and let the client see live location only during that trip. | H |
| FREQ-36 | Confirm arrival and completion with a one-time code or QR code. | H |
| FREQ-37 | Detect late arrivals and no-shows, notify the parties and record the outcome. | M |

### 5.5 Work showcase and consent

| ID | Requirement | Priority |
|---|---|---|
| FREQ-38 | List completed jobs without a post under "Ready to post" for 30 days. | H |
| FREQ-39 | Let a provider create a work post with at least one photo and up to ten items per post (at most three videos of up to 60 seconds). | H |
| FREQ-40 | Let a provider add a caption, service tag, tags, neighbourhood-level area, cover image, optional price range and a "Book this" button. | H |
| FREQ-41 | Let a provider request the client's consent per post, showing the client exactly the media and caption. | H |
| FREQ-42 | Let the client allow, allow with limits (blur face, hide name, photos only, no video), decline or decide later, including on the spot by QR code. | H |
| FREQ-43 | Let the client withdraw consent at any time, unpublish the post immediately and keep the consent record. | H |
| FREQ-44 | Prevent publication of a verified-job post without granted consent and request new consent if media change. | H |
| FREQ-45 | Run automatic unsafe-content and duplicate checks and send flagged posts to a moderation queue. | H |
| FREQ-46 | Publish approved posts to the provider profile, the work feed, category feeds and search results. | H |
| FREQ-47 | Let users like, save, comment, share, follow, message the provider and book from a post. | H |
| FREQ-48 | Let providers edit captions, hide or delete their posts and hide comments. | H |
| FREQ-49 | Let providers publish portfolio samples without a booking, without a verified-job badge. | M |
| FREQ-50 | Attribute bookings and messages that start from a post to that post. | H |
| FREQ-51 | Let a company owner review team posts before publication. | M |

### 5.6 Broker management

| ID | Requirement | Priority |
|---|---|---|
| FREQ-52 | Let a broker manage a roster of represented providers with commission rates. | M |
| FREQ-53 | Suggest providers to a broker by skill, distance, rating, workload and availability. | M |
| FREQ-54 | Let a broker build a quote with markup or flat fee, with configurable price visibility. | M |
| FREQ-55 | Provide a three-party chat and a commission ledger for brokered bookings. | M |

### 5.7 Issues, hiring and feedback

| ID | Requirement | Priority |
|---|---|---|
| FREQ-56 | Let a user create an issue ticket for a booking or for the platform. | H |
| FREQ-57 | Let support agents reply, add internal notes and record an outcome (resolved, refund, warning, suspension). | H |
| FREQ-58 | Provide a knowledge base and suggest articles while an issue is written. | M |
| FREQ-59 | Apply response-time targets with reminders and escalation. | M |
| FREQ-60 | Let clients and company providers post gigs, receive applications, shortlist, schedule interviews and store an agreement. | M |
| FREQ-61 | Let both parties rate and review each other after a completed booking. | H |
| FREQ-62 | Send an automatic short survey after a completed booking or closed issue and let providers build custom surveys. | M |
| FREQ-63 | Compute aggregated scores and show a verified-job badge on qualifying posts. | M |

### 5.8 Communication and notifications

| ID | Requirement | Priority |
|---|---|---|
| FREQ-64 | Provide real-time chat per booking, issue and post enquiry with photos and voice notes. | H |
| FREQ-65 | Hide phone numbers and route calls and messages through the app until both sides agree to share. | H |
| FREQ-66 | Send notifications by push, SMS, email and Telegram according to user preferences and quiet hours. | H |

### 5.9 Payments, invoicing and ledger

| ID | Requirement | Priority |
|---|---|---|
| FREQ-67 | Support cash on meeting and electronic payment through a gateway (sandbox in this project). | H |
| FREQ-68 | Support deposits, partial payments, receipts and invoices as PDF. | M |
| FREQ-69 | Calculate platform fees and broker commissions, keep an earnings ledger and handle payout requests. | M |
| FREQ-70 | Handle refunds linked to issue outcomes. | M |

### 5.10 Trust, safety and risk

| ID | Requirement | Priority |
|---|---|---|
| FREQ-71 | Let users define trusted contacts and share trip details with them. | H |
| FREQ-72 | Provide an SOS function that alerts the trusted contact and support with the current location. | H |
| FREQ-73 | Let users block and report other users. | H |
| FREQ-74 | Raise automatic risk flags (repeated cancellations, many complaints, unusual price patterns). | M |

### 5.11 Reporting and administration

| ID | Requirement | Priority |
|---|---|---|
| FREQ-75 | Provide role-specific insight reports with date, category, provider, location and meeting-mode filters. | H |
| FREQ-76 | Export reports as PDF and CSV and produce a printable report for a single booking. | H |
| FREQ-77 | Send scheduled reports by email or Telegram. | M |
| FREQ-78 | Accept incident reports (booking problem, user, listing, review, post, comment, safety, no-show, consent withdrawal) and track their status. | H |
| FREQ-79 | Report post performance (views, likes, saves, comments, shares, messages and bookings per post). | H |
| FREQ-80 | Provide administrators with platform-wide reports including supply and demand heat maps. | M |
| FREQ-81 | Provide an administrator console with a verification queue, user management and moderation queues. | H |
| FREQ-82 | Let administrators configure fees, notification templates, feature flags and localization strings. | M |
| FREQ-83 | Keep an activity log of sensitive actions. | M |

### 5.12 Localization and offline

| ID | Requirement | Priority |
|---|---|---|
| FREQ-84 | Provide Amharic and English interfaces. | H |
| FREQ-85 | The mobile application shall keep drafts and queue actions while offline and synchronize later. | M |

### 5.13 FR group summary

| Group | FR range | Count |
|---|---|---|
| Identity and access | FREQ-1 … FREQ-7 | 7 |
| Provider profile, verification and catalog | FREQ-8 … FREQ-16 | 9 |
| Discovery and proximity | FREQ-17 … FREQ-22 | 6 |
| Booking and meeting logistics | FREQ-23 … FREQ-37 | 15 |
| Work showcase and consent | FREQ-38 … FREQ-51 | 14 |
| Broker management | FREQ-52 … FREQ-55 | 4 |
| Issues, hiring and feedback | FREQ-56 … FREQ-63 | 8 |
| Communication | FREQ-64 … FREQ-66 | 3 |
| Payments and ledger | FREQ-67 … FREQ-70 | 4 |
| Trust and safety | FREQ-71 … FREQ-74 | 4 |
| Reporting and administration | FREQ-75 … FREQ-83 | 9 |
| Localization and offline | FREQ-84 … FREQ-85 | 2 |
| **Total** |  | **85** |

---

## 6. Non-Functional Requirements (NFR-1 … NFR-22)

| ID | Category | Requirement |
|---|---|---|
| NFR-1 | Performance | At least 95% of API calls respond within 500 ms under normal load. |
| NFR-2 | Performance | Near-me search returns results within one second for a city-sized dataset. |
| NFR-3 | Performance | The first screen of the work feed (thumbnails) loads within three seconds on a typical mobile connection. |
| NFR-4 | Capacity | The system handles at least 500 concurrent users in load tests. |
| NFR-5 | Reliability | Availability of at least 99% during the pilot; daily database backups; restore within four hours. |
| NFR-6 | Accuracy | Report totals match raw bookings and payments exactly. |
| NFR-7 | Security | All traffic uses HTTPS (TLS); passwords are hashed with Argon2 or bcrypt; tokens are short-lived and rotated. |
| NFR-8 | Security | Role and ownership checks are enforced on every API route. |
| NFR-9 | Privacy | Exact addresses are hidden until confirmation; live location is shared only during active trips; phone numbers are masked. |
| NFR-10 | Privacy | Users can export and delete their personal data on request, except records that must be kept (consent, incident and payment records). |
| NFR-11 | Content safety | A withdrawn consent removes the post from all feeds and search within one minute. |
| NFR-12 | Media | Photos are compressed on the device; videos are limited to 60 seconds and transcoded; uploads resume after interruption. |
| NFR-13 | Usability | System Usability Scale score of at least 70; a booking takes at most five steps. |
| NFR-14 | Accessibility | Sufficient colour contrast and touch targets of at least 44 px. |
| NFR-15 | Localization | Amharic and English interface; dates, numbers and currency (ETB) formatted for the locale. |
| NFR-16 | Connectivity | Mobile drafts and queued actions work offline; uploads are compressed; SMS and Telegram fallback for critical notifications. |
| NFR-17 | Battery | Location updates only during active trips with an adaptive interval. |
| NFR-18 | Compatibility | Android 8.0 or later; latest two versions of Chrome, Edge, Firefox and Safari; responsive layout from 360 px width. |
| NFR-19 | Scalability | The API is stateless and can be scaled horizontally; modules can later be split into services. |
| NFR-20 | Maintainability | Modular code, linting, at least 70% unit-test coverage of domain logic, OpenAPI documentation. |
| NFR-21 | Portability | The backend runs in containers and can be moved between hosting providers. |
| NFR-22 | Auditability | Sensitive actions (login, role change, payout, moderation, consent decisions) are written to an activity log. |

### 6.1 NFR → verification method (from PDF Ch. 5)

| NFR | Stated verification evidence |
|---|---|
| NFR-1 | API response-time measurement; target 95% < 500 ms |
| NFR-2 | PostGIS proximity query benchmark; < 1 s for 5,000 providers |
| NFR-3 | Work-feed first-screen load test on typical mobile connection |
| NFR-4 | Apache JMeter load test with 500 concurrent users |
| NFR-5 | Two-week field test; 99.5% uptime observed; backup restore tested |
| NFR-6 | Report totals reconciled against raw bookings/payments |
| NFR-7 / NFR-8 | Postman security tests; 401 without JWT; 403 for wrong role |
| NFR-9 / NFR-10 | Privacy review; role/ownership tests |
| NFR-11 | Consent withdrawal test: post immediately unpublished and removed from feed |
| NFR-12 / NFR-16 / NFR-17 | Offline-mode test (Wi-Fi and 3G disabled); drafts and chat queued and synchronised |
| NFR-13 | SUS survey with 15 pilot participants (8 clients, 7 providers); score 78 |
| NFR-14 / NFR-15 / NFR-18 | UI and localization review |
| NFR-19 / NFR-20 / NFR-21 | Architecture review, lint, coverage, OpenAPI, container deployment |
| NFR-22 | Activity-log inspection |
---

## 7. Business Rules (BR-01 … BR-29)

| ID | Name | Rule (PDF wording, condensed) | Related FR | Rev |
|---|---|---|---|---|
| BR-01 | One meeting mode | Every booking has exactly one meeting mode (`provider_comes`, `client_goes`, `third_location`), changeable only by agreement of both parties. | FREQ-26 | v1.0 |
| BR-02 | No double booking | A provider cannot hold two overlapping bookings; the slot and travel buffer are locked atomically at confirmation. | FREQ-25 | v1.0 |
| BR-03 | Third-location confirmation | A third-location booking is locked only after both parties confirm the place. | FREQ-33 | v1.0 |
| BR-04 | Address protection | The exact home or workplace location is shown to the other party only after the booking is confirmed. | FREQ-27 | v1.0 |
| BR-05 | Live-location limit | Live location is shared only from "on my way" until check-in, cancellation or trip end. | FREQ-35 | v1.0 |
| BR-06 | Check-in codes | Check-in and check-out codes are one-time, valid only for that booking and time window. | FREQ-36 | v1.0 |
| BR-07 | Cancellation and no-show | Free cancellation until the configured window (default 24 hours before start); later cancellation or client no-show incurs a fee; provider no-show refunds the client and affects the provider's reputation. | FREQ-28, FREQ-37 | v1.0 |
| BR-08 | Reviews | Only parties of a completed booking can review, once each, within 14 days. | FREQ-61 | v1.0 |
| BR-09 | Verified-job post | A verified-job post requires a completed booking, granted consent and passing the safety checks. | FREQ-44 | v1.0 |
| BR-10 | Media limits | A post has at least one photo, at most ten items, at most three videos, each up to 60 seconds. | FREQ-39 | v1.0 |
| BR-11 | Per-post consent | Consent is requested for each post; no answer is never treated as consent; a request expires after 14 days. | FREQ-41, FREQ-42 | v1.0 |
| BR-12 | Withdrawal | Consent can be withdrawn at any time; the post is unpublished immediately and the record is kept. | FREQ-43 | v1.0 |
| BR-13 | Media change | Changing the media after consent requires a new consent request. | FREQ-44 | v1.0 |
| BR-14 | Posting window | A completed job can be turned into a post within 30 days; an administrator may extend it. | FREQ-38 | v1.0 |
| BR-15 | Portfolio samples | Portfolio samples carry no verified-job badge and must not show identifiable clients. | FREQ-49 | v1.0 |
| BR-16 | Post privacy | Posts show only a neighbourhood-level area and never an exact address or a client contact. | FREQ-40 | v1.0 |
| BR-17 | Fees and commission | The platform fee is set by the administrator; the broker commission is set per roster link; the broker margin is visible only to the broker and administrator. | FREQ-54, FREQ-69 | v1.0 |
| BR-18 | Provider verification | A provider must be ID verified before offering the provider-comes-to-client mode. | FREQ-11 | v1.0 |
| BR-19 | Refunds | Refunds follow the outcome recorded by support for the related issue. | FREQ-70 | v1.0 |
| BR-20 | Issue response | The first response to an issue is due within a configurable time (default 24 hours), after which it escalates. | FREQ-59 | v1.0 |
| BR-21 | Repeated complaints | Three confirmed complaints trigger temporary suspension pending review. | FREQ-74 | v1.0 |
| BR-22 | Comment control | Providers can hide comments on their posts; hidden comments stay visible to administrators. | FREQ-48 | v1.0 |
| BR-23 | Report visibility | Users see only their own data, companies see their team, administrators see everything. | FREQ-75 | v1.0 |
| BR-24 | Minimum age | Provider and broker accounts require users aged 18 or older. | FREQ-1 | v1.0 |
| BR-25 | Contact masking | Phone numbers stay hidden until both parties agree to share them. | FREQ-65 | v1.0 |
| BR-26 | Platform-Recorded Cash Payment | Even if a client pays physical cash, the provider must record it in the app within 12 hours of completion. The platform fee is deducted from the provider's digital ledger. | FREQ-67 | v1.0 |
| BR-27 | Off-App Transaction Penalty | If GPS and chat logs indicate a job was completed but no payment was recorded in the app within 12 hours, both accounts are suspended until a penalty fee is paid. | FREQ-74 | v1.0 |
| BR-28 | Payment ban for Bypass | Users who repeatedly bypass the platform for payments or refuse to pay the penalty fine have their accounts permanently banned, and their National IDs and phone numbers blacklisted. | FREQ-73, FREQ-81 | v1.0 |
| BR-29 | Remote Service Check-in | For online/remote services, GPS is disabled. The provider and client must use a time-based digital check-in and upload evidence of completion to close the transaction. | FREQ-36, FREQ-67 | v1.0 |

### 7.1 Business-rule interactions and precedence

1. **BR-01 + BR-03** — a third-location booking cannot reach `confirmed` until both parties confirm the place; the one-mode rule still applies.
2. **BR-02 + L-2** — the booking's `time_range` is widened by travel time before and after; the exclusion constraint applies to active bookings per provider.
3. **BR-04 + BR-16** — exact location is private until confirmation; published posts never expose exact address or client contact.
4. **BR-09 + BR-11 + BR-12 + BR-13** — verified-job publication is a four-part gate: completed booking, granted/limited consent, matching media version, safety pass. Withdrawal or media change invalidates publication.
5. **BR-18** — verification level must be at least ID-verified before `provider_comes` is offered.
6. **BR-26 + BR-27 + BR-28** — cash recording is mandatory within 12 hours; missing recording after evidence of completion triggers suspension; repeated bypass triggers permanent ban and blacklist.
7. **BR-23** — report scope is enforced by role: own / team / platform.

---

## 8. Use Cases (UC-01 … UC-30)

### 8.1 Use-case inventory (PDF Table 2.5)

| ID | Use case | Primary actor | Requirements |
|---|---|---|---|
| UC-01 | Register and log in | All users | FREQ-1 … FREQ-5 |
| UC-02 | Manage provider profile and verification | Provider | FREQ-8 … FREQ-12 |
| UC-03 | Manage services and travel fees | Provider | FREQ-13 … FREQ-15 |
| UC-04 | Manage availability | Provider | FREQ-10 |
| UC-05 | Search nearby providers | Client | FREQ-17 … FREQ-20 |
| UC-06 | Browse work feed | Client | FREQ-21 |
| UC-07 | Book a service | Client | FREQ-23, FREQ-25 … FREQ-31 |
| UC-08 | Post a request and compare offers | Client | FREQ-24 |
| UC-09 | Choose meeting mode and location | Client | FREQ-26, FREQ-27, FREQ-32 … FREQ-34 |
| UC-10 | Handle booking (confirm, decline, reschedule, cancel) | Provider | FREQ-28, FREQ-30 |
| UC-11 | Travel, check in and check out | Provider, Client | FREQ-35 … FREQ-37 |
| UC-12 | Pay and receive receipt | Client | FREQ-67 … FREQ-70 |
| UC-13 | Rate and review | Client, Provider | FREQ-61 … FREQ-63 |
| UC-14 | Create work post | Provider | FREQ-38 … FREQ-40, FREQ-49 |
| UC-15 | Request consent | Provider | FREQ-41, FREQ-44 |
| UC-16 | Decide on or withdraw consent | Client | FREQ-42, FREQ-43 |
| UC-17 | Review and moderate posts | Administrator, Support agent | FREQ-45, FREQ-78 |
| UC-18 | Engage with a work post | Client | FREQ-47, FREQ-50 |
| UC-19 | Manage own posts and comments | Provider | FREQ-48, FREQ-51 |
| UC-20 | Manage broker roster and quotes | Broker | FREQ-52 … FREQ-55 |
| UC-21 | Report an issue or user | Client, Provider | FREQ-56, FREQ-73, FREQ-78 |
| UC-22 | Handle issues and disputes | Support agent | FREQ-57 … FREQ-59 |
| UC-23 | Use trip sharing and SOS | Client, Provider | FREQ-71, FREQ-72 |
| UC-24 | Chat and receive notifications | All users | FREQ-64 … FREQ-66 |
| UC-25 | Post and fill a gig | Client, Provider | FREQ-60 |
| UC-26 | Answer surveys and build custom surveys | Client, Provider | FREQ-62 |
| UC-27 | View insight reports | All roles | FREQ-75 … FREQ-77, FREQ-79 |
| UC-28 | Verify providers | Administrator | FREQ-11, FREQ-81 |
| UC-29 | Configure platform | Administrator | FREQ-16, FREQ-82, FREQ-83 |
| UC-30 | View platform reports | Administrator | FREQ-80 |

### 8.2 Documented use cases (the twelve detailed in the PDF)

#### UC-01 — Register and log in

| Item | Detail |
|---|---|
| Actors | Client, provider, broker (any user) |
| Pre-condition | User has a phone number or email address and an internet connection |
| Post-condition | Account is active with the chosen role and a session is open |
| Basic course | 1) Open S-01 and select Sign up. 2) Enter name, phone/email, password and account type. 3) System validates and sends an OTP. 4) User enters OTP. 5) System activates account, creates role profile and opens S-02. |
| Alternates | A1) Phone/email already used → error + login offer. A2) OTP expired → request new OTP, at most three per ten minutes. A3) Existing user → login; five failed attempts lock the account temporarily. A4) Forgot password → reset through OTP. |
| Rules / screens | BR-24; S-01 |

#### UC-05 — Search nearby providers

| Item | Detail |
|---|---|
| Actors | Client; map and routing service |
| Pre-condition | Client allowed location access or can place a pin manually |
| Post-condition | Ranked list and map of providers shown |
| Basic course | 1) Open S-02, enter keyword or select category. 2) System takes current location or a saved place. 3) Client sets filters (price, rating, availability today, verified only, meeting mode). 4) System queries providers inside their service areas and ranks them (L-1). 5) Display results on map and list (S-03). 6) Client opens provider profile (S-04). |
| Alternates | A1) Location denied → manual pin. A2) No result → wider radius or related categories. A3) Poor connection → cached results with notice. |
| Rules / screens | BR-04, BR-16; S-02, S-03, S-04 |

#### UC-07 — Book a service

| Item | Detail |
|---|---|
| Actors | Client, provider, broker (optional); notification services |
| Pre-condition | Client logged in; provider has an open slot for the service |
| Post-condition | Booking exists in state `requested` or `confirmed`; both parties notified |
| Basic course | 1) From S-04 select a service. 2) Choose date/time from available slots. 3) System runs UC-09 to agree meeting mode and location. 4) Show price with travel fee and cancellation terms (S-05). 5) Client confirms. 6) System creates booking as `requested`, holds slot, notifies provider. 7) Provider confirms (UC-10). 8) Booking becomes `confirmed`; both parties notified. |
| Alternates | A1) Slot taken meanwhile → booking refused + alternatives. A2) Provider declines → client notified + similar providers. A3) Quote-based service → UC-08 instead. A4) No provider response within response window → booking expires. |
| Rules / screens | BR-01, BR-02, BR-07, BR-18; S-04, S-05, S-07 |

#### UC-09 — Choose meeting mode and location

| Item | Detail |
|---|---|
| Actors | Client, provider; map and routing service |
| Pre-condition | Service and time slot selected; service allows at least one meeting mode |
| Post-condition | Mode and location stored with the booking |
| Basic course | 1) Show allowed modes (S-06). 2) Client selects a mode. 3a) Provider comes → client pins location; system computes distance and travel fee. 3b) Client goes → after confirmation show provider workplace pin, distance and route. 3c) Third location → compute midpoint (L-3), suggest public places; client picks one or proposes another. 4) For third location, provider accepts or counters. 5) When both confirm, save location. |
| Alternates | A1) Pin outside service area → warning + suggest another mode. A2) No public place near midpoint → client searches map data. A3) Counter-proposals repeat until both confirm or booking expires. |
| Rules / screens | BR-01, BR-03, BR-04; S-06 |

#### UC-11 — Travel, check in and check out

| Item | Detail |
|---|---|
| Actors | Provider, client; map and routing service |
| Pre-condition | Booking confirmed and start time near |
| Post-condition | Booking completed; payment, review, survey and "Ready to post" triggered |
| Basic course | 1) Provider taps On my way (S-08). 2) System starts live location sharing and shows ETA to client. 3) On arrival client shows one-time code or QR. 4) Provider scans/enters it; booking becomes `arrived`, then `in_progress`; location sharing stops. 5) After work, provider requests check-out; client shows closing code. 6) System sets `completed` and starts payment, review, survey and post prompt. |
| Alternates | A1) Provider late → automatic client notification. A2) No-show after grace period → `no_show` + rules. A3) Wrong code three times → support alerted. A4) Offline → action queued and synchronised later. A5) Client-goes-to-provider mode → client may voluntarily share live location. |
| Rules / screens | BR-05, BR-06, BR-07; S-08 |

#### UC-14 — Create work post

| Item | Detail |
|---|---|
| Actors | Provider (or company staff); content-safety service |
| Pre-condition | Completed booking within 30 days (verified-job post) or none (portfolio sample) |
| Post-condition | Draft post with media saved |
| Basic course | 1) Open S-11, select job under Ready to post. 2) In S-12 add at least one photo and optionally more photos/videos (max ten items, max three videos, each up to 60 s). 3) System compresses and uploads in background. 4) Provider writes caption and selects service tag, tags, area, cover image, optional price range. 5) Preview. 6) Tap Request consent (UC-15). |
| Alternates | A1) Media limits exceeded → message. A2) Upload interrupted → resumes automatically. A3) Save draft and return later. A4) Portfolio sample → no consent step; goes to automatic checks. A5) Company staff post → owner reviews first when review enabled. |
| Rules / screens | BR-09, BR-10, BR-14, BR-15, BR-16; S-11, S-12 |

#### UC-15 — Request consent

| Item | Detail |
|---|---|
| Actors | Provider, client; notification services |
| Pre-condition | Draft with media exists for a completed booking |
| Post-condition | Consent request pending for a frozen version of the media |
| Basic course | 1) Provider taps Request consent. 2) System freezes media version and creates pending consent record. 3) System notifies client with a link. 4) Provider may show QR code for on-the-spot consent (S-13). 5) System waits for client decision (UC-16). |
| Alternates | A1) No answer within 14 days → request expires; post stays draft. A2) Provider edits media → old request cancelled; new one required. A3) Client declined → same media cannot be requested again. |
| Rules / screens | BR-11, BR-13; S-12, S-13 |

#### UC-16 — Decide on or withdraw consent

| Item | Detail |
|---|---|
| Actors | Client, provider (see `OQ-06` on the provider wording) |
| Pre-condition | Pending request exists, or a post with granted consent is published |
| Post-condition | Consent record shows `granted`, `limited`, `declined` or `revoked` |
| Basic course (decide) | 1) Client opens notification or scans QR (S-13). 2) Client sees exact media and caption. 3) Client chooses allow, allow with limits (blur face, hide name, photos only, no video), decline, or decide later. 4) System records decision, time and method. 5) If allowed, apply limits, run safety checks and publish. 6) Notify provider. |
| Basic course (withdraw) | 1) Client opens My consents and selects the post. 2) Taps Withdraw. 3) System unpublishes immediately, removes from feeds and search, keeps record. 4) Notify provider. |
| Alternates | A1) Decide later → request remains pending. A2) Automatic blurring fails → post goes to manual review. A3) Client contacts support if provider does not remove a copy shared elsewhere. |
| Rules / screens | BR-11, BR-12, BR-13; S-13 |

#### UC-18 — Engage with a work post

| Item | Detail |
|---|---|
| Actors | Client (any user), provider |
| Pre-condition | Post is published |
| Post-condition | Engagement recorded; if user books, booking carries source post |
| Basic course | 1) Scroll work feed (S-02, S-14). 2) Open post, swipe media, play videos. 3) Like, save, comment, share, follow provider or send message. 4) Tap Book this → booking form opens with service pre-filled and source post stored. 5) Update counters and notify provider. |
| Alternates | A1) Not logged in → can view, asked to log in to act. A2) Comment violates filters → blocked with message. A3) Post removed meanwhile → notice shown. |
| Rules / screens | BR-16, BR-22; S-02, S-14 |

#### UC-20 — Broker-managed booking

| Item | Detail |
|---|---|
| Actors | Broker, client, provider |
| Pre-condition | Broker verified and has a roster; client has posted a request |
| Post-condition | Booking confirmed in chosen meeting mode; commission recorded at completion |
| Basic course | 1) Broker opens inbox (S-18) and takes request. 2) System suggests providers by skill, distance, rating, workload and availability. 3) Broker contacts and selects provider. 4) Broker builds quote with markup or flat fee. 5) Client accepts quote. 6) Provider confirms; booking confirmed. 7) After completion system records commission in ledger. |
| Alternates | A1) No suitable provider → broker declines request. A2) Client rejects quote → broker sends revised quote. A3) Provider declines → broker selects another provider. |
| Rules / screens | BR-17; S-18 |

#### UC-21 — Report an issue or user

| Item | Detail |
|---|---|
| Actors | Client, provider; support agent |
| Pre-condition | User logged in |
| Post-condition | Ticket or report exists with status visible to reporter |
| Basic course | 1) Open S-16 from booking, profile or post. 2) Select report type. 3) Add description and photos. 4) System creates ticket and attaches booking timeline. 5) Confirm and show status. 6) Support notified (UC-22). |
| Alternates | A1) Safety concern → priority queue with location and booking details. A2) Duplicate report → linked to existing one. A3) Offline → queued. |
| Rules / screens | BR-20, BR-21; S-16 |

#### UC-27 — View insight reports

| Item | Detail |
|---|---|
| Actors | Client, provider, company owner, broker, support agent, administrator |
| Pre-condition | User logged in |
| Post-condition | Report displayed, exported or scheduled |
| Basic course | 1) Open S-17. 2) Select a report available to role (earnings, spending, post performance, etc.). 3) Set filters (date range, category, provider, location, meeting mode). 4) System reads summary tables and calculates totals. 5) Display charts and totals with comparison to previous period. 6) Drill down to underlying bookings. 7) Export PDF/CSV or schedule the report. |
| Alternates | A1) No data → empty state. A2) Heavy report → generated in background; user notified. A3) Permission filter → user sees only data allowed for role. |
| Rules / screens | BR-23; S-17 |
---

## 9. Persistent Model: Entities, Relationships and Fields

### 9.1 Global conventions stated by the PDF (PDF §3.2.2)

- Relational database: **PostgreSQL with PostGIS**.
- All tables have a **UUID primary key** (`pk`) and `created_at` / `updated_at` timestamps; the PDF does not repeat these in every table description.
- Foreign keys are marked `fk`.
- Money values are stored as **integers in minor units** with a **currency code**; default currency **ETB**.
- Geospatial columns use `geography(Point, 4326)` with **GiST** indexes.
- Time ranges use `tstzrange` with **GiST** indexes.
- `consent_records` and `activity_events` are **append-only**; the application role has no delete privilege on consent records.

### 9.2 Entity-relationship model (PDF Figure 3.5, transcribed)

```text
USERS ||--o| PROVIDER_PROFILES : has
USERS ||--o{ BOOKINGS : books
USERS ||--o{ SAVED_PLACES : saves
USERS ||--o{ REPORTS : submits
USERS ||--o{ CONSENT_RECORDS : decides
USERS ||--o{ POST_ENGAGEMENTS : makes
USERS ||--o{ BROKER_LINKS : broker
PROVIDER_PROFILES ||--o{ SERVICES : offers
PROVIDER_PROFILES ||--o{ AVAILABILITY_SLOTS : has
PROVIDER_PROFILES ||--o{ BOOKINGS : delivers
PROVIDER_PROFILES ||--o{ WORK_POSTS : publishes
PROVIDER_PROFILES ||--o{ BROKER_LINKS : represented
SERVICES ||--o{ BOOKINGS : booked_for
BOOKINGS ||--o{ CHECK_INS : has
BOOKINGS ||--o{ PAYMENTS : paid_by
BOOKINGS ||--o{ REVIEWS : receives
BOOKINGS ||--o{ ISSUES : raises
BOOKINGS ||--o{ MESSAGES : discussed_in
BOOKINGS |o--o{ WORK_POSTS : source_of
WORK_POSTS ||--|{ WORK_POST_MEDIA : contains
WORK_POSTS ||--o{ CONSENT_RECORDS : needs
WORK_POSTS ||--o{ POST_ENGAGEMENTS : receives
```

Additional relationships stated in the supporting tables (not drawn in Figure 3.5):

```text
COMPANIES ||--o{ COMPANY_MEMBERS
COMPANIES ||--o{ PROVIDER_PROFILES
CATEGORIES ||--o{ CATEGORIES : parent_of
CATEGORIES ||--o{ SERVICES
USERS ||--o{ TRUSTED_CONTACTS
USERS ||--o{ NOTIFICATIONS
USERS ||--o{ NOTIFICATION_PREFERENCES
USERS ||--o{ LOCATION_SHARES
USERS ||--o{ VERIFICATIONS
BOOKINGS ||--o{ LOCATION_SHARES
BOOKINGS ||--o{ LEDGER_ENTRIES : produces
PAYMENTS ||--o{ LEDGER_ENTRIES
USERS ||--o{ PAYOUTS
USERS ||--o{ REPORT_SCHEDULES
USERS ||--o{ JOB_POSTS
JOB_POSTS ||--o{ APPLICATIONS
APPLICATIONS ||--o| AGREEMENTS
USERS ||--o{ SURVEYS
SURVEYS ||--o{ SURVEY_QUESTIONS
SURVEYS ||--o{ SURVEY_RESPONSES
CONVERSATIONS ||--o{ MESSAGES
```

### 9.3 Core tables

#### 9.3.1 `users` (PDF Table 3.9)

| Column | Type | Key / constraint |
|---|---|---|
| `id` | uuid | pk |
| `name` | varchar(100) | not null |
| `phone` | varchar(20) | unique, not null |
| `email` | varchar(150) | unique, nullable |
| `password_hash` | varchar(255) | not null |
| `roles` | varchar(20)[] | not null, default `client` |
| `locale` | varchar(5) | default `en` |
| `status` | varchar(20) | `active`, `locked`, `suspended` |
| `created_at` | timestamptz | implicit |
| `updated_at` | timestamptz | implicit |

#### 9.3.2 `provider_profiles` (PDF Table 3.10)

| Column | Type | Key / constraint |
|---|---|---|
| `id` | uuid | pk |
| `user_id` | uuid | fk → `users`, unique |
| `company_id` | uuid | fk → `companies`, nullable |
| `bio` | text | nullable |
| `skills` | text[] | not null |
| `home_location` | geography(Point, 4326) | spatial (GiST) index |
| `service_radius_m` | integer | not null, > 0 |
| `verification_level` | smallint | 0 … 3 |
| `rating` | numeric(3,2) | default 0 |
| `completion_rate` | numeric(4,3) | default 0 |
| `created_at` / `updated_at` | timestamptz | implicit |

#### 9.3.3 `services` (PDF Table 3.11)

| Column | Type | Key / constraint |
|---|---|---|
| `id` | uuid | pk |
| `provider_id` | uuid | fk → `provider_profiles` |
| `category_id` | uuid | fk → `categories` |
| `title` | varchar(150) | not null |
| `description` | text | nullable |
| `pricing_model` | varchar(20) | `fixed`, `hourly`, `per_item`, `quote` |
| `base_price` | integer | minor units |
| `duration_min` | integer | > 0 |
| `modes_allowed` | varchar(20)[] | at least one mode |
| `free_radius_m` | integer | travel fee rule |
| `fee_per_km` | integer | travel fee rule |
| `created_at` / `updated_at` | timestamptz | implicit |

#### 9.3.4 `availability_slots` (PDF Table 3.12)

| Column | Type | Key / constraint |
|---|---|---|
| `id` | uuid | pk |
| `provider_id` | uuid | fk → `provider_profiles` |
| `time_range` | tstzrange | not null, GiST index |
| `type` | varchar(10) | `open`, `blocked`, `booked`, `travel` |
| `booking_id` | uuid | fk → `bookings`, nullable |
| `created_at` / `updated_at` | timestamptz | implicit |

#### 9.3.5 `bookings` (PDF Table 3.13)

| Column | Type | Key / constraint |
|---|---|---|
| `id` | uuid | pk |
| `client_id` | uuid | fk → `users` |
| `provider_id` | uuid | fk → `provider_profiles` |
| `broker_id` | uuid | fk → `users`, nullable |
| `service_id` | uuid | fk → `services` |
| `mode` | varchar(20) | `provider_comes`, `client_goes`, `third_location` |
| `location` | geography(Point, 4326) | not null |
| `landmark` | varchar(200) | nullable |
| `time_range` | tstzrange | exclusion constraint: no overlap per provider among active bookings |
| `price` | integer | minor units |
| `travel_fee` | integer | minor units |
| `status` | varchar(20) | state-machine values (see §10.1) |
| `source_post_id` | uuid | fk → `work_posts`, nullable |
| `created_at` / `updated_at` | timestamptz | implicit |

#### 9.3.6 `check_ins` (PDF Table 3.14)

| Column | Type | Key / constraint |
|---|---|---|
| `id` | uuid | pk |
| `booking_id` | uuid | fk → `bookings` |
| `type` | varchar(10) | `arrive` or `finish` |
| `code_hash` | varchar(64) | not null |
| `expires_at` | timestamptz | not null |
| `attempts` | smallint | default 0 |
| `used_at` | timestamptz | nullable |
| `point` | geography(Point, 4326) | nullable |
| `created_at` / `updated_at` | timestamptz | implicit |

#### 9.3.7 `work_posts` (PDF Table 3.15)

| Column | Type | Key / constraint |
|---|---|---|
| `id` | uuid | pk |
| `provider_id` | uuid | fk → `provider_profiles` |
| `booking_id` | uuid | fk → `bookings`, nullable (null for portfolio samples) |
| `type` | varchar(20) | `verified_job` or `sample` |
| `caption` | varchar(500) | nullable |
| `service_id` | uuid | fk → `services`, nullable |
| `tags` | text[] | optional |
| `area` | varchar(100) | neighbourhood level only |
| `status` | varchar(25) | post state values (see §10.2) |
| `media_version` | integer | incremented when media changes |
| `published_at` | timestamptz | nullable, indexed |
| `created_at` / `updated_at` | timestamptz | implicit |

#### 9.3.8 `work_post_media` (PDF Table 3.16)

| Column | Type | Key / constraint |
|---|---|---|
| `id` | uuid | pk |
| `post_id` | uuid | fk → `work_posts`, on delete cascade |
| `media_type` | varchar(10) | `photo` or `video` |
| `position` | smallint | unique with `post_id`; 1 … 10 |
| `is_cover` | boolean | default false |
| `duration_sec` | smallint | check ≤ 60, videos only |
| `storage_key` | varchar(255) | not null |
| `thumbnail_key` | varchar(255) | not null |
| `created_at` / `updated_at` | timestamptz | implicit |

> **Database trigger required by PDF:** enforce at most ten items and three videos per post, and at least one photo before consent is requested.

#### 9.3.9 `consent_records` (PDF Table 3.17) — append-only

| Column | Type | Key / constraint |
|---|---|---|
| `id` | uuid | pk |
| `post_id` | uuid | fk → `work_posts` |
| `client_id` | uuid | fk → `users` |
| `media_version` | integer | must equal post version to publish |
| `decision` | varchar(15) | `pending`, `granted`, `limited`, `declined`, `revoked`, `expired` |
| `limits` | jsonb | `blur_face`, `hide_name`, `photos_only`, `no_video` |
| `method` | varchar(10) | `in_app` or `qr` |
| `decided_at` | timestamptz | nullable |
| `expires_at` | timestamptz | nullable |
| `created_at` / `updated_at` | timestamptz | implicit |

> **Never deleted.** The application role has no delete privilege. Withdrawal is a new state on the record, not a deletion.

#### 9.3.10 `post_engagements` (PDF Table 3.18)

| Column | Type | Key / constraint |
|---|---|---|
| `id` | uuid | pk |
| `post_id` | uuid | fk → `work_posts` |
| `user_id` | uuid | fk → `users` |
| `type` | varchar(10) | `like`, `save`, `comment`, `share` |
| `text` | varchar(500) | comments only |
| `status` | varchar(10) | `visible`, `hidden`, `reported` |
| `created_at` / `updated_at` | timestamptz | implicit |

> Unique constraint on `(post_id, user_id, type)` applies to `like` and `save`.

#### 9.3.11 `provider_follows` (PDF Table 3.19)

| Column | Type | Key / constraint |
|---|---|---|
| `user_id` | uuid | fk → `users`, part of pk |
| `provider_id` | uuid | fk → `provider_profiles`, part of pk |
| `created_at` | timestamptz | not null |

#### 9.3.12 `reviews` (PDF Table 3.20)

| Column | Type | Key / constraint |
|---|---|---|
| `id` | uuid | pk |
| `booking_id` | uuid | fk → `bookings` |
| `author_id` | uuid | fk → `users` |
| `subject_id` | uuid | fk → `users` |
| `quality` | smallint | 1 … 5 |
| `punctuality` | smallint | 1 … 5 |
| `communication` | smallint | 1 … 5 |
| `value` | smallint | 1 … 5 |
| `text` | varchar(1000) | nullable |
| `created_at` / `updated_at` | timestamptz | implicit |

> Unique constraint on `(booking_id, author_id)` allows one review per party per booking.

#### 9.3.13 `issues` (PDF Table 3.21)

| Column | Type | Key / constraint |
|---|---|---|
| `id` | uuid | pk |
| `booking_id` | uuid | fk → `bookings`, nullable |
| `reporter_id` | uuid | fk → `users` |
| `type` | varchar(25) | `problem`, `safety`, `no_show`, `other` |
| `priority` | varchar(10) | `normal`, `high`, `urgent` |
| `status` | varchar(20) | issue state values (see §10.3) |
| `assignee_id` | uuid | fk → `users`, nullable |
| `due_at` | timestamptz | indexed |
| `outcome` | varchar(25) | nullable |
| `created_at` / `updated_at` | timestamptz | implicit |

#### 9.3.14 `reports` (PDF Table 3.22)

| Column | Type | Key / constraint |
|---|---|---|
| `id` | uuid | pk |
| `type` | varchar(25) | `user`, `listing`, `review`, `post`, `comment`, `consent_withdrawal` |
| `reporter_id` | uuid | fk → `users` |
| `subject_type` | varchar(25) | not null |
| `subject_id` | uuid | not null |
| `status` | varchar(15) | `new`, `in_review`, `resolved`, `dismissed` |
| `outcome` | varchar(25) | nullable |
| `created_at` / `updated_at` | timestamptz | implicit |

#### 9.3.15 `payments` (PDF Table 3.23)

| Column | Type | Key / constraint |
|---|---|---|
| `id` | uuid | pk |
| `booking_id` | uuid | fk → `bookings` |
| `amount` | integer | minor units |
| `currency` | char(3) | default `ETB` |
| `method` | varchar(15) | `cash`, `mobile_money`, `card` |
| `status` | varchar(15) | `pending`, `paid`, `refunded`, `failed` |
| `platform_fee` | integer | calculated at settlement |
| `broker_commission` | integer | calculated at settlement |
| `provider_earning` | integer | calculated at settlement |
| `gateway_ref` | varchar(100) | unique, nullable |
| `created_at` / `updated_at` | timestamptz | implicit |

#### 9.3.16 `messages` (PDF Table 3.24)

| Column | Type | Key / constraint |
|---|---|---|
| `id` | uuid | pk |
| `conversation_id` | uuid | fk → `conversations` (context type and id: booking, issue, post enquiry) |
| `sender_id` | uuid | fk → `users` |
| `type` | varchar(10) | `text`, `photo`, `voice` |
| `body` | text | nullable |
| `media_key` | varchar(255) | nullable |
| `read_at` | timestamptz | nullable |
| `created_at` / `updated_at` | timestamptz | implicit |

#### 9.3.17 `activity_events` (PDF Table 3.25) — append-only

| Column | Type | Key / constraint |
|---|---|---|
| `id` | bigserial | pk |
| `type` | varchar(40) | indexed |
| `actor_id` | uuid | nullable |
| `entity_type` | varchar(25) | indexed together with `entity_id` |
| `entity_id` | uuid | indexed together with `entity_type` |
| `metadata` | jsonb | nullable |
| `occurred_at` | timestamptz | indexed |

#### 9.3.18 `report_summaries` (PDF Table 3.26)

| Column | Type | Key / constraint |
|---|---|---|
| `day` | date | part of pk |
| `provider_id` | uuid | part of pk |
| `category_id` | uuid | part of pk |
| `area` | varchar(100) | part of pk |
| `bookings` | integer | not null |
| `completed` | integer | not null |
| `cancelled` | integer | not null |
| `no_shows` | integer | not null |
| `revenue` | bigint | minor units |
| `post_views` | integer | not null |
| `post_likes` | integer | not null |
| `post_saves` | integer | not null |
| `enquiries` | integer | not null |
| `post_bookings` | integer | not null |

### 9.4 Supporting tables (PDF Table 3.27)

The PDF only gives main columns for these tables. They are listed verbatim; missing columns are treated as implementation freedom unless required by an FR.

| Table | Main columns given by PDF | Notes |
|---|---|---|
| `companies` | `id`, `name`, `owner_id` | Company provider owner and team |
| `company_members` | `company_id`, `user_id`, `role` | Company staff membership |
| `categories` | `id`, `parent_id`, `name_en`, `name_am` | Category tree; four roots defined in §1 |
| `saved_places` | `id`, `user_id`, `label`, `point`, `landmark` | Home, work, favourite meeting spots |
| `meeting_places` | `id`, `name`, `category`, `point`, `safety_notes`, `active` | Curated safe third places |
| `broker_links` | `id`, `broker_id`, `provider_id`, `commission_rate`, `status` | Broker roster |
| `trusted_contacts` | `id`, `user_id`, `name`, `phone` | Trip sharing / SOS |
| `location_shares` | `id`, `booking_id`, `user_id`, `last_point`, `started_at`, `ended_at` | Live location only during trip |
| `verifications` | `id`, `user_id`, `document_keys`, `level_requested`, `status`, `reviewed_by` | Admin verification queue |
| `notifications` | `id`, `user_id`, `channel`, `payload`, `read_at` | In-app and external delivery records |
| `notification_preferences` | `user_id`, `channel`, `quiet_hours` | Push/SMS/email/Telegram preferences |
| `job_posts` | hiring record | FREQ-60; columns not specified |
| `applications` | hiring record | FREQ-60; columns not specified |
| `agreements` | hiring record | FREQ-60; columns not specified |
| `surveys` | feedback record | FREQ-62; columns not specified |
| `survey_questions` | feedback record | FREQ-62; columns not specified |
| `survey_responses` | feedback record | FREQ-62; columns not specified |
| `ledger_entries` | `owner_id`, `type`, `amount`, `payment_id` | Earnings/commission ledger |
| `payouts` | `owner_id`, `amount`, `status` | Payout requests |
| `report_schedules` | `id`, `user_id`, `report_type`, `filters`, `frequency` | Scheduled reports |
| `conversations` | referenced by `messages.conversation_id`; context type and id (booking, issue, post enquiry) | Three-party chat for brokered bookings |

### 9.5 Entities/workflows required by FRs but absent from the PDF persistence model

The PDF's persistence model is not complete relative to its own FRs. The following are **not inventions of new product features**; they are storage needed to satisfy explicitly stated FRs. Each is flagged with an open question and must be reconciled before migrations.

| Inferred entity | Needed by | Reason the PDF model is insufficient |
|---|---|---|
| `roles`, `permissions`, `role_permissions`, `user_roles` | Mission RBAC mandate; FREQ-5 | PDF stores `users.roles` as an array; mission requires data-driven RBAC |
| `sessions` / `refresh_tokens` | FREQ-3, NFR-7 | Device-bound rotating refresh tokens need storage/revocation |
| `otp_codes` | FREQ-2, FREQ-4 | OTP issue/verify/expiry/attempt limits need storage |
| `user_mfa` | FREQ-7 | Optional 2FA secrets/recovery codes not modelled |
| `service_areas` | FREQ-9 | Provider may draw zones, not only a radius |
| `provider_schedules` / `working_hours` | FREQ-10 | Recurring working hours, breaks, days off, travel buffers not modelled |
| `service_packages`, `service_addons`, `recurring_bookings` | FREQ-15, FREQ-29 | Packages, add-ons and recurrence not modelled |
| `booking_offers` / `quotes` | FREQ-24, FREQ-54 | Offers and broker quotes have no table; `bookings.offered` state alone cannot store multiple offers/terms |
| `waiting_list_entries` | FREQ-29 | Waiting lists not modelled |
| `booking_status_history` | FREQ-31 | Timeline needs an append-only transition log (or derive from `activity_events`) |
| `third_location_proposals` | FREQ-33 | Counter-proposals need a record of proposals/acceptances |
| `contact_share_consents` | FREQ-65, BR-25 | Mutual agreement to reveal phone numbers is not modelled |
| `user_blocks` | FREQ-73 | Blocking is not modelled |
| `risk_flags`, `user_suspensions`, `blacklist_entries` | FREQ-74, BR-21, BR-27, BR-28 | Risk flags, suspensions, fines and blacklists are not modelled |
| `sos_events` | FREQ-72 | SOS alert with location not modelled |
| `invoices` | FREQ-68 | Invoices as PDF are required, but no invoice entity exists; only payments/ledger |
| `kb_articles` | FREQ-58 | Knowledge base not modelled |
| `notification_templates` | FREQ-82 | Admin-configured templates not modelled |
| `feature_flags` | FREQ-82 | Feature flags not modelled |
| `localization_strings` | FREQ-82, FREQ-84 | Localization strings not modelled |
| `platform_settings` / `fee_rules` | FREQ-82, BR-17 | Configurable fees/windows/grace periods not modelled |
| `surveys` details (question types, answers) | FREQ-62 | Only table names are given |
| `hiring` details | FREQ-60 | Only table names are given |
| `payout_requests` details | FREQ-69 | `payouts` has only owner/amount/status; approval workflow missing |
| `disputes`/`issue_messages`/`issue_notes` | FREQ-57 | Internal notes and replies have no table |
| `provider_badges` | FREQ-11, FREQ-63 | Badges are mentioned but not modelled |
| `post_reports` / moderation actions | FREQ-45, FREQ-78 | Moderation queue is a status, but actions/audit need a record |
| `user_devices` | FREQ-66 | Push tokens/device registration not modelled |

### 9.6 Entity ↔ FR mapping (high level)

| Entity | FRs served |
|---|---|
| `users` | FREQ-1 … FREQ-7, FREQ-61, FREQ-73, FREQ-84 |
| `provider_profiles` | FREQ-8 … FREQ-12, FREQ-17, FREQ-18, FREQ-53, FREQ-63 |
| `services` | FREQ-13 … FREQ-16, FREQ-23, FREQ-24, FREQ-54 |
| `availability_slots` | FREQ-10, FREQ-23, FREQ-25, FREQ-30 |
| `bookings` | FREQ-23 … FREQ-37, FREQ-50, FREQ-61, FREQ-67 … FREQ-70 |
| `check_ins` | FREQ-36, FREQ-37, BR-06, BR-29 |
| `work_posts` | FREQ-38 … FREQ-51, FREQ-63, FREQ-79 |
| `work_post_media` | FREQ-39, FREQ-40, FREQ-44, BR-10 |
| `consent_records` | FREQ-41 … FREQ-44, BR-11 … BR-13 |
| `post_engagements` | FREQ-47, FREQ-48, FREQ-79, BR-22 |
| `provider_follows` | FREQ-20, FREQ-47 |
| `reviews` | FREQ-61, FREQ-63, BR-08 |
| `issues` | FREQ-56 … FREQ-59, FREQ-70, FREQ-78, BR-19 … BR-21 |
| `reports` | FREQ-73, FREQ-78 |
| `payments` | FREQ-67 … FREQ-70, BR-26 … BR-28 |
| `messages` / `conversations` | FREQ-55, FREQ-64, FREQ-65 |
| `activity_events` | FREQ-75 … FREQ-83, NFR-22 |
| `report_summaries` | FREQ-75, FREQ-79, FREQ-80, NFR-6 |
| `companies` / `company_members` | FREQ-6, FREQ-51, FREQ-60 |
| `categories` | FREQ-16, FREQ-17, FREQ-46 |
| `saved_places` | FREQ-19 |
| `meeting_places` | FREQ-32, FREQ-33 |
| `broker_links` | FREQ-52 … FREQ-55, BR-17 |
| `trusted_contacts` / `location_shares` | FREQ-35, FREQ-71, FREQ-72 |
| `verifications` | FREQ-11, FREQ-81, BR-18 |
| `notifications` / `notification_preferences` | FREQ-66, FREQ-77 |
| `ledger_entries` / `payouts` | FREQ-69, FREQ-70, BR-26 |
| `report_schedules` | FREQ-77 |
---

## 10. Workflows and State Machines

### 10.1 Booking state machine (PDF Figure 2.2, Table 2.20)

```text
[*] --> requested
requested --> offered      : quote sent
requested --> confirmed    : provider confirms
offered   --> confirmed    : client accepts
requested --> declined     : provider declines
requested --> expired      : no response
confirmed --> on_the_way   : provider starts trip
confirmed --> cancelled    : cancelled
confirmed --> no_show      : no arrival after grace period
on_the_way --> arrived     : check-in code
arrived --> in_progress    : work starts
in_progress --> completed  : check-out code
in_progress --> disputed   : issue raised
completed --> settled      : payment recorded
completed --> disputed     : issue raised
disputed --> settled       : outcome recorded
declined --> [*]
expired --> [*]
cancelled --> [*]
no_show --> [*]
settled --> [*]
```

#### Booking states (PDF Table 2.20)

| State | Meaning | Entered when |
|---|---|---|
| `requested` | Waiting for the provider | Client confirms the booking form |
| `offered` | A quote is waiting for the client | A provider or broker sends a quote |
| `confirmed` | Slot and place are locked | Provider confirms (and both confirm the place for a third location) |
| `on_the_way` | Provider is travelling | Provider taps On my way |
| `arrived` | Both parties are together | Check-in code accepted |
| `in_progress` | Work is being done | Arrival is confirmed |
| `completed` | Work is finished | Check-out code accepted |
| `settled` | Payment and records are closed | Payment is recorded |
| `declined`, `expired`, `cancelled`, `no_show` | Closed without service | Decline, response window ends, cancellation, or missed arrival |
| `disputed` | Issue under review | An issue is raised on the booking |

#### Booking transition obligations

| Transition | Guard / prerequisite | Side effects required by PDF |
|---|---|---|
| create → `requested` | Slot free; no overlap including travel buffer; idempotency key; service allows chosen mode; provider verified for `provider_comes` (BR-18) | Hold slot; notify provider; append event |
| `requested` → `offered` | Provider/broker sends quote | Store quote/price; notify client |
| `requested`/`offered` → `confirmed` | Provider confirms / client accepts; third-location place confirmed by both | Lock slot atomically; reveal exact address (BR-04); notify both |
| `requested` → `declined` | Provider declines | Release slot; notify client; suggest similar providers |
| `requested` → `expired` | Response window elapsed with no response | Release slot; notify client |
| `confirmed` → `on_the_way` | Provider starts trip | Start live location sharing (BR-05); notify client with ETA |
| `confirmed` → `cancelled` | Either party cancels; apply cancellation window/fee (BR-07) | Release slot; fee/refund; reputation effect; notify |
| `confirmed` → `no_show` | Grace period elapsed without arrival | Apply no-show rules; reputation effect; notify |
| `on_the_way` → `arrived` | Valid one-time check-in code/QR | Mark code used; stop location sharing; notify |
| `arrived` → `in_progress` | Arrival confirmed / work starts | Notify; record timestamp |
| `in_progress` → `completed` | Valid check-out code/QR | Mark code used; trigger payment prompt, review, survey, Ready-to-post |
| `in_progress`/`completed` → `disputed` | Issue raised on booking | Link issue; notify support |
| `completed`/`disputed` → `settled` | Payment recorded / issue outcome recorded | Settlement ledger; close |

#### Active-booking set for the no-overlap constraint

The PDF does not enumerate which statuses count as "active". Conservative definition for implementation: `requested`, `offered`, `confirmed`, `on_the_way`, `arrived`, `in_progress`, `disputed`; terminal states (`declined`, `expired`, `cancelled`, `no_show`, `settled`) do not hold the slot. See `OQ-10`.

### 10.2 Work post state machine (PDF Figure 2.3, Table 2.21)

```text
[*] --> draft
draft --> consent_requested : request consent
draft --> checking          : portfolio sample
consent_requested --> consent_granted  : client allows
consent_requested --> consent_declined : client declines
consent_requested --> draft            : expired or media changed
consent_granted --> checking           : apply limits and run checks
checking --> published  : checks passed
checking --> flagged    : checks failed
flagged --> published   : moderator approves
flagged --> removed     : moderator rejects
published --> hidden    : provider hides
hidden --> published    : provider shows
published --> consent_revoked : client withdraws
published --> removed         : deleted or removed by administrator
consent_declined --> [*]
consent_revoked --> [*]
removed --> [*]
```

#### Work post states (PDF Table 2.21)

| State | Meaning |
|---|---|
| `draft` | Provider is preparing media and caption |
| `consent_requested` | A frozen version waits for the client's decision |
| `consent_granted` | Client allowed (possibly with limits) |
| `checking` | Automatic safety and duplicate checks are running |
| `published` | Visible on profile, feed, category feeds and search |
| `flagged` | Waiting in the moderation queue |
| `hidden` | Hidden by the provider; reversible |
| `consent_declined`, `consent_revoked` | Client declined or withdrew; the record is kept |
| `removed` | Deleted by the provider or removed by an administrator |

#### Work post transition obligations

| Transition | Guard / prerequisite | Side effects |
|---|---|---|
| `draft` → `consent_requested` | Completed booking within 30 days; at least one photo; media within limits; media version frozen | Create pending consent record with exact media/caption; notify client; QR option |
| `draft` → `checking` | Portfolio sample; no booking; no verified badge; no identifiable client | Run safety/duplicate checks |
| `consent_requested` → `consent_granted` | Client allows (optionally with limits) | Record decision/time/method; apply limits; run checks |
| `consent_requested` → `consent_declined` | Client declines | Keep record; post remains draft/terminal; same media cannot be re-requested |
| `consent_requested` → `draft` | 14-day expiry or media changed | Cancel old request; new consent needed for new media version |
| `consent_granted` → `checking` | Limits applied | Blur/hide/photos-only/no-video |
| `checking` → `published` | Checks passed | Publish to profile, feed, category feeds, search; set `published_at`; log event |
| `checking` → `flagged` | Unsafe/duplicate content | Add to moderation queue; notify admin/support |
| `flagged` → `published` | Moderator approves | Publish; log moderation action |
| `flagged` → `removed` | Moderator rejects | Remove; keep record/audit |
| `published` → `hidden` | Provider hides | Remove from feeds/search; reversible |
| `hidden` → `published` | Provider shows | Re-index feeds/search (only if consent still valid) |
| `published` → `consent_revoked` | Client withdraws | Unpublish immediately; remove from feeds/search within one minute (NFR-11); keep record; notify provider |
| `published` → `removed` | Provider deletes or admin removes | Remove; keep audit/record |

### 10.3 Issue ticket state machine (PDF Figure 2.4, Table 2.22)

```text
[*] --> new
new --> in_review           : assigned to support
in_review --> waiting_for_user : more information needed
waiting_for_user --> in_review : user replies
in_review --> escalated     : response time exceeded or high severity
escalated --> in_review     : manager takes over
in_review --> resolved      : outcome recorded
in_review --> dismissed     : no violation found
resolved --> closed         : reporter confirms or time passes
resolved --> reopened       : reporter disagrees
reopened --> in_review
closed --> [*]
dismissed --> [*]
```

#### Issue states (PDF Table 2.22)

| State | Meaning |
|---|---|
| `new` | Created by a user, not yet assigned |
| `in_review` | A support agent is working on it |
| `waiting_for_user` | Waiting for more information from the reporter |
| `escalated` | Passed to a manager because of time or severity |
| `resolved` | Outcome recorded: resolved, refund, partial refund, warning, suspension |
| `closed`, `dismissed` | Finished, with or without action |
| `reopened` | Reporter disagreed with the outcome |

#### Issue transition obligations

| Transition | Guard | Side effect |
|---|---|---|
| create → `new` | User is logged in; booking optional; type/priority; attach booking timeline if any | Notify support; set `due_at` from configurable SLA (default 24 h) |
| `new` → `in_review` | Assigned to support agent | Record assignee; notify reporter |
| `in_review` → `waiting_for_user` | More information needed | Notify reporter |
| `waiting_for_user` → `in_review` | Reporter replies | Update SLA clock |
| `in_review` → `escalated` | SLA exceeded or high severity | Notify manager; record escalation |
| `escalated` → `in_review` | Manager takes over | Record takeover |
| `in_review` → `resolved` | Outcome recorded (`resolved`, `refund`, `partial_refund`, `warning`, `suspension`) | Apply refund/suspension/reputation effects; notify reporter |
| `in_review` → `dismissed` | No violation found | Notify reporter |
| `resolved` → `closed` | Reporter confirms or time passes | Close |
| `resolved` → `reopened` | Reporter disagrees | Re-enter review |

### 10.4 Consent lifecycle (FREQ-41 … FREQ-44, BR-11 … BR-13)

```text
(none) -> pending -> granted
                 -> limited
                 -> declined
                 -> expired
granted/limited -> revoked
```

| Event | Record change | Post effect |
|---|---|---|
| Provider requests consent | New `consent_records` row: `decision=pending`, `media_version=post.media_version`, `expires_at=now+14d`, `method=in_app` or `qr` | Post → `consent_requested`; client notified |
| Client allows | `decision=granted`, `decided_at`, `method` | Apply no limits; run checks; publish if pass |
| Client allows with limits | `decision=limited`, `limits` JSON (`blur_face`, `hide_name`, `photos_only`, `no_video`) | Apply limits; run checks; publish if pass; manual review if blur fails |
| Client declines | `decision=declined`, `decided_at` | Post stays draft; same media cannot be re-requested |
| No answer 14 days | `decision=expired` | Post → `draft` |
| Media changed | Old request cancelled; new request required | `media_version++`; post → `draft` |
| Client withdraws | `decision=revoked` (record kept) | Post → `consent_revoked`; unpublish immediately; remove from feeds/search ≤ 1 minute |

### 10.5 Check-in / check-out workflow (FREQ-36, BR-06, L-6, BR-29)

1. Booking is `confirmed` and start time is near.
2. Provider taps **On my way** → booking `on_the_way`; live location starts; ETA shown; client can view only during trip.
3. On arrival, client shows a **one-time code or QR**. Provider scans/enters.
4. Server verifies the code hash, expiry, unused flag, and booking/time window.
5. On success: booking `arrived` → `in_progress`; live location stops; code marked used; attempt count reset.
6. After work, provider requests check-out; client shows the closing code; server verifies; booking → `completed`.
7. Wrong code three times → support alerted.
8. **Remote service variant (BR-29):** GPS disabled; both parties confirm start/end; evidence (screenshot or completed-work photo) uploaded to close the transaction.
9. Offline: actions are queued and synchronised later (FREQ-85).

**Code rules from L-6:** 6-digit random code; store only hash; `expiresAt = booking.start + 2 hours` for arrival; attempts counter; 3 failures alert support; one-time use. Check-out code expiry is not specified in the PDF; conservative implementation uses `booking.end + 2 hours` (`OQ-12`).

### 10.6 Payment, settlement and ledger workflow (FREQ-67 … FREQ-70, L-8, BR-26 … BR-28)

```text
Payment: pending -> paid -> refunded
                 -> failed
```

| Step | Rule |
|---|---|
| Payment method | Cash on meeting or electronic gateway (sandbox). `card` exists in the enum but live card processing is deferred (`OQ-08`). |
| Cash recording | Provider must record physical cash in-app within **12 hours** of completion (BR-26). Platform fee is deducted from the provider's digital ledger. |
| Settlement calculation (L-8) | `total = booking.price + booking.travel_fee`; `platformFee = total × platformRate`; `brokerCommission = broker ? total × link.rate : 0`; `providerEarning = total − platformFee − brokerCommission`; add ledger entries for provider, platform, broker. |
| Deposits / partial payments | Supported; receipts and PDF invoices required (FREQ-68). |
| Refunds | Linked to the issue outcome recorded by support (BR-19); payment status → `refunded` (full or partial). |
| Payouts | Provider/broker requests payout from ledger; `payouts.status` tracks the request. Approval role is not explicitly named; see `OQ-23`. |
| Off-app detection | If GPS and chat logs indicate a job was completed but no payment was recorded within 12 hours, both accounts are suspended until a penalty fee is paid (BR-27). |
| Repeat bypass | Repeated bypass or refusal to pay the penalty → permanent ban; National ID and phone number blacklisted (BR-28). |

### 10.7 Platform-Recorded Cash and off-app penalty (BR-26 … BR-28)

```text
booking.completed
  -> provider records cash within 12h (payment.status=paid, method=cash)
     -> platform fee posted to ledger
  -> no payment recorded within 12h
     -> risk job checks GPS + chat logs
        -> evidence of completion
           -> suspend both accounts pending penalty payment
           -> if penalty paid: restore (subject to review)
           -> if refused/repeated: permanent ban + ID/phone blacklist
```

- The PDF's field test notes that the 12-hour warning cannot force payment; success depends on admin review of GPS and chat logs (PDF §5.6).
- The implementation must therefore expose the evidence and the manual review action to administrators.

### 10.8 Provider verification workflow (FREQ-11, FREQ-81, BR-18)

```text
provider submits documents
  -> verifications.status = pending
  -> admin/support reviews
     -> approved: verification_level++, badges granted
     -> rejected: status = rejected, reason recorded
  -> ID verified required before provider_comes mode
```

- `verifications` stores `document_keys`, `level_requested`, `status`, `reviewed_by`.
- Verification levels are `0 … 3`; exact meaning/badges is undefined (`OQ-16`).
- Verification documents are kept in private storage and delivered through short-lived signed links (PDF §3.4).

### 10.9 Broker quote and commission workflow (FREQ-52 … FREQ-55, UC-20, BR-17)

```text
client posts request
  -> broker inbox
  -> system suggests providers (skill, distance, rating, workload, availability)
  -> broker selects provider
  -> broker builds quote (markup or flat fee; price visibility configurable)
  -> client accepts quote
  -> provider confirms
  -> booking confirmed
  -> completion
  -> commission posted to ledger
```

- Broker roster: `broker_links` with `commission_rate` and `status`.
- Broker margin visible only to broker and administrator (BR-17).
- Three-party chat for brokered bookings (FREQ-55).
- Quote storage is not modelled in the PDF persistence model (`OQ-09`).

### 10.10 Cancellation and no-show workflow (BR-07)

- Free cancellation until a configurable window (default **24 hours** before start).
- Later cancellation or client no-show incurs a fee (amount not specified — `OQ-13`).
- Provider no-show refunds the client and affects the provider's reputation.
- Late arrival detection notifies the parties and records the outcome (FREQ-37).
- Grace period for no-show is not specified (`OQ-11`).

### 10.11 Notification workflow (FREQ-66, FREQ-77, NFR-16)

- Channels: **push (FCM), SMS, email (SMTP), Telegram Bot API**.
- Delivery respects user `notification_preferences` per channel and `quiet_hours`.
- Critical notifications (OTP, SOS, booking safety) must still fall back to SMS/Telegram when push fails (NFR-16).
- Notification records are stored in `notifications` with channel, payload and read status.
- Scheduled reports are delivered by email or Telegram (FREQ-77).

### 10.12 Reporting workflow (FREQ-75 … FREQ-80, L-9)

1. Business actions append `activity_events` (append-only).
2. Nightly job aggregates by day, provider, category and area into `report_summaries`.
3. Report service reads summaries, applies role scope and filters (date, category, provider, location, meeting mode).
4. Totals must reconcile exactly with raw bookings and payments (NFR-6).
5. Export as PDF/CSV; printable single-booking report.
6. Heavy reports generated in background; user notified.
7. Scheduled reports stored in `report_schedules` and delivered by email/Telegram.
8. Platform-wide reports include supply/demand heat maps.

### 10.13 Hiring workflow (FREQ-60)

```text
client/company posts gig -> receives applications -> shortlists
  -> schedules interviews -> stores agreement
```

The PDF gives only table names (`job_posts`, `applications`, `agreements`) and no field list or state machine. Minimal inferred states are recorded in `OQ-24`.

### 10.14 Survey workflow (FREQ-62)

- Automatic short survey after a completed booking or a closed issue.
- Providers can build custom surveys.
- Tables: `surveys`, `survey_questions`, `survey_responses`.
- Question types/scale are not specified (`OQ-25`).

### 10.15 Payout workflow (FREQ-69)

- Provider/broker earnings accrue in `ledger_entries`.
- Payout request creates a `payouts` row (`owner_id`, `amount`, `status`).
- Approval/payment workflow and approver role are not specified (`OQ-23`).

### 10.16 Risk-flag and suspension workflow (FREQ-74, BR-21, BR-27, BR-28)

- Automatic risk flags: repeated cancellations, many complaints, unusual price patterns.
- Three confirmed complaints → temporary suspension pending review.
- Off-app transaction → suspension until penalty paid.
- Repeated bypass/refusal → permanent ban and ID/phone blacklist.
- Risk flags, suspension records and blacklist entries are not in the PDF persistence model (`OQ-21`).

### 10.17 Verification and moderation queues (FREQ-81)

- **Verification queue:** pending `verifications` rows, reviewed by admin (support limited).
- **Moderation queue:** `work_posts.status = flagged`; approve → `published`, reject → `removed`.
- **User management:** search users, view status, suspend/ban per rules.
- **Incident reports:** `reports` and `issues` queues.

---

## 11. Business Logic Algorithms (PDF §2.3.9)

### L-1 — Ranking of nearby providers

```text
function searchProviders(origin, filters):
  candidates = providers WHERE status = active
           AND origin is inside the provider service area
           AND filters match
  for each p in candidates:
    d = distance(origin, p.homeLocation)
    score = 0.40 * (1 / (1 + d))
          + 0.25 * (p.rating / 5)
          + 0.15 * responseScore(p)
          + 0.10 * p.completionRate
          + 0.10 * availabilityToday(p)
  return candidates sorted by score descending, one page at a time
```

- Weights are design parameters tuned during testing.
- `responseScore` is not defined in the PDF (`OQ-17`).
- Filters: category, price, rating, availability today, verified only, meeting mode.

### L-2 — Booking creation without double booking

```text
function createBooking(client, provider, service, start, end, location):
  begin transaction
    before = travelTime(previousJobLocation(provider, start), location)
    after  = travelTime(location, nextJobLocation(provider, end))
    window = [start - before, end + after]
    insert booking(status = requested, timeRange = window)
      -- a database exclusion constraint rejects overlapping
      -- active bookings for the same provider
    if constraint violation:
      rollback
      return CONFLICT with next available slots
  commit
  notify(provider)
  return booking
```

### L-3 — Midpoint and meeting-place suggestions

```text
function suggestMeetingPlaces(locA, locB, radius = 1.5 km):
  mid = geographic Midpoint(locA, locB)
        -- convert both points to 3D vectors, average, convert back
  places = curatedPlaces WHERE safe AND within radius of mid
  if count(places) < 3:
    places += mapSearch(mid, [cafe, market, mall, landmark])
  for each place in places:
    etaA = travelTime(locA, place)
    etaB = travelTime(locB, place)
    unfairness = abs(etaA - etaB)
  return places sorted by unfairness, then distance to mid
```

### L-4 — Travel fee

```text
function travelFee(service, distanceKm):
  if distanceKm <= service.freeRadiusKm: return 0
  if service has fee bands: return fee of the band containing distanceKm
  return (distanceKm - service.freeRadiusKm) * service.feePerKm
```

### L-5 — Consent-gated publishing and withdrawal

```text
function publish(post):
  if post.type = verified_job:
    c = latestConsent(post)
    if c.status not in (granted, limited): reject
    if c.mediaVersion != post.mediaVersion: reject -- media changed
    applyLimits(post.media, c.limits)              -- blur, hide name
  result = safetyCheck(post.media)                  -- unsafe, duplicate
  if result.flagged:
    post.status = flagged; addToModerationQueue(post)
  else:
    post.status = published; addToFeeds(post)
  logEvent(PostPublished, post)

function withdraw(consent):
  consent.status = revoked
  post.status = consent_revoked
  removeFromFeedsAndSearch(post)
  logEvent(ConsentWithdrawn, consent) -- record is kept
```

### L-6 — Check-in code

```text
function createCode(booking):
  code = random 6 digits
  store hash(code), booking.id, expiresAt = booking.start + 2 hours, attempts = 0

function verifyCode(booking, input):
  rec = codeRecord(booking)
  if now > rec.expiresAt or rec.used: reject
  if hash(input) = rec.hash:
    rec.used = true; advance booking state; return OK
  rec.attempts = rec.attempts + 1
  if rec.attempts >= 3: alertSupport(booking)
  return INVALID
```

### L-7 — Issue response-time monitoring

```text
every minute:
  for each issue WHERE status in (new, in_review):
    if now > issue.due:        escalate(issue)
    else if now > issue.due - 20%: sendReminder(issue.assignee)
```

### L-8 — Fees, commission and earnings

```text
function settle(booking):
  total = booking.price + booking.travelFee
  platformFee = total * platformRate
  brokerCommission = booking.broker ? total * link(booking).rate : 0
  providerEarning = total - platformFee - brokerCommission
  ledger.add(provider, providerEarning)
  ledger.add(platform, platformFee)
  if booking.broker: ledger.add(broker, brokerCommission)
```

### L-9 — Event log, attribution and report aggregation

```text
on every business action: append ActivityEvent(type, actor, entity, time)

on booking creation:
  if user opened a post in the last 7 days from the same provider:
    booking.sourcePost = that post

nightly job:
  for each day, provider, category, area:
    summary = counts and sums from ActivityEvent and Booking
    upsert ReportSummary(day, provider, category, area, summary)
```

---

## 12. Integrations and External Services

| Integration | Purpose | PDF reference | Required by |
|---|---|---|---|
| Firebase Cloud Messaging (FCM) | Push notifications to mobile | §1.4.3, §3.1.1, NFR-16 | FREQ-66 |
| SMS gateway | SMS OTP and critical notifications | §1.4.3, NFR-16 | FREQ-2, FREQ-66 |
| SMTP email | Email OTP, notifications, scheduled reports | §1.4.3 | FREQ-2, FREQ-66, FREQ-77 |
| Telegram Bot API | Notifications, scheduled reports | §1.4.3, FREQ-77 | FREQ-66, FREQ-77 |
| OpenStreetMap tiles + Leaflet (web) / flutter_map (mobile) | Map display | §1.4.3, §3.3 | FREQ-17, FREQ-18, FREQ-27, FREQ-32 |
| OSRM or Google Directions | Routing, distance, travel time | §1.4.3, L-3 | FREQ-32, FREQ-34, L-2 |
| S3-compatible storage (MinIO in development) + CDN | Media and verification documents | §1.4.3, §3.1.1 | FREQ-11, FREQ-39, NFR-12 |
| Sharp | Image compression/processing | §1.4.3 | FREQ-39, NFR-12 |
| FFmpeg | Video transcoding | §1.4.3 | FREQ-39, NFR-12 |
| Image safety / unsafe-content service | Automatic unsafe and duplicate checks | Figure 3.2, FREQ-45 | FREQ-45 |
| Payment gateway (sandbox mobile money) | Electronic payments | §1.4.3, §1.7, FREQ-67 | FREQ-67 … FREQ-70 |
| PostgreSQL + PostGIS | Relational + geospatial data | §1.4.3, §3.2.2 | All |
| Redis + BullMQ | Cache, queues, background workers | §1.4.3, §3.1 | Jobs, notifications, reports, media |
| Socket.IO / WebSocket gateway | Real-time chat, booking status, live location | §1.4.3, §3.1 | FREQ-35, FREQ-64 |
| QR code generation/scanning | On-the-spot consent, check-in/check-out | FREQ-36, FREQ-42 | FREQ-36, FREQ-42 |
| OTP delivery | Phone/email verification and password reset | FREQ-2, FREQ-4 | FREQ-2, FREQ-4 |
| Git + GitHub + GitHub Actions + Docker / Docker Compose | Version control, CI/CD, deployment | §1.4.3, NFR-21 | Delivery |
| Server-side PDF generation + chart library | Report and invoice PDFs | §1.4.3, FREQ-68, FREQ-76 | FREQ-68, FREQ-76 |
| Nginx + TLS | Reverse proxy, HTTPS | §2.5.2 | NFR-7 |
| Firebase Admin (template dependency) | Existing push integration in `/api` | current template | Reusable |

### 12.1 Notification channel matrix (from FREQ-66 + NFR-16)

| Channel | Normal notifications | Critical (OTP/SOS/safety) | Scheduled reports |
|---|---|---|---|
| Push (FCM) | Yes, per preference/quiet hours | Yes | No |
| SMS | Yes, per preference/quiet hours | Yes (fallback) | No |
| Email (SMTP) | Yes, per preference/quiet hours | Yes | Yes |
| Telegram | Yes, per preference/quiet hours | Yes (fallback) | Yes |
| In-app | Yes (always recorded) | Yes | No |

### 12.2 Integration security requirements (PDF §3.4)

- Payment and messaging webhooks verified by **signature**.
- Verification documents and media in **private storage**, delivered via **short-lived signed links**.
- Secrets only in **environment variables**, never in the repository.
- Dependencies scanned for known vulnerabilities in CI.
- Uploads limited by type, size, count and duration; scanned and re-encoded.

---

## 13. Screens and Navigation (for frontend alignment)

### 13.1 Screens (PDF Table 2.19)

| ID | Screen | Platform | Main components | Use cases |
|---|---|---|---|---|
| S-01 | Sign up and login | Web, mobile | Account type selector, phone/email, OTP input, language switch | UC-01 |
| S-02 | Home and explore | Web, mobile | Search box, category chips, nearby work feed, saved places | UC-05, UC-06, UC-18 |
| S-03 | Search results | Web, mobile | Map with provider pins, list sorted by score, filter panel | UC-05 |
| S-04 | Provider profile | Web, mobile | Photo, badges, rating, services, Work tab, Follow and Message | UC-05, UC-07 |
| S-05 | Booking form and summary | Web, mobile | Service, slots, notes, photos, price with travel fee, cancellation terms | UC-07 |
| S-06 | Meeting mode and location picker | Web, mobile | Mode selector, map pin, landmark note, midpoint/public-place suggestions, counter-proposal | UC-09 |
| S-07 | Booking details and timeline | Web, mobile | State timeline, chat link, reschedule/cancel, documents | UC-07, UC-10 |
| S-08 | Live trip and check-in | Mobile (web view) | On-my-way button, live map, ETA, code/QR, SOS | UC-11 |
| S-09 | Provider dashboard | Web, mobile | Today's jobs, requests, earnings summary, Work Posts shortcut | UC-10, UC-27 |
| S-10 | Calendar and availability | Web, mobile | Calendar views, working hours, days off, travel buffers | UC-04 |
| S-11 | Work Posts area | Web, mobile | Ready to post, drafts, waiting for consent, published, needs attention, performance | UC-14, UC-19 |
| S-12 | Post composer | Web, mobile | Camera/gallery, ordered media strip, cover, caption, tags, preview | UC-14 |
| S-13 | Consent request | Web, mobile | Exact media preview, caption, allow/limits/decline/later, QR | UC-15, UC-16 |
| S-14 | Post view | Web, mobile | Swipeable media, like, save, comment, share, Book this | UC-18 |
| S-15 | Chat | Web, mobile | Conversation list, messages, photos and voice notes | UC-24 |
| S-16 | Report and issue form | Web, mobile | Type selector, description, photo evidence, status tracker | UC-21 |
| S-17 | Reports dashboard | Web, mobile (summary) | Report selector, filters, charts, drill-down, export, schedule | UC-27 |
| S-18 | Broker inbox and quote builder | Web, mobile | Request list, suggestions, roster, quote with markup | UC-20 |
| S-19 | Administrator console | Web | Verification queue, moderation queue, settings, platform reports | UC-17, UC-28, UC-29, UC-30 |
| S-20 | Safety settings | Web, mobile | Trusted contacts, trip sharing options | UC-23 |

### 13.2 Navigation structure (PDF Table 3.29)

| Platform and role | Main navigation |
|---|---|
| Mobile, client | Explore (search and work feed), Bookings, Chat, Reports, Profile |
| Mobile, provider | Jobs, Calendar, Posts, Chat, Earnings, Profile |
| Mobile, broker | Requests, Bookings, Roster, Chat, Profile |
| Web, client | Explore, My bookings, Messages, Reports, Saved, Settings |
| Web, provider or company | Dashboard, Calendar, Services, Work Posts, Bookings, Messages, Reports, Team (company), Settings |
| Web, broker | Inbox, Roster, Bookings, Commissions, Reports |
| Web, support and administrator | Verification, Moderation, Issues, Users, Settings, Platform reports |

### 13.3 Design tokens and UX principles (PDF Table 3.28, §3.3)

| Element | Choice |
|---|---|
| Primary colour | Teal `#0F766E` for main actions and active navigation |
| Accent colour | Amber `#F59E0B` for highlights such as the verified-job badge |
| Status colours | Green success/confirmed; orange waiting; red errors/cancellation/SOS |
| Neutral colours | Slate grays for text, borders, backgrounds with sufficient contrast |
| Typography | Clean sans-serif with Ethiopic support (e.g., Noto Sans / Noto Sans Ethiopic), 16 px base |
| Spacing/shape | 4 px grid, rounded corners, touch targets ≥ 44 px |
| Icons/imagery | Single outline icon set; fixed aspect ratios; blur-up placeholders |

**UX principles:** few steps (booking ≤ 5 steps); map first with pins and landmarks; same flow on web and mobile; clear state on every booking/post/issue; safe by default (consent/privacy/SOS visible); local fit (Amharic/English, growing text, low bandwidth, offline drafts).
---

## 14. Security, Privacy and Audit Requirements

### 14.1 Authentication (PDF §3.4)

- Registration with phone or email, verified by OTP.
- Passwords hashed with **Argon2 or bcrypt**.
- API issues **short-lived access tokens (JWT, 15 minutes)** and **rotating refresh tokens bound to the device**.
- **Five failed logins** lock the account temporarily.
- Providers, brokers and administrators may enable **optional two-factor authentication**.
- Forgot-password reset is performed through OTP.
- OTP resend limit: **at most three per ten minutes**; OTP expiry is not specified (`OQ-15`).

### 14.2 Authorization (RBAC + ownership)

- Every API route declares the roles that may call it (Table 3.31).
- Domain modules check ownership, e.g. only the client of a booking can decide consent for a post made from it.
- Object-level checks are mandatory in addition to route-level role checks (NFR-8).
- Report visibility is scoped: own / team / platform (BR-23).
- Admin has "Any" on profile/services, comments, broker roster; support has "Limited" on platform reports, verification and activity log.

### 14.3 Data protection and privacy (PDF §3.4)

- All traffic uses **HTTPS/TLS**.
- Verification documents and media are stored in **private storage** and delivered through **short-lived signed links**.
- Passwords and check-in codes are stored **only as hashes**.
- Exact home/workplace locations are shown **only after confirmation** (BR-04).
- Live location is shared **only during an active trip** and stops at check-in (BR-05).
- Phone numbers are **masked until both parties agree to share** (BR-25).
- Work posts follow per-post consent with preview, limits (blur face, hide name, photos only, no video), withdrawal at any time, permanent consent record, no download of original media, optional watermark with provider name, and only a neighbourhood-level area.
- Users can **export their personal data** and **request deletion**; consent, incident and payment records are retained for accountability (NFR-10).
- The PDF does not define retention periods (`OQ-35`).

### 14.4 Application security (PDF §3.4)

- Input validation on every endpoint.
- Parameterized queries.
- Output encoding on the web.
- CORS restrictions.
- Rate limiting per user and per address.
- Idempotency keys for **booking** and **payment** creation.
- File uploads limited by type, size, count and duration; scanned by the safety service; re-encoded by the media worker.
- Webhooks from payment and messaging providers verified by **signature**.
- Secrets kept in environment variables, never in the repository.
- Dependencies scanned for known vulnerabilities in the CI pipeline.

### 14.5 Safety features and auditing

- Trusted contacts, trip sharing, SOS, check-in codes, blocking and reporting.
- Sensitive actions written to the activity log: **login, role change, verification, moderation, consent decisions, payouts, exports**.
- Activity log readable only by administrator; support has limited access.
- Failed logins, repeated code failures and unusual activity raise alerts.
- `activity_events` is append-only (PDF Table 3.25) and `consent_records` is never deleted (PDF Table 3.17).

### 14.6 Threats and mitigations (PDF Table 3.32)

| Threat | Mitigation |
|---|---|
| Account takeover | OTP verification, password hashing, lockout, device-bound refresh tokens, optional 2FA |
| Access to another user's data (object reference attacks) | Ownership checks in every domain module, role guards, tests per role |
| Fake or dangerous providers | Verification levels, ID verification before home visits, reviews, complaint tracking, suspension rules |
| Stolen or fake portfolio images | Duplicate detection, verified-job badge only for posts linked to completed bookings, reporting and moderation |
| Posting a client without agreement | Consent required and recorded per post; withdrawal unpublishes immediately |
| Misuse of live location | Sharing only during active trips, automatic stop at check-in, no history shown to the other party |
| Guessing check-in codes | One-time codes, short validity, three attempts, support alert |
| Injection and malicious uploads | Parameterized queries, validation, type/size limits, safety scanning, re-encoding |
| Payment tampering | Server-side calculation, signed webhooks, idempotency keys, ledger reconciliation |
| Harassment or spam in comments | Hide and report tools, rate limits, keyword filters, moderation |

---

## 15. System and Deployment Requirements

### 15.1 Architecture (PDF §3.1)

- **Client-server architecture** with two clients (Next.js web, Flutter mobile) and one backend.
- Backend is a **modular monolith**: single deployable application divided into modules per subsystem, communicating through internal interfaces and domain events.
- **REST API** for requests, **WebSocket channel (Socket.IO)** for real-time updates: chat, booking status, live location, notifications.
- Time-consuming work runs in **background workers** fed by a **Redis queue** (BullMQ): media processing, report generation, notifications, scheduled checks.
- **Adapters** hide external services: notification, payment, map/routing, safety, storage.
- **Stateless API**, horizontally scalable (NFR-19).
- Modules can later be split into microservices (CC-10).

### 15.2 Subsystems and provided/required services (PDF Table 3.2)

| Subsystem | Provides | Requires from |
|---|---|---|
| Identity and access | Registration, login, tokens, roles, permission checks | Communication (OTP delivery) |
| Profiles and verification | Profiles, service areas, availability, badges | Identity, Administration |
| Service catalog | Services, categories, pricing, travel-fee rules | Profiles |
| Discovery and proximity | Near-me search, map data, feeds, favorites | Catalog, Profiles, Work showcase |
| Booking engine | Requests, offers, bookings, state machine, reschedule, cancel | Catalog, Profiles, Meeting logistics, Payments, Communication |
| Meeting logistics | Distance, midpoint, place suggestions, live status, check-in codes | Booking, map service |
| Work showcase | Posts, consent, media, checks, engagement, attribution | Booking, Identity, Communication, Reporting events |
| Broker management | Roster, matching, quotes, commissions | Booking, Profiles, Payments |
| Issues | Tickets, knowledge base, outcomes, escalation | Booking, Communication, Administration |
| Hiring | Job posts, applications, agreements | Profiles, Work showcase, Communication |
| Feedback and surveys | Reviews, surveys, aggregated scores | Booking, Communication |
| Communication | Chat, notifications, masked contacts | Identity, external notification services |
| Payments | Payments, invoices, fees, ledger, payouts | Booking, external payment gateway |
| Trust and safety | Trusted contacts, trip sharing, SOS, risk flags | Meeting logistics, Communication, Issues |
| Reporting | Event log, summaries, insight reports, exports, incident reports | All modules via events |
| Administration | Verification/moderation queues, settings, platform reports | Identity, Reporting, Work showcase, Issues |

### 15.3 Components (PDF Table 3.3)

| Component | Responsibility | Interfaces |
|---|---|---|
| Web and mobile UI components | Screens, forms, maps, media viewing/capture | Generated API client + realtime client |
| Generated API client | Typed calls to REST API from OpenAPI contract | REST API |
| Realtime client | Receives chat, status and location events | WebSocket gateway |
| Controllers and guards | Validate input, authenticate, authorize, call domain modules | REST endpoints and WebSocket events |
| Domain modules | Business rules and state machines of each subsystem | Services to controllers; publish events |
| Repositories | Database access with transactions | PostgreSQL |
| Event bus and job queue | Decouple modules and run background work | Redis |
| Workers | Media processing, report generation, notifications, SLA checks, nightly aggregation | Consume jobs |
| Adapters | Hide external services behind interfaces | Notification, payment, map/routing, safety, storage interfaces |

### 15.4 Hardware requirements (PDF Table 2.25)

| Environment | Requirement |
|---|---|
| Development computer | Quad-core CPU (Intel Core i5 / AMD Ryzen 5 or better), 16 GB RAM (8 GB minimum), 256 GB SSD |
| Test devices | At least one Android phone (Android 8+, 2 GB RAM, GPS, camera) and one computer with a modern browser |
| Pilot server | 4 vCPU, 8 GB RAM, 100 GB SSD, plus object storage that grows with media |
| Client devices | Smartphone Android 8.0+ with GPS and camera; or any computer with a modern browser |
| Network | Mobile data or Wi-Fi, 3G or better |

### 15.5 Software requirements (PDF Table 2.26)

| Layer | Software |
|---|---|
| Server OS | Ubuntu Server 22.04 LTS or later |
| Runtime and framework | Node.js LTS, NestJS |
| Database | PostgreSQL 15 or later with PostGIS 3 |
| Cache and queue | Redis 7 or later |
| Web server | Nginx reverse proxy with TLS |
| Containers | Docker and Docker Compose |
| Storage | S3-compatible storage (MinIO for development) |
| Media tools | FFmpeg and Sharp |
| Web client | Next.js application in current browsers |
| Mobile client | Flutter application for Android 8.0 or later |
| Development tools | Git, VS Code, Android Studio, Figma, draw.io, Postman |

> **Template conflict:** the existing `/api` is Express + TypeScript + TypeORM + MySQL, not NestJS + PostgreSQL/PostGIS. The mission says to preserve the template's architecture. This is recorded as `OQ-03`; feature semantics from the PDF remain mandatory regardless of the engine used.

### 15.6 Deployment nodes (PDF Table 3.4)

| Node | Hardware | Software | Communication |
|---|---|---|---|
| User phone | Android 8.0+ with GPS/camera | Flutter application | HTTPS + WebSocket to server; media from CDN; map tiles from OSM |
| User browser | Any current computer/phone | Next.js web application | HTTPS + WebSocket |
| Application server | 4 vCPU, 8 GB RAM, 100 GB SSD | Ubuntu, Docker, Nginx, NestJS API, Next.js, worker, PostgreSQL/PostGIS, Redis | Internal Docker network; HTTPS to users |
| Object storage and CDN | Storage service | S3-compatible storage with CDN | HTTPS |
| External services | Provider infrastructure | FCM + SMS gateway, payment gateway (sandbox), map/routing, image safety | HTTPS APIs and webhooks |

### 15.7 Change cases (PDF Table 2.28)

| ID | Potential change | Likelihood | Impact | Preparation in design |
|---|---|---|---|---|
| CC-1 | iOS version of mobile app | High | Medium | One shared API; Flutter codebase |
| CC-2 | Additional payment providers and cards | High | Low | Payment provider interface and adapters |
| CC-3 | Additional languages (Afaan Oromo, Tigrinya) | Medium | Low | Localization strings outside code |
| CC-4 | Expansion to more cities with different service areas/fees | High | Medium | Geographic data and fee rules as configuration |
| CC-5 | Higher media volume requiring external video service | Medium | Medium | Media processing behind a service interface |
| CC-6 | Learned matching/ranking instead of fixed weights | Medium | Medium | Ranking isolated in one module with configurable weights |
| CC-7 | In-app video call before booking | Low | Medium | Chat module separated from calling transport |
| CC-8 | Subscription plans and featured listings | Medium | Low | Fee/plan tables, feature flags |
| CC-9 | Changes in identity verification regulations | Medium | Medium | Verification levels configurable; documents stored separately |
| CC-10 | Splitting monolith into services | Low | High | Module boundaries, events, interface-only access |
---

## 16. FR Traceability Ledger (FR → use case → entity → permission → test obligation)

This ledger is the Phase 1 completeness check. It is intentionally strict: every FR must have a use case, at least one entity, an authorization rule, and a test obligation. Where the PDF's role matrix has **no explicit permission row**, the cell says `ownership rule` or `OQ-xx` rather than inventing a role.

| FR | Pri | Use case | Core entity | Authorization rule | Required test evidence |
|---|---|---|---|---|---|
| FREQ-1 | H | UC-01 | `users`, `otp_codes` | public | Unit validation; integration register; duplicate phone/email; age-18 rule for provider/broker |
| FREQ-2 | H | UC-01 | `otp_codes`, `users` | public | OTP issue/verify/expiry; 3-per-10-min limit; integration |
| FREQ-3 | H | UC-01 | `users`, `sessions` | public → authenticated | Login/logout; device-bound refresh; 5-failure lockout; token rotation |
| FREQ-4 | H | UC-01 | `otp_codes`, `users` | public | Reset flow; invalid/expired OTP; integration |
| FREQ-5 | H | UC-01 | `user_roles`, `roles` | authenticated | Multi-role account; role switch; RBAC matrix |
| FREQ-6 | M | UC-01 | `companies`, `company_members` | `manage_profile_services` (team) | Invite link; accept invite; assign job; company scoping |
| FREQ-7 | M | UC-01 | `user_mfa` | authenticated | Enable/disable 2FA; recovery; RBAC |
| FREQ-8 | H | UC-02 | `provider_profiles` | `manage_profile_services` (own) | CRUD; ownership 403; public projection |
| FREQ-9 | H | UC-02 | `provider_profiles`, `service_areas` | `manage_profile_services` (own) | Radius and polygon; mode allow-list; validation |
| FREQ-10 | H | UC-04 | `availability_slots`, `provider_schedules` | `manage_profile_services` (own) | Hours/breaks/days off/travel buffer; conflict tests |
| FREQ-11 | H | UC-02, UC-28 | `verifications`, `provider_profiles` | `manage_profile_services` (upload); `verify_providers_brokers` (grant) | Upload; admin approve/reject; level/badge; signed URL |
| FREQ-12 | H | UC-05 | `provider_profiles`, `services`, `work_posts`, `reviews` | `search_providers_browse_feed` | Public profile projection; Work tab; badge/rating |
| FREQ-13 | H | UC-03 | `services` | `manage_profile_services` (own) | CRUD; deactivate; category; modes; ownership |
| FREQ-14 | M | UC-03, UC-09 | `services` | `manage_profile_services` (own) | Travel fee bands/free radius; L-4 unit tests |
| FREQ-15 | M | UC-03 | `service_packages`, `service_addons`, `recurring_bookings` | `manage_profile_services` (own) | Package/add-on CRUD; recurrence rules |
| FREQ-16 | M | UC-29 | `categories`, `services` | `configure_platform_fees` (admin) | Category tree; moderation; 403 non-admin |
| FREQ-17 | H | UC-05 | `provider_profiles`, `services` | `search_providers_browse_feed` | Filter matrix; geo query; pagination; 403 anonymous where required |
| FREQ-18 | H | UC-05 | `provider_profiles` | `search_providers_browse_feed` | L-1 ranking unit test; map/list parity |
| FREQ-19 | H | UC-05 | `saved_places` | `search_providers_browse_feed` (own) | CRUD own places; 403 other user's place |
| FREQ-20 | M | UC-05 | `provider_follows`, favorites (`OQ-27`) | `engage_posts` (own) | Follow/unfollow; favorite; idempotency |
| FREQ-21 | H | UC-06 | `work_posts` | `search_providers_browse_feed` | Feed ranking; only published/visible; distance/recency |
| FREQ-22 | L | UC-05 | search filters | `search_providers_browse_feed` | Optional NL→filter mapping; graceful fallback |
| FREQ-23 | H | UC-07 | `bookings`, `availability_slots` | `book_service` | Direct booking; slot hold; idempotency; 409 conflict |
| FREQ-24 | H | UC-08 | `booking_offers` (`OQ-09`), `bookings` | `book_service` | Post request; multiple offers; accept one; reject others |
| FREQ-25 | H | UC-07 | `bookings`, `availability_slots` | `book_service` | Overlap exclusion; travel buffer; concurrent booking test |
| FREQ-26 | H | UC-09 | `bookings` | `book_service` | Exactly one mode; invalid/missing mode 422; change-by-agreement |
| FREQ-27 | H | UC-09 | `bookings`, `meeting_places` | `book_service` | Pin client/provider/third; outside-area warning |
| FREQ-28 | H | UC-10 | `bookings` | `book_service` / `confirm_decline_bookings` + ownership | Reschedule/cancel windows; fee; both-party rules |
| FREQ-29 | M | UC-07 | `recurring_bookings`, `waiting_list_entries` | `book_service` | Recurrence generation; waitlist promotion |
| FREQ-30 | H | UC-10 | `bookings` | `confirm_decline_bookings` (own/assigned) | Confirm/decline; 403 wrong provider/staff; slot lock |
| FREQ-31 | H | UC-07, UC-10 | `booking_status_history`, `activity_events` | booking party ownership | Timeline ordering; state projection; 403 non-party |
| FREQ-32 | H | UC-09 | `meeting_places` | `book_service` | L-3 midpoint; <3 places fallback; safety filter |
| FREQ-33 | H | UC-09 | `third_location_proposals` | `book_service` | Propose/accept/counter; lock only both confirm |
| FREQ-34 | H | UC-09 | routing adapter | `book_service` | Distance/ETA; navigation deep link; adapter mock |
| FREQ-35 | H | UC-11 | `location_shares` | `check_in_check_out` (own/assigned) | Start/stop; only during trip; no history leakage |
| FREQ-36 | H | UC-11 | `check_ins` | `check_in_check_out` | Code/QR; hash; expiry; one-time; 3 failures alert |
| FREQ-37 | M | UC-11 | `bookings`, `activity_events` | `check_in_check_out` | Late detection; no-show grace; notification; outcome |
| FREQ-38 | H | UC-14 | `bookings`, `work_posts` | `create_work_posts` (own/team) | 30-day window; Ready-to-post list; admin extension |
| FREQ-39 | H | UC-14 | `work_posts`, `work_post_media` | `create_work_posts` | 1–10 items; ≤3 videos; ≤60 s; trigger tests |
| FREQ-40 | H | UC-14, UC-18 | `work_posts` | `create_work_posts` | Caption/tags/area/cover/price range; neighbourhood-only |
| FREQ-41 | H | UC-15 | `consent_records` | `request_consent` (own/team) | Pending record; media version frozen; client notified; QR |
| FREQ-42 | H | UC-16 | `consent_records` | `decide_withdraw_consent` (client) | Allow/limited/decline/later; limits JSON; QR method |
| FREQ-43 | H | UC-16 | `consent_records`, `work_posts` | `decide_withdraw_consent` (client) | Withdraw; immediate unpublish; record kept; ≤1 min removal |
| FREQ-44 | H | UC-15, UC-16 | `consent_records`, `work_posts` | `request_consent` + ownership | No consent → reject; media version mismatch → reject; re-request |
| FREQ-45 | H | UC-17 | `work_posts` | `moderate_posts_comments` (system/support/admin) | Unsafe/duplicate → flagged; queue; approval/rejection |
| FREQ-46 | H | UC-17, UC-18 | `work_posts` | `moderate_posts_comments` | Publish to profile/feed/category/search; index consistency |
| FREQ-47 | H | UC-18 | `post_engagements`, `bookings` | `engage_posts` | Like/save/comment/share/follow/message/book; unique constraints |
| FREQ-48 | H | UC-19 | `work_posts`, `post_engagements` | `create_work_posts` / `hide_comments` | Edit caption; hide/delete; hide comment; admin visibility |
| FREQ-49 | M | UC-14 | `work_posts` | `create_work_posts` | Sample without booking; no verified badge; no identifiable client |
| FREQ-50 | H | UC-18 | `bookings.source_post_id`, `messages` | `engage_posts` | Attribution within 7 days; booking/message source post |
| FREQ-51 | M | UC-19 | `work_posts`, `company_members` | `create_work_posts` (team) | Owner review toggle; approve/reject staff post |
| FREQ-52 | M | UC-20 | `broker_links` | `manage_broker_roster_quotes` (own) | Roster CRUD; commission rate; status; admin any |
| FREQ-53 | M | UC-20 | `provider_profiles` | `manage_broker_roster_quotes` | Suggest by skill/distance/rating/workload/availability |
| FREQ-54 | M | UC-20 | `booking_offers` | `manage_broker_roster_quotes` | Markup/flat fee; price visibility; broker margin hidden |
| FREQ-55 | M | UC-20, UC-24 | `conversations`, `ledger_entries` | `manage_broker_roster_quotes` | 3-party chat; commission ledger on completion |
| FREQ-56 | H | UC-21 | `issues` | `create_issues_reports` | Create for booking/platform; attach timeline; duplicate link |
| FREQ-57 | H | UC-22 | `issues`, `issue_notes` | `handle_issues_reports` | Reply; internal note; outcome; 403 non-support |
| FREQ-58 | M | UC-22 | `kb_articles` | `handle_issues_reports` / authenticated read | Suggest articles; search; read access |
| FREQ-59 | M | UC-22 | `issues` | `handle_issues_reports` | SLA due; reminder at 80%; escalation; configurable |
| FREQ-60 | M | UC-25 | `job_posts`, `applications`, `agreements` | `OQ-24` (no explicit matrix row) | Gig CRUD; apply; shortlist; interview; agreement |
| FREQ-61 | H | UC-13 | `reviews` | booking-party ownership (no new role permission) | Completed-booking gate; one per party; 14-day window |
| FREQ-62 | M | UC-26 | `surveys`, `survey_questions`, `survey_responses` | booking/issue party ownership | Auto survey; custom survey CRUD; response validation |
| FREQ-63 | M | UC-13, UC-17 | `reviews`, `work_posts` | system + `moderate_posts_comments` | Aggregate score; verified badge only on qualifying posts |
| FREQ-64 | H | UC-24 | `conversations`, `messages` | booking/issue/post-enquiry party | Real-time message; photo/voice; read receipts; 403 outsider |
| FREQ-65 | H | UC-24 | `contact_share_consents` (`OQ-22`) | booking/post party | Mask until mutual agree; reveal both; revoke |
| FREQ-66 | H | UC-24 | `notifications`, `notification_preferences` | own preferences | Push/SMS/email/Telegram; quiet hours; critical fallback |
| FREQ-67 | H | UC-12 | `payments` | booking party | Cash record; sandbox gateway; server-side totals |
| FREQ-68 | M | UC-12 | `payments`, `invoices` (`OQ-26`) | booking party | Deposit/partial; receipt; PDF invoice; rounding |
| FREQ-69 | M | UC-12 | `ledger_entries`, `payouts` | `configure_platform_fees` (admin) + own earnings | L-8 settlement; fee/commission; payout request/approval |
| FREQ-70 | M | UC-12, UC-22 | `payments`, `issues` | `handle_issues_reports` | Refund/partial refund linked to outcome; ledger reversal |
| FREQ-71 | H | UC-23 | `trusted_contacts`, `location_shares` | own safety settings | CRUD contacts; share trip; stop sharing |
| FREQ-72 | H | UC-23 | `sos_events` (`OQ-29`) | authenticated own | SOS alert trusted contact + support with location |
| FREQ-73 | H | UC-21 | `user_blocks`, `reports` | `create_issues_reports` | Block/unblock; report user; feed/chat suppression |
| FREQ-74 | M | UC-29, UC-30 | `risk_flags`, `user_suspensions` (`OQ-21`) | system + `handle_issues_reports` | Rule triggers; 3 complaints → suspension; audit |
| FREQ-75 | H | UC-27 | `report_summaries` | `view_own_reports` (scope) | Own/team/platform scoping; filters; totals |
| FREQ-76 | H | UC-27 | `report_summaries`, `bookings` | `view_own_reports` | PDF/CSV export; printable booking report; totals match |
| FREQ-77 | M | UC-27 | `report_schedules` | `view_own_reports` | Schedule; email/Telegram delivery; cancel |
| FREQ-78 | H | UC-21 | `reports`, `issues` | `create_issues_reports` | Incident types; status tracking; priority safety queue |
| FREQ-79 | H | UC-27 | `report_summaries`, `post_engagements` | `view_own_reports` | Views/likes/saves/comments/shares/messages/bookings per post |
| FREQ-80 | M | UC-30 | `report_summaries` | `view_platform_reports` (admin) | Platform totals; supply/demand heat map; 403 support full |
| FREQ-81 | H | UC-28, UC-29 | `verifications`, `work_posts`, `users` | `verify_providers_brokers`, `moderate_posts_comments`, `configure_platform_fees` | Queues; user management; 403 per role |
| FREQ-82 | M | UC-29 | `platform_settings`, `notification_templates`, `feature_flags`, `localization_strings` | `configure_platform_fees` (admin) | Fee config; templates; flags; strings; 403 non-admin |
| FREQ-83 | M | UC-29 | `activity_events` | `view_activity_log` (admin; support limited) | Append-only; sensitive actions; 403 others |
| FREQ-84 | H | all | `localization_strings` | authenticated/public per screen | EN/AM switch; ETB/date formatting; missing-key fallback |
| FREQ-85 | M | all mobile | local queue + `sessions` | authenticated | Offline draft; queued action; sync; conflict handling |

### 16.1 Coverage summary

| Check | Result |
|---|---|
| FRs extracted | 85 / 85 |
| FRs with at least one use case | 85 / 85 |
| FRs with at least one entity | 85 / 85 |
| FRs with an explicit or ownership-based authorization rule | 85 / 85 |
| FRs with a test obligation | 85 / 85 |
| FRs with no explicit role-matrix row (flagged, not invented) | FREQ-60, FREQ-61, FREQ-62, FREQ-64, FREQ-65, FREQ-71, FREQ-72, FREQ-85 |
| NFRs extracted | 22 / 22 |
| Business rules extracted | 29 / 29 |
| Use cases extracted | 30 / 30 |
| Screens extracted | 20 / 20 |
| Algorithms extracted | 9 / 9 |
| Integrations extracted | 16 |
---

## 17. OPEN QUESTIONS

> **Rule applied:** the PDF is the single source of truth for features. Where it is ambiguous, the most conservative interpretation that does not invent a new role, meeting mode, payment method, or workflow is recorded below and used downstream. These are **not** silent design decisions; they must be revisited before migrations if the product owner disagrees.

### 17.1 Roles, permissions and scope

| ID | Ambiguity / conflict | Conservative interpretation used | Resolve in |
|---|---|---|---|
| OQ-01 | The mission brief's example roles (`super_admin`, `admin`, `manager`, `service_provider`, `technician`, `customer`, `finance`, `support`) do not exist in the PDF. The PDF has exactly seven actors. | Seed **only** the seven PDF roles: `client`, `provider`, `company_owner`, `company_staff`, `broker`, `support_agent`, `administrator`. Do not invent `finance`, `technician`, `manager` or `super_admin`. The administrator is the platform owner and holds all admin permissions. | `ROLES-MATRIX.md`, seeders |
| OQ-02 | PDF stores roles as `users.roles varchar(20)[]`; mission mandates data-driven `roles`, `permissions`, `role_permissions`, `user_roles`. | Normalise RBAC. Keep logical multi-role behaviour (FREQ-5). The array column may remain as a read-only compatibility projection, but authorization reads the join tables. | `SCHEMA.md`, `MIGRATION-PLAN.md` |
| OQ-03 | PDF specifies NestJS + PostgreSQL 15/PostGIS 3 + Redis 7 + BullMQ. Existing `/api` is Express + TypeScript + TypeORM + MySQL (see `CURRENT-STATE.md`). Mission says preserve template architecture and shared infra. | **Resolved 2026-12-01 by product owner:** the final stack is **Express 5 + TypeScript + TypeORM + MySQL + Socket.IO**. The PDF's NestJS/PostgreSQL/PostGIS/Redis/BullMQ stack is explicitly out of scope. All PDF **feature semantics** remain mandatory and must be delivered with equivalent mechanisms: MySQL spatial types/indexes or indexed haversine for proximity, transactional row locking for overlap control, a MySQL-backed job table plus worker for background work, and a Socket.IO gateway for realtime. No Supabase and no direct client database access. | `DECISIONS.md` (ADR-001), `GAP-ANALYSIS.md`, `MIGRATION-PLAN.md` |
| OQ-04 | "Company provider (owner)" has no canonical DB key. | Use `company_owner`; company employees use `company_staff`; freelancers use `provider`. A company owner may also hold `provider`. | `ROLES-MATRIX.md` |
| OQ-05 | Support has "Limited" platform reports, verification and activity-log access; "limited" is never quantified. | Support gets **read-only** verification and moderation queues, **aggregate/redacted** platform reports (no PII), and activity-log entries **filtered to issue/moderation actions**. Administrator gets full access. | `ROLES-MATRIX.md`, `API-CONTRACT.md` |
| OQ-06 | Table 3.31 grants "Decide on or withdraw consent" to **Provider: Own bookings**, but UC-16 and BR-11/BR-12 make consent the **client's** decision. | The **client who owns the booking** is the only decision-maker for grant/decline/withdraw. The provider may request consent and view status for own bookings. The table's provider row is read/manage-request scope, not decision scope. | `ROLES-MATRIX.md`, tests |
| OQ-07 | Company staff scopes are "Team" (profile/services/posts/reports) and "Assigned" (bookings/check-in); neither is defined. | Scope by `company_id`: staff may manage team services/posts and see team reports; may confirm/check-in **only bookings assigned to them**; cannot change company settings or commission. | `ROLES-MATRIX.md` |
| OQ-44 | Admin has "Any" on profile/services, comments and broker roster. Does "Any" include deciding consent? | Admin may view/edit any profile/service, hide any comment, manage any broker roster, and audit. Admin **cannot impersonate a client** to grant/withdraw consent (OQ-06). All admin actions are audited. | `ROLES-MATRIX.md` |

### 17.2 Booking, meeting and check-in

| ID | Ambiguity | Conservative interpretation used | Resolve in |
|---|---|---|---|
| OQ-09 | FREQ-24 requires requests and multiple offers, but the persistence model has no offer/quote table; `bookings.offered` alone cannot hold multiple offers or broker terms. | Add `booking_offers` (booking_id, offered_by, provider_id/broker_id, amount, currency, terms, status `pending / accepted / rejected / expired`, expires_at). Exactly one accepted offer per booking; accepting one rejects the others. | `SCHEMA.md` |
| OQ-10 | The no-overlap exclusion constraint says "active bookings" but does not list statuses. | Active = `requested`, `offered`, `confirmed`, `on_the_way`, `arrived`, `in_progress`, `disputed`. Terminal = `declined`, `expired`, `cancelled`, `no_show`, `settled`. | `SCHEMA.md`, migration |
| OQ-11 | No-show grace period is not specified. | Configurable `no_show_grace_minutes`, default **15 minutes** after start; late-arrival notification at start. | `platform_settings`, tests |
| OQ-12 | Check-out code expiry is not specified; L-6 only gives `start + 2h` for arrival. | Arrival code expires at `start + 2h`; check-out code expires at `end + 2h`. Both one-time, hashed, max 3 attempts. | `SCHEMA.md`, tests |
| OQ-13 | BR-07 requires a cancellation fee but gives no amount/formula. | Configurable percentage of booking total, default **0%** until an administrator sets it; the policy snapshot is stored on the booking. Do not invent a monetary default. | `platform_settings` |
| OQ-14 | "Response window" for booking expiry is not specified (BR-20's 24 h applies to issues). | Configurable `booking_response_window_hours`, default **24 hours**. Expiry job releases the slot and notifies the client. | `platform_settings` |
| OQ-15 | OTP length, expiry and verify-attempt limit are not specified; only "3 per 10 minutes" and "5 failed logins". | 6-digit OTP, **10-minute** expiry, max **3 sends per 10 minutes**, max **5 verify attempts**; temporary lock after 5 failed logins (duration configurable, default 15 minutes). | `SCHEMA.md`, tests |
| OQ-20 | FREQ/§2.2 introduce remote/online services with GPS disabled, but BR-01 says every booking has exactly one of three meeting modes and `bookings.location` is NOT NULL. | Do **not** add a fourth meeting mode. Add `services.is_remote`; for remote bookings `mode` and `location` may be null, travel fee is 0, GPS is disabled, and check-in uses the BR-29 time-based + evidence flow. Physical bookings keep the three-mode rule. | `SCHEMA.md`, API contract |
| OQ-31 | FREQ-9 allows drawn service zones, but `provider_profiles` only has a home point + radius. | Add `service_areas` (provider_id, type `radius / polygon`, center, radius_m, polygon). Keep the profile fields as the default area. | `SCHEMA.md` |
| OQ-32 | FREQ-29 requires recurring bookings and waiting lists, but no tables exist. | Add `recurring_bookings` (rrule/start/end/status) and `waiting_list_entries` (desired range/status). | `SCHEMA.md` |
| OQ-43 | Issue escalation says "manager takes over", but no manager role exists. | Escalate to the administrator or a support lead designated by an admin flag; do not create a `manager` role. | `ROLES-MATRIX.md` |

### 17.3 Money, invoicing and payouts

| ID | Ambiguity | Conservative interpretation used | Resolve in |
|---|---|---|---|
| OQ-08 | `payments.method` includes `card`, but §1.7 says live card processing is deferred; scope says cash + sandbox mobile money. | Implement `cash` and `mobile_money` (sandbox). Keep `card` in the enum but disable it behind a feature flag; no live card integration. | `SCHEMA.md`, feature flags |
| OQ-23 | `payouts` has only owner/amount/status; approval workflow and approver role are unspecified. | Statuses `requested / approved / rejected / paid`; only `administrator` approves (no finance role). Ledger is debited on payout; every action audited. | `SCHEMA.md`, `API-CONTRACT.md` |
| OQ-26 | FREQ-68 requires PDF invoices but the persistence model has no invoice entity. | Add `invoices` (booking_id, payment_id, number, issued_at, subtotal, platform_fee, broker_commission, total, currency, status, pdf_key). Generate the PDF from the booking/payment snapshot. | `SCHEMA.md` |
| OQ-40 | Integer minor units are specified, but fee/commission rounding is not. | Compute in minor units; round half-up per fee/commission; assign any remainder to the provider so `provider_earning + platform_fee + broker_commission = total` exactly (NFR-6). | `SCHEMA.md`, unit tests |
| OQ-41 | Report filters include "location" and platform reports include heat maps, which can expose exact addresses. | Reports and heat maps aggregate to **neighbourhood/area or grid cell**, never exact address. Role scope still applies. | `API-CONTRACT.md`, tests |
| OQ-42 | "Availability today" is timezone-sensitive. | Use provider local timezone, default `Africa/Addis_Ababa` (UTC+3); day boundaries at local midnight. | `platform_settings` |

### 17.4 Work showcase, consent and content

| ID | Ambiguity | Conservative interpretation used | Resolve in |
|---|---|---|---|
| OQ-16 | Verification levels are 0–3, but meanings and badge names are undefined. | Seed: `0=unverified`, `1=ID verified`, `2=skill verified`, `3=trusted/premium`. BR-18 requires level ≥ 1 for `provider_comes`. Badge labels are configurable/admin-managed, not hardcoded. | seeders, `platform_settings` |
| OQ-17 | L-1 uses `responseScore(p)` but never defines it. | Normalised inverse of median first-response time over the last 90 days (0…1); neutral 0.5 when no data. Configurable. | `API-CONTRACT.md`, unit tests |
| OQ-18 | FREQ-21 ranks the work feed by distance, recency, engagement and reputation, but gives no weights. | Start with configurable weights `0.35 distance`, `0.25 recency`, `0.25 engagement`, `0.15 reputation`; document and tune. | `API-CONTRACT.md` |
| OQ-19 | FREQ-63 says "qualifying posts" for the verified-job badge, but does not define qualification. | Badge requires: post linked to a completed booking + granted/limited consent at current media version + safety pass + provider verification ≥ 1. No extra rating threshold unless an admin configures one. | `API-CONTRACT.md`, tests |
| OQ-27 | FREQ-20 says "favorite and follow providers", but the model only has `provider_follows`. | Use one `provider_follows` row with `is_favorite boolean default false`; follow and favourite are independent flags on the same relation. | `SCHEMA.md` |
| OQ-33 | NFR-15/FREQ-84 require Amharic, but the PDF supplies only English category names and no translation catalog. | Seed English names; leave `name_am` and UI strings null/`TODO` until supplied by the product owner. Do not invent official translations. Ship the localization mechanism and English content; flag Amharic content as a dependency. | seeders, `SBMS-IMPLEMENTATION-REPORT.md` |
| OQ-34 | `issues` (problem/safety/no_show/other) and `reports` (user/listing/review/post/comment/consent_withdrawal) overlap. | Keep both: **issue** = support ticket with SLA, assignee, outcome; **report** = incident/content report with status `new / in_review / resolved / dismissed`. A safety report may create/link an issue. | `SCHEMA.md` |
| OQ-46 | Admin can configure notification templates and localization strings, but no default content is supplied. | Seed minimal English templates for OTP, booking, consent, issue and payment; keep them editable. Amharic templates deferred with OQ-33. | seeders |

### 17.5 Communication, safety and reporting

| ID | Ambiguity | Conservative interpretation used | Resolve in |
|---|---|---|---|
| OQ-21 | Risk flags, suspensions, penalty fines and ID/phone blacklist are required by BR-21/BR-27/BR-28 but not modelled. | Add `risk_flags`, `user_suspensions` (with penalty amount/status), and `blacklist_entries` (hashed ID/phone, reason). Never store raw National IDs. | `SCHEMA.md` |
| OQ-22 | BR-25/FREQ-65 require mutual agreement before revealing phone numbers, but no table exists. | Add `contact_share_consents` (booking_id, user_a, user_b, status `pending / agreed / declined`, agreed_at). Both must agree; either can revoke. | `SCHEMA.md` |
| OQ-28 | `messages` references `conversations`, but conversation participants and context are not defined. | Add `conversations` (context_type `booking / issue / post_enquiry`, context_id) and `conversation_participants` (conversation_id, user_id, role). Broker bookings get three participants. | `SCHEMA.md` |
| OQ-29 | SOS is required but no event table exists. | Add `sos_events` (user_id, booking_id, location, status, notified_contacts, created_at, resolved_at). | `SCHEMA.md` |
| OQ-30 | Blocking is required but no table exists. | Add `user_blocks` (blocker_id, blocked_id, created_at), unique pair; hide blocked users from feeds/chat where applicable. | `SCHEMA.md` |
| OQ-35 | NFR-10 allows export/deletion except retained records, but no retention periods are given. | Retain consent, incident and payment records indefinitely for the pilot; anonymise other PII on deletion request while preserving referential integrity. Make retention configurable later. | `platform_settings`, implementation report |
| OQ-36 | Device-bound sessions and optional 2FA have no storage model. | Add `sessions` (refresh token hash, device fingerprint, expiry, revoked_at) and `user_mfa` (TOTP secret encrypted, recovery codes hashed, enabled_at). 2FA method = TOTP; no SMS-2FA invented. | `SCHEMA.md` |
| OQ-37 | The activity log is append-only, but retention and support visibility are unspecified. | Retain for the pilot indefinitely; no update/delete API; support sees only issue/moderation-related entries; admin sees all. | `API-CONTRACT.md` |
| OQ-38 | `notification_preferences.quiet_hours` format is unspecified. | Store JSON `{ "start": "22:00", "end": "07:00", "timezone": "Africa/Addis_Ababa" }`; critical OTP/SOS/safety bypass quiet hours. | `SCHEMA.md` |
| OQ-39 | The booking timeline can be derived from `activity_events`, but ordering/visibility rules are unspecified. | Add `booking_status_history` for ordered, party-visible transitions; keep `activity_events` as the append-only audit source. | `SCHEMA.md` |
| OQ-45 | PDF says calls and messages are routed through the app, but no telephony/SIP integration is named. | Implement in-app chat and masked phone display; do **not** invent PSTN call routing. A "call" action can open the dialler only after mutual consent (BR-25). Flag for future integration. | `API-CONTRACT.md`, implementation report |

### 17.6 Secondary ambiguities folded into implementation

| ID | Ambiguity | Conservative interpretation |
|---|---|---|
| OQ-47 | Booking chat vs. contact masking: can parties chat before confirmation? | Yes, in-app chat is always available for a booking context; phone numbers remain masked until mutual agreement. Exact address stays hidden until confirmation (BR-04). |
| OQ-48 | What counts as "engagement" for feed ranking? | Likes + saves + comments + shares, normalised by post age; messages/bookings count for attribution/reporting, not necessarily feed score. Configurable. |
| OQ-49 | Is a broker allowed to offer services as a provider? | Only if the same account also holds the `provider` role (FREQ-5). The broker role alone manages roster/quotes/bookings on behalf of clients. |
| OQ-50 | Can a company staff member be a booking client? | Yes, if the account also holds `client`. Role checks are additive; the acting context must be explicit in the request. |
| OQ-51 | Are reviews public? | Yes on the provider's public profile; reviewer identity may be masked. Reviews are visible only for completed bookings (BR-08). |
| OQ-52 | What happens to a booking when a consent dispute arises? | The booking remains `completed` or `disputed`; consent withdrawal affects the post, not the booking/payment record. A related report/issue is linked. |
| OQ-53 | Can an admin extend the 30-day posting window? | Yes (BR-14); the extension is a per-booking override with an audit entry. |
| OQ-54 | What is the "response time" shown to clients? | Median first response to booking enquiries over the last 90 days, displayed as a band (e.g. "< 1 h", "1–4 h"); exact algorithm configurable. |

---

## 18. Explicitly Deferred / Out of Scope (PDF-backed)

The following are stated by the PDF as out of scope or deferred. They must appear as **deferred** in the implementation report, not silently dropped.

| Item | PDF reference | Status |
|---|---|---|
| Real-money settlement / live card processing | §1.7, §1.8 | Deferred; sandbox mobile money + cash only |
| National identity-system integration | §1.7, §1.8 | Deferred; document upload + admin review only |
| Government/institutional procurement | §1.8 | Out of scope |
| Physical goods delivery | §1.8 | Out of scope |
| Video calling | §1.8 | Out of scope |
| iOS build | §1.7 | Deferred; Android first |
| Full offline map browsing | §1.7 | Out of scope; drafts/queued actions only |
| Legal/tax marketplace operation | §1.7 | Out of scope |
| AI search assistant / learned matching | §1.7, FREQ-22, CC-6 | Optional/Low priority; may be deferred |
| Live PSTN call routing | §3.4/FREQ-65 | Not specified; in-app chat + masked display only (OQ-45) |

---

## 19. Extraction Acceptance Checklist

This checklist is the Phase 1, Step 1.1 gate.

| Check | Result |
|---|---|
| PDF read in full (93 pages) | ✅ |
| Every FR captured (FREQ-1 … FREQ-85) | ✅ 85/85 |
| Every NFR captured (NFR-1 … NFR-22) | ✅ 22/22 |
| Every business rule captured (BR-01 … BR-29) | ✅ 29/29 |
| Every actor/role captured | ✅ 7/7 |
| Role × function matrix transcribed | ✅ 19 functions × 6 role columns |
| Every entity named in the persistence model captured | ✅ 18 core + 21 supporting |
| Every field given for core tables captured | ✅ |
| Every relationship captured | ✅ |
| Every state machine captured (booking, work post, issue) | ✅ |
| Every workflow captured (consent, check-in, payment, cash enforcement, verification, broker, cancellation, notifications, reporting, hiring, surveys, payouts, risk) | ✅ |
| Every integration captured | ✅ 16 |
| Every screen captured | ✅ 20/20 |
| Every algorithm captured | ✅ 9/9 |
| Ambiguities recorded with conservative interpretation | ✅ 54 questions (OQ-01 … OQ-54) |
| No code written in this step | ✅ |
| No existing endpoint deleted or changed | ✅ |

### 19.1 Source anchors (for re-verification)

| Topic | PDF section / table |
|---|---|
| FRs | §2.3.1, Table 2.3 |
| NFRs | §2.4, Table 2.24 |
| Business rules | §2.3.3, Table 2.18 |
| Actors | §2.3.2.1, Table 2.4 |
| Use cases | §2.3.2.1–2.3.2.2, Tables 2.5–2.17 |
| Booking state machine | §2.3.5, Figure 2.2, Table 2.20 |
| Work post state machine | §2.3.5, Figure 2.3, Table 2.21 |
| Issue state machine | §2.3.5, Figure 2.4, Table 2.22 |
| Logic model | §2.3.9, L-1 … L-9 |
| Persistence model | §3.2.2, Figure 3.5, Tables 3.9–3.27 |
| Access control matrix | §3.4, Table 3.31 |
| Threats/mitigations | §3.4, Table 3.32 |
| Deployment | §3.1.2, Figure 3.3, Table 3.4 |
| Testing evidence | Ch. 5, §5.2–5.6 |
| Scope | §1.8, Table 1.8 |
| Limitations | §1.7 |

---

*End of extraction. Phase 1 deliverables `CURRENT-STATE.md`, `GAP-ANALYSIS.md`, `SCHEMA.md`, `API-CONTRACT.md`, `ROLES-MATRIX.md`, and `MIGRATION-PLAN.md` are complete; Phase 2 follows `MIGRATION-PLAN.md` §14.*
