# Huduma Hub

A real-time, offline-first digital citizen service platform for **Kenya Huduma Centres**. Built with a channel-based workspace inspired by Discord, Huduma Hub connects citizens directly to government agency desks in private inquiry rooms alongside a shared centre-wide `#general` lobby, printable counter QR posters, department desk management, and an Administrator Console.

---

## Key Features

### Real-Time Service Rooms & Messaging
- **Public `#general` Lobby & Private Desk Inquiries**: Citizens use `#general` for centre-wide announcements and open questions, while each department room hosts private 1-on-1 inquiry threads (`open` / `resolved` status tracking) between an individual citizen and that department's officers.
- **Live WebSocket Updates**: Instant message delivery, edits, deletions, emoji reactions, typing indicators, online user presence, and live inquiry/department state synchronization.
- **Rich Message Actions**: Reply threads, emoji reaction picker, inline message editing, Discord-style right-click message context menus, and a workspace context menu.
- **Dual Identity for Department Officers**: Department officers can reply either as their official **Department Desk** (displaying the department badge and logo) or as their **Personal Handle**.
- **Multimedia, Voice Notes & Link Previews**:
  - Upload images, videos, PDFs, Word documents, CSV/text files (up to 50 MB) via drag-and-drop or file picker.
  - Record and send in-browser voice notes with a custom audio player.
  - Automatic external URL detection with server-fetched rich link preview cards.
  - Signed URLs for uploaded media, department logos, and user avatars.

### Offline-First PWA & Notifications
- **Installable Progressive Web App**: Powered by Vite PWA & Workbox (`src/sw.ts`) with install prompt support on desktop and mobile.
- **IndexedDB Caching & Outbox Sync**: Channels and message histories are cached locally in IndexedDB; messages composed offline are queued and automatically sent when connectivity returns.
- **Web Push & Email Alerts**: Browser push notifications (VAPID) and SMTP email notifications for inquiry replies and centre broadcasts, plus toggleable in-app alert sounds.

### Roles, Security & Account Recovery
- **Four User Roles**:
  - **Citizen (`citizen`)**: Joins departments, chats in `#general` and private department inquiry threads, manages personal profile/security, and requests phone number changes.
  - **Department Officer (`department`)**: Handles citizen inquiries inside their assigned department room, toggles inquiry status (`open`/`resolved`), updates desk info/rules, and manages co-managers for their desk.
  - **Manager (`manager`)**: Read-only centre oversight across communications, rooms, and posters.
  - **Primary Administrator (`admin`)**: Full centre configuration, department approvals/creation, user/role management, broadcasts, communications moderation, SMTP/VAPID setup, and branding.
- **Unique Account Identifiers**: Email address, normalized Kenyan phone number (`+254...`), and National/Staff ID are validated and enforced as unique across accounts.
- **Flexible Sign-In & Recovery**:
  - Sign in with password or a 4–12 character quick-login passcode.
  - Single-use offline recovery codes generated at account creation (and regenerable in Settings).
  - Email password-reset codes when SMTP is configured.
  - Account deletion with mandatory password confirmation and automatic role/ownership transfer flow for administrators or sole desk managers.

### Printable QR Posters & Public Directory
- **Public Centre Landing Page (`/centre`) & Directory**: Lists active departments with search, floor/wing filters, service hours, counter numbers, and public check-in links.
- **Department Public Pages (`/departments/:slug`)**: Displays agency services, counter placement, contact lines, rules, and one-click join.
- **QR Poster Studio (`/poster` & `/poster/edit`)**: Generates print-ready and PNG-exportable QR posters for the main Huduma Centre entrance and individual service counters, with editable headlines, placement subtitles, brief info, and contact footer toggles.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4 |
| **Routing & Data** | TanStack Router, TanStack Query, TanStack Table |
| **Motion & UI** | Motion (`motion/react`), Lucide React, Canvas Confetti |
| **Offline & PWA** | `vite-plugin-pwa`, Workbox, IndexedDB (`idb`), Web Push |
| **Backend** | Node.js 22+, Express 4, `ws` WebSockets, Multer |
| **Database** | SQLite via `better-sqlite3` & Drizzle ORM (`huduma.db`) |
| **Email & QR** | Nodemailer (SMTP), `web-push` (VAPID), `qrcode` |

---

## Application Routes

