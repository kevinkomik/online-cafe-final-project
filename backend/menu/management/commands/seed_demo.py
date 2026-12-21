"""Наполнение проекта демо-данными: категории, блюда с фото, пользователи,
заказы за последние 30 дней и отзывы.

Запуск:
    python manage.py seed_demo            # добавить/обновить демо-данные
    python manage.py seed_demo --reset    # очистить и создать заново
    python manage.py seed_demo --no-images  # без скачивания фото
"""

import io
import json
import random
import ssl
import urllib.parse
import urllib.request
from datetime import timedelta
from decimal import Decimal

from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand
from django.utils import timezone
from PIL import Image, ImageDraw, ImageOps

from accounts.models import User
from menu.models import Category, Dish
from orders.models import Order, OrderItem, PromoCode
from reviews.models import Review

CTX = ssl.create_default_context()
CTX.check_hostname = False
CTX.verify_mode = ssl.CERT_NONE
UA = {"User-Agent": "CafeDemoSeeder/1.0 (educational project; contact: demo@example.com)"}

CATEGORIES = {
    "Кофе": [
        (
            "Эспрессо",
            "Классический двойной эспрессо из бразильской арабики. Плотное тело, шоколадное послевкусие.",
            "190",
            "espresso cup coffee",
        ),
        (
            "Американо",
            "Эспрессо с горячей водой — мягкий вкус и чистый кофейный аромат.",
            "220",
            "americano coffee cup",
        ),
        (
            "Капучино",
            "Бархатная молочная пенка и насыщенный эспрессо. Классика на каждый день.",
            "280",
            "cappuccino",
        ),
        (
            "Латте",
            "Мягкий кофе с большим количеством молока и тонким рисунком на пенке.",
            "300",
            "latte art",
        ),
        (
            "Флэт уайт",
            "Двойной эспрессо и микропенка. Для тех, кто любит покрепче.",
            "320",
            "flat white coffee",
        ),
        (
            "Раф ванильный",
            "Сливки, ванильный сахар и эспрессо — нежный десертный кофе.",
            "340",
            "raf coffee vanilla",
        ),
    ],
    "Напитки": [
        ("Какао", "Горячее какао на молоке с маршмеллоу.", "280", "hot chocolate cup marshmallow"),
        (
            "Облепиховый чай",
            "Согревающий чай с облепихой, апельсином и мёдом.",
            "260",
            "sea buckthorn tea",
        ),
        (
            "Домашний лимонад",
            "Лимон, мята и немного тростникового сахара. Подаём со льдом.",
            "240",
            "lemonade glass mint",
        ),
        ("Апельсиновый фреш", "Свежевыжатый сок, без сахара и воды.", "320", "orange juice glass"),
    ],
    "Завтраки": [
        (
            "Сырники со сметаной",
            "Творожные сырники из фермерского творога, сметана и ягодный соус.",
            "390",
            "syrniki cottage cheese pancakes",
        ),
        (
            "Овсяная каша с ягодами",
            "На молоке, с сезонными ягодами и мёдом.",
            "290",
            "oatmeal porridge berries",
        ),
        (
            "Омлет с томатами",
            "Три яйца, сливочное масло, черри и зелень.",
            "350",
            "omelette tomatoes",
        ),
        (
            "Круассан с миндалём",
            "Слоёный круассан с миндальным кремом, выпекаем каждое утро.",
            "260",
            "almond croissant",
        ),
        (
            "Авокадо-тост с яйцом",
            "Хрустящий хлеб, гуакамоле, яйцо пашот и семена чиа.",
            "420",
            "avocado toast egg",
        ),
    ],
    "Салаты": [
        (
            "Цезарь с курицей",
            "Романо, куриное филе, пармезан, гренки и соус цезарь.",
            "490",
            "caesar salad chicken",
        ),
        ("Греческий", "Свежие овощи, фета, оливки и оливковое масло.", "420", "greek salad feta"),
        (
            "С грушей и горгонзолой",
            "Микс салата, груша, горгонзола, грецкий орех и мёд.",
            "520",
            "pear gorgonzola salad",
        ),
    ],
    "Супы": [
        (
            "Крем-суп из тыквы",
            "Тыква, сливки, имбирь. Подаём с тыквенными семечками.",
            "380",
            "pumpkin soup cream",
        ),
        (
            "Борщ с говядиной",
            "Насыщенный борщ, сметана и пампушка с чесноком.",
            "420",
            "borscht soup",
        ),
        ("Том-ям", "Острый тайский суп с креветками и кокосовым молоком.", "490", "tom yum soup"),
    ],
    "Горячее": [
        (
            "Паста карбонара",
            "Спагетти, гуанчале, желток, пармезан и чёрный перец.",
            "590",
            "pasta carbonara",
        ),
        (
            "Куриное филе с пюре",
            "Филе на гриле, картофельное пюре и сливочный соус.",
            "540",
            "chicken mashed potatoes",
        ),
        (
            "Стейк из лосося",
            "Лосось на гриле, брокколи и соус на белом вине.",
            "790",
            "salmon steak grilled",
        ),
        (
            "Бургер «Фирменный»",
            "Говяжья котлета, чеддер, карамелизованный лук и соус.",
            "560",
            "beef burger",
        ),
    ],
    "Десерты": [
        (
            "Чизкейк Нью-Йорк",
            "Плотный сливочный чизкейк на песочной основе.",
            "390",
            "new york cheesecake",
        ),
        (
            "Тирамису",
            "Савоярди, маскарпоне и эспрессо. Готовим по классическому рецепту.",
            "420",
            "tiramisu",
        ),
        ("Медовик", "Двенадцать тонких коржей и сметанный крем.", "350", "honey cake medovik"),
        (
            "Шоколадный фондан",
            "Тёплый шоколадный бисквит с жидким центром и мороженым.",
            "450",
            "chocolate fondant",
        ),
    ],
}

