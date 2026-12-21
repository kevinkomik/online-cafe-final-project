# КафеОнлайн — веб-приложение онлайн-заказов

Полноценное приложение кафе: онлайн-меню с фильтрами, корзина, оформление
заказа (самовывоз/доставка), история заказов с живым статусом, отзывы и
админ-панель со статистикой и выгрузкой отчётов.

**Стек:** Django 5.1.4 + DRF 3.15 + SimpleJWT + PostgreSQL 16 · React 19 +
TypeScript + Vite 6 + Tailwind CSS 4 + TanStack Query 5 + react-router 8
(режим данных) + React Hook Form + Zod + Recharts.

Проект сделан под требования контрольной точки КТ-2: фронтенд на TypeScript,
типизированный клиент по схеме OpenAPI, данные через TanStack Query, формы на
React Hook Form + Zod, стенд по HTTPS и CI. Реализовано девять расширений
из таблицы итогового проекта; их список с указанием места в коде — в
[разделе про расширения](#расширения).

---

## Роли

| Роль | Значение `role` | Что умеет |
|---|---|---|
| **Гость** | — (без входа) | смотрит меню, карточки блюд и отзывы; ищет и фильтрует; собирает корзину в браузере; регистрируется и входит |
| **Покупатель** | `client` | всё, что гость, плюс: оформляет заказ (самовывоз/доставка), смотрит историю и статус, отменяет заказ в статусе «Новый», оставляет отзыв после выдачи, правит имя и телефон |
| **Администратор** | `admin` | админ-панель: статистика за период, блюда и категории, все заказы и смена статусов, модерация отзывов, выгрузка отчётов; Django-админка для состава блюда и промокодов |

Права проверяются **на сервере**: раздел `/api/admin/*` закрыт классом
`IsAdminRole`, заказы доступны владельцу или администратору
(`IsOwnerOrAdmin`), меню и авторизация — `AllowAny`. Интерфейс лишь повторяет
эти правила: покупателя не пускает в `/admin/*` маршрут-охранник
`AdminRoute`, а неавторизованного уводит на `/login?next=…`.

---

## Развёртывание: окружение разработки

Нужен только **Docker Desktop** (Compose v2): Python, Node и PostgreSQL
ставятся в контейнеры. Первая сборка занимает несколько минут.

```powershell
docker compose up -d --build

# миграции и демо-данные
docker compose exec web python manage.py migrate
docker compose exec web python manage.py seed_demo
```

`seed_demo` создаёт 7 категорий, 29 блюд с фотографиями, больше сотни заказов
за последний месяц и отзывы. Фотографии скачиваются с Wikimedia Commons; если
сети нет — `seed_demo --no-images`, а затем привязка уже лежащих в репозитории
файлов: `docker compose exec web python manage.py fetch_dish_photos --offline`.

**Проверка:**

| Что | Адрес |
|---|---|
| витрина (Vite, hot reload) | http://localhost:5173 |
| API | http://localhost:8000/api/categories/ |
| Swagger UI | http://localhost:8000/api/docs/ |
| проверка живости | http://localhost:8000/healthz/ |
| Django-админка | http://localhost:8000/django-admin/ |

```powershell
curl.exe -s http://localhost:8000/api/categories/     # JSON с 7 категориями
docker compose ps                                     # db, web, frontend — запущены
```

Порт базы наружу — **5433** (только на `127.0.0.1`), чтобы не конфликтовать с
локальным PostgreSQL.

Остановить: `docker compose down`, вместе с данными — `docker compose down -v`.

### Вариант без Docker

Понадобятся Python 3.12+, Node 20+ и свой PostgreSQL (порт 5433, база
`cafe_db`, пользователь `cafe`, пароль `cafe` — иначе поправьте `backend/.env`).

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
python manage.py migrate
python manage.py seed_demo
python manage.py runserver            # http://127.0.0.1:8000

cd ..\frontend
pnpm install
pnpm dev                              # http://127.0.0.1:5173, прокси /api и /media на :8000
```

> Скрипты `start.ps1` и `start-dev.ps1` остались от прежней сборки: они ищут
> портативный PostgreSQL в каталоге `tools/pg`, которого в репозитории нет.
> Для развёртывания пользуйтесь Docker или командами выше.

---

## Развёртывание: стенд (HTTPS)

Стенд — это `docker-compose.prod.yml`: PostgreSQL, разовый сервис `migrate`
(миграции + `collectstatic`), gunicorn и nginx, который отдаёт собранный
React и проксирует API. Наружу открыты только 80 и 443.

### 1. Сертификат

Каталог `nginx/certs/` в `.gitignore` — сертификат считается секретом и в
репозиторий не попадает, поэтому на свежем клоне его нужно создать.

```powershell
New-Item -ItemType Directory -Force nginx\certs | Out-Null

openssl req -x509 -nodes -newkey rsa:2048 -days 365 `
  -keyout nginx/certs/localhost.key -out nginx/certs/localhost.crt `
  -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"

Test-Path nginx\certs\localhost.crt   # True
```

`openssl` есть в составе Git for Windows, но не всегда попадает в `PATH`.
Если команда не найдена, вызовите его по полному пути:
`& 'C:\Program Files\Git\usr\bin\openssl.exe' req …`.

### 2. Настройки

```powershell
copy .env.prod.example .env.prod
# обязательно смените DJANGO_SECRET_KEY и POSTGRES_PASSWORD
```

### 3. Запуск

```powershell
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
docker compose -f docker-compose.prod.yml --env-file .env.prod exec web python manage.py seed_demo
```

Миграции и `collectstatic` выполняет сервис `migrate` — `web` стартует только
после того, как он завершится успешно, поэтому отдельная команда не нужна.

**Флаг `--env-file .env.prod` обязателен.** Без него Compose подставит
переменные из `.env`, предназначенного для разработки, и стенд пойдёт в базу
с чужими логином и паролем.

### 4. Проверка

- **https://localhost** — браузер предупредит о самоподписанном сертификате:
  «Дополнительно» → «Перейти на localhost (небезопасно)»;
- **http://localhost** отвечает `301` на HTTPS;
- живость и версия сборки:

```powershell
curl.exe -k -s https://localhost/healthz/
# {"status": "ok", "version": "1.0.0", "checks": {"database": "ok"}}

curl.exe -k -sI https://localhost/ | Select-String "content-security-policy|x-frame-options|strict-transport-security"
docker compose -f docker-compose.prod.yml --env-file .env.prod ps
```

Версия в `/healthz/` берётся из `APP_VERSION` (`1.0.0` по умолчанию) — по ней
видно, какая сборка развёрнута, и ею же удобно откатываться:
`up -d --no-build` с прежним `APP_VERSION` в `.env.prod`.

### 5. Остановка

```powershell
docker compose -f docker-compose.prod.yml --env-file .env.prod down
docker compose -f docker-compose.prod.yml --env-file .env.prod down -v   # вместе с базой
```

### Если что-то не так

- **`502 Bad Gateway`** после пересборки одного сервиса `web`: nginx запомнил
  адрес контейнера при старте, а тот сменился. Лечится
  `docker compose -f docker-compose.prod.yml --env-file .env.prod restart nginx`.
- **Порты 80/443 заняты** — поменяйте `NGINX_HTTP_PORT` и `NGINX_HTTPS_PORT`
  в `.env.prod`.
- **Пустая витрина** — не выполнен `seed_demo` (каталог отдаётся из базы).

---

## Тестовые аккаунты

Демо-пользователей создаёт команда `seed_demo`. **Вход выполняется по email**:
в модели `User` нет поля `username` вовсе (`USERNAME_FIELD = "email"`), логины
лишь похожи на адреса. Отдельного «имени пользователя» у проекта нет.

| Роль | Email (логин) | Пароль |
|---|---|---|
| Покупатель | `client@cafe.ru` | `client12345` |
| Администратор | `admin@cafe.ru` | `admin12345` |

Аккаунт администратора получает `role=admin`, `is_staff` и `is_superuser` —
через него открыты и админ-панель кафе, и Django-админка. Дополнительно
`seed_demo` заводит пять демо-клиентов (`anna@example.com` и т. д.) с тем же
паролем `client12345` — на них создаются заказы и отзывы.

> Адреса `@example.com` — ненастоящие: письма проект не отправляет, а аккаунты
> нужны только для демонстрации заказов и отзывов.

---

## Тесты

### Бэкенд

Тестам нужен **PostgreSQL**. Проще всего запускать их в контейнере
разработки — там уже поднята база и стоят все зависимости:

```powershell
docker compose exec web python manage.py test

# покрытие
docker compose exec web coverage run --source='.' manage.py test
docker compose exec web coverage report --skip-covered
```

Локально (свой PostgreSQL на 5433 и `backend/.env` из `.env.example`) —
то же самое без `docker compose exec`.

Сейчас в проекте **289 тестов бэкенда**, покрытие — **96 %**
(`coverage report`); в CI прогон падает, если покрытие ниже **80 %**.

> Не запускайте тесты на SQLite: часть проверок поиска по русским словам там
> падает, потому что `LIKE` в SQLite регистронезависим только для латиницы,
> а в PostgreSQL поиск идёт через `ILIKE`. Это ограничение SQLite, а не ошибка
> проекта; в CI используется PostgreSQL.

### Фронтенд

```powershell
cd frontend
pnpm install
pnpm test          # Vitest: 111 тестов в 13 файлах (jsdom + MSW)
pnpm test:watch    # режим наблюдения
pnpm typecheck     # tsc -b, проверка типов
pnpm lint          # oxlint
```

В контейнере: `docker compose exec frontend pnpm test`.

### Сквозные (E2E)

Playwright идёт против **уже запущенного** сайта и сам его не поднимает.

```powershell
cd frontend
pnpm exec playwright install chromium    # один раз: браузер

# в другом окне — сайт (dev-сервер или стенд), затем:
pnpm e2e

# другой адрес стенда:
$env:E2E_BASE_URL='https://localhost'; pnpm e2e
```

8 сценариев в 4 файлах: меню и корзина (добавление блюда, сохранение корзины
после перезагрузки), заказы покупателя и редирект гостя на вход, доступ в
админку (гость и покупатель), страница 404. Для сценариев с заказами нужны
демо-данные (`seed_demo`) и аккаунт покупателя.

---

## Сценарии: «Роль может…»

**Гость**

1. **Гость может** посмотреть меню с категориями, фотографиями, ценами и
   рейтингом блюд, не регистрируясь.
2. **Гость может** найти блюдо поиском и отфильтровать меню по категории и
   цене, отсортировать по цене, названию или рейтингу. Состояние списка
   хранится в адресной строке — ссылкой на подборку можно поделиться.
3. **Гость может** собрать корзину: она сохраняется в браузере и переживает
   перезагрузку страницы.
4. **Гость может** зарегистрироваться или войти по email и получить пару
   JWT-токенов (access + refresh).

**Покупатель**

5. **Покупатель может** оформить заказ: самовывоз или доставка, адрес и
   телефон. Цены, стоимость доставки и итог считает сервер — данные клиента
   не принимаются.
6. **Покупатель может** отменить свой заказ, пока он в статусе «Новый»;
   после подтверждения отмена недоступна.
7. **Покупатель может** следить за статусом заказа: страница заказа
   обновляется опросом раз в 5 секунд, пока заказ не в финальном статусе.
8. **Покупатель может** открыть историю заказов и состав любого своего
   заказа с ценой на момент покупки.
9. **Покупатель может** оставить отзыв (1–5 звёзд и текст) на блюдо из
   заказа, но только после того, как заказ выдан; повторный отзыв на то же
   блюдо в том же заказе сервер отклонит.
10. **Покупатель может** изменить имя и телефон в профиле.
11. **Покупатель не может** открыть чужой заказ или попасть в админ-панель:
    сервер ответит `403`, а интерфейс уведёт на главную.

**Администратор**

12. **Администратор может** вести меню: создавать, править и снимать с
    продажи блюда с загрузкой фото, управлять категориями. Категорию с
    блюдами удалить нельзя, как и блюдо, которое уже есть в истории заказов.
13. **Администратор может** провести заказ по статусам — но только по
    допустимым переходам: попытка «Новый → Выдан» вернёт `400`.
14. **Администратор может** модерировать отзывы: одобрить или скрыть. В
    рейтинг блюда идут только одобренные отзывы.
15. **Администратор может** посмотреть статистику за произвольный период и
    выгрузить заказы, блюда и сводку в CSV и XLSX кнопкой «Выгрузить» прямо в
    админ-панели (модуль М4 «Отчёты для менеджера»).

---

## Автомат состояний заказа

Карта переходов — в `backend/orders/models.py` (`Order.TRANSITIONS`). Смена
статуса разрешена только по ней: и в админ-панели, и в API используется один
и тот же список.

```mermaid
stateDiagram-v2
    direction LR
    [*] --> new : заказ оформлен
    new --> accepted : принять
    new --> cancelled : отменить
    accepted --> cooking : начать готовить
    accepted --> cancelled : отменить
    cooking --> ready : блюда готовы
    cooking --> cancelled : отменить
    ready --> completed : выдать или доставить
    completed --> [*]
    cancelled --> [*]
```

| Статус | Значение | Куда можно дальше |
|---|---|---|
| `new` | Новый | «Принят», «Отменён» |
| `accepted` | Принят | «Готовится», «Отменён» |
| `cooking` | Готовится | «Готов», «Отменён» |
| `ready` | Готов | «Выдан / Доставлен» |
| `completed` | Выдан / Доставлен | — (финальный) |
| `cancelled` | Отменён | — (финальный) |

Отмена доступна двумя путями: покупатель отменяет **только** заказ в статусе
«Новый» (`POST /api/orders/{id}/cancel/`), администратор переводит заказ в
«Отменён» из «Нового», «Принят» или «Готовится». Из «Готов» отмены нет —
заказ уже собран.

---

## Модель данных

Девять моделей в четырёх приложениях: `accounts` (пользователь), `menu`
(меню и состав блюда), `orders` (заказы и промокоды), `reviews` (отзывы).

```mermaid
erDiagram
    USER ||--o{ ORDER : "оформляет"
    USER ||--o{ REVIEW : "пишет"
    CATEGORY ||--o{ DISH : "объединяет"
    DISH ||--o{ DISH_INGREDIENT : "состоит из"
    INGREDIENT ||--o{ DISH_INGREDIENT : "входит в"
    ORDER ||--o{ ORDER_ITEM : "содержит"
    DISH ||--o{ ORDER_ITEM : "заказано"
    DISH ||--o{ REVIEW : "получает"
    ORDER ||--o{ REVIEW : "относится к"

    USER {
        int id PK
        string email UK "логин"
        string password "хэш"
        string full_name
        string phone
        string role "client | admin"
        datetime created_at
    }
    CATEGORY {
        int id PK
        string name UK
        bool is_active
        datetime created_at
    }
    DISH {
        int id PK
        int category_id FK
        string name
        string description
        decimal price
        string image
        bool is_available
        datetime created_at
        datetime updated_at
    }
    INGREDIENT {
        int id PK
        string name UK
        bool is_allergen
        datetime created_at
    }
    DISH_INGREDIENT {
        int id PK
        int dish_id FK
        int ingredient_id FK
        decimal amount "граммы"
    }
    ORDER {
        int id PK
        int user_id FK
        string status "new..cancelled"
        string delivery_type "pickup | delivery"
        string address
        string phone
        decimal total_price
        decimal delivery_price
        datetime created_at
        datetime updated_at
    }
    ORDER_ITEM {
        int id PK
        int order_id FK
        int dish_id FK
        int quantity
        decimal price_at_order "цена на момент заказа"
    }
    PROMOCODE {
        int id PK
        string code UK
        int discount_percent "1..90"
        datetime valid_from
        datetime valid_until
        int max_uses
        int used_count
        bool is_active
        datetime created_at
    }
    REVIEW {
        int id PK
        int user_id FK
        int dish_id FK
        int order_id FK
        int rating "1..5"
        string text
        bool is_approved
        datetime created_at
    }
```

Промокод (`PromoCode`) со связями не связан намеренно: он применяется к заказу
по коду, а не по ссылке. Скидка, срок действия и лимит применений проверяются
методом `is_valid`, чтобы правило было одно на все места.

Ключевые ограничения: `email` уникален; `Category.name` уникально; пара
«блюдо + ингредиент» в составе блюда не повторяется; отзыв уникален по тройке
«пользователь + блюдо + заказ»; скидка промокода — от 1 до 90 %, а
`valid_until` строго позже `valid_from`.

### Бизнес-правила

1. **Статусы меняет только администратор**, и только по `Order.TRANSITIONS`.
2. **Клиент отменяет только заказ в статусе «Новый».**
3. **Отзыв** — только по своему заказу в статусе «Выдан», только на блюдо из
   этого заказа и один раз на блюдо в заказе.
4. **Цены фиксируются** в `OrderItem.price_at_order`; итог считается на
   сервере. `items_price` = `total_price` − `delivery_price`.
5. **Отзывы публичны только после модерации** (`is_approved=True`) — и в
   карточке блюда, и в среднем рейтинге.
6. **Доставка** стоит `DELIVERY_PRICE` (199 ₽); при самовывозе — 0.

---

## API

Полный контракт с примерами запросов и ответов — в
[API_CONTRACT.md](API_CONTRACT.md); коллекция Postman —
[postman_collection.json](postman_collection.json) (переменные `access` и
`refresh` подставляются после запроса Login).

- **Схема OpenAPI:** http://localhost:8000/api/schema/ — по ней фронтенд
  генерирует типы (`pnpm run api:types` → `src/api/schema.d.ts`)
- **Swagger UI:** http://localhost:8000/api/docs/
- Схема проходит `python manage.py spectacular --validate --fail-on-warn`
  без замечаний — это проверяется в CI.

### Эндпоинты

| Метод | Адрес | Кто имеет доступ | Назначение |
|---|---|---|---|
| POST | `/api/auth/register/` | все | регистрация по email (+ сразу JWT) |
| POST | `/api/auth/login/` | все | вход по email и паролю → `access`, `refresh`, `user` |
| POST | `/api/auth/refresh/` | все | новый `access` по `refresh` |
| GET | `/api/auth/me/` | авторизованный | профиль пользователя |
| PATCH | `/api/auth/me/` | авторизованный | изменить `full_name`, `phone` |
| GET | `/api/categories/` | все | активные категории с числом доступных блюд |
| GET | `/api/dishes/` | все | блюда; фильтры `category`, `search`, `min_price`, `max_price`, `available`, сортировка `ordering` (`price`, `-price`, `name`, `-name`, `rating`, `-rating`) |
| GET | `/api/dishes/{id}/` | все | карточка блюда с рейтингом |
| GET | `/api/dishes/{id}/reviews/` | все | одобренные отзывы блюда |
| GET | `/api/orders/` | покупатель | свои заказы |
| POST | `/api/orders/` | покупатель | создать заказ: `delivery_type`, `address`, `phone`, `items[{dish_id, quantity}]` |
| GET | `/api/orders/my/` | покупатель | свои заказы (то же представление, что `/api/orders/`) |
| GET | `/api/orders/{id}/` | владелец или админ | детали заказа; используется для опроса статуса |
| POST | `/api/orders/{id}/cancel/` | владелец или админ | отмена, только статус «Новый» |
| POST | `/api/reviews/` | покупатель | отзыв: `order_id`, `dish_id`, `rating`, `text` |
| GET | `/api/admin/categories/` | админ | список категорий с числом блюд |
| POST | `/api/admin/categories/` | админ | создать категорию |
| PATCH · PUT | `/api/admin/categories/{id}/` | админ | переименовать, включить/выключить |
| DELETE | `/api/admin/categories/{id}/` | админ | удалить (нельзя, если в категории есть блюда) |
| GET | `/api/admin/dishes/` | админ | блюда; фильтры `category`, `search`, `available` |
| POST | `/api/admin/dishes/` | админ | создать блюдо (`multipart/form-data`, поле `image`) |
| PATCH · PUT | `/api/admin/dishes/{id}/` | админ | изменить блюдо, заменить фото |
| DELETE | `/api/admin/dishes/{id}/` | админ | удалить (нельзя, если блюдо есть в заказах) |
| GET | `/api/admin/orders/` | админ | все заказы; фильтры `from`, `to`, `status`, `delivery_type`, `search` |
| PATCH | `/api/admin/orders/{id}/status/` | админ | сменить статус по допустимому переходу |
| GET | `/api/admin/reviews/` | админ | отзывы; фильтры `approved`, `search` |
| PATCH | `/api/admin/reviews/{id}/approve/` | админ | одобрить или скрыть отзыв (`is_approved`: `true` либо `false`) |
| GET | `/api/admin/stats/` | админ | статистика за период `from`/`to`: заказы и выручка по дням, топ-5 блюд, сводка |
| GET | `/api/admin/export/orders.csv` | админ | выгрузка заказов в CSV (модуль М4) |
| GET | `/api/admin/export/orders.xlsx` | админ | выгрузка заказов в XLSX (модуль М4) |
| GET | `/api/admin/export/dishes.csv` | админ | выгрузка списка блюд в CSV (модуль М4) |
| GET | `/api/admin/export/dishes.xlsx` | админ | выгрузка списка блюд в XLSX (модуль М4) |
| GET | `/api/admin/export/stats.xlsx` | админ | сводка по продажам в XLSX, три листа (модуль М4) |
| GET | `/healthz/` | все | живость приложения и базы + версия сборки |
| GET | `/api/schema/`, `/api/docs/` | все | схема OpenAPI и Swagger UI |
| — | `/django-admin/` | staff | служебная админка Django |

Фильтры заказов (`from`, `to`, `status`, `delivery_type`, `search`) у списка и
у выгрузки общие — это один и тот же код, поэтому в отчёте ровно то, что
менеджер видит на экране.

---

## Расширения

Нумерация — по таблице расширений итогового проекта (блок React). Нужно не
меньше трёх; реализовано девять. Для каждого указано, где смотреть в коде.

| № | Расширение | Где в коде |
|---|---|---|
| **Р1** | TypeScript | `frontend/src/**` — 83 файла `.ts`/`.tsx`, ни одного `.js`; режим `strict` в `tsconfig.json`, типы ответов API — `src/api/types.ts` и `schema.d.ts` |
| **Р2** | TanStack Query | `src/api/queries.ts` (ключи и `queryOptions`), `src/api/mutations.ts` (мутации и инвалидация кэша); 47 файлов используют `useQuery`/`useMutation` |
| **Р3** | Режим данных React Router | `src/App.tsx` — `createBrowserRouter` и `RouterProvider`, загрузчики `menuLoader`, `dishLoader`, `ordersLoader` прогревают кэш до отрисовки |
| **Р4** | Тесты фронтенда | `frontend/src/**/*.test.tsx` — 152 теста на Vitest и React Testing Library: компоненты, формы с проверкой, хуки, защита маршрутов |
| **Р5** | E2E-тест | `frontend/e2e/*.spec.ts` — 8 сценариев Playwright: покупатель, заказы, корзина, защита админки, 404 |
| **Р7** | Документация API | `backend/config/urls.py` — `drf-spectacular`: схема на `/api/schema/`, Swagger UI на `/api/docs/`; у адресов описаны параметры и ответы |
| **Р11** | Доступность | `aria-label` и `aria-pressed` у кнопок-иконок, `role="radiogroup"` у звёзд с управлением стрелками, видимое кольцо фокуса, `<label>` у всех полей формы |
| **Р13** | Docker Compose | `docker-compose.yml` — PostgreSQL, Django (gunicorn), nginx; nginx раздаёт сборку React и проксирует `/api/` |
| **Р14** | CI | `.github/workflows/ci.yml` — на каждый push: тесты Django с покрытием, `tsc`, `oxlint`, тесты Vitest, сборка прод-образов |

Ниже — подробности по тем расширениям, где важны решения, а не факт наличия.

### Р1 — TypeScript

Весь фронтенд на TypeScript, режим `strict`. Типы ответов API не написаны
руками: они собраны по схеме OpenAPI в `src/api/schema.d.ts`, а поверх лежат
удобные алиасы (`Dish`, `Order`, `Review`). Если сервер меняет поле, ошибка
появляется на этапе `tsc`, а не в браузере у пользователя.

### Р2 — TanStack Query

Запросы не разбросаны по компонентам: ключи собраны в `queries.ts`, мутации —
в `mutations.ts`. Это позволяет точно управлять кэшем. Отдельно стоит
`withPageCallbacks`: он соединяет служебный `onSuccess` мутации (сброс кэша) с
колбэком страницы (уведомление, закрытие окна). Без него второй `onSuccess`
затирает первый — на этом уже обжигались, списки переставали обновляться после
сохранения.

### Р4 и Р5 — тесты

152 теста фронтенда и 8 сквозных. Тесты проверяют не только отрисовку, но и
поведение: оптимистичное обновление избранного с откатом при ошибке, таймер
опроса уведомлений ровно на 30 000 мс с проверкой `clearInterval`, перезапрос
списка после создания блюда.

### Р7 — документация API

Схема собирается командой `python manage.py spectacular --validate
--fail-on-warn` и обязана оставаться без предупреждений — это проверяет CI.
Документация не «для галочки»: по ней собран типизированный клиент фронтенда.

### Р11 — доступность

Проверено вживую: обход главной страницы с клавиатуры даёт видимый фокус у всех
12 элементов подряд; звёзды выбора оценки управляются стрелками, `Home` и `End`;
у всех полей форм есть `<label>` — проверено скриптом, полей без подписи нет.

### Р13 — Docker Compose

`docker compose up` поднимает базу, сервер и веб-сервер. Прод-вариант
(`docker-compose.prod.yml`) добавляет HTTPS: сертификат, редирект с HTTP,
заголовки безопасности. Стенд проверен — `https://localhost` открывается.

### Р14 — CI

Три параллельных задания, чтобы сразу видеть, что именно сломалось:

| Job | Что проверяет |
|---|---|
| **Бэкенд** | `manage.py check`, отсутствие неприменённых миграций, схему OpenAPI (`spectacular --validate --fail-on-warn`), `ruff check` и `ruff format --check`, тесты с покрытием (порог 80 %) |
| **Фронтенд** | `pnpm install --frozen-lockfile`, `tsc -b`, `oxlint`, тесты Vitest |
| **Образы** | сборку прод-образа бэкенда и образа nginx (`USE_REAL_ESBUILD=1`) и то, что образ бэкенда запускается |

Повторные прогоны в одной ветке отменяются (`concurrency`), отчёт покрытия
сохраняется артефактом.

### Расширения, которые НЕ выбраны

Чтобы не было вопросов на защите — эти расширения сознательно не делались:

- **Р6 «Разбиение кода»** — приложение небольшое, отдельные чанки не дали бы
  выигрыша; сборка и так укладывается в разумный размер;
- **Р8 «Корзина на сервере»** — корзина хранится в браузере: это позволяет
  заказывать без регистрации, а регистрация не обязательна по сценарию;
- **Р9 «Обновления в реальном времени»** — статус заказа обновляется при
  открытии страницы и по кнопке; WebSocket ради одного поля был бы избыточен;
- **Р10 «Тёмная тема»** — не входила в выбранный набор;
- **Р12 «Бесконечная прокрутка»** — в каталоге оставлены номера страниц: по
  требованиям Ф4 номер страницы должен быть в адресе, чтобы ссылкой можно было
  поделиться.

## Технологии и версии

**Бэкенд:** Python 3.12 · Django 5.1.4 · djangorestframework 3.15.2 ·
djangorestframework-simplejwt 5.3.1 · django-cors-headers 4.6.0 ·
django-filter 24.3 · drf-spectacular 0.30.0 · psycopg2-binary 2.9.10 ·
Pillow 11.0.0 · python-dotenv 1.0.1 · whitenoise 6.8.2 · coverage 7.16.2 ·
openpyxl 3.1.5 (XLSX для Р4) · gunicorn 23.0.0 (только в образе стенда) ·
PostgreSQL 16.

**Фронтенд:** React 19.3 · react-router 8.5 (режим данных) ·
TanStack Query 5.108 · openapi-fetch 0.17 (типы из схемы OpenAPI) ·
react-hook-form 7.94 + Zod 4.6 · Recharts 2.15 · Tailwind CSS 4 · Vite 6 ·
TypeScript 5.9 · Vitest 3.0 + Testing Library + MSW 2.7 · Playwright 1.49 ·
oxlint · pnpm 10.34 (Node 20+).

**Инфраструктура:** Docker Compose (dev и стенд), nginx 1.29 с HTTPS и
заголовками безопасности, GitHub Actions, pre-commit (ruff, oxlint, `tsc -b`,
`django check`).

---

## Структура проекта

```
cafe-platform/
  backend/
    config/       настройки, URL, /healthz/, раздача SPA и media
    accounts/     User (email вместо username), роли, JWT, права
    menu/         Category, Dish, Ingredient, DishIngredient, публичное API,
                  команды seed_demo, fetch_dish_photos, refetch_photos
    orders/       Order, OrderItem, PromoCode, создание заказа, отмена, статусы
    reviews/      Review, правило «только после выдачи», модерация
    analytics/    агрегаты для статистики и выгрузок (stats.py)
    admin_api/    CRUD, модерация и выгрузки для администратора
    testutils/    фабрики объектов для тестов
    scripts/      api_smoke.py — сквозной смоук-тест API
  frontend/
    src/api/      типизированный клиент по OpenAPI, ключи и мутации TanStack Query
    src/context/  Auth, Cart, Toast
    src/components/ Layout, AdminLayout, DishCard, RoutesGuards, Stars, StatusPill…
    src/pages/    меню, блюдо, корзина, оформление, заказы, вход и регистрация
    src/pages/admin/  статистика, блюда, категории, заказы, отзывы
    src/lib/      формат цен и дат, статусы, фильтры меню, zod, storage
    src/test/     setup, утилиты рендера, обработчики MSW
    e2e/          сквозные тесты Playwright
    scripts/      build.mjs, dev.mjs, esbuild-shim.mjs
  nginx/          default.conf (HTTPS, редирект с 80, заголовки); certs/ — не в git
  .github/workflows/ci.yml
  Dockerfile · frontend/Dockerfile
  docker-compose.yml · docker-compose.prod.yml
  .env.example · .env.prod.example
  CHANGELOG.md · AI_LOG.md · API_CONTRACT.md
```

### О сборке фронтенда

`pnpm build` запускает `scripts/build.mjs` — тот же Vite/Rollup-пайплайн, но с
in-process заменой esbuild (`esbuild-shim.mjs`, JSX через Babel) для сред, где
запрещён запуск дочерних процессов. На обычной машине и в CI сборка идёт
штатным путём: `frontend/Dockerfile` и workflow передают `USE_REAL_ESBUILD=1`.

---

## Страницы

| Маршрут | Что там |
|---|---|
| `/` | меню: hero, категории, поиск, фильтр по цене, сортировка, карточки блюд, пагинация |
| `/dish/:id` | карточка блюда, рейтинг, отзывы, добавление в корзину |
| `/cart` | корзина с изменением количества |
| `/checkout` | оформление: самовывоз/доставка, адрес, телефон, итог (только для авторизованных) |
| `/orders` | история заказов со статусами |
| `/orders/:id` | детали заказа, таймлайн статуса (опрос раз в 5 с), отмена, отзыв |
| `/login`, `/register` | вход и регистрация |
| `/admin/stats` | KPI + три графика (Recharts), произвольный период, выгрузка сводки в Excel |
| `/admin/dishes` | CRUD блюд с загрузкой фото, выгрузка списка в CSV/Excel |
| `/admin/categories` | CRUD категорий |
| `/admin/orders` | таблица заказов, смена статусов по допустимым переходам, выгрузка в CSV/Excel |
| `/admin/reviews` | модерация отзывов |

Фильтры списков (поиск, категория, цена, сортировка, страница, период)
хранятся в адресной строке: состоянием можно поделиться ссылкой, а кнопка
«назад» работает как ожидается.

---

## Переменные окружения

Шаблоны: `backend/.env.example` (локальный запуск), `.env.docker.example`
(Compose в разработке), `.env.prod.example` (стенд). Файлы `.env` и
`.env.prod` в репозиторий не попадают.

| Переменная | По умолчанию | Что задаёт |
|---|---|---|
| `DJANGO_SECRET_KEY` | `django-insecure-dev-key-change-me` | ключ подписи Django и JWT |
| `DJANGO_DEBUG` | `True` | режим отладки (`False` на стенде) |
| `DJANGO_ALLOWED_HOSTS` | `*` | разрешённые значения `Host` |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | — | доверенные источники для CSRF |
| `DJANGO_CORS_ALLOWED_ORIGINS` | — | источники для CORS |
| `DB_ENGINE` | `django.db.backends.postgresql` | движок БД (можно `…sqlite3`) |
| `DB_NAME` / `DB_USER` / `DB_PASSWORD` | `cafe_db` / `cafe` / `cafe` | база приложения |
| `DB_HOST` / `DB_PORT` | `127.0.0.1` / `5433` | адрес базы (в Compose — `db` / `5432`) |
| `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` | `cafe_db` / `cafe` / `cafe` | те же значения для контейнера PostgreSQL |
| `POSTGRES_HOST_PORT` | `5433` | порт базы на хосте (разработка) |
| `TIME_ZONE` | `Europe/Moscow` | часовой пояс приложения |
| `DELIVERY_PRICE` | `199.00` | стоимость доставки |
| `FREE_DELIVERY_FROM` | пусто | объявлена в настройках, но в расчёте пока не участвует |
| `JWT_ACCESS_MINUTES` / `JWT_REFRESH_DAYS` | `120` / `7` | время жизни токенов |
| `APP_VERSION` | `1.0.0` | версия сборки в `/healthz/` (и точка отката) |
| `NGINX_HTTP_PORT` / `NGINX_HTTPS_PORT` | `80` / `443` | порты стенда на хосте |
| `FRONTEND_HOST_PORT` | `5173` | порт витрины в разработке |
| `VITE_PROXY_TARGET` | `http://web:8000` | куда Vite проксирует `/api` и `/media` |
| `VITE_DEV_HOST` / `VITE_USE_POLLING` | `0.0.0.0` / `0` | адрес dev-сервера и polling для hot reload |

---

## Команды управления

Запускаются из `backend/` — или в контейнере:
`docker compose exec web python manage.py <команда>`.

| Команда | Что делает |
|---|---|
| `seed_demo` | демо-данные: 7 категорий, 29 блюд с фото, 100+ заказов, отзывы. Флаги: `--reset` (очистить перед заполнением), `--no-images` (не скачивать фото) |
| `fetch_dish_photos` | настоящие фотографии блюд с Wikimedia Commons; флаги `--all`, `--dish "Латте"`, `--offline` (без сети, из файлов репозитория), `--dry-run`, `--no-credits` |
| `refetch_photos` | дозагрузка битых и слишком маленьких фото; флаг `--all` |

---

## Решения, которые стоит защищать

| Решение | Обоснование |
|---|---|
| **Типизированный клиент по схеме OpenAPI** | схема — один источник правды: типы запросов и ответов генерируются из `/api/schema/`, расхождение фронтенда и бэкенда ловится на `tsc -b` |
| **TanStack Query вместо `useEffect`** | ключи запросов вынесены в фабрики, после мутаций кэш инвалидируется, повторный запрос и «повторить» после сбоя — штатные |
| **Загрузчики react-router прогревают кэш** | данные приходят до отрисовки страницы, второй запрос не уходит; защита маршрутов живёт рядом с маршрутом, а не в компоненте |
| **Zod в режиме `jitless`** | строгая CSP на стенде запрещает `unsafe-eval`, обычный Zod собрал бы валидатор через `new Function` и отвалился бы в браузере |
| **Статусы через `TextChoices` + карта переходов** | бизнес-правило живёт в модели, а не во вьюхах: один источник правды для API и админки |
| **Цена на момент заказа** | история заказов не «плывёт» при изменении цен в меню |
| **Общие агрегаты для статистики и выгрузок** | `analytics/stats.py` считает и JSON, и XLSX — числа в интерфейсе и в отчёте не расходятся |
| **Опрос вместо WebSocket** | 5 секунд достаточно для статуса заказа, а инфраструктура каналов не нужна |
| **Модерация отзывов** | защита от накрутки рейтинга: в средний балл идут только одобренные |
| **`--env-file` для стенда** | переменные разработки и стенда не смешиваются: без флага стенд пошёл бы в чужую базу |
| **Демо-данные командой** | `seed_demo --reset` воспроизводит состояние за минуту, стенд поднимается одинаково на любой машине |

---

## Ограничения

- доставка имеет фиксированную стоимость (199 ₽); переменная
  `FREE_DELIVERY_FROM` объявлена, но в расчёте не используется;
- статус обновляется опросом, а не push-уведомлениями;
- оплата не подключена — заказ создаётся сразу;
- промокоды (`PromoCode`) есть в модели и Django-админке, но при оформлении
  заказа пока не применяются;
- состав блюда (`Ingredient`, `DishIngredient`) ведётся в Django-админке, в
  публичном API он пока не отдаётся;
- фото блюд загружаются в `MEDIA_ROOT`; в разработке их раздаёт Django, на
  стенде — nginx из общего тома;
- Django-админка вынесена на `/django-admin/`, чтобы не конфликтовать с
  клиентской админкой `/admin/*`.

## Источники фотографий

Демо-фотографии загружены с Wikimedia Commons (лицензии CC).
Список авторов и лицензий — `backend/media/dishes/CREDITS.md`.
