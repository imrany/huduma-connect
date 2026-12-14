# Huduma Hub

A real-time, offline-first digital citizen service platform for **Kenya Huduma Centres**. Built with a channel-based workspace inspired by Discord, Huduma Hub connects citizens directly to government agency desks in private 1-on-1 inquiry threads alongside `#general`, custom centre chatrooms, in-chat polls, Huduma Centre events with RSVP & invite management, printable counter QR posters, department desk triage, National ID OCR & optional face verification, OS media sharing, and a multi-page Administrator Console.

---

## Key Features

### Real-Time Service Rooms, Polls, Events & Messaging
- **`#general`, Custom Chatrooms & Private Desk Inquiries**:
  - `#general` serves as the public centre-wide reception lobby.
  - Administrators and authorized managers can create **custom centre chatrooms** (public or private) and manage room membership from `/admin/chatrooms` and `/chatrooms/:roomId/members`.
  - Each department desk hosts private 1-on-1 inquiry threads isolated strictly to the citizen and that department's officers.
- **Department Desk Workbench & Triage**:
  - Officers manage citizen threads inside a collapsible desk workbench (`src/components/chat/DepartmentDeskWorkbench.tsx`) with queue lanes (`intake`, `triage`, `processing`, `ready_collection`, `escalated`), ticket statuses (`open`, `in_progress`, `waiting_citizen`, `escalated`, `resolved`), priority levels (`urgent`, `high`, `normal`, `low`), officer claiming/assignment, cross-department transfers, and internal triage updates.
  - Department officers reply under their official **Department Desk** identity in private inquiry threads and can toggle between department and personal handles in `#general` and chatrooms.
- **In-Chat Polls (`#general` & Custom Chatrooms)**:
  - Create interactive single-choice or multi-select polls with optional closing deadlines (`PollComposerDialog` & `PollCard`), real-time WebSocket vote tally updates (`poll:updated`), voter inspection, inline editing, and close/reopen controls.
- **Huduma Centre Events, Public Event Pages & Attendee Management**:
  - Dedicated public event directory (`/events`) and event detail pages (`/events/:eventId`) alongside the in-workspace Events view, category/search filters, live capacity bars, `Going` RSVPs, and `.ics` calendar downloads.
  - Administrators and authorized managers schedule events with a live citizen preview (`/admin/events/new`), manage events (`/admin/events`), and run full **Attendee Roster & Invite Management** (`/admin/events/:eventId/rsvps`)—filtering verified/staff/citizen attendees, inviting users directly, revoking single or bulk RSVPs with optional reasons and Push/Email notifications, and exporting CSV rosters.
- **Cursor-Paginated History & Pinned Messages**:
  - Channels load messages in bounded pages (`limit=60`, `before` cursor) with a **Load earlier messages** control that preserves scroll position as older messages load.
  - Administrators, managers, and room leads can **pin or unpin messages** in `#general` and chatrooms; pinned messages remain accessible regardless of message history depth.
- **Live WebSocket Updates**: Instant message delivery, edits, deletions, reactions, polls, typing indicators, active-app presence tracking (`presence:state` / `presence:delta`), inquiry triage, and live department/event/verification/config synchronization.
- **Multimedia, Bundled Image Galleries, Voice Notes & Link Previews**:
  - Upload up to 10 attachments per message (images, videos, PDFs, Word documents, CSV/text files). The total upload size limit defaults to **5 MB** and can be configured between **1 MB and 100 MB** in **Admin Console → Delivery & alerts** (`/admin/settings/delivery`).
  - Multiple images sent in a single message bundle cleanly into an interactive grid and open in an animated lightbox gallery.
  - Record and send in-browser voice notes with an inline audio player.
  - Automatic external URL detection with server-fetched link previews and time-limited HMAC-signed media URLs.

### Offline-First PWA, OS Share Target & Role-Based Web Push
- **Installable Progressive Web App & Outbox Sync**:
  - Powered by Vite PWA & Workbox (`src/sw.ts`) with install prompts on desktop and mobile.
  - Channels and recent message histories are cached locally in IndexedDB; messages composed offline are queued and automatically sent when connectivity returns.
