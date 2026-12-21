# КафеОнлайн — веб-приложение онлайн-заказов

Полноценное приложение кафе: онлайн-меню с фильтрами, корзина, оформление
заказа (самовывоз/доставка), история заказов с живым статусом, отзывы и
админ-панель со статистикой.

**Стек:** Django 5 + DRF + SimpleJWT + PostgreSQL 16 · React 19 + Vite + Tailwind CSS 4 +
Recharts + axios + React Router.

---

## Быстрый старт

### Вариант 1 — одной командой (Windows, PowerShell)

```powershell
.\start.ps1
```

Скрипт поднимает портативный PostgreSQL (порт 5433) и Django, который отдаёт
собранный React. Откройте **http://127.0.0.1:8000**.

### Вариант 2 — вручную

```powershell
# 1. PostgreSQL (параметры уже в backend\.env, порт 5433)
#    база: cafe_db, пользователь: cafe, пароль: cafe

# 2. Бэкенд
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
python manage.py migrate
python manage.py seed_demo      # 7 категорий, 29 блюд с фото, 100+ заказов, отзывы
python manage.py runserver

# 3. Фронтенд — режим разработки с hot reload
cd ..\frontend
pnpm install
pnpm dev                        # http://127.0.0.1:5173, проксирует API на :8000
```

«Боевой» режим: соберите фронтенд, и Django на :8000 начнёт отдавать его сам.

```powershell
cd frontend
pnpm build                      # dist/ подхватывается Django автоматически
```

### Вариант 3 — в Docker (рекомендуется)

Docker избавляет от установки PostgreSQL и Node на машину: поднимается всё
необходимое, база — в контейнере со своим томом.

**Режим разработки** (Django с автоперезагрузкой + Vite с hot reload):

```powershell
docker compose up -d --build
docker compose exec web python manage.py migrate
docker compose exec web python manage.py seed_demo
```

- витрина: http://localhost:5173
- API и Django-админка: http://localhost:8000

Порт базы — **5433**, чтобы не конфликтовать с локальным PostgreSQL.

**Прод-подобный стенд** (gunicorn + nginx, `DEBUG=False`, статика через nginx):

```powershell
copy .env.docker.prod.example .env.docker.prod
# при необходимости поправьте в нём пароли и DJANGO_SECRET_KEY

docker compose -f docker-compose.prod.yml --env-file .env.docker.prod up -d --build
docker compose -f docker-compose.prod.yml --env-file .env.docker.prod exec web python manage.py seed_demo
```

- сайт: **http://localhost** (порт 80)
- наружу открыт только nginx; gunicorn и база доступны лишь внутри сети Docker

Флаг `--env-file` обязателен: без него Docker Compose подставит переменные из `.env`,
предназначенного для режима разработки, и стенд попробует подключиться к базе
с чужими логином и паролем.

Проверить, что всё живо:

```powershell
docker compose -f docker-compose.prod.yml --env-file .env.docker.prod ps
curl.exe -s http://localhost/api/categories/
```

Остановить и убрать вместе с данными:

```powershell
docker compose down             # остановить
docker compose down -v          # остановить и удалить базу
```

### Тестовые аккаунты

| Роль | Email | Пароль |
|---|---|---|
| Администратор | `admin@cafe.ru` | `admin12345` |
| Клиент | `client@cafe.ru` | `client12345` |

- Пользовательская админ-панель: http://127.0.0.1:8000/admin/stats
- Django-админка: http://127.0.0.1:8000/django-admin/
- API: http://127.0.0.1:8000/api/

---

## Страницы

| Маршрут | Что там |
|---|---|
| `/` | меню: hero, категории, поиск, фильтр по цене, сортировка, карточки блюд |
| `/dish/:id` | карточка блюда, рейтинг, отзывы, добавление в корзину |
| `/cart` | корзина с изменением количества |
| `/checkout` | оформление: самовывоз/доставка, адрес, телефон, итог |
| `/orders` | история заказов со статусами |
| `/orders/:id` | детали заказа, таймлайн статуса (polling 5 c), отмена, отзыв |
| `/login`, `/register` | вход и регистрация |
| `/admin/stats` | KPI + 3 графика (Recharts), диапазон дат |
| `/admin/dishes` | CRUD блюд с загрузкой фото |
| `/admin/categories` | CRUD категорий |
| `/admin/orders` | таблица заказов, смена статусов |
| `/admin/reviews` | модерация отзывов |

---

## Возможности

### Клиент
- регистрация и вход по email (JWT: access + refresh, автообновление токена);
- меню: категории, поиск, фильтр по цене, сортировка, рейтинг блюд;
- карточка блюда с отзывами и средним рейтингом;
- корзина с сохранением в `localStorage`;
- оформление заказа: самовывоз / доставка (фиксированные 199 ₽), адрес, телефон;
- история заказов и детальная страница;
- **живой статус** — polling `GET /api/orders/{id}/` каждые 5 секунд;
- отмена заказа, пока он в статусе «Новый»;
- отзыв на блюдо (звёзды + текст) только после получения заказа.

### Администратор
- CRUD категорий и блюд с загрузкой фото (multipart);
- управление заказами: смена статусов по допустимым переходам;
- модерация отзывов (одобрить / скрыть);
- статистика: заказы по дням, выручка по дням, топ-5 блюд, KPI,
  произвольный диапазон дат.

---

## Модель данных

```
User        id, email, password, full_name, phone, role[client|admin], created_at
Category    id, name, is_active
Dish        id, category_id, name, description, price, image, is_available
Order       id, user_id, status, delivery_type[pickup|delivery],
            address, phone, total_price, delivery_price, created_at
OrderItem   id, order_id, dish_id, quantity, price_at_order
Review      id, user_id, dish_id, order_id, rating(1–5), text, is_approved, created_at
```

