# Huduma Hub

A real-time, offline-first digital citizen service platform for **Kenya Huduma Centres**. Built with a channel-based workspace inspired by Discord, Huduma Hub connects citizens directly to government agency desks in private inquiry rooms alongside `#general`, custom centre chatrooms, Huduma Centre events with RSVPs, printable counter QR posters, department desk management, and an Administrator Console.

---

## Key Features

### Real-Time Service Rooms, Direct Messages, Events & Desk Triage
- **`#general`, Custom Chatrooms, Direct Messages & Private Desk Inquiries**:
  - `#general` serves as the public centre-wide reception lobby.
  - Administrators and authorized managers can create **custom centre chatrooms** (public or private) and add/remove room members from `/admin/chatrooms`.
  - Each department desk hosts private 1-on-1 inquiry threads with full queue triage (`claim`, `take over` via Client Profile, `release`, `reassign`, priority ordering, stage lanes, and cross-desk transfers).
  - Citizens can also start private 1-on-1 **Direct Messages** (`/dm`, `/dm/$conversationId`) when enabled by the centre.
- **Huduma Centre Events, RSVPs, Sponsors & Interactive Polls**:
  - Administrators and authorized managers create and manage outreach/service events from `/admin/events` (`/events` & `/events/$eventId` for public/citizen viewing) and partner sponsor placements from `/admin/sponsors` & `/partner`.
  - Events appear as rich cards inside chat alongside a dedicated **Event details side-sheet/panel** with RSVP tracking (`going` / `interested`) and announcement posts.
  - Interactive **Poll composer & voting cards** enable quick citizen feedback and service ratings.
- **Cursor-Paginated History, Pinned Messages & Context Menus**:
  - Channels load messages in bounded pages (`limit=60`, `before` cursor) with a **Load earlier messages** control that preserves scroll position as older messages load.
  - Administrators and authorized managers can **pin or unpin messages** in `#general` and chatrooms; pinned messages remain accessible regardless of message history depth.
- **Live WebSocket Updates**: Instant message delivery, edits, deletions, reactions, typing indicators, debounced delta online presence (`presence:delta`), and live inquiry/triage/data-access/department/event/config synchronization.
- **Dual Identity for Department Officers**: Department officers reply using their official **Department Desk** identity in private inquiry threads and can toggle between department and personal handles in `#general` and chatrooms.
- **Multimedia, Bundled Image Galleries, Voice Notes, Link Previews & Face/OCR Verification**:
  - Upload up to 10 attachments per message (images, videos, PDFs, Word documents, CSV/text files). The total upload size limit defaults to **5 MB** and can be configured between **1 MB and 100 MB** in **Admin Console → Settings**.
  - Multiple images sent in a single message bundle cleanly into an interactive grid and open in an animated lightbox gallery.
  - Record and send in-browser voice notes with an inline audio player.
  - Automatic external URL detection with server-fetched link previews and signed media URLs.
  - Built-in **Face Capture & Liveness/Biometrics Verification** (`@vladmandic/human`) and **National ID OCR** (`tesseract.js` + `sharp`) for secure identity verification.

### Offline-First PWA & Notifications
- **Installable Progressive Web App**: Powered by Vite PWA & Workbox (`src/sw.ts`) with install prompt support on desktop and mobile plus Web Share Target support (`/share-target`).
- **IndexedDB Caching & Outbox Sync**: Channels and recent message histories are cached locally in IndexedDB; messages composed offline are queued and automatically sent when connectivity returns.
- **Web Push & Email Alerts**: Browser push notifications (VAPID) and SMTP email notifications for inquiry replies, data access alerts, broadcasts, and events, plus toggleable in-app alert sounds.

### Roles, Privacy Controls & Security
- **Four User Roles & Granular Manager Permissions**:
  - **Citizen (`citizen`)**: Joins departments, chats in `#general`, public/joined chatrooms, direct messages, and private department inquiry threads, RSVPs to events, manages verifications/privacy/security, revokes active desk data access grants, and submits phone number change or personal data export requests.
  - **Department Officer (`department`)**: Claims and handles assigned citizen inquiries in their department room, toggles inquiry status (`open`/`resolved`), manages queue priority/notes/transfers, requests time-limited PII access, edits desk info/rules, and manages co-managers for their desk.
  - **Manager (`manager`)**: Delegated centre managers with granular permission rights (overview, communications moderation, department approvals, custom chatrooms, events, sponsor management, user/verification/phone management, broadcasts, posters, centre settings) or read-only monitor mode.
  - **Primary Administrator (`admin`)**: Full centre ownership, manager permission assignment, department creation/approvals, full verification/photo management & revocation in **Edit Account**, database backup management, upload size limits, SMTP/VAPID setup, and branding.