CLIENTS = [
    ("Анна Смирнова", "anna@example.com", "+7 916 100-10-01"),
    ("Дмитрий Козлов", "dmitry@example.com", "+7 916 100-10-02"),
    ("Мария Иванова", "maria@example.com", "+7 916 100-10-03"),
    ("Илья Соколов", "ilya@example.com", "+7 916 100-10-04"),
    ("Ольга Петрова", "olga@example.com", "+7 916 100-10-05"),
]

# Демонстрационные промокоды (М2):
#   код, скидка %, действует с (дней назад), действует до (дней вперёд),
#   лимит применений, минимальная сумма товаров
#
# Один код намеренно просрочен, второй — с минимальной суммой: на них удобно
# показывать понятные отказы в корзине. Отрицательное число дней в
# предпоследнем столбце означает «срок уже прошёл».
PROMOCODES = [
    ("SALE10", 10, 7, 30, None, "0.00"),
    ("WELCOME15", 15, 1, 14, 50, "1000.00"),
    ("COFFEE20", 20, 1, 7, 100, "500.00"),
    ("EXPIRED5", 5, 60, -30, None, "0.00"),
]

REVIEW_TEXTS = [
    "Очень вкусно, вернусь ещё!",
    "Порция большая, всё свежее.",
    "Идеально с утра, особенно с кофе.",
    "Чуть остыло к приезду, но вкус отличный.",
    "Лучшее место в районе, спасибо!",
    "Нежный вкус, не приторно — то, что нужно.",
    "Приготовили быстро, упаковка аккуратная.",
    "Брала на вынос, дома разогрела — как будто только что приготовили.",
    "Честная цена за такое качество.",
    "Понравилось всей семье, закажем снова.",
]


