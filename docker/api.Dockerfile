# syntax=docker/dockerfile:1
FROM docker.io/library/node:26-slim

WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3001 \
    TZ=Asia/Shanghai

RUN npm install -g pnpm@12.18.0 \
    && mkdir -p /app \
    && chown node:node /app

USER node

COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY --chown=node:node apps/api/package.json apps/api/
COPY --chown=node:node apps/web/package.json apps/web/
COPY --chown=node:node packages/db/package.json packages/db/
COPY --chown=node:node packages/shared/package.json packages/shared/
COPY --chown=node:node packages/genealogy-core/package.json packages/genealogy-core/

RUN pnpm install --prod --frozen-lockfile --filter @yunpu/api... \
    && pnpm store prune \
    && rm -rf /home/node/.local/share/pnpm /home/node/.cache

COPY --chown=node:node apps/api ./apps/api
COPY --chown=node:node packages ./packages
COPY --chown=node:node scripts/ts-ext-register.mjs ./scripts/ts-ext-register.mjs
COPY --chown=node:node scripts/gc-media.ts ./scripts/gc-media.ts

EXPOSE 3001

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3001/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "--import", "./scripts/ts-ext-register.mjs", "apps/api/src/index.ts"]
