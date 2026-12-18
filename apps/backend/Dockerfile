FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/backend/package.json apps/backend/package.json
COPY apps/frontend/package.json apps/frontend/package.json
COPY packages/ingestion-core/package.json packages/ingestion-core/package.json

RUN npm ci --workspace=@vacancies-analysis/backend --include-workspace-root

COPY apps/backend apps/backend
COPY packages/ingestion-core packages/ingestion-core

RUN DATABASE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npm run prisma:generate -w @vacancies-analysis/backend \
  && npm run build -w @vacancies-analysis/backend \
  && mkdir -p /app/apps/backend/node_modules

FROM node:22-alpine AS runner

WORKDIR /app/apps/backend

ARG COMMIT_SHA=unknown
ENV COMMIT_SHA=${COMMIT_SHA}
ENV NODE_ENV=production

COPY --from=builder /app/node_modules /app/node_modules
COPY --from=builder /app/packages/ingestion-core /app/packages/ingestion-core
COPY --from=builder /app/apps/backend/node_modules ./node_modules
COPY --from=builder /app/package.json /app/package.json
COPY --from=builder /app/apps/backend/package.json ./package.json
COPY --from=builder /app/apps/backend/dist ./dist
COPY --from=builder /app/apps/backend/prisma ./prisma
COPY --from=builder /app/apps/backend/prisma.config.ts ./prisma.config.ts
COPY apps/backend/docker-entrypoint.sh ./docker-entrypoint.sh

RUN chmod +x ./docker-entrypoint.sh

EXPOSE 3000

ENTRYPOINT ["./docker-entrypoint.sh"]
