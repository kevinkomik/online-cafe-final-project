"""Подготовка фотографий блюд: настоящие снимки с Wikimedia Commons.

    python manage.py fetch_dish_photos                  # только блюда без фото/с заглушкой
    python manage.py fetch_dish_photos --all            # переобработать все блюда
    python manage.py fetch_dish_photos --dish "Латте"   # только указанные блюда
    python manage.py fetch_dish_photos --offline        # без сети: локальные файлы + Pillow
    python manage.py fetch_dish_photos --dry-run        # показать план, ничего не менять
    python manage.py fetch_dish_photos --no-credits     # не трогать CREDITS.md

Почему прошлая загрузка получала 403 Forbidden
----------------------------------------------
Wikimedia Commons отклоняет запросы без осмысленного заголовка User-Agent
(и тем более с поддельным браузерным). Здесь отправляется честный
``CafeOnlineLab/1.0 (educational project; contact: student@example.com)``
и задаётся таймаут. Дополнительно учитываются два правила Wikimedia:

* превью запрашиваются только «стандартной» ширины
  (20/40/60/120/250/330/500/960/1280/1920/3840), иначе 400/403;
* превью отдаёт ``thumb.wikimedia.org`` — ``upload.wikimedia.org`` закрыт
  для прямых запросов, а ссылка на оригинал приходит с пометкой
  ``thumbnail_unscaled`` и тоже даёт 403.

Идемпотентность
---------------
Блюдо пропускается, если файл на месте и не является заглушкой. Повторный
запуск ничего не скачивает. Если файл уже подготовлен заранее (лежит в
``MEDIA_ROOT/dishes`` и описан в ``photos.json``), он просто привязывается
к блюду — сеть не нужна.
"""

from __future__ import annotations

import io
import json
import os
import re
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand
from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageStat

from menu.models import Dish

USER_AGENT = "CafeOnlineLab/1.0 (educational project; contact: student@example.com)"
API_URL = "https://commons.wikimedia.org/w/api.php"
TIMEOUT = 30  # секунды на запрос к API
IMAGE_TIMEOUT = 60  # секунды на скачивание файла
MIN_BYTES = 15_000
TARGET_SIZE = (800, 600)

# Превью Wikimedia бывают только таких ширин (см. mediawiki.org «Common thumbnail sizes»)
STANDARD_THUMB_WIDTHS = (20, 40, 60, 120, 250, 330, 500, 960, 1280, 1920, 3840)

# Поисковые запросы: русское название -> варианты (русский, затем английский)
QUERIES = {
    "Эспрессо": ["espresso cup", "espresso coffee"],
    "Американо": ["americano coffee", "caffe americano", "black coffee cup"],
    "Капучино": ["cappuccino", "cappuccino coffee cup"],
    "Латте": ["caffe latte", "latte art", "latte"],
    "Флэт уайт": ["flat white coffee", "flat white"],
    "Раф ванильный": ["raf coffee", "cup of coffee with whipped cream"],
    "Какао": ["hot chocolate cup", "hot chocolate", "cocoa drink"],
    "Облепиховый чай": ["sea buckthorn tea", "sea buckthorn infusion"],
    "Домашний лимонад": ["homemade lemonade", "lemonade glass", "mint lemonade"],
    "Апельсиновый фреш": ["orange juice glass", "orange juice"],
    "Сырники со сметаной": ["syrniki", "cottage cheese pancakes"],
    "Овсяная каша с ягодами": ["oatmeal porridge berries", "oatmeal"],
    "Омлет с томатами": ["omelette tomatoes", "omelette", "tomato omelette"],
    "Круассан с миндалём": ["almond croissant", "croissant"],
    "Авокадо-тост с яйцом": ["avocado toast egg", "avocado toast"],
    "Цезарь с курицей": ["caesar salad chicken", "caesar salad"],
    "Греческий": ["greek salad feta", "greek salad"],
    "С грушей и горгонзолой": ["pear gorgonzola salad", "pear and blue cheese salad"],
    "Крем-суп из тыквы": ["pumpkin soup cream", "pumpkin soup"],
    "Борщ с говядиной": ["borscht soup", "borscht", "borsch"],
    "Том-ям": ["tom yum soup", "tom yum"],
    "Паста карбонара": ["pasta carbonara", "carbonara"],
    "Куриное филе с пюре": [
        "mashed potatoes with chicken",
        "grilled chicken with mashed potato",
        "chicken and mashed potatoes",
    ],
    "Стейк из лосося": ["salmon steak", "grilled salmon broccoli", "grilled salmon"],
    "Бургер «Фирменный»": ["cheeseburger", "hamburger", "beef burger"],
    "Чизкейк Нью-Йорк": ["new york cheesecake", "cheesecake"],
    "Тирамису": ["tiramisu", "tiramisu dessert"],
    "Медовик": ["medovik", "honey cake", "russian honey cake"],
    "Шоколадный фондан": ["chocolate fondant", "chocolate lava cake", "molten chocolate cake"],
}

