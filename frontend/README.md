# Кафе «Тёплый угол» — фронтенд

Полноценный SPA-клиент кафе: меню, корзина, оформление заказа, история заказов с
онлайн-статусом и отзывами, а также админ-панель со статистикой, блюдами,
категориями, заказами и модерацией отзывов.

Стек: **Vite 6 + React 19 + react-router-dom 7 + axios + recharts + Tailwind CSS v4**
(`@tailwindcss/vite`, конфиг не нужен — все токены в `src/index.css`).

## Быстрый старт

В этом окружении Node.js нет в `PATH`, поэтому используется явный путь к рантайму:

```powershell
$node = "C:\Users\Admin\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
$pnpm = "C:\Users\Admin\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\pnpm\bin\pnpm.mjs"

# из папки frontend
& $node $pnpm install
& $node $pnpm build     # production-сборка в frontend/dist
& $node $pnpm dev       # dev-сервер на http://localhost:5173
```

После `install` команды `pnpm build` и `pnpm dev` работают и без добавления Node в
`PATH`: для этого в корне лежит `node.cmd` (cmd.exe ищет `node` в текущей папке).

На обычной машине с установленным Node.js:

```bash
pnpm install
pnpm dev      # http://localhost:5173, proxy /api, /media, /static -> 127.0.0.1:8000
pnpm build    # dist/ (Django отдаёт dist/index.html и /assets)
```

## Тесты

Юнит- и интеграционные тесты — **Vitest + Testing Library** (окружение jsdom),
HTTP подменяется через **MSW** (`src/test/msw/`). Тесты лежат рядом с кодом:
`src/**/*.test.js(x)`.

```powershell
& $node $pnpm install    # один раз: vitest, @testing-library/*, jsdom, msw, @playwright/test
& $node $pnpm test       # разовый прогон (vitest run)
& $node $pnpm test:watch # режим наблюдения
```

Сквозные тесты — **Playwright** (`e2e/`, конфиг `playwright.config.js`). Они идут
против **уже запущенного** сайта и сами его не поднимают:

```powershell
pnpm dev                                     # http://localhost:5173
pnpm e2e                                     # тесты против http://localhost:5173
$env:E2E_BASE_URL='http://localhost:5173'; pnpm e2e
```

Перед первым запуском E2E нужен браузер: `pnpm exec playwright install chromium`.
Логин и пароль тестового покупателя — `client@cafe.ru / client12345` (те же, что
показаны на странице входа); переопределяются переменными окружения
`E2E_CLIENT_EMAIL` и `E2E_CLIENT_PASSWORD`.

## Дев-сервер и API

`vite.config.js`: порт `5173`, прокси `/api`, `/media`, `/static` на
`http://127.0.0.1:8000`. Все запросы идут через `src/api/client.js`
(baseURL `/api`, Bearer-токен, авто-refresh на 401 с очередью запросов и
принудительным выходом при неудаче).

## Маршруты

| Путь | Описание |
| --- | --- |
| `/` | Меню: hero, категории, поиск, фильтры, карточки блюд |
| `/dish/:id` | Карточка блюда и отзывы |
| `/cart` | Корзина |
| `/checkout` | Оформление (только для авторизованных) |
| `/orders`, `/orders/:id` | Мои заказы, детали с live-статусом (опрос раз в 5 с) |
| `/login`, `/register` | Вход и регистрация |
| `/admin` → `/admin/stats` | Админка: статистика |
| `/admin/dishes`, `/admin/categories`, `/admin/orders`, `/admin/reviews` | Разделы админки |

## Структура

```
src/
  api/client.js          axios + все эндпоинты и разбор ошибок DRF
  context/               AuthContext, CartContext, ToastContext
  components/            Layout, AdminLayout, Modal, DishCard, Stars, ...
  pages/                 клиентские страницы
  pages/admin/           админские страницы
  lib/                   форматирование цен/дат, статусы, storage
  index.css              Tailwind v4 + дизайн-токены и утилиты
scripts/
  build.mjs              production-сборка (см. ниже)
  dev.mjs                dev-сервер (см. ниже)
  esbuild-loader.mjs     Node resolve-hook: подменяет `esbuild` на shim
  esbuild-shim.mjs       in-process JSX (Babel) + замена define
```

## Особенности окружения сборки

В песочнице этого проекта запрещён запуск дочерних процессов, а Vite/esbuild
используют их для компиляции JSX, замены `define` и загрузки конфига. Поэтому:

* `pnpm build` → `node scripts/build.mjs`: тот же Vite-пайплайн, но конфиг
  импортируется напрямую, а `esbuild` подменяется in-process shim'ом
  (`@babel/preset-react`). Результат — обычный Rollup-бандл в `dist/` с
  разделением на чанки `react`, `react-router`, `recharts`, `vendor`.
* `pnpm dev` сначала проверяет, разрешены ли дочерние процессы. Если да —
  поднимается обычный Vite dev-сервер. Если нет — сервер стартует в урезанном
  in-process режиме (без предсборки зависимостей), чтобы можно было проверить
  запуск и раздачу SPA; полноценный HMR с зависимостями требует нормального
  окружения.
* `pnpm-workspace.yaml` фиксирует `nodeLinker: hoisted` (иначе junction-ссылки
  pnpm не резолвятся Node в этом окружении) и отключает обязательность build
  scripts у esbuild (`strictDepBuilds: false`).

## Интеграция с Django

Django должен отдавать `frontend/dist/index.html` на `/` и статические файлы
`/assets/*` (сейчас уже отдаёт), а также делать SPA-fallback на `index.html` для
клиентских маршрутов (`/cart`, `/orders`, `/login`, ...).

**Важно:** маршрут `/admin/*` во фронтенде пересекается с Django-admin.
Клиентский переход по ссылке «Админ-панель» работает, но прямой заход/refresh на
`/admin/stats` попадёт в Django-admin. Нужно либо перенести Django-admin на другой
префикс (например, `/django-admin/`), либо отдавать SPA раньше admin-роутов.
