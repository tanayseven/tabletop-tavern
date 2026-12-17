# The signalling server's image. Build from the repository root, so the
# workspace lockfile pins `ws` exactly:
#
#   docker build -f server/signal/Dockerfile -t tabletop-tavern-signal .

FROM node:24.21.0-alpine AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@12.4.0 --activate
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY server/signal/package.json server/signal/
RUN pnpm install --frozen-lockfile --prod --filter @tabletop-tavern/signal
COPY server/signal/src server/signal/src

FROM node:24.21.0-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8787
COPY --from=build /app /app
USER node
EXPOSE 8787
CMD ["node", "server/signal/src/main.ts"]
