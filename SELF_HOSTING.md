# Self-Hosting & Deployment Guide — Huduma Hub

Huduma Hub can be deployed either as a **zero-dependency single-node server** (SQLite + local async disk) or as a **horizontally scalable production deployment** backed by **PostgreSQL** and **S3-compatible object storage** (AWS S3, Cloudflare R2, Google Cloud Storage S3-interop, or MinIO).

Default port: **3000** (HTTP + WebSockets). Health check endpoint: **`GET /api/health`**.

---

## Deployment Modes at a Glance

| Mode | Best For | Database | Media & Avatars |
| --- | --- | --- | --- |
| **Single-Node (Default)** | Small/medium Huduma Centres, LAN kiosks, quick pilots | SQLite (`DATA_DIR/huduma.db`, WAL + mmap tuned) | Local disk (`DATA_DIR/uploads`) |
| **PostgreSQL + S3 (Recommended for Scale)** | High-traffic centres, cloud hosting, zero-downtime deploys, multi-replica clusters | PostgreSQL 15+ (`DATABASE_URL` or `PG*`) | S3 / Cloudflare R2 / GCS / MinIO (`STORAGE_DRIVER=s3`) |

---

## Option 1: Docker Compose

**Prerequisites:** [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Windows/macOS) or Docker Engine + Compose (Linux).

### A. Single-Node SQLite (Fastest)
```bash
docker compose up -d --build
```
- Database (`huduma.db`) and local uploads persist under `./data`.
- Open **`http://localhost:3000`** to complete first-time centre setup.

### B. Docker Compose with Bundled PostgreSQL
Start PostgreSQL 16 alongside Huduma Hub using the `postgres` profile:
```bash
DATABASE_URL=postgres://huduma:huduma_secret@postgres:5432/huduma_hub \
  docker compose --profile postgres up -d --build
```
*(For production, set a strong `POSTGRES_PASSWORD` and matching `DATABASE_URL` plus `SESSION_SECRET` in `.env`.)*

### Managing Containers
```bash
# Rebuild and update after pulling new code
docker compose up -d --build

# Follow logs
docker compose logs -f huduma-hub

# Stop services cleanly (triggers graceful SIGTERM shutdown)
docker compose down
```

---

## Option 2: PostgreSQL & Shared Object Storage (Cloud / Multi-Instance)

When deploying to Cloud Run, Fly.io, Render, Railway, Kubernetes, or multiple VMs behind a load balancer:

1. **Provision PostgreSQL** and set either `DATABASE_URL` or `PGHOST`/`PGPORT`/`PGUSER`/`PGPASSWORD`/`PGDATABASE` (with `PGSSL=true` for managed cloud Postgres).
2. **Configure Shared Object Storage** so uploaded chat media, logos, and avatars are accessible across all server instances and container restarts:
   ```env
   DB_DRIVER=postgres
   DATABASE_URL=postgres://user:pass@db-host:5432/huduma_hub
   PGSSL=true
   PG_POOL_MAX=25
   PG_POOL_MIN=2
   PG_STATEMENT_TIMEOUT_MS=15000

   STORAGE_DRIVER=s3
   S3_BUCKET=huduma-hub-media
   S3_REGION=auto
   S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
   S3_ACCESS_KEY_ID=<key-id>
   S3_SECRET_ACCESS_KEY=<secret>
   S3_KEY_PREFIX=huduma

   SESSION_SECRET=<at-least-32-random-bytes-shared-across-replicas>
   ```
   - Set `S3_FORCE_PATH_STYLE=true` for MinIO or custom S3-compatible endpoints that do not use virtual-hosted subdomains (defaults to `true` automatically whenever `S3_ENDPOINT` is set, unless explicitly `false`).
   - For **Google Cloud Storage**, enable S3 interoperability HMAC keys and set `S3_ENDPOINT=https://storage.googleapis.com` and `S3_FORCE_PATH_STYLE=true`.
3. **WebSocket Sticky Routing**: Ensure your load balancer routes `/ws` and HTTP clients with sticky sessions (e.g., `ip_hash` in `deploy/nginx.conf`), or deploy behind a single WebSocket-enabled service instance with `MAX_WS_CONNECTIONS` tuned (`5000` default).
4. **Health Probe**: Point your orchestrator readiness/liveness probe to `GET /api/health` (returns `200` with `{"ok":true,"service":"huduma-hub","storage":"s3"}` when DB connectivity is healthy, or `503` if degraded).

---

## Option 3: Windows

