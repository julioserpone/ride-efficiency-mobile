# Ride Efficiency Mobile — Implementation Plan

> **Repo:** `ride-efficiency-mobile` (Expo SDK 57, React Native, Expo Router, TypeScript)
>
> **Purpose:** Capture Uber/DiDi/InDrive offers, calculate profitability locally, show the verdict in seconds and sync the history with the API. Then: biometrics, security, circles, location, panic, chat, traffic and driving risk.
>
> **Tracking:** `[ ]` pending · `[-]` in progress · `[x]` done · `[!]` blocked. Sizes: S = 1, M = 2, L = 3.

---

## 1. Current state (baseline)

### Implemented
- [x] Expo Router app with tabs: Today, Shifts, Receipts, Stats, Fleet, Profile/Account.
- [x] Login with email/password against `POST /api/v1/auth/token`.
- [x] `AuthProvider` with SecureStore + AES encryption for token/user; session restore.
- [x] API client (`src/lib/api.ts`) with typed errors, timeout and bearer auth.
- [x] Endpoint modules for auth, shifts, invoices, countries, vehicles, ride trips, stats.
- [x] Screens for shifts, receipt upload/OCR review, vehicle list, ride-trip calculator, stats, account, paywall.
- [x] Theme/tokens, i18n, UI components, charts.

### Gaps relevant to the vision
- No local offer OCR.
- No local profitability engine.
- No offer verdict modal/overlay/FAB.
- No offline database/sync queue.
- No offer history/status lifecycle.
- No biometric unlock.
- No 2FA TOTP input.
- No push notifications / device token registration.
- No background location, panic, circles, map, chat, traffic reports or driving-risk capture.
- No automated tests (no Jest/RNTL/Detox).
- No EAS build profiles beyond the base `eas.json`.
- No `gig-economics` integration.

---

## 2. Architecture decisions

1. **Local-first offers.** OCR + profitability + modal happen on-device. API sync is async and retryable.
2. **Offline queue.** SQLite (`expo-sqlite`) is the local source of truth for offers/events/locations until synced.
3. **Idempotency.** Every client record has `client_uuid`; API dedupes.
4. **Profitability parity.** Consume the public **`gig-economics`** npm package (TypeScript port of `julioserpone/gig-economics`), pinned to an exact semver, and pass the shared fixtures.
5. **Native modules require a development build.** ML Kit, overlay, background location, push and biometrics are not available in Expo Go.
6. **Graceful degradation.** If OCR confidence is low or parsing fails, show the manual offer form. If sync fails, keep local data and retry.
7. **Privacy.** Location/chat permissions requested in context; no financial data in family-lite view; biometrics never leave the device.
8. **Feature flags.** Safety/community behind flags so the offer MVP ships first.
9. **Android push first.** FCM ships now; iOS APNs is deferred until Apple Developer enrollment.
10. **Direct-to-S3 media.** For chat and KYC, the app requests a short-lived presigned PUT from the API, uploads bytes straight to the private bucket, then confirms the object key. Playback/preview uses short-lived presigned GET URLs. Media is compressed on-device and size-limited before upload.

---

## 3. Release plan

| Release | Scope | Demo outcome |
| :--- | :--- | :--- |
| **M0** | Foundations: local DB, sync queue, config cache, typed API, `gig-economics`, test setup | App persists offers offline |
| **M1** | Offer MVP: OCR, local calc, verdict modal, history, sync | Driver sees green/amber/red in seconds |
| **M2** | Auth: biometric unlock, 2FA, sessions, password-change reminder | Secure convenient login |
| **M3** | Safety: circles, location, panic, Android push, map | Family/peer safety MVP |
| **M4** | Community: chat audio/image, traffic reports, driving risk | Circle communication + risk |
| **M5** | Identity: document capture (future) | KYC-ready |
| **M6** | Production: EAS production, store submission | Store-ready app |

---

## 4. Epics and tasks

### 4.1 EPIC MOB-FOUND — Foundations