| Route | Access | Purpose |
| --- | --- | --- |
| `/` | Public | Smart redirect to `#general` (if signed in), `/centre`, or `/info` (first-time setup) |
| `/info` | Public | Platform overview and first-run entry point |
| `/centre` | Public | Public Huduma Centre directory, service hours, and check-in link |
| `/departments/:slug` | Public | Public department profile, counter info, rules, and join action |
| `/login` | Public | Sign in (password or quick passcode), password recovery, and 3-step first-run centre setup |
| `/register` | Public | Citizen registration (with department onboarding) or 3-step Department Desk registration |
| `/channels/:channelId` | Authenticated | Main real-time chat workspace (`general` or department slug) |
| `/channels/:channelId/rules` | Authenticated | View or edit room rules and service description |
| `/settings` | Authenticated | Profile photo (click/drop), personal info, theme, push/email/sound alerts, passcode, recovery codes, sign out & delete account |
| `/department-settings` | Dept / Admin | Edit desk identity, counter/floor placement, logo, and add/remove department managers |
| `/admin` | Admin / Manager | Admin Console (Messages audit, Desks 3-step creation & approvals, Users & phone changes, Broadcasts, Posters, Settings) |
| `/poster` | Authenticated | Printable & PNG-exportable QR posters for the centre or a specific department |
| `/poster/edit` | Admin / Dept | Customize poster headline, brief info, placement subtitle, and footer visibility |
| `/privacy`, `/terms` | Public | Privacy Policy and Terms & Conditions |

---

## Project Structure

```text
.
├── server.ts                  # Express server, REST API routes, Multer uploads, static/Vite integration
├── server/
│   ├── auth.ts                # Password hashing, session tokens, recovery codes, signed media URLs, RBAC middleware
│   ├── link-preview.ts        # Safe external URL metadata fetcher for chat link previews
│   ├── notifications.ts       # Nodemailer SMTP & VAPID Web Push delivery helpers
│   └── ws.ts                  # WebSocket server (/ws) for real-time messages, reactions, typing & presence
├── src/
│   ├── App.tsx                # TanStack Router route tree & global providers
│   ├── main.tsx               # React entry point & Service Worker registration
│   ├── sw.ts                  # Custom Workbox Service Worker + Web Push event handlers
│   ├── index.css              # Tailwind CSS v4 entry & theme tokens
│   ├── db/
│   │   ├── index.ts           # SQLite initialization, migrations, config helpers
│   │   └── schema.ts          # Drizzle ORM schema (users, departments, messages, media_assets, etc.)
│   ├── data/
│   │   └── hudumaCentres.ts   # Directory of Kenya Huduma Centres, counties, and street addresses
│   ├── context/
│   │   ├── HudumaContext.tsx  # Auth session, WebSocket connection, theme, online state, unread counts
│   │   └── ToastContext.tsx   # Global alert/warning toast notification state
│   ├── lib/
│   │   ├── api.ts             # Typed REST API client & response validators
│   │   ├── offlineDb.ts       # IndexedDB cache for channels, messages, and offline message outbox
│   │   ├── password.ts        # Password strength rules & validation
│   │   ├── phone.ts           # Kenyan phone number parser & +254 normalizer
│   │   ├── posterCanvas.ts    # High-res PNG poster generator
│   │   ├── posterHelpers.ts   # Poster defaults & QR URL builders
│   │   ├── pushClient.ts      # Browser PushManager subscription helpers
│   │   └── usePersistedInput.ts # Session-persisted form inputs & password visibility hooks
│   ├── components/            # Reusable UI, avatars, image dropzone, QR preview, poster cards, dialogs
│   └── pages/                 # Route page components
├── deploy/
│   └── nginx.conf             # Production Nginx reverse proxy config (WebSockets, TLS headers, 30M upload limit)
├── scripts/
│   ├── start-prod.mjs         # Production runner (auto-creates .env, builds dist/ if missing, starts server)
│   ├── start.sh               # Linux/macOS quick-start script
│   ├── start.bat              # Windows quick-start script
│   └── generate-pwa-icons.mjs # Script to regenerate PWA icon assets
├── Dockerfile                 # Multi-arch container image (Node 22 Alpine + build tools for SQLite)
├── docker-compose.yml         # Single-container deployment with ./data volume persistence
├── SELF_HOSTING.md            # Detailed Docker, Windows, Linux systemd, macOS, and Nginx deployment guide
└── .env.example               # Environment variable template
```

---

## Getting Started (Local Development)

### Prerequisites
- **Node.js 22 LTS** or newer (`node -v`)
- **npm** (or pnpm)
- C/C++ build tools if prebuilt `better-sqlite3` binaries are unavailable for your OS/architecture

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment (Optional for Dev)
Copy `.env.example` to `.env` if you want to customize ports, data storage, or pre-seed SMTP/VAPID credentials:
```bash
cp .env.example .env
```
By default, the app starts on port `3000`, creates `huduma.db` and `uploads/` automatically, and generates a `SESSION_SECRET` in SQLite if none is supplied.

