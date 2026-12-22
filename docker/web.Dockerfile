# syntax=docker/dockerfile:1
FROM docker.io/library/node:26-slim AS builder

WORKDIR /app

RUN npm install -g pnpm@12.18.0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
COPY packages/genealogy-core/package.json packages/genealogy-core/
COPY packages/book-engine/package.json packages/book-engine/

RUN pnpm install --frozen-lockfile --filter @yunpu/web...

COPY apps/web ./apps/web
COPY packages ./packages

RUN pnpm --filter @yunpu/web run build

FROM docker.io/library/caddy:2-alpine AS runtime

ENV TZ=Asia/Shanghai

COPY docker/Caddyfile /etc/caddy/Caddyfile
COPY --from=builder /app/apps/web/dist /srv

EXPOSE 80 443
