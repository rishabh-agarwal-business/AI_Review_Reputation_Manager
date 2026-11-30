# syntax=docker/dockerfile:1.7
# Builds the NestJS API (also used as the background worker with WORKERS_ENABLED=true).
FROM node:22-alpine AS base
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/core/package.json packages/core/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

FROM base AS build
RUN npm ci --include-workspace-root -w @platform/shared -w @platform/core -w @rrm/api
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/api apps/api
RUN npm run build -w @platform/shared -w @platform/core && npm run build -w @rrm/api

FROM base AS prod-deps
RUN npm ci --omit=dev -w @platform/shared -w @platform/core -w @rrm/api

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
RUN apk add --no-cache tini
COPY --from=prod-deps /app/node_modules node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/packages/shared/package.json packages/shared/
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/packages/core/package.json packages/core/
COPY --from=build /app/packages/core/dist packages/core/dist
COPY --from=build /app/apps/api/package.json apps/api/
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/api/drizzle apps/api/drizzle
COPY infra/docker/api-entrypoint.sh /entrypoint.sh
# /data/uploads: owned by node so a Docker volume mounted there is writable (local storage on EC2).
RUN chmod +x /entrypoint.sh && chown -R node:node /app && mkdir -p /data/uploads && chown node:node /data/uploads
USER node
WORKDIR /app/apps/api
EXPOSE 4000
ENTRYPOINT ["/sbin/tini", "--", "/entrypoint.sh"]