### 3. Run the Development Server
```bash
npm run dev
```
This runs `tsx server.ts`, mounting Vite's dev middleware alongside the Express API and WebSocket server on **`http://localhost:3000`**.

### 4. Type-Check & Production Build
```bash
# Run TypeScript check
npm run lint

# Build frontend bundle into dist/
npm run build

# Start production server
npm run start
```

---

## First-Time Setup Workflow

When starting with an empty database (no administrator account yet):
1. Open **`http://localhost:3000`** — you will be guided to the setup flow (`/login` first-run setup).
2. **Step 1 — Huduma Centre**: Select your Huduma Centre location (auto-fills centre name and location across Kenya counties) and configure contact details and service hours.
3. **Step 2 — Emblem**: Optionally upload or drag-and-drop your centre's official emblem.
4. **Step 3 — Primary Administrator**: Create the primary `admin` account and save the generated single-use recovery codes.
5. Once live, open the **Admin Console → Desks → Add department** to create service rooms via the 3-step wizard, or allow agencies to self-register at `/register?mode=department` (configurable under **Admin Console → Settings → Desk sign-up policy**).

---

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP and WebSocket listening port |
| `HOST` | `0.0.0.0` | Network interface to bind |
| `DATA_DIR` | *(project root)* | Base directory for `huduma.db` and `uploads/` (recommended: `./data` or `/app/data`) |
| `UPLOADS_DIR` | `<DATA_DIR>/uploads` | Override path for uploaded chat attachments, logos, and avatars |
| `SESSION_SECRET` | *(auto-generated)* | Secret key for signing tokens and upload URLs |
| `ADMIN_PASSCODE` | *(blank)* | Optional passcode required to claim the initial administrator account |
| `SMTP_HOST` | *(blank)* | SMTP server host for email notifications & password resets |
| `SMTP_PORT` | `587` | SMTP server port |
| `SMTP_USER` | *(blank)* | SMTP username |
| `SMTP_PASS` | *(blank)* | SMTP password |
| `SMTP_FROM` | *(blank)* | Sender address for outgoing emails |
| `VAPID_PUBLIC_KEY` | *(blank)* | Web Push VAPID public key (can also be generated in Admin Console) |
| `VAPID_PRIVATE_KEY` | *(blank)* | Web Push VAPID private key |
| `VAPID_SUBJECT` | *(blank)* | VAPID `mailto:` or URL contact subject |

> **Note:** SMTP settings and VAPID Web Push keys can also be configured directly at runtime inside **Admin Console → Settings** without editing `.env`.

---

## Production & Self-Hosting

Huduma Hub runs as a single Node.js process with zero external database dependencies.

### Docker Compose (Fastest)
```bash
docker compose up -d --build
```
All persistent data (`huduma.db` and `uploads/`) is stored in `./data`.

### Node.js Production Runner
```bash
npm install
npm run start:prod
```
For full instructions covering **Windows**, **Ubuntu/Debian `systemd`**, **macOS**, **Nginx SSL reverse proxy (`deploy/nginx.conf`)**, and backups, see **[SELF_HOSTING.md](./SELF_HOSTING.md)**.

### Health Check
- `GET /api/health` returns server readiness for container health checks and uptime monitors.

---

## API & WebSocket Overview

- **WebSocket**: `ws(s)://<host>/ws` — Authenticates session and broadcasts real-time `new_message`, `message_updated`, `message_deleted`, `reaction_updated`, `typing`, `presence`, `inquiry_status`, `department_updated`, `phone_change_updated`, and `config_updated` events.
- **Auth & Account (`/api/auth/*`)**: Bootstrap status, admin setup, citizen/department registration, login (password & quick passcode), account verification for desk linking, email/recovery-code password resets, profile & avatar management, phone-change requests, security settings, and account deletion.
- **Channels & Messages (`/api/channels/*`, `/api/messages/*`, `/api/link-preview`)**: Department listing, citizen join/leave, inquiry status updates, message history, multipart media/voice uploads, edits, deletions, emoji reactions, and URL link previews.
- **Admin & Management (`/api/admin/*`, `/api/departments/:slug/*`, `/api/posters/config`)**: Admin overview KPIs, communications audit, department approvals/creation/blocking, multi-manager desk assignment, user management, announcements broadcast, signup policy, branding/emblem, SMTP/Push config, and custom QR poster layouts.
