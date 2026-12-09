# Huduma Hub

A real-time, offline-first digital citizen service platform for **Kenya Huduma Centres**. Built with a channel-based workspace inspired by Discord, Huduma Hub connects citizens directly to government agency desks in private inquiry rooms alongside `#general`, custom centre chatrooms, Huduma Centre events with RSVPs, printable counter QR posters, department desk management, and an Administrator Console.

---

## Key Features

### Real-Time Service Rooms, Events & Messaging
- **`#general`, Custom Chatrooms & Private Desk Inquiries**:
  - `#general` serves as the public centre-wide reception lobby.
  - Administrators and authorized managers can create **custom centre chatrooms** (public or private) and add/remove room members from `/admin/chatrooms`.
  - Each department desk hosts private 1-on-1 inquiry threads (`open` / `resolved` status tracking) between an individual citizen and that department's officers.
- **Huduma Centre Events & RSVPs**:
  - Administrators and authorized managers create and manage outreach/service events from `/admin/events`.
  - Events appear as rich cards inside chat alongside a dedicated **Event details side-sheet/panel** with RSVP tracking (`going` / `interested`) and announcement posts.
- **Cursor-Paginated History & Pinned Messages**:
  - Channels load messages in bounded pages (`limit=60`, `before` cursor) with a **Load earlier messages** control that preserves scroll position as older messages load.
  - Administrators and authorized managers can **pin or unpin messages** in `#general` and chatrooms; pinned messages remain accessible regardless of message history depth.
- **Live WebSocket Updates**: Instant message delivery, edits, deletions, reactions, typing indicators, debounced delta online presence (`presence:delta`), and live inquiry/department/event/config synchronization.
- **Dual Identity for Department Officers**: Department officers reply using their official **Department Desk** identity in private inquiry threads and can toggle between department and personal handles in `#general` and chatrooms.
- **Multimedia, Bundled Image Galleries, Voice Notes & Link Previews**:
  - Upload up to 10 attachments per message (images, videos, PDFs, Word documents, CSV/text files). The total upload size limit defaults to **5 MB** and can be configured between **1 MB and 100 MB** in **Admin Console → Settings**.
  - Multiple images sent in a single message bundle cleanly into an interactive grid and open in an animated lightbox gallery.
  - Record and send in-browser voice notes with an inline audio player.
  - Automatic external URL detection with server-fetched link previews and signed media URLs.

### Offline-First PWA & Notifications
- **Installable Progressive Web App**: Powered by Vite PWA & Workbox (`src/sw.ts`) with install prompt support on desktop and mobile.
- **IndexedDB Caching & Outbox Sync**: Channels and recent message histories are cached locally in IndexedDB; messages composed offline are queued and automatically sent when connectivity returns.
- **Web Push & Email Alerts**: Browser push notifications (VAPID) and SMTP email notifications for inquiry replies, broadcasts, and events, plus toggleable in-app alert sounds.

### Roles, Security & Account Recovery
- **Four User Roles & Granular Manager Permissions**:
  - **Citizen (`citizen`)**: Joins departments, chats in `#general`, public/joined chatrooms, and private department inquiry threads, RSVPs to events, manages personal profile/security, and submits phone number change requests.
  - **Department Officer (`department`)**: Handles citizen inquiries in their assigned department room, toggles inquiry status (`open`/`resolved`), edits desk info/rules, and manages co-managers for their desk.
  - **Manager (`manager`)**: Delegated centre managers with granular permission rights (overview, communications moderation, department approvals, custom chatrooms, events, user/phone management, broadcasts, posters, centre settings) or read-only monitor mode.
  - **Primary Administrator (`admin`)**: Full centre ownership, manager permission assignment, department creation/approvals, upload size limits, SMTP/VAPID setup, and branding.
- **Hardened API & Storage**:
  - Scrypt password hashing, DB-backed revocable session tokens, and single-use recovery codes.
  - Per-session/IP rate limiting on global API routes, authentication/recovery endpoints, and message uploads/link previews.
  - Strict path confinement and time-limited HMAC signatures on uploaded media URLs.

