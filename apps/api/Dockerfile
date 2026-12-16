FROM node:22-slim AS builder
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
RUN npm ci --workspace=@cryptix/shared --workspace=@cryptix/api --include-workspace-root

COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm --workspace=@cryptix/shared run build \
 && npm --workspace=@cryptix/api run db:generate \
 && npm --workspace=@cryptix/api run build \
 && mkdir -p /app/apps/api/node_modules

FROM node:22-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates python3 python3-pip wget \
 && pip3 install --no-cache-dir --break-system-packages pymupdf pillow reportlab \
 && ln -sf /usr/bin/python3 /usr/local/bin/python \
 && rm -rf /var/lib/apt/lists/*
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder /app/apps/api/package.json ./apps/api/package.json
COPY puzzles/generators ./puzzles/generators

USER node
WORKDIR /app/apps/api
EXPOSE 3001
HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/api/v1/health/live || exit 1
CMD ["node", "--max-old-space-size=384", "dist/main.js"]
