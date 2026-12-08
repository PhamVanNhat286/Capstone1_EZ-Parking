FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json ./
COPY backend/package.json backend/package-lock.json ./backend/
COPY frontend/package.json frontend/package-lock.json ./frontend/

RUN npm --prefix backend ci && npm --prefix frontend ci

COPY backend ./backend
COPY frontend ./frontend
COPY sql ./sql
COPY scripts ./scripts

ARG NEXT_PUBLIC_PARTNER_ORIGIN=http://localhost:3001
ENV NEXT_PUBLIC_PARTNER_ORIGIN=${NEXT_PUBLIC_PARTNER_ORIGIN}
ENV NEXT_TELEMETRY_DISABLED=1

RUN npm --prefix backend run build && npm --prefix frontend run build

FROM node:22-alpine AS production

WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1
ENV ADMIN_PORT=8000
ENV HOSTNAME=0.0.0.0

COPY package.json ./
COPY backend/package.json backend/package-lock.json ./backend/
COPY frontend/package.json frontend/package-lock.json ./frontend/

RUN npm --prefix backend ci --omit=dev && npm --prefix frontend ci

ENV NODE_ENV=production

COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/sql ./sql
COPY --from=builder /app/backend/dist ./backend/dist
COPY --from=builder /app/frontend/.next ./frontend/.next
COPY --from=builder /app/frontend/next.config.ts ./frontend/next.config.ts

EXPOSE 3002

HEALTHCHECK --interval=30s --timeout=10s --start-period=25s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8000/api/health || exit 1

CMD ["node", "scripts/run-all.cjs", "start"]