### Printable QR Posters & Public Directory
- **Public Centre Landing Page (`/centre`) & Directory**: Lists active departments, public chatrooms, and upcoming events with search, floor/wing filters, service hours, counter numbers, and public check-in links.
- **Department Public Pages (`/departments/:slug`)**: Displays agency services, counter placement, contact lines, rules, and one-click join.
- **QR Poster Studio (`/poster` & `/poster/edit`)**: Generates print-ready and PNG-exportable QR posters for the main Huduma Centre entrance and individual service counters.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4 |
| **Routing & Data** | TanStack Router, TanStack Query, TanStack Table |
| **Motion & UI** | Motion (`motion/react`), Lucide React, Canvas Confetti |
| **Offline & PWA** | `vite-plugin-pwa`, Workbox, IndexedDB (`idb`), Web Push |
| **Backend (Node.js)** | Node.js 22.18+, Express 4, `ws` WebSockets, Multer |
| **Backend (Rust)** | Rust (`cargo`), Axum 0.8, Tokio, `rusqlite` / `tokio-postgres`, `rust-embed` (single binary) |
| **Databases** | Dual-engine: **SQLite** (WAL/mmap tuned, online backup) or **PostgreSQL** (pooled) |
| **Media Storage** | Encrypted local disk or **S3-compatible object storage** (AWS S3, Cloudflare R2, GCS S3-interop, MinIO) |
| **Email & QR** | Nodemailer / `lettre` (SMTP), Web Push (VAPID), `qrcode` |

---

## Application Routes

| Route | Access | Purpose |
| --- | --- | --- |
| `/` | Public | Smart redirect to `#general` (if signed in), `/centre`, or `/info` (first-time setup) |
| `/info` | Public | Platform overview and first-run entry point |
| `/centre` | Public | Public Huduma Centre directory, events, service hours, and check-in link |
| `/departments/:slug` | Public | Public department profile, counter info, rules, and join action |
| `/login` | Public | Sign in (password or quick passcode), password recovery, and 3-step first-run centre setup |
| `/register` | Public | Citizen registration (with department onboarding) or 3-step Department Desk registration |
| `/channels/:channelId` | Authenticated | Real-time chat workspace (`general`, custom chatroom slug, or department slug) |
| `/channels/:channelId/rules` | Authenticated | View or edit room rules and service description |
| `/settings` | Authenticated | Profile photo, personal info, theme, push/email/sound alerts, passcode, recovery codes, sign out & delete account |
| `/department-settings` | Dept / Admin | Edit desk identity, counter/floor placement, logo, and add/remove department managers |
| `/admin` | Admin / Manager | Admin Console (Communications, Desks, Users & phone changes, Broadcasts, Settings) |
| `/admin/chatrooms` | Admin / Manager | Dedicated centre chatroom creation, editing, blocking, and member management |
| `/admin/events` | Admin / Manager | Dedicated Huduma Centre event scheduling, editing, and RSVP tracking |
| `/poster` | Authenticated | Printable & PNG-exportable QR posters for the centre or a specific department |
| `/poster/edit` | Admin / Dept | Customize poster headline, brief info, placement subtitle, and footer visibility |
| `/privacy`, `/terms` | Public | Privacy Policy and Terms & Conditions |

---

## Project Structure