- [ ] **MOB-FOUND-01 (M)** Add `expo-sqlite`; schema migrations for `offers`, `offer_events`, `sync_queue`, `settings`, `locations_cache`.
- [ ] **MOB-FOUND-02 (M)** Sync engine: enqueue, batch, retry with exponential backoff, idempotency by `client_uuid`.
- [ ] **MOB-FOUND-03 (S)** Network awareness; sync on reconnect/foreground.
- [ ] **MOB-FOUND-04 (S)** Cache `GET /profitability/profile` with `calculation_version`; refresh on vehicle/invoice change.
- [ ] **MOB-FOUND-05 (M)** Generate/align TypeScript types from OpenAPI; keep `src/lib/types.ts` as re-export or generated file.
- [ ] **MOB-FOUND-06 (S)** Install and integrate the public **`gig-economics`** npm package; pin an exact semver; update via CI only when the fixture suite passes.
- [ ] **MOB-FOUND-07 (S)** Error taxonomy and telemetry (Sentry free tier or local logging) without PII.
- [ ] **MOB-FOUND-08 (S)** Feature flag reader from `/sync/config`.
- [ ] **MOB-FOUND-09 (S)** Test setup: Jest + React Native Testing Library + fixtures.

The API does not expose `/sync/config` yet. MOB-CAP-01 uses a local build-time flag, disabled
by default; remote flag loading remains part of MOB-FOUND-08.

**Acceptance:** app works offline; queued offers sync when online; duplicate retries do not create duplicates server-side; `gig-economics` is consumed from a pinned version.

---

### 4.2 EPIC MOB-OFFER — Offer MVP (highest priority)

#### Profitability engine
- [ ] **MOB-OFFER-01 (L)** Implement the offer flow using `gig-economics`: fare, commission, energy, depreciation, deadhead, other costs, target profit/km, verdict, break-even.
- [ ] **MOB-OFFER-02 (M)** Fixture runner against `shared/profitability-fixtures/v1/*.json`; CI fails on drift.
- [ ] **MOB-OFFER-03 (S)** Decimal-safe math (avoid float errors); explicit currency/units.

#### Capture & OCR
- [ ] **MOB-OFFER-04 (L)** On-device OCR (ML Kit Text Recognition / iOS Vision) via development build; image preprocessing.
- [ ] **MOB-OFFER-05 (L)** Platform parsers: Uber, DiDi, InDrive; extract fare, distance, duration, pickup distance, surge/tip when present.
- [ ] **MOB-OFFER-06 (M)** Confidence scoring + field-level fallback; manual correction UI.
- [ ] **MOB-OFFER-07 (M)** Capture entry points: manual form, screenshot/share extension, camera.
- [ ] **MOB-OFFER-08 (L)** Android floating overlay/FAB with `SYSTEM_ALERT_WINDOW`, gesture handler + Reanimated snap-to-edge.
- [ ] **MOB-OFFER-09 (L)** iOS strategy: Share Extension / screenshot detection / Live Activity fallback; document limitations.
- [ ] **MOB-OFFER-10 (M)** Verdict modal: green/amber/red, net profit, break-even fare, cost breakdown, accept/reject.

#### Lifecycle & history
- [ ] **MOB-OFFER-11 (M)** Offer state machine in UI: received → evaluated → accepted/rejected → completed/cancelled.
- [ ] **MOB-OFFER-12 (M)** Offer history screen with filters (platform, status, date), detail view.
- [ ] **MOB-OFFER-13 (S)** Daily summary: offers received/accepted/rejected/completed + profit.
- [ ] **MOB-OFFER-14 (M)** Sync offers + events to `POST /ride-offers/sync`; reconcile server verdict.
- [ ] **MOB-OFFER-15 (S)** Link completed offer to ride-trip form (actual distance/fare).
- [ ] **MOB-OFFER-16 (S)** Manual offer entry when OCR fails.

**Acceptance:** driver captures an offer and sees a verdict in < 1 s on a mid-range device; history survives offline; server receives every offer/event exactly once.

---

### 4.3 EPIC MOB-AUTH — Biometrics and account security

