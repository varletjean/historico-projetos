# ---------- etapa 1: compila o front-end (React + Vite)
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --workspace client --include-workspace-root=false
COPY client client
RUN npm run build --workspace client

# ---------- etapa 2: imagem final só com a API + arquivos estáticos
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3001 \
    CACHE_DIR=/data/cache \
    PROJECTS_FILE=/config/projects.json
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --workspace server --include-workspace-root=false --omit=dev && npm cache clean --force
COPY server/src server/src
COPY --from=build /app/client/dist client/dist
COPY projects.json /config/projects.json
RUN mkdir -p /data/cache && chown -R node:node /data
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:3001/api/health || exit 1
CMD ["node", "server/src/index.js"]
