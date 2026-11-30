# syntax=docker/dockerfile:1.7
# Builds the Next.js app as a standalone server.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/core/package.json packages/core/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --include-workspace-root -w @platform/shared -w @rrm/web
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/web apps/web
# In production the load balancer routes /api/* to the API directly; this is the fallback proxy target.
ARG API_ORIGIN=http://localhost:4000
ENV API_ORIGIN=$API_ORIGIN NEXT_TELEMETRY_DISABLED=1
RUN npm run build -w @platform/shared && npm run build -w @rrm/web

FROM node:22-alpine
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
