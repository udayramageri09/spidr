# syntax=docker/dockerfile:1

# ---- deps: full install (incl. devDependencies) so the postinstall hook can run
#            `prisma generate` against the schema, and so `build` below has tsc ----
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

# ---- build: compile TypeScript (src/) to dist/ ----
FROM deps AS build
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# ---- production: runtime-only image, non-root, no devDependencies ----
FROM node:24-alpine AS production
ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
# --ignore-scripts: skips the postinstall `prisma generate` hook here, because
# the `prisma` CLI itself is a devDependency and isn't installed by this
# `--omit=dev` install. The already-generated client is copied in below instead.
RUN npm ci --omit=dev --ignore-scripts

COPY --from=deps /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=deps /app/node_modules/@prisma/client ./node_modules/@prisma/client
COPY --from=build /app/dist ./dist
COPY prisma ./prisma

RUN addgroup -S spidr && adduser -S spidr -G spidr && chown -R spidr:spidr /app
USER spidr

EXPOSE 4000
CMD ["node", "dist/server.js"]