```text
.
├── server.ts                  # Express server, REST API routes, Multer memory uploads, graceful shutdown
├── server/
│   ├── auth.ts                # Scrypt hashing, DB sessions, short-TTL caches, signed URLs, RBAC middleware
│   ├── link-preview.ts        # Safe external URL metadata fetcher for chat link previews
│   ├── notifications.ts       # Nodemailer SMTP & VAPID Web Push delivery helpers
│   ├── rate-limit.ts          # Bounded sliding-window rate limiters for API, auth, and uploads
│   ├── storage.ts             # Async local disk & zero-dependency SigV4 S3-compatible object storage
│   └── ws.ts                  # WebSocket server (/ws) with delta presence & channel/room fan-out
├── src/
│   ├── App.tsx                # TanStack Router route tree & global providers
│   ├── main.tsx               # React entry point & Service Worker registration
│   ├── sw.ts                  # Custom Workbox Service Worker + Web Push event handlers
│   ├── index.css              # Tailwind CSS v4 entry & theme tokens
│   ├── db/
│   │   ├── driver.ts          # Automatic SQLite / PostgreSQL engine detection
│   │   ├── index.ts           # Engine init, SQLite PRAGMA/PostgreSQL pool tuning, composite indexes, close hook
│   │   ├── schema.ts          # Active Drizzle schema barrel export
│   │   ├── schema.sqlite.ts   # SQLite Drizzle ORM schema
│   │   └── schema.pg.ts       # PostgreSQL Drizzle ORM schema
│   ├── data/
│   │   └── hudumaCentres.ts   # Directory of Kenya Huduma Centres, counties, and street addresses
│   ├── context/
│   │   ├── HudumaContext.tsx  # Auth session, WebSocket delta sync, theme, online state, unread counts
│   │   └── ToastContext.tsx   # Global alert/warning toast notification state
│   ├── lib/                   # Typed API client, IndexedDB offline cache, phone/password/permissions/poster helpers
│   ├── components/            # Reusable UI, avatars, multi-image gallery, event side-sheet, QR preview, dialogs
│   └── pages/                 # Route page components (including AdminChatroomsPage & AdminEventsPage)
├── rust/                      # Self-contained Rust backend (Axum 0.8 + SQLite/Postgres + embedded dist/)
│   ├── Cargo.toml             # Rust crate & release profile (LTO + symbol stripping)
│   ├── build.rs               # Ensures embedded dist/, docs/, and assets/face-models/ dirs exist
│   └── src/                   # Auth, encrypted storage, WebSockets, biometrics, updater, REST routes
├── deploy/
│   └── nginx.conf             # Production Nginx reverse proxy (WebSockets, sticky upstream, 105M upload limit)
├── scripts/
│   ├── start-prod.mjs         # Production launcher (prefers compiled Rust binary in auto mode or falls back to Node)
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
- **Node.js 22.18+** and **npm** (required for frontend builds and Node.js server mode)
- **Rust toolchain (`rustup` / `cargo` 1.80+)** *(required only when running or building the Rust backend)*
- **C/C++ build tools** *(only if prebuilt SQLite native bindings are unavailable for your platform)*

### 1. Install Frontend & Node Dependencies
```bash
npm install
```

### 2. Configure Environment (Optional)
Copy `.env.example` to `.env` if you want to customize ports, switch to PostgreSQL, configure S3 storage, or set CORS / split-origin options:
```bash
cp .env.example .env
```
By default (`DB_DRIVER=auto`, `STORAGE_DRIVER=auto`), the server binds port `3000`, creates `huduma.db` and `uploads/` automatically, and persists generated `SESSION_SECRET` / `ENCRYPTION_KEY` values in the database if none are provided.

---

### Running in Development

#### Option A — Node.js + Vite Dev Server (Single Command)
```bash
npm run dev
```
Runs `tsx server.ts`, mounting Vite's dev middleware alongside the Express API and WebSocket server on **`http://localhost:3000`**.

#### Option B — Rust Server + Standalone Vite Dev Server (Hot Frontend + Rust API/WS)
Run the Rust server on a separate port (e.g. `8080`) in one terminal, and Vite's dev proxy on port `3000` in a second terminal:
```bash
# Terminal 1: Start the Rust API & WebSocket server on port 8080
PORT=8080 cargo run --manifest-path rust/Cargo.toml

# Terminal 2: Start Vite on port 3000 proxying /api and /ws to Rust
RUST_SERVER_URL=http://127.0.0.1:8080 npm run dev:frontend
```
Open **`http://localhost:3000`**. All `/api/*` requests and `/ws` WebSocket connections are proxied automatically to the Rust backend.

---

### Building & Running in Production