- **Purpose-Bound Citizen Data Access Governance (Kenya DPA Compliance)**:
  - Citizen PII (email, phone, location, National ID details/scans, enrolled face photos, and live captures) is hidden by default behind masked values until an officer submits an audited access request.
  - **Single-Use Face Photo Access**: Face photo grants allow strictly **1 photo view** (**View once** in Client Profile — no auto-loaded thumbnails), after which the server atomically revokes the grant.
  - **30-Minute Automatic Expiration & Case Lifecycle Revocation**: All temporary data access grants automatically expire and revoke after **30 minutes**, and active grants revoke immediately when an inquiry is resolved, released back to the queue, reassigned to another officer, or transferred.
  - **4-Hour Cooldown Between Requests**: Enforces a 4-hour server-side timeout between approved data access requests per desk and citizen across all scopes.
  - **Watermarked Previews, PII Unmask Logging & Citizen Instant Revoke**: Verification photo previews overlay viewer/desk/timestamp watermarks with right-click/drag protection; revealing masked PII logs an audit entry and auto-hides on expiry or inquiry switch; citizens can view active grants and click **Revoke access** in **Settings → Privacy**.
- **Hardened API & Storage**:
  - Scrypt password hashing, DB-backed revocable single-device sessions, device/face challenge 2FA, and single-use recovery codes.
  - AES-256-GCM encryption at rest for sensitive fields and uploaded identity documents/face captures.
  - Per-session/IP rate limiting on global API routes, authentication/recovery endpoints, and message uploads/link previews.
  - Strict path confinement and time-limited HMAC signatures on uploaded media URLs.

### Printable QR Posters, Public Directory & Multi-Theme Customization
- **Public Centre Landing Page (`/centre`) & Directory**: Lists active departments, public chatrooms, and upcoming events with search, floor/wing filters, service hours, counter numbers, and public check-in links.
- **Department Public Pages (`/departments/:slug`)**: Displays agency services, counter placement, contact lines, rules, and one-click join.
- **QR Poster Studio (`/poster` & `/poster/edit`)**: Generates print-ready and PNG-exportable QR posters for the main Huduma Centre entrance and individual service counters.
- **Adaptive Multi-Theme Engine**: Switch instantly between Paper, Sage, Slate, Sand, Light, and Dark visual themes.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4 |
| **Routing & Data** | TanStack Router, TanStack Query, TanStack Table |
| **Motion & UI** | Motion (`motion/react`), Lucide React, Canvas Confetti |
| **Offline & PWA** | `vite-plugin-pwa`, Workbox, IndexedDB (`idb`), Web Push |
| **Backend** | Node.js 22.18+, Express 4, `ws` WebSockets, Multer, `@vladmandic/human` (WASM biometrics), `tesseract.js` + `sharp` (ID OCR) |
| **Databases** | Dual-engine: **SQLite** (WAL/mmap tuned, online backup) or **PostgreSQL** (pooled) via Drizzle ORM |
| **Media Storage** | Encrypted local disk or **S3-compatible object storage** (AWS S3, Cloudflare R2, GCS S3-interop, MinIO) |
| **Email & QR** | Nodemailer (SMTP), Web Push (VAPID), `qrcode` |

---

## Application Routes

