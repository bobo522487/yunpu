# syntax=docker/dockerfile:1
FROM docker.io/library/node:26-slim AS deps

WORKDIR /app

RUN npm install -g pnpm@12.18.0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
COPY packages/genealogy-core/package.json packages/genealogy-core/
COPY packages/book-engine/package.json packages/book-engine/

# Install prod deps, then prune unused optional peers pulled in by better-auth
# (drizzle-kit, esbuild, react, react-dom, @types/*) plus TS declaration/map files.
# Cuts the compressed node_modules layer from ~23 MB down to ~4.2 MB.
RUN pnpm install --prod --frozen-lockfile --filter @yunpu/api... \
    && rm -rf \
      node_modules/.pnpm/drizzle-kit@* \
      node_modules/.pnpm/esbuild@* \
      node_modules/.pnpm/@esbuild+* \
      node_modules/.pnpm/react@* \
      node_modules/.pnpm/react-dom@* \
      node_modules/.pnpm/scheduler@* \
      node_modules/.pnpm/@types+* \
    && find node_modules -type f \( -name '*.d.ts' -o -name '*.d.mts' -o -name '*.d.cts' -o -name '*.map' \) -delete \
    && pnpm store prune \
    && rm -rf /root/.local/share/pnpm /root/.cache

FROM docker.io/library/node:26-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3001 \
    TZ=Asia/Shanghai

# Copy only the pruned node_modules tree & workspace symlinks (no global pnpm in runtime).
COPY --from=deps --chown=node:node /app/package.json /app/pnpm-workspace.yaml ./
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=deps --chown=node:node /app/apps/api/package.json ./apps/api/
COPY --from=deps --chown=node:node /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=deps --chown=node:node /app/packages/db/package.json ./packages/db/
COPY --from=deps --chown=node:node /app/packages/db/node_modules ./packages/db/node_modules
COPY --from=deps --chown=node:node /app/packages/shared/package.json ./packages/shared/
COPY --from=deps --chown=node:node /app/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=deps --chown=node:node /app/packages/genealogy-core/package.json ./packages/genealogy-core/
COPY --from=deps --chown=node:node /app/packages/book-engine/package.json ./packages/book-engine/

COPY --chown=node:node apps/api/src ./apps/api/src
COPY --chown=node:node packages/db/src ./packages/db/src
COPY --chown=node:node packages/db/migrations ./packages/db/migrations
COPY --chown=node:node packages/shared/src ./packages/shared/src
COPY --chown=node:node packages/genealogy-core/src ./packages/genealogy-core/src
COPY --chown=node:node packages/book-engine/src ./packages/book-engine/src
COPY --chown=node:node apps/web/public/images/front-matter ./apps/web/public/images/front-matter
COPY --chown=node:node scripts/ts-ext-register.mjs ./scripts/ts-ext-register.mjs
COPY --chown=node:node scripts/gc-media.ts ./scripts/gc-media.ts

USER node
EXPOSE 3001

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3001/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "--import", "./scripts/ts-ext-register.mjs", "apps/api/src/index.ts"]