- **OS Web Share Target (`/share-target`)**:
  - Installed PWAs register as a system share target (`share_target` in `manifest.json`), accepting photos, videos, audio clips, PDFs, Word documents, CSV/text files, titles, and URLs shared directly from WhatsApp, Gallery, Files, or browsers. The Service Worker stores shared files in IndexedDB and redirects to `/share-target` to pick a room or agency inquiry thread.
- **WhatsApp-Style Background Web Push & Role-Based Alerts**:
  - Active-window detection on both the server (`presence:state`) and Service Worker (`VisibilityState` / `focused` client check) ensures Web Push alerts surface only when the user is **not actively viewing the app**. Clicking a notification focuses or opens the app and navigates directly to the relevant message or queue.
  - **Role-Based Push Routing**:
    - **Citizens**: Department replies, `@mentions`, inquiry status changes, event invitations, RSVP revocations, data export status updates, and centre broadcasts.
    - **Department Officers**: New or urgent citizen inquiries, inquiry assignments and cross-desk transfers, desk approvals/pauses, and `@department` mentions.
    - **Admins & Permitted Managers**: Pending National ID reviews, phone-change requests, personal data download requests, new department applications, account security lockouts, new member joins, and events reaching full capacity.
  - Optional SMTP email alerts and toggleable in-app notification audio (`notification.wav`).

### Roles, Biometrics, Verification & Admin Console
- **Four User Roles & Granular Manager Permissions**:
  - **Citizen (`citizen`)**: Joins departments, chats in `#general`, public/joined chatrooms, and private department inquiry threads, votes in polls, RSVPs to events, manages personal profile/security/sessions, submits phone change requests, and requests personal data exports.
  - **Department Officer (`department`)**: Triages citizen inquiries in their assigned department room via the Desk Workbench, edits desk info/rules (`/department-settings`, `/channels/:channelId/rules`), manages desk co-managers, and customizes counter QR posters.
  - **Manager (`manager`)**: Delegated centre managers with granular permission rights (chat replies, communications moderation, department approvals, custom chatrooms, events, broadcasts, users/verifications, posters, settings) or read-only monitor mode.
  - **Primary Administrator (`admin`)**: Full centre ownership, manager permission assignment, department creation/approvals, upload size limits, privacy/biometric policy, SMTP/VAPID setup, and branding.
- **National ID OCR & Face Biometrics**:
  - Optional National ID / Maisha Card OCR extraction (`tesseract.js` + `sharp`) during sign-up or under **Settings → National ID** (`/settings/national-id`), with visual verification queues for staff (`/admin/verifications`). Administrators can optionally enforce ID card capture during sign-up under **Admin Console → Privacy & ID policy** (`/admin/settings/privacy`).
  - Optional WASM face biometrics (`@vladmandic/human`) supporting live liveness/quality checks, face enrollment, face verification gates on sensitive desks, passwordless face login/2FA, and face-assisted password recovery.
- **Dedicated Admin Console Pages & Contextual Chrome**:
  - Dedicated pages across Overview (`/admin`), Messages (`/admin/messages`), Desks (`/admin/departments`, `/admin/departments/new`), Chatrooms (`/admin/chatrooms`, `/admin/chatrooms/new`), Events & RSVPs (`/admin/events`, `/admin/events/new`, `/admin/events/:eventId/rsvps`), Broadcasts (`/admin/broadcasts`, `/admin/broadcasts/new`), Posters (`/admin/posters`), Users (`/admin/users`, `/admin/users/new`, `/admin/users/:userId/edit`), Verifications (`/admin/verifications`), Audit Log (`/admin/audit-log`), and Settings (`/admin/settings`, `/admin/settings/delivery`, `/admin/settings/privacy`)—styled with translucent frosted-glass cards matching the department workbench.
  - Opening any `/admin/*` sub-page directly from the workspace hides the admin sidebar and top navbar in favor of a contextual **"Back to …"** bar, while opening `/admin` Overview preserves the full admin console navigation across sub-pages.
