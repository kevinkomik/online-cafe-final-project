"""Дозагрузка фотографий блюд, у которых стоит заглушка.

    python manage.py refetch_photos          # только битые/маленькие файлы
    python manage.py refetch_photos --all    # перезагрузить все фото

Источник — Wikimedia Commons (CC). Скрипт пробует несколько поисковых
запросов на блюдо и берёт первый подходящий кадр.
"""

import io
import json
import ssl
import time
import urllib.parse
import urllib.request

from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand
from PIL import Image, ImageOps

from menu.models import Dish

CTX = ssl.create_default_context()
CTX.check_hostname = False
CTX.verify_mode = ssl.CERT_NONE

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/120 Safari/537.36 CafeDemo/1.0"
    ),
    "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
    "Referer": "https://commons.wikimedia.org/",
}

QUERIES = {
    "Эспрессо": ["espresso cup", "espresso coffee shot", "espresso"],
    "Американо": ["americano coffee", "black coffee cup", "filter coffee cup"],
    "Капучино": ["cappuccino coffee cup", "cappuccino foam", "cappuccino"],
    "Сырники со сметаной": ["syrniki", "cottage cheese pancakes", "tvorog pancakes"],
    "Борщ с говядиной": ["borscht bowl", "borscht soup", "borsch"],
    "Цезарь с курицей": ["caesar salad chicken", "caesar salad", "chicken salad croutons"],
    "Тирамису": ["tiramisu dessert", "tiramisu", "tiramisu cake"],
    "Шоколадный фондан": ["chocolate fondant", "chocolate lava cake", "molten chocolate cake"],
}


class Command(BaseCommand):
    help = "Перезагружает фотографии блюд с Wikimedia Commons"

    def add_arguments(self, parser):
        parser.add_argument("--all", action="store_true", help="Перезагрузить все фото")

    def handle(self, *args, **options):
        dishes = Dish.objects.all().order_by("id")
        fixed = 0
        for dish in dishes:
            needs = options["all"] or not dish.image or dish.image.size < 25_000
            if not needs:
                continue
            self.stdout.write(f"Ищу фото: {dish.name} ...")
            info = self._fetch(dish)
            if not info:
                self.stderr.write(f"  не найдено для «{dish.name}»")
                continue
            dish.image.save(info["filename"], ContentFile(info["content"]), save=True)
            self.stdout.write(self.style.SUCCESS(f"  ok ({len(info['content'])//1024} КБ)"))
            fixed += 1
        self.stdout.write(self.style.SUCCESS(f"Обновлено фото: {fixed}"))

    def _api(self, query):
        url = "https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(
            {
                "action": "query",
                "format": "json",
                "generator": "search",
                "gsrsearch": f"filetype:bitmap {query}",
                "gsrnamespace": "6",
                "gsrlimit": "8",
                "prop": "imageinfo",
                "iiprop": "url|mime|size",
                "iiurlwidth": "1000",
            }
        )
        with urllib.request.urlopen(
            urllib.request.Request(url, headers=HEADERS), timeout=30, context=CTX
        ) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        return list(data.get("query", {}).get("pages", {}).values())

    def _fetch(self, dish):
        for query in QUERIES.get(dish.name, [f"{dish.name} food"]):
            try:
                for page in self._api(query):
                    info = (page.get("imageinfo") or [{}])[0]
                    if info.get("mime") not in ("image/jpeg", "image/png"):
                        continue
                    width, height = info.get("width", 0), info.get("height", 0)
                    if width < 800 or height <= 0:
                        continue
                    if not (1.0 <= width / height <= 2.2):
                        continue
                    thumb = info.get("thumburl") or info.get("url")
                    if not thumb:
                        continue
                    with urllib.request.urlopen(
                        urllib.request.Request(thumb, headers=HEADERS),
                        timeout=45,
                        context=CTX,
                    ) as resp:
                        raw = resp.read()
                    if len(raw) < 25_000:
                        continue
                    image = Image.open(io.BytesIO(raw)).convert("RGB")
                    image = ImageOps.fit(image, (800, 600), Image.LANCZOS)
                    buffer = io.BytesIO()
                    image.save(buffer, format="JPEG", quality=86, optimize=True)
                    return {
                        "content": buffer.getvalue(),
                        "filename": f"dish_{dish.id}.jpg",
                    }
            except Exception as exc:  # noqa: BLE001
                self.stderr.write(f"  ошибка запроса «{query}»: {exc}")
                time.sleep(1)
        return None
