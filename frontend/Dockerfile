# Dockerfile фронтенда «КафеОнлайн» (React 19 + Vite 6 + Tailwind 4, пакетный менеджер pnpm).
# Контекст сборки — корень репозитория: образу нужны и frontend/, и nginx/default.conf.
# Этапы: dev (Vite dev-сервер), build (сборка dist), prod (nginx раздаёт статику).

# node-этап с pnpm: в node:24-slim pnpm нет из коробки
FROM node:24-slim AS node
RUN npm install -g pnpm@10
WORKDIR /app


# Разработка: docker-compose.yml ставит зависимости и запускает pnpm dev
FROM node AS dev
EXPOSE 5173
CMD ["pnpm", "dev"]


# Сборка React — в итоговый образ Node не попадает
FROM node AS build
# Заглушка esbuild (frontend/scripts/esbuild-shim.mjs) нужна только в среде,
# где нельзя запускать дочерние процессы. В CI и при обычной сборке проблемы
# нет, поэтому передаём USE_REAL_ESBUILD=1 и собираем штатным esbuild —
# так проверяется именно тот путь сборки, что и на стенде.
ARG USE_REAL_ESBUILD=0
ENV USE_REAL_ESBUILD=$USE_REAL_ESBUILD
# Сначала манифесты: слой с зависимостями кешируется отдельно от исходников
COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY frontend/ ./
RUN pnpm build


# Прод: nginx отдаёт собранный dist и проксирует /api и /django-admin в Django
FROM nginx:1.29-alpine AS prod
COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
