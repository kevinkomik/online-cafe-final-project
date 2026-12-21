# «Кафе» — контракт API (Django REST Framework)

Base URL в dev: `http://127.0.0.1:8000` (фронт на 5173 проксирует `/api`, `/media`).
Auth: `Authorization: Bearer <access>`.

## Auth

### POST /api/auth/register/
```json
{"email":"a@b.ru","password":"secret123","full_name":"Иван Петров","phone":"+79990001122"}
```
→ 201
```json
{"user":{"id":3,"email":"a@b.ru","full_name":"Иван Петров","phone":"+79990001122","role":"client","created_at":"..."},
 "access":"...","refresh":"..."}
```

### POST /api/auth/login/
`{"email":"a@b.ru","password":"secret123"}` → 200 `{"access","refresh","user":{...}}`
Ошибка: 401 `{"detail":"No active account found with the given credentials"}`

### POST /api/auth/refresh/
`{"refresh":"..."}` → 200 `{"access":"..."}`

### GET /api/auth/me/  (auth) → `{"id","email","full_name","phone","role","created_at"}`
PATCH /api/auth/me/ — обновление full_name, phone.

## Меню (публично)

### GET /api/categories/ → `[{"id":1,"name":"Кофе","is_active":true,"dishes_count":6}]`

### GET /api/dishes/?category=1&search=латте&min_price=100&max_price=500&ordering=-price
→ `[Dish]`, где
```json
{"id":1,"name":"Латте","description":"...","price":"280.00","image":"http://127.0.0.1:8000/media/dishes/x.jpg",
 "is_available":true,"category":1,"category_name":"Кофе","rating":4.6,"reviews_count":12}
```
`image` — абсолютный URL или `null`. `rating` — среднее одобренных отзывов (или null).

### GET /api/dishes/{id}/ → `Dish`

### GET /api/dishes/{id}/reviews/ → только одобренные
```json
[{"id":1,"user_name":"Иван П.","rating":5,"text":"Отличный кофе","created_at":"...","dish":1}]
```

## Заказы (auth)

### POST /api/orders/
```json
{"delivery_type":"delivery","address":"ул. Ленина, 5, кв. 10","phone":"+79990001122",
 "items":[{"dish_id":1,"quantity":2}]}
```
`delivery_type`: `pickup|delivery`. Для delivery `address` обязателен.
→ 201 `Order`. Ошибки 400: `{"items":["Корзина пуста"]}` и т.п.

### GET /api/orders/my/ → `[Order]`

### GET /api/orders/{id}/ → `Order` (владелец или админ)

### POST /api/orders/{id}/cancel/ → 200 `Order`; 400 если статус != new.

### Order
```json
{"id":10,"status":"new","status_display":"Новый","delivery_type":"delivery",
 "delivery_type_display":"Доставка","address":"...","phone":"...",
 "total_price":"759.00","delivery_price":"199.00","items_price":"560.00",
 "can_cancel":true,"created_at":"2026-11-30T18:00:00+02:00",
 "items":[{"id":1,"dish":1,"dish_name":"Латте","dish_image":"http://...","quantity":2,"price_at_order":"280.00","sum":"560.00"}]}
```
`items_price` = total_price - delivery_price.

## Отзывы (auth)

### POST /api/reviews/
```json
{"order_id":10,"dish_id":1,"rating":5,"text":"Вкусно"}
```
Только если заказ принадлежит пользователю, статус `completed`, и блюдо есть в заказе.
→ 201 `{"id","dish":1,"order":10,"rating":5,"text":"...","is_approved":false,"created_at"}`

## Админка (auth + role=admin)

- `GET/POST /api/admin/categories/`, `PATCH/DELETE /api/admin/categories/{id}/`
  body `{"name":"...","is_active":true}`
- `GET/POST /api/admin/dishes/`, `PATCH/DELETE /api/admin/dishes/{id}/`
  POST/PATCH — `multipart/form-data`: `name, description, price, category, is_available, image?`
- `GET /api/admin/orders/?status=new&delivery_type=delivery&search=` → `[Order + user_email, user_name]`
- `PATCH /api/admin/orders/{id}/status/` `{"status":"accepted"}`
  Допустимые переходы: new→accepted|cancelled, accepted→cooking|cancelled,
  cooking→ready|cancelled, ready→completed, completed/cancelled — терминальные.
  Ошибка 400 `{"status":["Недопустимый переход ..."]}`
- `GET /api/admin/reviews/?approved=false` → отзывы + `user_name, dish_name`
- `PATCH /api/admin/reviews/{id}/approve/` `{"is_approved":true}` → отзыв
- `GET /api/admin/stats/?from=2026-11-01&to=2026-11-30`
```json
{"orders_by_day":[{"date":"2026-11-01","count":5}],
 "revenue_by_day":[{"date":"2026-11-01","revenue":"12400.00"}],
 "top_dishes":[{"dish_id":1,"name":"Латте","quantity":42,"revenue":"11760.00"}],
 "summary":{"orders_count":120,"revenue":"250000.00","avg_check":"2083.00","clients_count":37}}
```
Даты — ISO `YYYY-MM-DD`, без пропусков дней? С пропусками (только дни с заказами). Фронт сам решает.

## Тестовые аккаунты (seed)
- admin@cafe.ru / admin12345 — администратор
- client@cafe.ru / client12345 — клиент