| Route | Access | Purpose |
| --- | --- | --- |
| `/` | Public | Smart redirect to `#general` (if signed in), `/centre`, or `/info` (first-time setup) |
| `/info` | Public | Platform overview and first-run entry point |
| `/centre` | Public | Public Huduma Centre directory, events, sponsors, service hours, and check-in link |
| `/departments`, `/departments/$slug` | Public | Searchable departments index and public department profile with rules & join action |
| `/events`, `/events/$eventId` | Public | Upcoming Huduma Centre events directory, event details, and RSVP view |
| `/partners/$slug`, `/partner` | Public / Partner | Public sponsor pages and partner campaign/analytics portal |
| `/login` | Public | Sign in (password or quick passcode), 2FA challenge, password recovery, and first-run centre setup |
| `/register` | Public | Citizen registration (with face/department onboarding) or Department Desk registration |
| `/channels/$channelId` | Authenticated | Real-time chat workspace (`general`, custom chatroom slug, or department slug) |
| `/dm`, `/dm/$conversationId` | Authenticated | Private 1-on-1 Direct Messages workspace |
| `/channels/$channelId/rules` | Authenticated | View or edit room rules and service description |
| `/chatrooms/$roomId/members` | Authenticated | View and manage custom chatroom membership |
| `/settings`, `/settings/national-id`, `/settings/delete-account` | Authenticated | Profile, National ID verification, Face ID, department access revocation, data export, alerts & account security |
| `/department-settings` | Dept / Admin | Edit desk identity, counter/floor placement, logo, and add/remove department managers |
| `/admin`, `/admin/*` | Admin / Manager | Admin Console (Dashboard, Messages, Desks, Chatrooms, Events, Broadcasts, Posters, Users & Edit Account verifications, Verifications Queue, Audit Log, Sponsors, Centre/Delivery/Privacy/Database Settings) |
| `/poster`, `/poster/edit` | Authenticated | Printable & PNG-exportable QR posters and layout customizer for centre or desk counters |
| `/privacy`, `/terms` | Public | Privacy Policy and Terms & Conditions |

---

## Project Structure

```text
.
├── server.ts                  # Express server, REST API routes, biometrics/OCR pipelines, data-access lifecycle, graceful shutdown
├── server/
│   ├── auth.ts                # Scrypt hashing, DB sessions, device/face 2FA, signed URLs, RBAC middleware
│   ├── biometrics.ts          # @vladmandic/human face detection, embeddings, match & liveness verification
│   ├── id-ocr.ts              # tesseract.js + sharp National ID OCR verification helpers
│   ├── event-reminders.ts     # Scheduled background reminder notifications for centre events
│   ├── sponsorsRoutes.ts      # Partner portal, sponsor campaigns & analytics REST routes
│   ├── link-preview.ts        # Safe external URL metadata fetcher for chat link previews
│   ├── notifications.ts       # Nodemailer SMTP & VAPID Web Push delivery helpers
│   ├── rate-limit.ts          # Bounded sliding-window rate limiters for API, auth, and uploads
│   ├── storage.ts             # Encrypted local disk & zero-dependency SigV4 S3-compatible object storage
│   ├── web-intel.ts           # Department lookup and safe remote logo/live-guide helpers
│   └── ws.ts                  # WebSocket server (/ws) with delta presence, DM, triage & data-access fan-out
├── migrations/                # Versioned SQL migrations & README.md (auto-applied on server startup)
├── src/
│   ├── App.tsx                # TanStack Router route tree & global providers
│   ├── main.tsx               # React entry point & Service Worker registration
│   ├── sw.ts                  # Custom Workbox Service Worker + Web Push + share-target handlers
│   ├── index.css              # Tailwind CSS v4 entry & theme tokens
│   ├── db/
│   │   ├── driver.ts          # Automatic SQLite / PostgreSQL engine detection
│   │   ├── index.ts           # Engine init, migration invocation, SQLite/PostgreSQL pool tuning, close hook
│   │   ├── migrator.ts        # Dual-driver SQL migration runner (schema_migrations + checksums)
│   │   ├── migrate.ts         # CLI entrypoint for applying or inspecting migrations
│   │   ├── schema.ts          # Active Drizzle schema barrel export
│   │   ├── schema.sqlite.ts   # SQLite Drizzle ORM schema
│   │   └── schema.pg.ts       # PostgreSQL Drizzle ORM schema
│   ├── data/
│   │   └── hudumaCentres.ts   # Directory of Kenya Huduma Centres, counties, and street addresses
│   ├── context/
│   │   ├── HudumaContext.tsx  # Auth session, WebSocket delta sync, theme, online state, unread counts
│   │   └── ToastContext.tsx   # Global alert/warning toast notification state
│   ├── lib/                   # Typed API client, IndexedDB offline cache, phone/password/permissions/poster helpers
│   ├── components/            # Reusable UI, avatars, multi-image gallery, verification inspector, desk workbench, dialogs
│   └── pages/                 # Route page components (Workspace, DM, Settings, Admin Console, Public Directory, Partner Portal)
├── deploy/
│   └── nginx.conf             # Production Nginx reverse proxy (WebSockets, sticky upstream, 105M upload limit)
├── scripts/
│   ├── start-prod.mjs         # Supervised production launcher (validates Node 22+, builds dist/ if missing, runs server.ts)
│   ├── start.sh               # Linux/macOS quick-start script
│   ├── start.bat              # Windows quick-start script
│   └── generate-pwa-icons.mjs # Script to regenerate PWA icon assets
├── Dockerfile                 # Multi-stage Node 22 Alpine container image
├── docker-compose.yml         # Single-node SQLite or profiled PostgreSQL + S3 deployment
├── SELF_HOSTING.md            # Docker, PostgreSQL, S3, Windows, Linux systemd, macOS & scaling guide
└── .env.example               # Environment variable template
```

