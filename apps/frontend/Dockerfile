FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/frontend/package.json apps/frontend/package.json
COPY apps/backend/package.json apps/backend/package.json

RUN npm ci --workspace=@vacancies-analysis/frontend --include-workspace-root

COPY apps/frontend apps/frontend

ARG VITE_API_URL
ENV VITE_API_URL=${VITE_API_URL}

RUN npm run build -w @vacancies-analysis/frontend

FROM nginx:alpine AS runner

COPY apps/frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/frontend/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