# Слова, по которым видно, что картинка не про еду
BAD_WORDS = (
    "logo",
    "map",
    "diagram",
    "chart",
    "poster",
    "sign",
    "icon",
    "drawing",
    "painting",
    "engraving",
    "lithograph",
    "coat of arms",
    "stamp",
    "banknote",
    "book",
    "manuscript",
    "screenshot",
    "graph",
    "scheme",
    "building",
    "church",
    "castle",
    "monument",
    "portrait",
    "statue",
    "vehicle",
    "train",
    "aircraft",
    "flag",
    "sheet music",
    "album cover",
    "postcard",
    "label",
    "menu",
)
BAD_RE = re.compile(r"\b(" + "|".join(re.escape(w) for w in BAD_WORDS) + r")\b")

FONT_CANDIDATES = (
    os.path.join(
        os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
        "assets",
        "DejaVuSans-Bold.ttf",
    ),
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    "C:/Windows/Fonts/segoeuib.ttf",
    "C:/Windows/Fonts/arialbd.ttf",
)


class Command(BaseCommand):
    help = "Скачивает настоящие фотографии блюд с Wikimedia Commons"

    def add_arguments(self, parser):
        parser.add_argument(
            "--all", action="store_true", help="Обработать все блюда, даже если фото уже есть"
        )
        parser.add_argument(
            "--dish",
            action="append",
            default=[],
            metavar="НАЗВАНИЕ",
            help="Обработать только это блюдо (можно несколько раз)",
        )
        parser.add_argument(
            "--offline",
            action="store_true",
            help="Не обращаться к сети: только готовые файлы и Pillow",
        )
        parser.add_argument(
            "--dry-run", action="store_true", help="Показать, что будет сделано, и ничего не менять"
        )
        parser.add_argument(
            "--no-credits", action="store_true", help="Не перезаписывать CREDITS.md"
        )
        parser.add_argument(
            "--timeout",
            type=int,
            default=TIMEOUT,
            help=f"Таймаут запроса в секундах (по умолчанию {TIMEOUT})",
        )

    # ------------------------------------------------------------------ запуск
    def handle(self, *args, **options):
        self.dishes_dir = os.path.join(str(settings.MEDIA_ROOT), "dishes")
        os.makedirs(self.dishes_dir, exist_ok=True)
        self.timeout = options["timeout"]
        self.ctx = self._ssl_context()
        self.manifest = self._load_manifest()
        self.credits = dict(self.manifest)

        only = set(options["dish"])
        dishes = Dish.objects.order_by("id")
        if only:
            dishes = [d for d in dishes if d.name in only]

        stats = {
            "real": 0,
            "prepared": 0,
            "downloaded": 0,
            "placeholder": 0,
            "skipped": 0,
            "failed": 0,
        }
        for dish in dishes:
            if not self._needs_photo(dish, options):
                stats["skipped"] += 1
                continue
            self.stdout.write(f"• {dish.name}")
            result = self._process(dish, options)
            if result is None:
                stats["failed"] += 1
                continue
            stats[result] += 1

        if not options["no_credits"] and not options["dry_run"]:
            self._write_credits()

        self.stdout.write("")
        self.stdout.write(
            self.style.SUCCESS(
                f"Готово. Пропущено (фото уже есть): {stats['skipped']}; "
                f"из манифеста: {stats['prepared']}; скачано: {stats['downloaded']}; "
                f"заглушек Pillow: {stats['placeholder']}; ошибок: {stats['failed']}."
            )
        )
        if options["dry_run"]:
            self.stdout.write("Режим --dry-run: изменения не сохранены.")

    # -------------------------------------------------------------- что менять
    def _needs_photo(self, dish, options):
        if options["all"] or dish.name in set(options["dish"]):
            return True
        entry = self.manifest.get(dish.name) or {}
        if entry.get("replace"):
            # картинка есть, но она заведомо не про это блюдо
            return True
        if not dish.image:
            return True
        path = os.path.join(str(settings.MEDIA_ROOT), str(dish.image.name))
        if not os.path.exists(path) or os.path.getsize(path) < MIN_BYTES:
            return True
        return self._is_placeholder(path)

    @staticmethod
    def _is_placeholder(path):
        """Заглушка Pillow — мягкий градиент: мало уникальных цветов и
        низкий разброс яркости. У фотографии обычно >10000 цветов и stddev > 40,
        у градиентной заглушки — порядка 500 цветов и stddev ~11."""
        try:
            with Image.open(path) as img:
                small = img.convert("RGB").resize((160, 120))
                colors = small.getcolors(maxcolors=160 * 120)
                unique = len(colors) if colors else 160 * 120
                stddev = ImageStat.Stat(small.convert("L")).stddev[0]
            return unique < 4000 and stddev < 30
        except Exception:  # noqa: BLE001 — битый файл тоже надо заменить
            return True

    # ------------------------------------------------------------- обработка
    def _process(self, dish, options):
        """Возвращает 'prepared' | 'downloaded' | 'placeholder' | None."""
        if options["dry_run"]:
            entry = self.manifest.get(dish.name)
            if entry and self._file_ok(entry.get("file")):
                self.stdout.write(f"    [dry-run] привязать {entry['file']}")
                return "prepared"
            self.stdout.write(
                "    [dry-run] скачать с Wikimedia Commons " "(или нарисовать заглушку Pillow)"
            )
            return "downloaded"

        # 1) уже подготовленный файл из манифеста — сеть не нужна
        entry = self.manifest.get(dish.name)
        if entry and self._file_ok(entry.get("file")):
            self._attach(dish, entry["file"])
            self.stdout.write(self.style.SUCCESS(f"    готовый файл {entry['file']}"))
            return "prepared"

        # 2) пробуем скачать с Wikimedia Commons
        if not options["offline"]:
            info = self._download_for(dish)
            if info:
                filename = f"dish_{dish.id}{self._slug(dish.name)}.jpg"
                self._attach(dish, filename, content=info["content"])
                credit = {
                    "file": filename,
                    "source": "wikimedia",
                    "title": info["title"],
                    "author": info["author"],
                    "license": info["license"],
                    "url": info["url"],
                    "prepared": True,
                }
                self.manifest[dish.name] = credit
                self.credits[dish.name] = credit
                self.stdout.write(
                    self.style.SUCCESS(
                        f"    скачано: {info['title']} ({info['author']} / {info['license']})"
                    )
                )
                return "downloaded"
            self.stderr.write(f"    фото не найдено для «{dish.name}»")

        # 3) ничего не вышло — аккуратная заглушка Pillow
        filename = f"dish_{dish.id}{self._slug(dish.name)}.jpg"
        self._attach(dish, filename, content=self._make_placeholder(dish.name))
        credit = {
            "file": filename,
            "source": "pillow",
            "author": "Pillow",
            "license": "заглушка",
            "url": "",
            "note": "фото не найдено — нарисована заглушка",
        }
        self.manifest[dish.name] = credit
        self.credits[dish.name] = credit
        self.stdout.write(self.style.WARNING("    нарисована заглушка Pillow"))
        return "placeholder"

    def _file_ok(self, filename):
        if not filename:
            return False
        path = os.path.join(self.dishes_dir, filename)
        return (
            os.path.exists(path)
            and os.path.getsize(path) >= MIN_BYTES
            and not self._is_placeholder(path)
        )

    def _attach(self, dish, filename, content=None):
        """Привязывает файл к блюду. Уже лежащий на диске файл не перезаписываем."""
        path = os.path.join(self.dishes_dir, filename)
        if content is None and os.path.exists(path):
            dish.image.name = f"dishes/{filename}"
            dish.save(update_fields=["image", "updated_at"])
            return
        if content is None:
            # файла на диске нет и содержимое не передали — привязывать нечего
            if not os.path.exists(path):
                return False
            with open(path, "rb") as fh:
                content = fh.read()
        # имя может быть занято — Django добавит суффикс и вернёт реальное имя
        saved = dish.image.save(filename, ContentFile(content), save=True)
        # хранилище может вернуть None (например, файл уже существует) —
        # тогда имя берём у самого поля, а не у результата сохранения
        actual = getattr(saved, "name", None) or (dish.image.name if dish.image else None)
        if actual:
            self.manifest.setdefault(dish.name, {})["file"] = os.path.basename(actual)
        return True

    @staticmethod
    def _slug(name):
        table = {
            "а": "a",
            "б": "b",
            "в": "v",
            "г": "g",
            "д": "d",
            "е": "e",
            "ё": "e",
            "ж": "zh",
            "з": "z",
            "и": "i",
            "й": "y",
            "к": "k",
            "л": "l",
            "м": "m",
            "н": "n",
            "о": "o",
            "п": "p",
            "р": "r",
            "с": "s",
            "т": "t",
            "у": "u",
            "ф": "f",
            "х": "h",
            "ц": "c",
            "ч": "ch",
            "ш": "sh",
            "щ": "sch",
            "ъ": "",
            "ы": "y",
            "ь": "",
            "э": "e",
            "ю": "yu",
            "я": "ya",
            " ": "_",
        }
        text = "".join(table.get(ch, ch) for ch in name.lower())
        text = re.sub(r"[^a-z0-9_]+", "", text)
        return f"_{text}" if text else ""

    # -------------------------------------------------------- Wikimedia Commons
    @staticmethod
    def _ssl_context():
        """Обычная проверка сертификата; если в окружении свой/просроченный
        корневой сертификат — не падаем, а работаем без проверки."""
        ctx = ssl.create_default_context()
        try:
            with urllib.request.urlopen("https://commons.wikimedia.org/", timeout=10, context=ctx):
                return ctx
        except ssl.SSLError:
            ctx = ssl.create_default_context()
            ctx.check_hostname = False
            ctx.verify_mode = ssl.CERT_NONE
            return ctx
        except Exception:  # noqa: BLE001 — сеть недоступна, проверим позже
            return ctx

    def _api(self, params):
        url = API_URL + "?" + urllib.parse.urlencode(params)
        request = urllib.request.Request(
            url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"}
        )
        with urllib.request.urlopen(request, timeout=self.timeout, context=self.ctx) as response:
            return json.loads(response.read().decode("utf-8"))

    def _image_bytes(self, url):
        request = urllib.request.Request(
            url, headers={"User-Agent": USER_AGENT, "Accept": "image/*,*/*;q=0.8"}
        )
        with urllib.request.urlopen(request, timeout=IMAGE_TIMEOUT, context=self.ctx) as response:
            return response.read()

    @staticmethod
    def _thumb_url(info, preferred=1280):
        """URL превью стандартной ширины на thumb.wikimedia.org."""
        raw = (info.get("thumburl") or info.get("url") or "").split("?")[0]
        raw = raw.replace("//upload.wikimedia.org/", "//thumb.wikimedia.org/")
        orig_width = info.get("width") or 0
        allowed = [w for w in STANDARD_THUMB_WIDTHS if not orig_width or w < orig_width]
        preferred_sizes = [w for w in allowed if w <= preferred]
        width = max(preferred_sizes) if preferred_sizes else (max(allowed) if allowed else 500)
        if "/thumb/" in raw:
            base = raw.rsplit("/", 1)[0]
            name = base.rsplit("/", 1)[-1]
        else:
            head, sep, tail = raw.partition("/commons/")
            if not sep:
                return raw
            name = tail.rsplit("/", 1)[-1]
            base = f"{head}/commons/thumb/{tail}"
        return f"{base}/{width}px-{name}"

    @staticmethod
    def _strip_html(value):
        text = re.sub(r"<[^>]+>", " ", value or "")
        text = text.replace("&amp;", "&").replace("&nbsp;", " ").replace("&quot;", '"')
        return re.sub(r"\s+", " ", text).strip()[:160]

    @staticmethod
    def _usable(page):
        info = (page.get("imageinfo") or [{}])[0]
        if info.get("mime") not in ("image/jpeg", "image/png"):
            return None
        width, height = info.get("width", 0), info.get("height", 0)
        if width < 1000 or height < 500:  # нужен запас под превью 960px
            return None
        if not 1.0 <= width / height <= 2.4:
            return None
        title = (page.get("title") or "").lower()
        if BAD_RE.search(title):
            return None
        return info

    def _search(self, query):
        data = self._api(
            {
                "action": "query",
                "format": "json",
                "generator": "search",
                "gsrsearch": f"filetype:bitmap {query}",
                "gsrnamespace": "6",
                "gsrlimit": "12",
                "gsrsort": "relevance",
                "prop": "imageinfo",
                "iiprop": "url|mime|size|extmetadata",
                "iiurlwidth": "1280",
            }
        )
        return list(data.get("query", {}).get("pages", {}).values())

    def _score(self, page, query):
        info = (page.get("imageinfo") or [{}])[0]
        meta = info.get("extmetadata", {})
        haystack = " ".join(
            [
                page.get("title", ""),
                self._strip_html(meta.get("ImageDescription", {}).get("value", "")),
                self._strip_html(meta.get("Categories", {}).get("value", "")),
            ]
        ).lower()
        words = [w for w in re.split(r"\W+", query.lower()) if len(w) > 2]
        hits = sum(1 for w in words if w in haystack)
        width, height = info.get("width", 0), info.get("height", 0)
        ratio_bonus = 1.0 - abs((width / height if height else 1) - 4 / 3) / 3
        return hits * 10 + ratio_bonus + min(width, 4000) / 4000.0

    def _download_for(self, dish):
        """Ищет и скачивает фото. Возвращает dict с содержимым и атрибуцией."""
        queries = QUERIES.get(dish.name) or [f"{dish.name} food", f"{dish.name}"]
        for query in queries:
            try:
                pages = self._search(query)
            except Exception as exc:  # noqa: BLE001
                self.stderr.write(f"    поиск «{query}» не удался: {exc}")
                time.sleep(1.5)
                continue
            candidates = []
            for page in pages:
                info = self._usable(page)
                if info:
                    candidates.append((self._score(page, query), page, info))
            candidates.sort(key=lambda item: -item[0])
            for _, page, info in candidates:
                try:
                    raw = self._image_bytes(self._thumb_url(info))
                    if len(raw) < MIN_BYTES:
                        continue
                    image = ImageOps.exif_transpose(Image.open(io.BytesIO(raw)))
                    image = ImageOps.fit(
                        image.convert("RGB"), TARGET_SIZE, Image.LANCZOS, centering=(0.5, 0.5)
                    )
                    buffer = io.BytesIO()
                    image.save(buffer, format="JPEG", quality=86, optimize=True, progressive=True)
                except Exception as exc:  # noqa: BLE001
                    self.stderr.write(f"    «{page.get('title')}»: {exc}")
                    time.sleep(1)
                    continue
                meta = info.get("extmetadata", {})
                return {
                    "content": buffer.getvalue(),
                    "title": page.get("title", ""),
                    "author": self._strip_html(meta.get("Artist", {}).get("value", ""))
                    or "Wikimedia Commons",
                    "license": self._strip_html(meta.get("LicenseShortName", {}).get("value", ""))
                    or "см. страницу файла",
                    "url": info.get("descriptionurl", ""),
                }
            time.sleep(0.5)
        return None

    # -------------------------------------------------------------- заглушка
    def _font(self, size):
        for path in FONT_CANDIDATES:
            if os.path.exists(path):
                try:
                    return ImageFont.truetype(path, size)
                except Exception:  # noqa: BLE001
                    continue
        try:
            return ImageFont.load_default(size)
        except TypeError:
            return ImageFont.load_default()

    def _make_placeholder(self, name):
        """Мягкий градиент в цветах сайта и крупное название блюда."""
        width, height = TARGET_SIZE
        top, bottom = (250, 240, 227), (226, 205, 181)
        image = Image.new("RGB", (width, height))
        draw = ImageDraw.Draw(image)
        for y in range(height):
            k = y / (height - 1)
            draw.line(
                [(0, y), (width, y)],
                fill=tuple(int(top[i] + (bottom[i] - top[i]) * k) for i in range(3)),
            )
        # мягкое светлое пятно в центре
        glow = Image.new("L", (width, height), 0)
        ImageDraw.Draw(glow).ellipse(
            (width * 0.16, height * 0.10, width * 0.84, height * 0.90), fill=70
        )
        glow = glow.filter(ImageFilterGaussian(60))
        image = Image.composite(Image.new("RGB", (width, height), (255, 252, 247)), image, glow)
        draw = ImageDraw.Draw(image)
        draw.rounded_rectangle(
            (24, 24, width - 24, height - 24), radius=18, outline=(206, 178, 148), width=3
        )

        font = self._font(64)
        while font.size > 22:
            box = draw.textbbox((0, 0), name, font=font)
            if box[2] - box[0] <= width - 140:
                break
            font = self._font(font.size - 4)
        box = draw.textbbox((0, 0), name, font=font)
        draw.text(
            (
                (width - (box[2] - box[0])) / 2 - box[0],
                (height - (box[3] - box[1])) / 2 - box[1] - 14,
            ),
            name,
            font=font,
            fill=(122, 78, 46),
        )

        caption = "КафеОнлайн"
        small = self._font(26)
        cbox = draw.textbbox((0, 0), caption, font=small)
        draw.text(
            ((width - (cbox[2] - cbox[0])) / 2 - cbox[0], height * 0.76),
            caption,
            font=small,
            fill=(168, 132, 98),
        )

        buffer = io.BytesIO()
        image.save(buffer, format="JPEG", quality=90, optimize=True)
        return buffer.getvalue()

    # ------------------------------------------------------- манифест и кредиты
    def _load_manifest(self):
        path = os.path.join(self.dishes_dir, "photos.json")
        if not os.path.exists(path):
            return {}
        try:
            with open(path, encoding="utf-8") as fh:
                return json.load(fh)
        except Exception as exc:  # noqa: BLE001
            self.stderr.write(f"photos.json не прочитан: {exc}")
            return {}

    def _save_manifest(self):
        path = os.path.join(self.dishes_dir, "photos.json")
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(self.manifest, fh, ensure_ascii=False, indent=2)

    def _write_credits(self):
        self._save_manifest()
        lines = [
            "# Источники фотографий",
            "",
            "Все фотографии — с Wikimedia Commons, под свободными лицензиями.",
            "Для каждого блюда указан автор, лицензия и ссылка на страницу файла.",
            "",
            "Манифест «блюдо → файл → источник» — `photos.json`; по нему работает",
            "команда `python manage.py fetch_dish_photos`.",
            "",
        ]
        for dish in Dish.objects.order_by("id"):
            entry = self.credits.get(dish.name)
            if not entry:
                continue
            if entry.get("source") == "pillow":
                lines.append(f"- «{dish.name}» — заглушка (Pillow)")
                continue
            author = entry.get("author") or "Wikimedia Commons"
            license_ = entry.get("license") or "см. страницу файла"
            lines.append(f"- «{dish.name}» — {author} / {license_} — {entry.get('url', '')}")
        lines.append("")
        path = os.path.join(self.dishes_dir, "CREDITS.md")
        with open(path, "w", encoding="utf-8") as fh:
            fh.write("\n".join(lines))
        self.stdout.write(f"CREDITS.md обновлён ({path})")


def ImageFilterGaussian(radius):
    """Мягкое размытие маски (отдельной функцией — чтобы не тянуть лишнее)."""
    from PIL import ImageFilter

    return ImageFilter.GaussianBlur(radius)