- [ ] **MOB-AUTH-01 (M)** Biometric unlock with `expo-local-authentication` (Face ID/Touch ID/fingerprint) gating secure token access.
- [ ] **MOB-AUTH-02 (M)** 2FA TOTP input at login when enabled; recovery code flow (API uses `pragmarx/google2fa`).
- [ ] **MOB-AUTH-03 (S)** Session/device list + revoke from account screen.
- [ ] **MOB-AUTH-04 (M)** Password change + rotation reminder (6 months, reminder only).
- [ ] **MOB-AUTH-05 (S)** Re-auth before sensitive actions (change password, disable 2FA, revoke sessions).
- [ ] **MOB-AUTH-06 (S)** Secure storage hardening: no token in AsyncStorage on native, clear on logout/401.
- [ ] **MOB-AUTH-07 (S, optional)** Passkey/WebAuthn support if the API enables it.

**Acceptance:** biometrics unlock the stored session; password remains a fallback; 2FA works when enabled; sessions revocable; rotation is a reminder.

---

### 4.4 EPIC MOB-SAFETY — Circles, location, panic

- [ ] **MOB-SAFE-01 (M)** Location permissions onboarding (while using / always) with rationale.
- [ ] **MOB-SAFE-02 (M)** Background location tracking (`expo-location` + `expo-task-manager`) with batching and battery limits.
- [ ] **MOB-SAFE-03 (S)** Shift state detection: in_route / idle / on_break.
- [ ] **MOB-SAFE-04 (M)** Circles screens: list, create, join by code/link, members, roles.
- [ ] **MOB-SAFE-05 (M)** Map view (MapLibre/MapKit/Google Maps) with circle members.
- [ ] **MOB-SAFE-06 (M)** Panic button: confirm, send, cancel, status; rate limit handling.
- [ ] **MOB-SAFE-07 (M)** **Android FCM** push registration via `expo-notifications`; token upload; foreground/background handling.
- [ ] **MOB-SAFE-08 (S)** iOS APNs registration task **blocked** until Apple Developer enrollment.
- [ ] **MOB-SAFE-09 (S)** Family-lite view: position + shift state only; never financial data.
- [ ] **MOB-SAFE-10 (M)** Nearby alerts and traffic reports on map (PostGIS-backed API).
- [ ] **MOB-SAFE-11 (S)** Deep links for alerts/messages.

**Acceptance:** a peer receives Android panic push; family sees position/state only; tracking respects battery/retention policy.

---

### 4.5 EPIC MOB-CHAT — Circle communication

- [ ] **MOB-CHAT-01 (M)** Chat list + conversation screen; pagination and realtime updates.
- [ ] **MOB-CHAT-02 (M)** Text messages with optimistic send and retry.
- [ ] **MOB-CHAT-03 (M)** Audio recording/playback (`expo-audio`/`expo-av`): compress, request presigned PUT, upload directly to private S3, confirm the object key, stream via presigned GET.
- [ ] **MOB-CHAT-04 (M)** Image picker/camera: compress to the size limit, request presigned PUT, upload directly to private S3, confirm the object key, preview via presigned GET.
- [ ] **MOB-CHAT-05 (S)** Upload retry/resume and orphan cleanup when the app closes mid-upload.
- [ ] **MOB-CHAT-06 (S)** Push notification for new messages; mute per circle.
- [ ] **MOB-CHAT-07 (S)** Report message / block user.

**Acceptance:** text/audio/image messages send and render; offline sends retry; Android push works when the app is backgrounded.

---

### 4.6 EPIC MOB-RISK — Driving risk

- [ ] **MOB-RISK-01 (M)** Capture speed via location; detect speeding threshold.
- [ ] **MOB-RISK-02 (M)** Detect distraction/harsh braking using device sensors (`expo-sensors`) with calibration.
- [ ] **MOB-RISK-03 (S)** Batch upload derived events (no raw sensor streams).
- [ ] **MOB-RISK-04 (S)** Risk summary per shift; optional peer alert for high severity.
- [ ] **MOB-RISK-05 (S)** Privacy controls and opt-out.

**Acceptance:** events are derived, uploaded in batch, and visible in the driver’s risk summary.

---

