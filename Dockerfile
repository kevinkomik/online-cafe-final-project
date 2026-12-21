# Dockerfile бэкенда «КафеОнлайн» (Django + DRF + psycopg2).
# Контекст сборки — корень репозитория, потому что код лежит в backend/.
# Целевые этапы: dev (runserver, код приходит томом) и prod (gunicorn).
#   docker build --target dev|prod -t cafe-online-web .

FROM python:3.12-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /app

# libpq5 — рантайм-библиотека PostgreSQL, нужна psycopg2 (psycopg2-binary)
RUN apt-get update \
    && apt-get install -y --no-install-recommends libpq5 \
    && rm -rf /var/lib/apt/lists/*

# Сначала только requirements — слой с зависимостями кешируется отдельно от кода
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# Код бэкенда: manage.py и пакеты config/, accounts/, menu/, orders/ ... ложатся в /app
COPY backend/ ./
# BASE_DIR = /app  ->  STATIC_ROOT=/app/staticfiles, MEDIA_ROOT=/app/media
# WSGI-модуль — config.wsgi:application (config/wsgi.py)
#
# Каталоги для статики и медиа создаём здесь и сразу отдаём пользователю app.
# Иначе Docker создаст точку монтирования тома сам — от root, и collectstatic
# в контейнере, который работает не от root, упадёт с Permission denied.
RUN mkdir -p /app/staticfiles /app/media \
    && useradd --uid 1000 --create-home app \
    && chown -R app:app /app


# Разработка: код монтируется томом ./backend:/app, runserver сам перезапускается
FROM base AS dev
USER app
EXPOSE 8000
CMD ["python", "manage.py", "runserver", "0.0.0.0:8000"]


# Прод: gunicorn. Статику собирает сервис migrate (collectstatic), отдаёт nginx.
FROM base AS prod
# gunicorn ставим только в прод-этап: это зависимость стенда, а не приложения
RUN pip install --no-cache-dir "gunicorn==23.0.0"
USER app
EXPOSE 8000
CMD ["gunicorn", "config.wsgi:application", \
     "--bind", "0.0.0.0:8000", \
     "--workers", "3", \
     "--access-logfile", "-"]