---

## How to Run & Build

### Prerequisites
- **Node.js 22.18+** and **npm** (runs `server.ts` natively with TypeScript type-stripping and builds the Vite PWA bundle)
- **C/C++ build tools** *(only if prebuilt `better-sqlite3` / `sharp` native bindings are unavailable for your platform)*

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment (Optional)
Copy `.env.example` to `.env` if you want to customize ports, switch to PostgreSQL, configure S3 storage, or set split-origin frontend options:
```bash
cp .env.example .env
```
By default (`DB_DRIVER=auto`, `STORAGE_DRIVER=auto`), the server binds port `3000`, creates `huduma.db` and `uploads/` automatically, and persists generated `SESSION_SECRET` / `ENCRYPTION_KEY` values in the database if none are provided.

---

### Running in Development
```bash
npm run dev
```
Runs `tsx server.ts`, mounting Vite's dev middleware alongside the Express API, biometrics/OCR workers, and WebSocket server on **`http://localhost:3000`**.

---

### Building & Running in Production

#### Type-Check & Build Frontend (`dist/`)
```bash
# Verify TypeScript types
npm run lint

# Build the React PWA bundle into dist/
npm run build
```

#### Option A — Direct Node.js Production Server
```bash
npm run build
npm run start
```
Serves the prebuilt React PWA (`dist/`), REST API, media/OCR/face verification routes, and WebSockets on **`http://localhost:3000`**.

#### Option B — Supervised Production Launcher (`start:prod`)
```bash
npm run start:prod
```
`scripts/start-prod.mjs` verifies Node.js compatibility (`>= 22.6`, native `node server.ts` on `>= 22.18`), creates `.env` from `.env.example` if missing, builds `dist/` if missing, and forwards shutdown signals cleanly to `server.ts`.

### Quick Command Reference

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Node.js API/WS + Vite dev middleware on port `3000` |
| `npm run lint` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm run build` | Build production React PWA into `dist/` |
| `npm run start` | Start Node.js production server (`node server.ts`, requires `npm run build` first) |
| `npm run start:prod` | Supervised production runner (auto-creates `.env`, builds `dist/` if needed, runs `server.ts`) |
| `npm run migrate` | Apply pending database migrations manually (also runs automatically on server startup) |
| `npm run migrate:status` | Inspect applied and pending migrations in `migrations/` |
| `npm run preview` | Preview the built `dist/` bundle statically |

---

## First-Time Setup Workflow

When starting with an empty database (no administrator account yet):
1. Open **`http://localhost:3000`** — you will be guided to the setup flow (`/login` first-run setup).
2. **Step 1 — Huduma Centre**: Select your Huduma Centre location (auto-fills centre name and location across Kenya counties) and configure contact details and service hours.
3. **Step 2 — Emblem**: Optionally upload or drag-and-drop your centre's official emblem.
4. **Step 3 — Primary Administrator**: Create the primary `admin` account and save the generated single-use recovery codes.
5. Once live, manage service desks from **Admin Console → Desks**, custom chatrooms from **`/admin/chatrooms`**, events from **`/admin/events`**, and media upload limits (`1–100 MB`) from **Admin Console → Settings**.