### 4.7 EPIC MOB-TRAFFIC — Road reports

- [ ] **MOB-TRAFFIC-01 (M)** Create report: jam, closure, accident, hazard; location + description.
- [ ] **MOB-TRAFFIC-02 (S)** Nearby reports on map with expiry (PostGIS-backed API).
- [ ] **MOB-TRAFFIC-03 (S)** Confirm/resolve report.
- [ ] **MOB-TRAFFIC-04 (S)** Push to circle when a report is relevant.

---

### 4.8 EPIC MOB-IDENTITY — Verification (future)

- [ ] **MOB-ID-01 (L)** Document capture front/back + selfie with liveness hints.
- [ ] **MOB-ID-02 (M)** Presigned upload to the private `kyc/` prefix with progress, status and retry; short-lived preview only through the API.
- [ ] **MOB-ID-03 (S)** Consent and privacy copy.
- [ ] **MOB-ID-04 (S)** Eligibility status display.

---

### 4.9 EPIC MOB-PLATFORM — Build, release and compliance

- [ ] **MOB-PLAT-01 (M)** EAS build profiles: development (dev client), preview, production.
- [ ] **MOB-PLAT-02 (M)** Native config: permissions (camera, location, overlay, notifications), iOS usage strings, Android foreground service.
- [ ] **MOB-PLAT-03 (S)** OTA updates via EAS Update; versioning strategy.
- [ ] **MOB-PLAT-04 (S)** Deep links/scheme for alerts, invites, messages.
- [ ] **MOB-PLAT-05 (S)** App Store/Play compliance review: overlay, screen capture, background location, privacy manifest.
- [ ] **MOB-PLAT-06 (S)** Crash/error reporting without PII.
- [ ] **MOB-PLAT-07 (S)** Performance budget: cold start, offer verdict latency, battery.
- [ ] **MOB-PLAT-08 (S)** iOS push entitlement/config **blocked** until Apple Developer enrollment.

**Acceptance:** dev/preview builds installable; permissions declared; store review risks documented; Android push works; iOS push deferred.

---

### 4.10 EPIC MOB-QA — Testing

- [ ] **MOB-QA-01 (M)** Jest + RNTL unit tests for engine, parsers, sync queue.
- [ ] **MOB-QA-02 (M)** Parity tests against shared fixtures in CI.
- [ ] **MOB-QA-03 (M)** E2E smoke with Maestro or Detox: login → offer → verdict → sync → history.
- [ ] **MOB-QA-04 (S)** Offline/retry tests (network toggle).
- [ ] **MOB-QA-05 (S)** Device matrix: low-end Android, iPhone.
- [ ] **MOB-QA-06 (S)** Battery/location soak test.

---

## 5. Dependencies on API

| Mobile need | API dependency |
| :--- | :--- |
| Local profit config | `GET /profitability/profile` |
| Offer sync | `POST /ride-offers/sync` |
| History/funnel | `GET /ride-offers`, `/summary/daily` |
| 2FA | TOTP endpoints (`pragmarx/google2fa`) |
| Sessions | session list/revoke |
| Circles | circles/members/invites |
| Location | `POST /locations`, `GET /circles/{id}/locations` (PostGIS) |
| Panic | `POST /driver-alerts`, Android FCM push |
| Chat | messages + presigned S3 upload/read + Reverb |
| Traffic | traffic reports endpoints (PostGIS) |
| Risk | driving events endpoint |
| KYC | identity endpoints + presigned upload to the private `kyc/` prefix |

---

## 6. Acceptance criteria for R1 (Offer MVP)

- [ ] Local DB persists offers/events offline.
- [ ] `gig-economics` is installed, pinned and passes shared fixtures.
- [ ] OCR extracts fare/distance/duration for at least Uber, DiDi and InDrive test screenshots.
- [ ] Local engine matches API fixtures 100%.
- [ ] Verdict modal shows in < 1 s after capture.
- [ ] Accept/reject updates local state immediately.
- [ ] Sync retries safely and creates no duplicates.
- [ ] History and daily summary render from local + server data.
- [ ] Lint, typecheck and tests pass.