class Command(BaseCommand):
    help = "Заполняет базу демо-данными кафе"

    def add_arguments(self, parser):
        parser.add_argument(
            "--reset", action="store_true", help="Очистить данные перед заполнением"
        )
        parser.add_argument("--no-images", action="store_true", help="Не скачивать фотографии")

    def handle(self, *args, **options):
        random.seed(42)
        if options["reset"]:
            self.stdout.write("Очищаю демо-данные...")
            Review.objects.all().delete()
            OrderItem.objects.all().delete()
            Order.objects.all().delete()
            PromoCode.objects.all().delete()
            Dish.objects.all().delete()
            Category.objects.all().delete()

        self._promo_codes()

        # Пользователь создаётся ради побочного эффекта — переменная не нужна
        self._user(
            "admin@cafe.ru", "admin12345", "Администратор кафе", "+7 900 000-00-01", "admin", True
        )
        client = self._user(
            "client@cafe.ru", "client12345", "Иван Петров", "+7 900 000-00-02", "client"
        )
        users = [client] + [
            self._user(email, "client12345", name, phone, "client")
            for name, email, phone in CLIENTS
        ]

        credits = []
        dishes = []
        for cat_index, (cat_name, items) in enumerate(CATEGORIES.items(), start=1):
            category, _ = Category.objects.get_or_create(
                name=cat_name, defaults={"is_active": True}
            )
            for dish_index, (name, description, price, query) in enumerate(items, start=1):
                dish, created = Dish.objects.get_or_create(
                    name=name,
                    defaults={
                        "category": category,
                        "description": description,
                        "price": Decimal(price),
                        "is_available": True,
                    },
                )
                if not created:
                    dish.category = category
                    dish.description = description
                    dish.price = Decimal(price)
                    dish.save()
                dishes.append(dish)
                if not options["no_images"] and not dish.image:
                    info = self._fetch_food_photo(
                        query, dish.name, f"dish_{cat_index}_{dish_index}"
                    )
                    if info:
                        dish.image.save(info["filename"], ContentFile(info["content"]), save=True)
                        credits.append(info["credit"])

        self.stdout.write(f"Блюд: {len(dishes)}")

        if Order.objects.count() == 0:
            self._create_orders(users, dishes)
        else:
            self.stdout.write("Заказы уже есть — пропускаю генерацию.")

        if not options["no_images"]:
            self._write_credits(credits)
        self.stdout.write(self.style.SUCCESS("Демо-данные готовы."))

    # ------------------------------------------------------------------ utils
    def _promo_codes(self):
        """Создаёт демонстрационные промокоды.

        `update_or_create` по уникальному коду: повторный запуск seed_demo
        обновляет сроки и условия, но не плодит дубли. `used_count` в defaults
        не входит — счётчик применений, накопленный заказами, не сбрасывается.
        """
        now = timezone.now()
        created = 0
        for code, percent, starts_days_ago, ends_in_days, max_uses, min_amount in PROMOCODES:
            _, is_new = PromoCode.objects.update_or_create(
                code=code,
                defaults={
                    "discount_percent": percent,
                    "valid_from": now - timedelta(days=starts_days_ago),
                    "valid_until": now + timedelta(days=ends_in_days),
                    "max_uses": max_uses,
                    "min_amount": Decimal(min_amount),
                    "is_active": True,
                },
            )
            created += int(is_new)
        self.stdout.write(f"Промокодов: {len(PROMOCODES)} (новых — {created})")

    def _user(self, email, password, full_name, phone, role, is_superuser=False):
        user, created = User.objects.get_or_create(
            email=email,
            defaults={
                "full_name": full_name,
                "phone": phone,
                "role": role,
                "is_staff": is_superuser or role == "admin",
                "is_superuser": is_superuser,
            },
        )
        if created:
            user.set_password(password)
            user.save()
        return user

    def _api(self, params):
        url = "https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(params)
        req = urllib.request.Request(url, headers=UA)
        with urllib.request.urlopen(req, timeout=30, context=CTX) as resp:
            return json.loads(resp.read().decode("utf-8"))

    def _fetch_food_photo(self, query, dish_name, slug):
        try:
            data = self._api(
                {
                    "action": "query",
                    "format": "json",
                    "generator": "search",
                    "gsrsearch": f"filetype:bitmap {query}",
                    "gsrnamespace": "6",
                    "gsrlimit": "8",
                    "prop": "imageinfo",
                    "iiprop": "url|mime|size|extmetadata",
                    "iiurlwidth": "1000",
                }
            )
            pages = list(data.get("query", {}).get("pages", {}).values())
            for page in pages:
                info = (page.get("imageinfo") or [{}])[0]
                if info.get("mime") not in ("image/jpeg", "image/png"):
                    continue
                width, height = info.get("width", 0), info.get("height", 0)
                if width < 800 or height <= 0:
                    continue
                ratio = width / height
                if not (1.05 <= ratio <= 2.2):
                    continue
                thumb = info.get("thumburl") or info.get("url")
                if not thumb:
                    continue
                req = urllib.request.Request(thumb, headers=UA)
                with urllib.request.urlopen(req, timeout=45, context=CTX) as resp:
                    raw = resp.read()
                image = Image.open(io.BytesIO(raw)).convert("RGB")
                image = ImageOps.fit(image, (800, 600), Image.LANCZOS, centering=(0.5, 0.5))
                buffer = io.BytesIO()
                image.save(buffer, format="JPEG", quality=86, optimize=True)
                meta = info.get("extmetadata", {})
                artist = self._strip_html(meta.get("Artist", {}).get("value", "Wikimedia Commons"))
                license_name = meta.get("LicenseShortName", {}).get("value", "CC")
                desc_url = info.get("descriptionurl", "")
                return {
                    "content": buffer.getvalue(),
                    "filename": f"{slug}.jpg",
                    "credit": f"- «{dish_name}» — {artist} / {license_name} — {desc_url}",
                }
        except Exception as exc:  # noqa: BLE001
            self.stderr.write(f"  фото для «{dish_name}» не загружено: {exc}")
        return self._placeholder(dish_name, slug)

    def _placeholder(self, dish_name, slug):
        """Генерирует аккуратную заглушку в фирменных цветах."""
        width, height = 800, 600
        img = Image.new("RGB", (width, height), "#F3E7D8")
        draw = ImageDraw.Draw(img)
        for y in range(height):
            shade = 243 - int(18 * y / height)
            draw.line([(0, y), (width, y)], fill=(shade, shade - 12, shade - 28))
        draw.ellipse((230, 130, 570, 470), fill="#FFFFFF", outline="#E4D3BF", width=4)
        draw.ellipse((300, 200, 500, 400), fill="#E9D7C3")
        initial = dish_name[:1].upper()
        draw.text((388, 278), initial, fill="#A66A3F")
        buffer = io.BytesIO()
        img.save(buffer, format="JPEG", quality=88)
        return {
            "content": buffer.getvalue(),
            "filename": f"{slug}.jpg",
            "credit": f"- «{dish_name}» — заглушка (Pillow)",
        }

    def _strip_html(self, value):
        import re

        text = re.sub(r"<[^>]+>", "", value or "")
        return text.strip()[:120] or "Wikimedia Commons"

    def _write_credits(self, credits):
        if not credits:
            return
        from django.conf import settings

        path = settings.MEDIA_ROOT / "dishes" / "CREDITS.md"
        path.parent.mkdir(parents=True, exist_ok=True)
        header = "# Источники фотографий\n\nФотографии загружены с Wikimedia Commons.\n\n"
        path.write_text(header + "\n".join(sorted(set(credits))) + "\n", encoding="utf-8")

    def _create_orders(self, users, dishes):
        now = timezone.now()
        statuses_recent = ["new", "accepted", "cooking", "ready"]
        created = 0
        for day_offset in range(30, -1, -1):
            orders_today = random.randint(0, 7)
            for _ in range(orders_today):
                user = random.choice(users)
                is_today = day_offset == 0
                if is_today:
                    status = random.choice(statuses_recent + ["completed"])
                    hour = random.randint(max(0, now.hour - 4), now.hour)
                else:
                    status = random.choices(["completed", "cancelled"], weights=[92, 8], k=1)[0]
                    hour = random.randint(9, 22)

                day = (now - timedelta(days=day_offset)).replace(
                    hour=hour, minute=random.randint(0, 59), second=random.randint(0, 59)
                )
                delivery_type = random.choice(["pickup", "delivery"])
                delivery_price = Decimal("199.00") if delivery_type == "delivery" else Decimal("0")
                order = Order.objects.create(
                    user=user,
                    status=status,
                    delivery_type=delivery_type,
                    address="ул. Каменская, 52/1, кв. 4" if delivery_type == "delivery" else "",
                    phone=user.phone,
                    delivery_price=delivery_price,
                    total_price=0,
                )
                Order.objects.filter(pk=order.pk).update(created_at=day)

                total = Decimal("0")
                chosen = random.sample(dishes, random.randint(1, 4))
                for dish in chosen:
                    quantity = random.randint(1, 2)
                    OrderItem.objects.create(
                        order=order, dish=dish, quantity=quantity, price_at_order=dish.price
                    )
                    total += dish.price * quantity
                Order.objects.filter(pk=order.pk).update(total_price=total + delivery_price)
                created += 1

        self.stdout.write(f"Заказов создано: {created}")

        # Отзывы на завершённые заказы (часть — на модерации)
        completed = list(Order.objects.filter(status="completed").prefetch_related("items"))
        random.shuffle(completed)
        review_count = 0
        for order in completed[:45]:
            for item in order.items.all():
                if random.random() > 0.35:
                    continue
                if Review.objects.filter(user=order.user, dish=item.dish, order=order).exists():
                    continue
                Review.objects.create(
                    user=order.user,
                    dish=item.dish,
                    order=order,
                    rating=random.choices([5, 4, 3], weights=[6, 3, 1], k=1)[0],
                    text=random.choice(REVIEW_TEXTS),
                    is_approved=random.random() < 0.7,
                )
                review_count += 1
        self.stdout.write(f"Отзывов создано: {review_count}")
