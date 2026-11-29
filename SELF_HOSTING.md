# Self-Hosting Guide — Huduma Hub

Huduma Hub runs as a single Node.js service on port **3000** (HTTP + WebSockets + SQLite + file uploads) and requires **no external database server**.

All persistent data (the SQLite database `huduma.db` and uploaded files under `uploads/`) can live in a single directory (`DATA_DIR`).

---

## Option 1: Docker (Fastest — Any OS)

**Prerequisites:** [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Windows/macOS) or Docker Engine + Compose (Linux).

```bash
docker compose up -d --build
```

Open **`http://localhost:3000`** in your browser to complete first-time setup.

- All database records and uploaded files are persisted in `./data`.
- To update after pulling new code:
  ```bash
  docker compose up -d --build
  ```
- To view logs or stop:
  ```bash
  docker compose logs -f
  docker compose down
  ```

---

## Option 2: Windows

**Prerequisites:** [Node.js 22 LTS or newer](https://nodejs.org/) (check "Automatically install the necessary tools" if prompted, or standard installer).

### Quick Start (Double-click or PowerShell / CMD)
Run `scripts\start.bat` (or in PowerShell / Command Prompt):

```bat
npm install
npm run start:prod
```

`npm run start:prod` automatically creates `.env` if missing, builds the frontend if needed, and starts the production server on **`http://localhost:3000`**.

### Keep Running in Background on Windows (Optional)
Using [PM2](https://pm2.keymetrics.io/):
```bat
npm install -g pm2
npm run build
pm2 start scripts\start-prod.mjs --name huduma-hub
pm2 save
```
*(Or create a Windows Task Scheduler task at startup running `cmd /c "cd /d C:\path\to\huduma-hub && npm run start:prod"`.)*

---

## Option 3: Linux (Ubuntu / Debian / RHEL)

**Prerequisites:** Node.js 22+ and build tools (for native SQLite bindings if needed):

```bash
# Ubuntu / Debian example (Node 22)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs build-essential
```

### Quick Start
```bash
./scripts/start.sh
```
*(Or manually: `npm install && npm run start:prod`)*

### Run as a `systemd` Service (Auto-start on Boot)
1. Build once:
   ```bash
   npm install
   npm run build
   ```
2. Create `/etc/systemd/system/huduma-hub.service` (adjust `User`, `WorkingDirectory`, and `DATA_DIR`):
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
   ExecStart=/usr/bin/node /opt/huduma-hub/server.ts
   Restart=on-failure
   RestartSec=5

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

## Option 4: macOS

**Prerequisites:** [Homebrew](https://brew.sh/) + Node.js 22+:

```bash
brew install node@22
```

### Quick Start
```bash
./scripts/start.sh
```
*(Or manually: `npm install && npm run start:prod`)*

Open **`http://localhost:3000`**. To keep it running in the background:
```bash
npm install -g pm2
pm2 start scripts/start-prod.mjs --name huduma-hub
pm2 startup
pm2 save
```

---

## Nginx Reverse Proxy & HTTPS (SSL)

A ready-to-use Nginx configuration is included at **`deploy/nginx.conf`**. It configures:
- WebSocket upgrade headers (`Upgrade`, `Connection`) for real-time messaging
- `client_max_body_size 30M` for 25 MB chat attachments, voice notes, and logos
- `X-Forwarded-Proto` and `X-Forwarded-For` so session cookies and QR links work properly behind TLS

### Setup on Ubuntu / Debian
```bash
sudo apt-get install -y nginx
sudo cp deploy/nginx.conf /etc/nginx/sites-available/huduma-hub
# Edit server_name to match your domain or LAN IP
sudo nano /etc/nginx/sites-available/huduma-hub

sudo ln -sf /etc/nginx/sites-available/huduma-hub /etc/nginx/sites-enabled/huduma-hub
sudo nginx -t && sudo systemctl reload nginx
```

### Enable Free HTTPS with Let's Encrypt
*(Recommended so Web Push notifications, camera/mic voice notes, and Secure cookies work on all browsers)*
```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d huduma.example.com
```

### Using Nginx on Windows or macOS
- **Windows:** Copy the `map` + `server` blocks from `deploy/nginx.conf` into `C:\nginx\conf\nginx.conf` inside the `http { ... }` block, then run `nginx -s reload`.
- **macOS (Homebrew):** `brew install nginx`, copy `deploy/nginx.conf` to `/opt/homebrew/etc/nginx/servers/huduma-hub.conf` (Apple Silicon) or `/usr/local/etc/nginx/servers/huduma-hub.conf` (Intel), and run `brew services restart nginx`.

---

## Configuration & Backups

### Environment Variables (`.env`)
Copy `.env.example` to `.env` (or let `npm run start:prod` create it automatically):

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP & WebSocket port |
| `HOST` | `0.0.0.0` | Network interface to bind |
| `DATA_DIR` | *(project root)* | Directory storing `huduma.db` and `uploads/` (set to `./data` or `/app/data` for easy backups) |
| `SESSION_SECRET` | *(auto-persisted)* | Signing key for signed upload URLs |
| `ADMIN_PASSCODE` | *(blank)* | Optional passcode gate for claiming the first admin account |

SMTP Email and Web Push (VAPID) settings can be configured either in `.env` or directly inside the **Admin Console → Settings** UI.

### Simple Backup
If `DATA_DIR` is set (e.g. `./data`), stop the app (or snapshot cleanly) and back up that single folder (`huduma.db` + `uploads/`). Health check endpoint for uptime monitors: `GET /api/health`.
