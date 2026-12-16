# syntax=docker/dockerfile:1
FROM mirror.gcr.io/library/node:20-alpine AS builder
WORKDIR /app
COPY backend/package*.json backend/
RUN cd backend && npm ci --omit=dev
COPY backend ./backend
COPY frontend ./frontend
COPY content/walkthrough ./content/walkthrough
COPY THE_COGNOSCENT_ECHO.pdf ./

FROM mirror.gcr.io/library/node:20-alpine AS production
RUN apk add --no-cache curl tini && apk upgrade --no-cache
WORKDIR /app
COPY --from=builder --chown=node:node /app ./
COPY --chown=node:node scripts ./scripts
USER node
ENV NODE_ENV=production
ENV PORT=3001
HEALTHCHECK --interval=30s --timeout=3s --start-period=40s CMD curl -fsS http://127.0.0.1:3001/health || exit 1
EXPOSE 3001
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "backend/src/server_fastify.js"]
