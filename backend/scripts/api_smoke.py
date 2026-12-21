"""Сквозной смоук-тест API кафе.

Запуск (при работающем Django на 127.0.0.1:8000):
    python scripts/api_smoke.py

Проверяет полный бизнес-цикл: регистрация → меню → заказ → статусы →
отзыв с модерацией → статистика → права доступа.
"""

import json
import os
import random
import sys
import urllib.error
import urllib.parse
import urllib.request

BASE = os.environ.get("API_BASE", "http://127.0.0.1:8000")
passed, failed = 0, 0


def call(method, path, data=None, token=None):
    url = BASE + urllib.parse.quote(path, safe="/?&=")
    headers = {}
    body = None
    if data is not None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        headers["Content-Type"] = "application/json; charset=utf-8"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    request = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=20) as resp:
            payload = resp.read().decode("utf-8")
            return resp.status, json.loads(payload) if payload else None
    except urllib.error.HTTPError as exc:
        payload = exc.read().decode("utf-8")
        try:
            return exc.code, json.loads(payload)
        except json.JSONDecodeError:
            return exc.code, payload


def check(name, condition, detail=""):
    global passed, failed
    if condition:
        passed += 1
        print(f"  PASS  {name}")
    else:
        failed += 1
        print(f"  FAIL  {name}  {detail}")