Статусы заказа: `new → accepted → cooking → ready → completed`, а также `cancelled`.

### Бизнес-правила

1. **Статусы меняет только админ**, и только по разрешённым переходам
   (`Order.TRANSITIONS`). Попытка `new → completed` вернёт 400.
2. **Клиент может отменить только заказ в статусе `new`.**
3. **Отзыв** доступен только по заказу со статусом `completed`, только на блюдо
   из этого заказа, один раз на блюдо в заказе (`UniqueConstraint`).
4. **Цены фиксируются** в `OrderItem.price_at_order`; итог считается на сервере,
   данные клиента (цена, сумма) не принимаются.
5. **Отзывы публичны только после модерации** (`is_approved=True`).

---

## API

Полный контракт с примерами — в [API_CONTRACT.md](API_CONTRACT.md).
Готовая коллекция Postman — [postman_collection.json](postman_collection.json)
(переменные `access`/`refresh` подставляются после запроса Login).

```
POST /api/auth/register/            регистрация (+ JWT)
POST /api/auth/login/               вход по email
POST /api/auth/refresh/             обновление access-токена
GET  /api/auth/me/                  профиль

GET  /api/categories/               категории
GET  /api/dishes/?category=&search=&min_price=&max_price=&ordering=
GET  /api/dishes/{id}/
GET  /api/dishes/{id}/reviews/      одобренные отзывы

POST /api/orders/                   создать заказ
GET  /api/orders/my/                мои заказы
GET  /api/orders/{id}/              детали + статус (polling)
POST /api/orders/{id}/cancel/       отмена (только new)
POST /api/reviews/                  отзыв после completed

GET/POST/PATCH/DELETE /api/admin/categories/
GET/POST/PATCH/DELETE /api/admin/dishes/
GET   /api/admin/orders/?status=&delivery_type=&search=
PATCH /api/admin/orders/{id}/status/
GET   /api/admin/reviews/?approved=
PATCH /api/admin/reviews/{id}/approve/
GET   /api/admin/stats/?from=&to=
```

Права: `IsAdminRole` для `/api/admin/*`, `IsAuthenticated` для заказов и отзывов,
`AllowAny` — для меню и регистрации/входа.

---

## Структура проекта

```
backend/
  accounts/     кастомный User (email вместо username), JWT, роли, права
  menu/         Category, Dish, публичное API, команды seed_demo и refetch_photos
  orders/       Order, OrderItem, создание заказа, отмена, статусы
  reviews/      Review, правило «только после completed», публикация после модерации
  analytics/    статистика: TruncDate, Count, Sum
  admin_api/    CRUD и модерация для администратора
  config/       настройки, URL, раздача SPA и media
  scripts/      api_smoke.py — сквозной тест API
frontend/
  src/api/       axios + интерсептор refresh-токена
  src/context/   Auth, Cart, Toast
  src/components/Layout, AdminLayout, DishCard, Modal, Stars, StatusPill…
  src/pages/     меню, блюдо, корзина, checkout, заказы, авторизация
  src/pages/admin/ dishes, categories, orders, reviews, stats
  scripts/       build.mjs / dev.mjs — сборка, совместимая с ограниченными средами
```

### О сборке фронтенда

`pnpm build` запускает `scripts/build.mjs` — тот же Vite/Rollup-пайплайн,
но с in-process заменой esbuild (JSX через Babel). Это сделано потому, что
среда, в которой собирался проект, запрещает запуск дочерних процессов;
на обычной машине результат идентичен стандартному `vite build`. Внутри
`scripts/` также лежит `dev.mjs` для такого же ограниченного окружения.

---

## Тестирование

Сквозной смоук-тест API (45 проверок: авторизация, фильтры, расчёт суммы,
переходы статусов, права, модерация отзывов, статистика):

```powershell
cd backend
python manage.py runserver          # в отдельном окне
python scripts/api_smoke.py
```

```
Итого: 45 PASS, 0 FAIL
```

Дополнительно: DRF Browsable API (`http://127.0.0.1:8000/api/`),
Postman-коллекция, Django-админка.

---

## Решения, которые стоит защищать

| Решение | Обоснование |
|---|---|
| **JWT в localStorage + axios-интерсептор** | простота для SPA; при 401 один запрос на refresh, остальные ждут его результата (очередь), затем повторяются |
| **Кастомная модель User без username** | email как логин; собственный `UserManager`, иначе `create_user` требует username |
| **Статусы через `TextChoices` + карта переходов** | бизнес-правила в модели, а не во вьюхах; один источник правды для API и админки |
| **Цена на момент заказа** | история заказов не «плывёт» при изменении цен в меню |
| **Polling вместо WebSocket** | 5 секунд достаточно для статуса заказа, нет инфраструктуры каналов |
| **Статистика на агрегатах БД** | `TruncDate`, `Count`, `Sum` — без выгрузки всех заказов в Python |
| **Модерация отзывов** | защита от накрутки рейтинга |
| **Демо-данные командой** | `seed_demo --reset` воспроизводит состояние за минуту |

---

## Ограничения

- доставка имеет фиксированную стоимость (199 ₽) — по ТЗ;
- статус обновляется polling-ом, а не push-уведомлениями;
- фото блюд загружаются в `MEDIA_ROOT` и раздаются Django (в dev);
- оплата не подключена — заказ создаётся сразу;
- Django-админка вынесена на `/django-admin/`, чтобы не конфликтовать
  с клиентской админкой `/admin/*`.

## Источники фотографий

Демо-фотографии загружены с Wikimedia Commons (лицензии CC).
Список авторов и лицензий — `backend/media/dishes/CREDITS.md`.
