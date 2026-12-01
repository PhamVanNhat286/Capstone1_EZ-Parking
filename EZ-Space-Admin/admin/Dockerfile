# =============================================
# Stage 1: Builder - Build Admin Backend (:8000) & Frontend (:3002)
# Build context: ./EZ-Space-Admin/admin
# =============================================
FROM node:22-alpine AS builder

WORKDIR /app

RUN apk add --no-cache libc6-compat

COPY package.json ./
COPY backend/package*.json ./backend/
COPY frontend/package*.json ./frontend/

RUN npm run install:all

COPY . .

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production

ARG NEXT_PUBLIC_PARTNER_ORIGIN=http://localhost:3001
ENV NEXT_PUBLIC_PARTNER_ORIGIN=$NEXT_PUBLIC_PARTNER_ORIGIN

RUN npm run build

# =============================================
# Stage 2: Production runner (Admin BE on 127.0.0.1:8000 + Admin FE on 0.0.0.0:3002)
# =============================================
FROM node:22-alpine AS production

WORKDIR /app

RUN apk add --no-cache dumb-init

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV ADMIN_PORT=8000

COPY --from=builder /app ./

EXPOSE 3002

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "scripts/run-all.cjs", "start"]
