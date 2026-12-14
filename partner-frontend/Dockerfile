# =============================================
# Stage 1: Builder - Generate SQL contract & build Partner Portal
# Build context must be repository root (.)
# =============================================
FROM node:22-alpine AS builder

WORKDIR /workspace

RUN apk add --no-cache libc6-compat

COPY database ./database
COPY partner-frontend/package*.json ./partner-frontend/

WORKDIR /workspace/partner-frontend
RUN npm ci

COPY partner-frontend ./

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production

ARG PARTNER_BACKEND_URL=http://backend:5000
ARG NEXT_PUBLIC_ADMIN_ORIGIN=http://localhost:3002
ENV PARTNER_BACKEND_URL=$PARTNER_BACKEND_URL
ENV NEXT_PUBLIC_ADMIN_ORIGIN=$NEXT_PUBLIC_ADMIN_ORIGIN

RUN npm run build

# =============================================
# Stage 2: Production runner
# =============================================
FROM node:22-alpine AS production

WORKDIR /workspace/partner-frontend

RUN apk add --no-cache dumb-init

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3001

COPY --from=builder /workspace/partner-frontend/package*.json ./
COPY --from=builder /workspace/partner-frontend/node_modules ./node_modules
COPY --from=builder /workspace/partner-frontend/.next ./.next
COPY --from=builder /workspace/partner-frontend/public ./public
COPY --from=builder /workspace/partner-frontend/next.config.js ./next.config.js

EXPOSE 3001

ENTRYPOINT ["dumb-init", "--"]
CMD ["npx", "next", "start", "--port", "3001"]