**Prerequisites:** [Node.js 22.18+ LTS](https://nodejs.org/).

### Quick Start
Run `scripts\start.bat` (or in PowerShell / Command Prompt):
```bat
npm install
npm run start:prod
```
`npm run start:prod` creates `.env` if missing, builds `dist/` if needed, and launches the production server on **`http://localhost:3000`**.

### Run in Background on Windows (Optional)
Using [PM2](https://pm2.keymetrics.io/):
```bat
npm install -g pm2
npm run build
pm2 start scripts\start-prod.mjs --name huduma-hub
pm2 save
```

---

## Option 4: Linux (Ubuntu / Debian / RHEL)

**Prerequisites:** Node.js **22.18+** and build tools (for `better-sqlite3` native bindings when using SQLite):

```bash
# Ubuntu / Debian (Node 22 LTS)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs build-essential
```

### Quick Start
```bash
./scripts/start.sh
```
*(Or manually: `npm install && npm run start:prod`)*

### Run as a `systemd` Service (Auto-Start on Boot)
1. Install and build once:
   ```bash
   npm install
   npm run build
   ```
2. Create `/etc/systemd/system/huduma-hub.service` (adjust `User`, `WorkingDirectory`, and optionally `EnvironmentFile=/opt/huduma-hub/.env` for PostgreSQL/S3):
   ```ini
   [Unit]
   Description=Huduma Hub Service
   After=network.target

   [Service]
   Type=simple
   User=www-data
   WorkingDirectory=/opt/huduma-hub
   Environment=NODE_ENV=production
   Environment=PORT=3000
   Environment=DATA_DIR=/opt/huduma-hub/data
   EnvironmentFile=-/opt/huduma-hub/.env
   ExecStart=/usr/bin/node /opt/huduma-hub/server.ts
   Restart=on-failure
   RestartSec=5
   KillSignal=SIGTERM
   TimeoutStopSec=15

   [Install]
   WantedBy=multi-user.target
   ```
3. Enable and start:
   ```bash
   sudo mkdir -p /opt/huduma-hub/data
   sudo chown -R www-data:www-data /opt/huduma-hub
   sudo systemctl daemon-reload
   sudo systemctl enable --now huduma-hub
   sudo systemctl status huduma-hub
   ```

---

## Option 5: macOS

**Prerequisites:** [Homebrew](https://brew.sh/) + Node.js 22.18+:
```bash
brew install node@22
```

### Quick Start
```bash
./scripts/start.sh
```
To run in the background:
```bash
npm install -g pm2
npm run build
pm2 start scripts/start-prod.mjs --name huduma-hub
pm2 startup
pm2 save
```

---

## Nginx Reverse Proxy & HTTPS (SSL)

A production Nginx configuration is included at **`deploy/nginx.conf`**. It provides:
- WebSocket upgrade headers (`Upgrade`, `Connection`) and 24-hour keep-alive timeouts for `/ws`
- `client_max_body_size 105M` + `proxy_request_buffering off` so the Admin Console's configurable **1–100 MB** chat media limit works without `413` errors
- `X-Forwarded-Proto`, `X-Real-IP`, and `X-Forwarded-For` headers so per-IP rate limiting, Secure session cookies, and QR links behave accurately behind TLS
- An `upstream huduma_backend` block configured with `ip_hash` for sticky routing when scaling across multiple Node workers

### Setup on Ubuntu / Debian
```bash
sudo apt-get install -y nginx
sudo cp deploy/nginx.conf /etc/nginx/sites-available/huduma-hub
# Edit server_name (and upstream servers if scaling)
sudo nano /etc/nginx/sites-available/huduma-hub

sudo ln -sf /etc/nginx/sites-available/huduma-hub /etc/nginx/sites-enabled/huduma-hub
sudo nginx -t && sudo systemctl reload nginx
```

### Enable Free HTTPS with Let's Encrypt
*(Recommended so Web Push notifications, microphone voice notes, and Secure cookies work across all browsers)*
```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d huduma.example.com
```

---

## Configuration Reference (`.env`)

Copy `.env.example` to `.env` (or let `npm run start:prod` create it on first run):

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` / `HOST` | `3000` / `0.0.0.0` | HTTP and WebSocket bind address |
| `DB_DRIVER` | `auto` | `auto` (Postgres if `DATABASE_URL` or `PGHOST`/`SQL_HOST` is set), `sqlite`, or `postgres` |
| `DATA_DIR` / `DB_PATH` | *(root)* / `huduma.db` | SQLite storage directory and database file path |
| `DATABASE_URL` | *(blank)* | Full PostgreSQL connection URI |
| `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE` | `5432` | PostgreSQL connection fields (`SQL_*` aliases also supported) |
| `PGSSL`, `PGSSL_REJECT_UNAUTHORIZED` | *(blank)* / `true` | Enable TLS for PostgreSQL (`true` / `require`) |
| `PG_POOL_MAX`, `PG_POOL_MIN`, `PG_IDLE_TIMEOUT_MS`, `PG_CONNECTION_TIMEOUT_MS`, `PG_STATEMENT_TIMEOUT_MS` | `25` / `2` / `30000` / `10000` / `15000` | PostgreSQL pool sizing and query timeout guardrails |
| `MAX_WS_CONNECTIONS` | `5000` | Maximum open WebSocket connections per process |
| `STORAGE_DRIVER` | `auto` | `auto` (S3 if bucket + keys are set), `local`, or `s3` |
| `UPLOADS_DIR` | `<DATA_DIR>/uploads` | Local upload root directory |
| `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE`, `S3_KEY_PREFIX` | `us-east-1` / `huduma` | S3-compatible object storage configuration |
| `SESSION_SECRET` | *(auto-persisted)* | HMAC secret for signing session/upload tokens (must be identical across replicas) |
| `ADMIN_PASSCODE` | *(blank)* | Optional setup passcode required to claim the initial admin account |
| `SMTP_*` / `VAPID_*` | *(blank)* | Email and Web Push credentials (also configurable inside **Admin Console → Settings**) |

---

## Backups & Upgrades

- **SQLite Backups**: Stop the server (`SIGTERM` automatically flushes `PRAGMA wal_checkpoint(TRUNCATE)`) and copy `DATA_DIR` (`huduma.db` + `uploads/`).
- **PostgreSQL Backups**: Run `pg_dump --format=custom --no-owner "$DATABASE_URL" -f huduma-backup.dump`. If using `STORAGE_DRIVER=s3`, ensure bucket versioning or lifecycle backups are enabled on your object bucket.
- **Upgrades**: Pull the latest code, run `npm install && npm run build`, and restart the process (pending SQL migrations in `migrations/` run automatically on startup; see `migrations/README.md` or run `npm run migrate:status` to inspect applied versions).