#### Type-Check & Build Frontend (`dist/`)
```bash
# Verify TypeScript types
npm run lint

# Build the React PWA bundle into dist/
npm run build
```
> **Important for Rust builds:** The Rust server embeds `dist/` into the binary via `rust-embed`. Always run `npm run build` **before** building the Rust binary so the latest frontend assets are bundled.

#### Option A — Build & Run the Rust Server (Single-Binary Production Server)
```bash
# 1. Build the frontend bundle into dist/
npm run build

# 2. Compile the optimized Rust release binary (output: rust/target/release/huduma-hub)
npm run build:rust

# 3. Run directly via Cargo (release mode) or execute the compiled binary
npm run start:rust
# Or run the standalone binary directly:
./rust/target/release/huduma-hub
```
This serves both the embedded React PWA and all API/WebSocket endpoints from one process on **`http://localhost:3000`**.

#### Option B — Build & Run the Node.js Server
```bash
npm run build
npm run start
```

#### Option C — Supervised Production Launcher (`start:prod`)
```bash
npm run start:prod
```
`scripts/start-prod.mjs` creates `.env` from `.env.example` if missing, builds `dist/` if missing, restarts automatically on self-update exit code `75`, and selects the backend via `HUDUMA_BACKEND`:
- `auto` *(default)*: Uses `rust/target/release/huduma-hub` if built, otherwise falls back to `server.ts`.
- `rust`: Requires the compiled Rust binary (`npm run build && npm run build:rust`).
- `node`: Forces `server.ts`.

### Quick Command Reference

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Node.js API/WS + Vite dev middleware on port `3000` |
| `npm run dev:frontend` | Start standalone Vite dev server on port `3000` (set `RUST_SERVER_URL` to proxy `/api` & `/ws` to Rust) |
| `npm run lint` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm run build` | Build production React PWA into `dist/` |
| `npm run build:rust` | Compile optimized Rust release binary (`rust/target/release/huduma-hub`) |
| `npm run start:rust` | Run the Rust server in release mode (`cargo run --release`) |
| `npm run start` | Start Node.js production server (`node server.ts`, requires `npm run build` first) |
| `npm run start:prod` | Supervised production runner (auto-builds `dist/` and prefers Rust binary if present) |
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
| `HUDUMA_BACKEND` | `auto` | Backend selector for `npm run start:prod`: `auto`, `rust`, or `node` |
| `RUST_SERVER_URL` | *(blank)* | Proxy target (e.g. `http://127.0.0.1:8080`) for `npm run dev:frontend` when running Vite against Rust |
| `VITE_API_BASE_URL` | *(blank)* | Optional split-origin backend URL embedded at frontend build time (leave blank for same-origin/Rust) |
| `CORS_ORIGINS` | *(blank)* | Comma-separated allowed browser origins for cross-origin API & WebSocket requests to Rust |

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

- **WebSocket**: `ws(s)://<host>/ws` — Authenticates session and broadcasts `presence:update` (initial snapshot), `presence:delta` (join/leave updates), `message:created`, `message:updated`, `message:deleted`, `reaction:updated`, `typing:start`, `typing:stop`, `inquiry:status`, `department:updated`, `event:updated`, `phone-change:updated`, and `config:updated`.
- **Auth & Account (`/api/auth/*`)**: Bootstrap status, admin setup, citizen/department registration, login (password & quick passcode), account verification for desk linking, email/recovery-code password resets, profile & avatar management, phone-change requests, security settings, and account deletion.
- **Channels, Messages & Events (`/api/channels/*`, `/api/messages/*`, `/api/events/*`, `/api/link-preview`)**: Channel/chatroom listing with batched counts, cursor-paginated message history (`?before=<id>&limit=60`), pinned message toggling, multipart media/voice uploads, edits, deletions, emoji reactions, event RSVPs, and URL link previews.
- **Admin & Management (`/api/admin/*`, `/api/departments/:slug/*`, `/api/posters/config`)**: Admin overview KPIs, communications audit, department approvals/creation/blocking, custom chatrooms & member management, centre events, multi-manager desk & permission assignment, user management, announcements broadcast, signup policy, branding/emblem, upload size limits, SMTP/Push config, and custom QR poster layouts.
