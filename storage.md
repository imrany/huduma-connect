# Shared S3-Compatible Object Storage Guide — Huduma Hub

Connecting multiple Huduma Hub server instances to a **shared S3-compatible object store** via `STORAGE_DRIVER=s3` enables horizontal scaling, zero-downtime rolling deployments, and containerized cloud setups (such as Docker Swarm, Kubernetes, AWS ECS, Fly.io, or multi-VPS load-balanced clusters).

---

## Why Shared Object Storage is Essential for Multiple Instances

When you run 2 or more replicas of Huduma Hub behind a load balancer, users will upload chat attachments, department logos, ID documents, and profile avatars. 
- If uploads are saved to **local disk (`DATA_DIR/uploads`)**, Instance A will save a file locally, but if a user's next HTTP request or WebSocket ping hits Instance B, that file will return a `404 Not Found`.
- By setting `STORAGE_DRIVER=s3`, **every uploaded file is automatically encrypted at rest (`HED1`) and streamed directly to your shared bucket** (AWS S3, Cloudflare R2, MinIO, or Supabase Storage). Any instance can instantly stream, read, or delete any file securely.

---

## Step-by-Step Configuration & Environment Variables

To enable S3-compatible object storage across your server instances, configure the following environment variables in your `.env` file or orchestrator config:

```env
# 1. Enable S3 storage driver explicitly (or leave 'auto' which activates S3 whenever bucket + keys are present)
STORAGE_DRIVER=s3

# 2. S3 Bucket Name
S3_BUCKET=huduma-hub-media

# 3. Cloud Region (use 'auto' for Cloudflare R2 or MinIO, or 'us-east-1', 'eu-west-1' for AWS)
S3_REGION=auto

# 4. S3 API Endpoint (leave blank for AWS S3, or provide your custom endpoint URL)
# - Cloudflare R2: https://<account_id>.r2.cloudflarestorage.com
# - MinIO / Self-hosted: https://minio.example.com:9000
# - Supabase Storage: https://<project_ref>.supabase.co/storage/v1/s3
S3_ENDPOINT=https://<account_id>.r2.cloudflarestorage.com

# 5. API Credentials
S3_ACCESS_KEY_ID=your_access_key_id_here
S3_SECRET_ACCESS_KEY=your_secret_access_key_here

# 6. Path-Style URLs (recommended true for MinIO and R2/GCS subdomains)
S3_FORCE_PATH_STYLE=true

# 7. Key Prefix (keeps files organized if sharing a bucket with other apps)
S3_KEY_PREFIX=huduma
```

---

## Provider-Specific Setup Guides

### 1. Cloudflare R2 (Recommended for zero egress fees)
1. Go to **Cloudflare Dashboard → R2 → Create Bucket** (e.g., `huduma-hub-media`).
2. Go to **R2 API Tokens → Create API Token** with `Object Read & Write` permissions.
3. Copy your **Access Key ID**, **Secret Access Key**, and the **S3 Endpoint** (`https://<ACCOUNT_ID>.r2.cloudflarestorage.com`).
4. Configure:
   ```env
   STORAGE_DRIVER=s3
   S3_BUCKET=huduma-hub-media
   S3_REGION=auto
   S3_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
   S3_ACCESS_KEY_ID=<your-r2-access-key>
   S3_SECRET_ACCESS_KEY=<your-r2-secret-key>
   S3_FORCE_PATH_STYLE=true
   ```

### 2. AWS S3
1. Create an S3 Bucket in your desired region (e.g., `eu-west-1`).
2. Create an IAM User or IAM Role with `AmazonS3FullAccess` (or a scoped policy for `PutObject`, `GetObject`, `DeleteObject`).
3. Generate Access Keys.
4. Configure:
   ```env
   STORAGE_DRIVER=s3
   S3_BUCKET=huduma-hub-media
   S3_REGION=eu-west-1
   # Leave S3_ENDPOINT blank to use official AWS regional endpoints
   S3_ACCESS_KEY_ID=<your-aws-key>
   S3_SECRET_ACCESS_KEY=<your-aws-secret>
   S3_FORCE_PATH_STYLE=false
   ```

### 3. MinIO (Self-Hosted Object Storage)
1. Deploy MinIO via Docker on your private network:
   ```bash
   docker run -d -p 9000:9000 -p 9001:9001 \
     -e MINIO_ROOT_USER=minioadmin \
     -e MINIO_ROOT_PASSWORD=minioadminsecure \
     minio/minio server /data --console-address ":9001"
   ```
2. Log into the MinIO console (`http://localhost:9001`) and create a bucket named `huduma-hub-media`.
3. Configure:
   ```env
   STORAGE_DRIVER=s3
   S3_BUCKET=huduma-hub-media
   S3_REGION=us-east-1
   S3_ENDPOINT=http://minio:9000
   S3_ACCESS_KEY_ID=minioadmin
   S3_SECRET_ACCESS_KEY=minioadminsecure
   S3_FORCE_PATH_STYLE=true
   ```

### 4. Supabase Storage (S3 Compatibility API)
1. Go to your Supabase Project Settings → **Storage** → **S3 API**.
2. Copy your S3 URI, Access Key, and Secret.
3. Configure:
   ```env
   STORAGE_DRIVER=s3
   S3_BUCKET=huduma-bucket-name
   S3_REGION=us-east-1
   S3_ENDPOINT=https://<project-ref>.supabase.co/storage/v1/s3
   S3_ACCESS_KEY_ID=<supabase-s3-access-key>
   S3_SECRET_ACCESS_KEY=<supabase-s3-secret>
   S3_FORCE_PATH_STYLE=true
   ```

---

## How Huduma Hub Interacts with S3 Under the Hood (`server/storage.ts`)

When `STORAGE_DRIVER=s3` is active:
1. **Zero-Dependency AWS SigV4 Signer:** Huduma Hub includes a built-in cryptographic AWS Signature Version 4 signing engine (`buildS3Request` in `server/storage.ts`) without requiring heavy official SDK packages.
2. **Encrypted Streaming on Upload (`putStoredFile`):** Uploaded files are chunked, encrypted at rest (`HED1` format with authenticated AES encryption), and uploaded securely via HTTP `PUT` with SHA-256 payload hashing.
3. **HTTP Range & Chunked Streaming (`sendStoredFile`):** When users stream media or download files, Huduma Hub fetches only the required byte ranges or decrypts chunks on the fly without loading entire large files into server RAM.
4. **Resilience:** If S3 is temporarily unreachable, health checks (`GET /api/health`) reflect the degraded storage status so your orchestrator can route traffic safely.