- **Hardened API & Storage**:
  - Scrypt password hashing, DB-backed revocable session tokens, trusted device linking, single-use recovery codes, AES-256-GCM encryption at rest (`server/crypto.ts`), per-session/IP sliding-window rate limiters, and strict path confinement with signed media URLs.

### Printable QR Posters & Public Directory
- **Public Centre Landing Page (`/centre`), Departments (`/departments`) & Events (`/events`)**: Lists active departments, public chatrooms, and upcoming events with search, floor/wing filters, service hours, counter numbers, and public check-in links.
- **Department Public Pages (`/departments/:slug`)**: Displays agency services, counter placement, contact lines, rules, and one-click join.
- **QR Poster Studio (`/poster` & `/poster/edit`)**: Generates print-ready and PNG-exportable QR posters for the main Huduma Centre entrance and individual service counters.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4 |
| **Routing & Data** | TanStack Router, TanStack Query, TanStack Table |
| **Motion & UI** | Motion (`motion/react`), Lucide React, Canvas Confetti |
| **Offline & PWA** | `vite-plugin-pwa`, Workbox (`src/sw.ts`), IndexedDB (`idb`), Web Push, Web Share Target |
| **Backend** | Node.js 22.18+, Express 4, `ws` WebSockets, Multer, `@vladmandic/human` (WASM biometrics), `tesseract.js` + `sharp` (ID OCR) |
| **Databases** | Dual-engine: **SQLite** (WAL/mmap tuned, online backup) or **PostgreSQL** (pooled) via Drizzle ORM |
| **Media Storage** | AES-256-GCM encrypted local disk or **S3-compatible object storage** (AWS S3, Cloudflare R2, GCS S3-interop, MinIO) |
| **Email & QR** | Nodemailer (SMTP), Web Push (VAPID), `qrcode` |

---

## Application Routes

| Route | Access | Purpose |
| --- | --- | --- |
| `/` | Public | Smart redirect to `#general` (if signed in), `/centre`, or `/info` (first-time setup) |
| `/info` | Public | Platform overview and first-run entry point |
| `/centre` | Public | Public Huduma Centre directory, events, service hours, and check-in link |
| `/departments`, `/departments/:slug` | Public | Public agency directory and individual department profile, counter info, rules, and join |
| `/events`, `/events/:eventId` | Public | Centre events directory, event details, RSVP (`Going`), `.ics` calendar export, and linked room jump |
| `/login` | Public | Sign in (password, quick passcode, or face verification), password recovery, and 3-step first-run centre setup |
| `/register` | Public | Citizen registration (optional ID OCR & department onboarding) or 3-step Department Desk registration |
| `/channels/:channelId` | Authenticated | Real-time chat workspace (`general`, chatroom slug, or department slug with Desk Workbench & Polls) |
| `/channels/:channelId/rules` | Authenticated | View or edit room rules and service description |
| `/chatrooms/$roomId/members` | Admin / Manager | Manage members of a custom chatroom |
| `/share-target` | Authenticated | OS Web Share Target receiver routing media/links shared from WhatsApp, Gallery, or Files into a room or inquiry |
| `/settings`, `/settings/national-id`, `/settings/delete-account` | Authenticated | Profile photo, theme, push/email/sound alerts, passcode, face enrollment/2FA, active sessions, National ID verification, data export & account deletion |
| `/department-settings` | Dept / Admin | Edit desk identity, counter/floor placement, logo, face-gate policy, and add/remove department co-managers |
| `/admin` | Admin / Manager | Admin Console Overview (KPIs, system summaries, quick actions) |
| `/admin/messages` | Admin / Manager | Communications moderation and message search |
| `/admin/departments`, `/admin/departments/new` | Admin / Manager | Department desk approvals, blocking, and 3-step desk creation |
| `/admin/chatrooms`, `/admin/chatrooms/new` | Admin / Manager | Custom centre chatroom and `#general` creation, editing, blocking, and member management |
| `/admin/events`, `/admin/events/new`, `/admin/events/$eventId/rsvps` | Admin / Manager | Event scheduling with live preview, RSVP attendee roster filtering, direct invites, invite revocation, and CSV export |
| `/admin/broadcasts`, `/admin/broadcasts/new` | Admin / Manager | Official centre announcements (`#general`, Web Push, and email) |
| `/admin/posters` | Admin / Manager | Centre & department QR poster overview |
| `/admin/users`, `/admin/users/new`, `/admin/users/$userId/edit` | Admin / Manager | User accounts, role & manager right assignment, blocking, and security lockouts |
| `/admin/verifications`, `/admin/audit-log` | Admin / Manager | National ID reviews, phone-change approvals, data-export approvals, and audit log |
| `/admin/settings`, `/admin/settings/delivery`, `/admin/settings/privacy` | Admin / Manager | Centre profile/emblem, SMTP/Web Push/upload cap (`1–100 MB`), and biometric/ID policy settings |
| `/poster`, `/poster/edit` | Auth / Admin / Dept | Printable & PNG-exportable QR posters for the centre or a specific department |
| `/privacy`, `/terms` | Public | Privacy Policy and Terms & Conditions |

