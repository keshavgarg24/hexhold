FROM node:22-alpine AS base
RUN npm install -g pnpm@12.9.1
WORKDIR /app

FROM base AS manifests
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
# Listed so the lockfile matches; their tools are not installed.
COPY tools/worldgen/package.json tools/worldgen/
COPY apps/mobile/package.json apps/mobile/

FROM manifests AS build
# Where browsers fetch the map from; empty means the app serves it itself.
ARG VITE_WORLD_URL=""
ENV VITE_WORLD_URL=$VITE_WORLD_URL
# Who runs this copy of the site, as the privacy and terms pages say.
ARG VITE_OPERATOR_NAME=""
ARG VITE_CONTACT_EMAIL=""
ENV VITE_OPERATOR_NAME=$VITE_OPERATOR_NAME VITE_CONTACT_EMAIL=$VITE_CONTACT_EMAIL
# The web build needs more than Node's default on a 2 GB server.
ENV NODE_OPTIONS=--max-old-space-size=1536
RUN pnpm install --frozen-lockfile --filter '!@hexhold/worldgen' --filter '!@hexhold/mobile'
COPY tsconfig.base.json ./
COPY apps apps
COPY packages packages
RUN pnpm --filter './apps/*' build

FROM manifests AS runtime-deps
RUN pnpm install --frozen-lockfile --prod --filter @hexhold/server...

# The map is not baked in: it is large, changes rarely, and is mounted at /world.
FROM node:22-alpine
ENV NODE_ENV=production WORLD_DIR=/world
WORKDIR /app
COPY --from=runtime-deps /app ./
COPY --from=build /app/apps/server/dist apps/server/dist
COPY --from=build /app/apps/web/dist apps/web/dist
USER node
EXPOSE 3001
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s CMD wget -qO- http://127.0.0.1:3001/ready || exit 1
CMD ["node", "apps/server/dist/main.js"]