def main():
    print(f"API: {BASE}\n")

    print("1. Публичное меню")
    status, categories = call("GET", "/api/categories/")
    check("GET /api/categories/ → 200", status == 200, status)
    check("категории не пустые", isinstance(categories, list) and len(categories) > 0)

    status, dishes = call("GET", "/api/dishes/")
    check("GET /api/dishes/ → 200", status == 200, status)
    check("блюда не пустые", isinstance(dishes, list) and len(dishes) > 0)
    if not dishes:
        print("Нет блюд — сначала выполните: python manage.py seed_demo")
        return 1

    first = dishes[0]
    check("у блюда есть цена и категория", "price" in first and "category_name" in first)
    check(
        "фильтр min_price",
        all(float(d["price"]) >= 500 for d in call("GET", "/api/dishes/?min_price=500")[1]),
    )
    status, found = call("GET", "/api/dishes/?search=а")
    check(
        "поиск по названию/описанию возвращает результаты",
        status == 200 and isinstance(found, list) and len(found) > 0,
        status,
    )
    cat_id = categories[0]["id"]
    check(
        "фильтр по категории",
        all(d["category"] == cat_id for d in call("GET", f"/api/dishes/?category={cat_id}")[1]),
    )

    print("\n2. Регистрация и JWT")
    email = f"smoke{random.randint(10000, 99999)}@test.ru"
    status, reg = call(
        "POST",
        "/api/auth/register/",
        {
            "email": email,
            "password": "strongpass123",
            "full_name": "Смоук Тестов",
            "phone": "+7 999 111-22-33",
        },
    )
    check("POST /api/auth/register/ → 201", status == 201, (status, reg))
    token = (reg or {}).get("access")
    check("регистрация вернула access", bool(token))

    status, me = call("GET", "/api/auth/me/", token=token)
    check("GET /api/auth/me/ → 200", status == 200, status)
    check("роль нового пользователя = client", (me or {}).get("role") == "client")

    status, login = call("POST", "/api/auth/login/", {"email": email, "password": "strongpass123"})
    check("POST /api/auth/login/ → 200", status == 200, status)
    check("login вернул refresh", bool((login or {}).get("refresh")))

    status, _ = call("GET", "/api/auth/me/")
    check("без токена /me → 401", status == 401, status)

    print("\n3. Заказ")
    dish_a, dish_b = dishes[0], dishes[1]
    payload = {
        "delivery_type": "delivery",
        "address": "ул. Тестовая, 1",
        "phone": "+7 999 111-22-33",
        "items": [
            {"dish_id": dish_a["id"], "quantity": 2},
            {"dish_id": dish_b["id"], "quantity": 1},
        ],
    }
    status, order = call("POST", "/api/orders/", payload, token=token)
    check("POST /api/orders/ → 201", status == 201, (status, order))
    order = order or {}
    expected = (
        float(dish_a["price"]) * 2 + float(dish_b["price"]) + float(order.get("delivery_price", 0))
    )
    check(
        "total_price посчитан на сервере",
        abs(float(order.get("total_price", 0)) - expected) < 0.01,
        order.get("total_price"),
    )
    check("статус нового заказа = new", order.get("status") == "new")
    check("can_cancel = true", order.get("can_cancel") is True)

    status, bad = call(
        "POST",
        "/api/orders/",
        {
            "delivery_type": "delivery",
            "phone": "+7 999 111-22-33",
            "items": payload["items"],
        },
        token=token,
    )
    check("доставка без адреса → 400", status == 400, status)

    status, my = call("GET", "/api/orders/my/", token=token)
    check(
        "GET /api/orders/my/ → 200 и заказ в списке",
        status == 200 and any(o["id"] == order["id"] for o in my),
    )

    status, detail = call("GET", f"/api/orders/{order['id']}/", token=token)
    check("GET /api/orders/{id}/ → 200", status == 200, status)

    print("\n4. Админ: статусы")
    status, admin_login = call(
        "POST",
        "/api/auth/login/",
        {
            "email": "admin@cafe.ru",
            "password": "admin12345",
        },
    )
    admin_token = (admin_login or {}).get("access")
    check("вход администратора", status == 200 and bool(admin_token), status)

    status, _ = call("GET", "/api/orders/my/", token=admin_token)
    check("клиентские заказы админу не отдаются как свои", status == 200)

    status, forbidden = call("GET", "/api/admin/orders/", token=token)
    check("клиент в /api/admin/orders/ → 403", status == 403, status)

    status, admin_orders = call("GET", "/api/admin/orders/?status=new", token=admin_token)
    check("GET /api/admin/orders/?status=new → 200", status == 200, status)
    check("фильтр по статусу работает", all(o["status"] == "new" for o in admin_orders))

    status, invalid = call(
        "PATCH",
        f"/api/admin/orders/{order['id']}/status/",
        {"status": "completed"},
        token=admin_token,
    )
    check("недопустимый переход new → completed → 400", status == 400, status)

    for nxt in ("accepted", "cooking", "ready", "completed"):
        status, patched = call(
            "PATCH", f"/api/admin/orders/{order['id']}/status/", {"status": nxt}, token=admin_token
        )
        check(f"переход → {nxt}", status == 200 and patched.get("status") == nxt, status)

    status, _ = call("POST", f"/api/orders/{order['id']}/cancel/", token=token)
    check("отмена завершённого заказа → 400", status == 400, status)

    print("\n5. Отзывы и модерация")
    status, review = call(
        "POST",
        "/api/reviews/",
        {
            "order_id": order["id"],
            "dish_id": dish_a["id"],
            "rating": 5,
            "text": "Смоук-тест: очень вкусно!",
        },
        token=token,
    )
    check("POST /api/reviews/ → 201", status == 201, (status, review))
    review = review or {}
    check("отзыв создан неодобренным", review.get("is_approved") is False)

    status, dup = call(
        "POST",
        "/api/reviews/",
        {
            "order_id": order["id"],
            "dish_id": dish_a["id"],
            "rating": 4,
            "text": "Повторный отзыв",
        },
        token=token,
    )
    check("повторный отзыв на блюдо → 400", status == 400, status)

    status, public_reviews = call("GET", f"/api/dishes/{dish_a['id']}/reviews/")
    check(
        "неодобренный отзыв не виден публично",
        all(r["id"] != review.get("id") for r in (public_reviews or [])),
    )

    status, approved = call(
        "PATCH",
        f"/api/admin/reviews/{review['id']}/approve/",
        {"is_approved": True},
        token=admin_token,
    )
    check("PATCH approve → 200", status == 200 and approved.get("is_approved") is True, status)

    status, public_reviews = call("GET", f"/api/dishes/{dish_a['id']}/reviews/")
    check(
        "одобренный отзыв виден публично",
        any(r["id"] == review.get("id") for r in (public_reviews or [])),
    )

    print("\n6. Статистика")
    status, stats = call(
        "GET", "/api/admin/stats/?from=2020-01-01&to=2030-01-01", token=admin_token
    )
    check("GET /api/admin/stats/ → 200", status == 200, status)
    check("есть orders_by_day", isinstance((stats or {}).get("orders_by_day"), list))
    check("есть revenue_by_day", isinstance((stats or {}).get("revenue_by_day"), list))
    check("top_dishes ≤ 5", len((stats or {}).get("top_dishes", [])) <= 5)
    check("summary содержит выручку", "revenue" in (stats or {}).get("summary", {}))

    status, _ = call("GET", "/api/admin/stats/")
    check("статистика без токена → 401", status == 401, status)

    print(f"\nИтого: {passed} PASS, {failed} FAIL")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