---

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP and WebSocket listening port |
| `HOST` | `0.0.0.0` | Network interface to bind |
| `DB_DRIVER` | `auto` | `auto`, `sqlite`, or `postgres` (`auto` selects PostgreSQL if `DATABASE_URL` or `PGHOST`/`SQL_HOST` is set) |
| `DATA_DIR` | *(project root)* | Base directory for SQLite `huduma.db` and local `uploads/` (recommended: `./data` or `/app/data`) |
| `DB_PATH` | `<DATA_DIR>/huduma.db` | Explicit SQLite database file path override |
| `DATABASE_URL` | *(blank)* | PostgreSQL connection string (used when `DB_DRIVER=auto` or `postgres`) |
| `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`, `PGSSL` | `5432` | Individual PostgreSQL connection parameters (`SQL_*` aliases also supported) |
| `PG_POOL_MAX`, `PG_POOL_MIN`, `PG_STATEMENT_TIMEOUT_MS` | `25` / `2` / `15000` | PostgreSQL pool bounds and per-query timeout (ms) |
| `MAX_WS_CONNECTIONS` | `5000` | Maximum concurrent WebSocket connections per server process |
| `STORAGE_DRIVER` | `auto` | `auto`, `local`, or `s3` (`auto` enables S3 when `S3_BUCKET` & keys are configured) |
| `UPLOADS_DIR` | `<DATA_DIR>/uploads` | Override path for local file uploads when `STORAGE_DRIVER=local` |
| `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE`, `S3_KEY_PREFIX` | `us-east-1` / `huduma` | S3-compatible object storage credentials (AWS S3, Cloudflare R2, GCS S3-interop, MinIO) |
| `SESSION_SECRET` | *(auto-generated)* | Secret key for signing tokens and upload URLs (required to match across scaled replicas) |
| `ENCRYPTION_KEY` | *(auto-generated)* | Secret key for AES-256-GCM encryption of sensitive fields and local storage files at rest |
| `ADMIN_PASSCODE` | *(blank)* | Optional passcode required to claim the initial administrator account |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | `587` | Optional SMTP credentials for email notifications & password resets |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | *(blank)* | Optional Web Push VAPID keys |
| `VITE_API_BASE_URL` | *(blank)* | Optional split-origin backend URL embedded at frontend build time (leave blank for same-origin deployment) |

> **Note:** SMTP settings, VAPID keys, and the chat multimedia upload limit (`1–100 MB`) can also be configured at runtime inside **Admin Console → Settings** without editing `.env`.

---

## Production & Self-Hosting

### Docker Compose (Single-Node SQLite)
```bash
docker compose up -d --build
```
All SQLite data and local uploads persist in `./data`.

### Docker Compose with PostgreSQL Profile
```bash
DATABASE_URL=postgres://huduma:huduma_secret@postgres:5432/huduma_hub \
  docker compose --profile postgres up -d --build
```

### Node.js Production Runner
```bash
npm install
npm run start:prod
```
For complete deployment, PostgreSQL/S3 configuration, scaling behind Nginx (`deploy/nginx.conf`), `systemd`, Windows, macOS, and backup instructions, see **[SELF_HOSTING.md](./SELF_HOSTING.md)**.

### Health Check
- `GET /api/health` runs a live database ping (`pingDatabase()`) and returns `{"ok":true,"service":"huduma-hub","storage":"local"|"s3"}` (HTTP `503` if the database is unreachable).

---

## API & WebSocket Overview

- **WebSocket**: `ws(s)://<host>/ws` — Authenticates session and broadcasts `presence:update`, `presence:delta`, `message:created`, `message:updated`, `message:deleted`, `reaction:updated`, `typing:start`, `typing:stop`, `dm:*`, `inquiry:status`, `inquiry:triage`, `face-verification:updated`, `dept-data-access:updated`, `department:updated`, `event:updated`, `phone-change:updated`, and `config:updated`.
- **Auth, Privacy & Verifications (`/api/auth/*`, `/api/faces/*`, `/api/id-docs/*`)**: Bootstrap status, admin setup, citizen/department registration, login (password & quick passcode), device & biometric 2FA, recovery codes, National ID OCR & face enrollment, personal data export requests, citizen self-service department data access listing/revocation (`/api/auth/me/data-access`), authenticated single-use face image & ID image serving, and account deletion.
- **Channels, Inquiries, Direct Messages & Events (`/api/channels/*`, `/api/dm/*`, `/api/messages/*`, `/api/events/*`, `/api/link-preview`)**: Channel/chatroom listing, inquiry queue claim/takeover/release/transfer triage, time-limited & single-use department data access requests (30-min auto-revoke & 4-hour cooldown), PII reveal auditing, cursor-paginated messages, polls, pinned messages, multipart media/voice uploads, direct messages, event RSVPs, and link previews.
- **Admin, Sponsors & Management (`/api/admin/*`, `/api/departments/:slug/*`, `/api/sponsors/*`, `/api/posters/config`)**: Admin overview KPIs, user & full verification/photo/device/session management, compliance audit log (`/api/admin/compliance-audit`), department approvals/creation, custom chatrooms, events, sponsor campaigns & partner portal, multi-manager permissions, announcements broadcast, branding, upload limits, SMTP/VAPID config, database backups, and QR poster layouts.
