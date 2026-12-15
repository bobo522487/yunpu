# syntax=docker/dockerfile:1
FROM docker.io/library/node:26-slim

WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3001 \
    TZ=Asia/Shanghai

RUN npm install -g pnpm@12.18.0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
COPY packages/genealogy-core/package.json packages/genealogy-core/

RUN pnpm install --prod --frozen-lockfile --filter @yunpu/api... \
    && pnpm store prune \
    && rm -rf /root/.local/share/pnpm /root/.cache

COPY apps/api ./apps/api
COPY packages ./packages
COPY scripts/ts-ext-register.mjs ./scripts/ts-ext-register.mjs
COPY scripts/gc-media.ts ./scripts/gc-media.ts

RUN chown -R node:node /app

USER node
EXPOSE 3001

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3001/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "--import", "./scripts/ts-ext-register.mjs", "apps/api/src/index.ts"]
