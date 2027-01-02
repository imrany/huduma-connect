# Stage 1: Install dependencies & build frontend
FROM node:22-alpine AS builder
WORKDIR /app

# Build tools needed for native better-sqlite3 if prebuilt binary is unavailable
RUN apk add --no-cache python3 make g++

COPY package.json package-lock.json* ./
RUN npm install

COPY . .
RUN npm run build && npm prune --omit=dev

# Stage 2: Lean production runtime (Node 22.18+ runs server.ts natively)
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    DB_DRIVER=auto \
    STORAGE_DRIVER=auto \
    DATA_DIR=/app/data

# Copy production dependencies, built SPA, and server runtime sources
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/server ./server
COPY --from=builder /app/src/db ./src/db
COPY --from=builder /app/src/lib ./src/lib
COPY --from=builder /app/migrations ./migrations

RUN mkdir -p /app/data/uploads && chown -R node:node /app
USER node

VOLUME ["/app/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then((r) => { if (!r.ok) process.exit(1); }).catch(() => process.exit(1));"

CMD ["node", "server.ts"]
