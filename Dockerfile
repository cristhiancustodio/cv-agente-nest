# Imagen de producción. Se construye y levanta con docker compose (ver docker-compose.yml).

# ── Compilar ──
FROM node:24-alpine AS build
WORKDIR /app
# prisma/ va antes de `npm ci`: el postinstall ejecuta `prisma generate`.
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci
COPY nest-cli.json tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# ── Solo dependencias de producción ──
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

# ── Imagen final ──
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY knowledge ./knowledge
COPY certs ./certs
USER node
EXPOSE 3002
CMD ["node", "dist/main"]
