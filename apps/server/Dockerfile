# Sürekli çalışan arka uç (API + SSE + MQTT abonesi) — Render / Railway / Fly.io / VPS
# Depo kökünden derleyin:  docker build -f apps/server/Dockerfile -t bap-api .
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @bap/server --include-workspace-root=false
COPY packages/shared packages/shared
COPY apps/server apps/server
RUN npm run build --workspace @bap/server

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @bap/server --include-workspace-root=false --omit=dev && npm cache clean --force
COPY --from=build /app/apps/server/dist apps/server/dist
USER node
EXPOSE 4000
CMD ["node", "apps/server/dist/index.js"]
