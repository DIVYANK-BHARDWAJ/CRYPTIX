FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace=@cryptix/shared --workspace=@cryptix/web --include-workspace-root

COPY packages/shared packages/shared
COPY apps/web apps/web
RUN npm --workspace=@cryptix/shared run build \
 && npm --workspace=@cryptix/web run build

FROM nginx:1.27-alpine AS runner
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