---

## Project Structure

```text
.
├── server.ts                  # Express server, REST API routes, Multer memory uploads, graceful shutdown
├── server/
│   ├── auth.ts                # Scrypt hashing, DB sessions, short-TTL caches, signed URLs, RBAC middleware
│   ├── crypto.ts              # AES-256-GCM field & file encryption helpers
│   ├── faceVerification.ts    # WASM @vladmandic/human face descriptor & quality verification
│   ├── link-preview.ts        # Safe external URL metadata fetcher for chat link previews
│   ├── nationalIdOcr.ts       # Tesseract.js + Sharp Kenyan National ID / Maisha Card OCR
│   ├── nationalIdVerification.ts # ID verification state, validation, and policy helpers
│   ├── notifications.ts       # Nodemailer SMTP & VAPID Web Push delivery with active-client suppression
│   ├── rate-limit.ts          # Bounded sliding-window rate limiters for API, auth, and uploads
│   ├── seo.ts                 # Dynamic HTML OpenGraph / meta tag injection per route
│   ├── storage.ts             # Async local disk & zero-dependency SigV4 S3-compatible object storage
│   └── ws.ts                  # WebSocket server (/ws) with active presence tracking & channel/room fan-out
├── migrations/                # Versioned SQL migrations (0001–0004) & README.md (auto-applied on startup)
├── docs/
│   ├── index.html             # Interactive 12-slide pilot proposal & briefing deck (with live simulator)
│   └── assets/                # Proposal photographs used in docs/index.html
├── src/
│   ├── App.tsx                # TanStack Router route tree & global providers
│   ├── main.tsx               # React entry point & Service Worker registration
│   ├── sw.ts                  # Custom Workbox Service Worker + Web Share Target POST & Web Push handlers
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
│   │   └── hudumaCentres.ts   # Directory of 61 Kenya Huduma Centres, counties, and street addresses
│   ├── context/
│   │   ├── HudumaContext.tsx  # Auth session, WebSocket delta sync, presence:state, theme, unread counts
│   │   └── ToastContext.tsx   # Global alert/warning toast notification state
│   ├── lib/                   # Typed API client, IndexedDB cache/share storage, navigation history, permissions
│   ├── components/            # Reusable UI, AdminLayout/primitives, ChatPoll/Workbench, QR studio, dialogs
│   └── pages/                 # Route page components (40 page modules covering Public, Chat, Settings, Admin)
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
2. **Step 1 — Huduma Centre**: Select your Huduma Centre location (auto-fills centre name and location across 61 Kenya Huduma Centres) and configure contact details and service hours.
3. **Step 2 — Emblem**: Optionally upload or drag-and-drop your centre's official emblem.
4. **Step 3 — Primary Administrator**: Create the primary `admin` account and save the generated single-use recovery codes.
5. Once live, manage service desks from **`/admin/departments`**, custom chatrooms from **`/admin/chatrooms`**, events and RSVPs from **`/admin/events`**, verifications from **`/admin/verifications`**, and delivery/privacy policies from **`/admin/settings`**.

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
| `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE` | `5432` | Individual PostgreSQL connection parameters (`SQL_*` aliases also supported) |
| `PGSSL`, `PGSSL_REJECT_UNAUTHORIZED` | `false` / `true` | PostgreSQL TLS connection and certificate validation flags |
| `PG_POOL_MAX`, `PG_POOL_MIN`, `PG_CONNECTION_TIMEOUT_MS`, `PG_IDLE_TIMEOUT_MS`, `PG_STATEMENT_TIMEOUT_MS` | `25` / `2` / `5000` / `30000` / `15000` | PostgreSQL pool bounds and connection/idle/query timeouts (ms) |
| `MAX_WS_CONNECTIONS` | `5000` | Maximum concurrent WebSocket connections per server process |
| `STORAGE_DRIVER` | `auto` | `auto`, `local`, or `s3` (`auto` enables S3 when `S3_BUCKET` & keys are configured) |
| `UPLOADS_DIR` | `<DATA_DIR>/uploads` | Override path for local file uploads when `STORAGE_DRIVER=local` |
| `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE`, `S3_KEY_PREFIX` | `us-east-1` / `huduma` | S3-compatible object storage credentials (AWS S3, Cloudflare R2, GCS S3-interop, MinIO) |
| `SESSION_SECRET` | *(auto-generated)* | Secret key for signing tokens and upload URLs (required to match across scaled replicas) |
| `ENCRYPTION_KEY` | *(auto-generated)* | Secret key for AES-256-GCM encryption of sensitive fields and local storage files at rest |
| `ADMIN_PASSCODE` | *(blank)* | Optional passcode required to claim the initial administrator account |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | `587` | Optional SMTP credentials for email notifications & password resets |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | *(auto-generated/blank)* | Optional Web Push VAPID keys |
| `VITE_API_BASE_URL` | *(blank)* | Optional split-origin backend URL embedded at frontend build time (leave blank for same-origin deployment) |

> **Note:** SMTP settings, VAPID keys, biometric/ID sign-up policy, and the chat multimedia upload limit (`1–100 MB`) can also be configured at runtime inside **Admin Console → Settings** without editing `.env`.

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

- **WebSocket**: `ws(s)://<host>/ws` — Authenticates session and exchanges `presence:state` (active app focus), `presence:update`, `presence:delta`, `message:created`, `message:updated`, `message:deleted`, `reaction:updated`, `poll:updated`, `typing:start`, `typing:stop`, `inquiry:status`, `inquiry:triage`, `department:updated`, `event:updated`, `phone-change:updated`, `national-id:updated`, `data-export:updated`, `dept-data-access:updated`, `face-verification:updated`, `admin:attention`, and `config:updated`.
- **Auth, Biometrics & Account (`/api/auth/*`)**: Bootstrap status, admin setup, National ID OCR extraction, citizen/department registration, login (password, quick passcode, or face verification), face 2FA & enrollment, device verification/linking, email/face/recovery-code password resets, profile & avatar management, phone-change requests, personal data export, security settings, and account deletion.
- **Channels, Messages, Polls & Events (`/api/channels/*`, `/api/messages/*`, `/api/polls/*`, `/api/events/*`, `/api/link-preview`)**: Channel/chatroom listing with batched counts, cursor-paginated message history (`?before=<id>&limit=60`), pinned message toggling, multipart media/voice uploads, edits, deletions, emoji reactions, poll creation/voting/editing/closing, event RSVPs & `.ics` generation, and URL link previews.
- **Admin & Management (`/api/admin/*`, `/api/departments/:slug/*`, `/api/posters/config`)**: Admin overview KPIs, communications audit, department approvals/creation/blocking, custom chatrooms & member management, centre events & attendee RSVP/invite management, multi-manager desk & permission assignment, user management, verification queues, compliance audit log, announcements broadcast, signup ID/biometric policy, branding/emblem, upload size limits, SMTP/VAPID config, and custom QR poster layouts.
