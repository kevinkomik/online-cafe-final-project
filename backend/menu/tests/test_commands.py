"""Тесты управляющих команд приложения menu.

Проверяются три команды: ``seed_demo``, ``fetch_dish_photos`` и
``refetch_photos``.

Сеть в тестах не используется: ``urllib.request.urlopen`` всегда подменяется
моком, а попытка реального запроса приводит к ошибке. Все файлы пишутся во
временный ``MEDIA_ROOT``, поэтому каталог ``backend/media/`` репозитория
(настоящие фотографии блюд) не изменяется.
"""

from __future__ import annotations

import io
import json
import random
import shutil
import ssl
import tempfile
from decimal import Decimal
from pathlib import Path
from unittest import mock

from django.core.management import call_command
from django.test import TestCase, override_settings
from PIL import Image, ImageFont

from menu.management.commands.fetch_dish_photos import (
    MIN_BYTES,
)
from menu.management.commands.fetch_dish_photos import (
    Command as FetchPhotosCommand,
)
from menu.management.commands.refetch_photos import Command as RefetchPhotosCommand
from menu.management.commands.seed_demo import Command as SeedDemoCommand
from menu.models import Category, Dish

# --------------------------------------------------------------------------- фикстуры

_PHOTO_CACHE: dict[int, bytes] = {}


def photo_bytes(seed: int = 1, width: int = 800, height: int = 600) -> bytes:
    """JPEG, который команда считает настоящей фотографией.

    Картинка состоит из мелких (5x5) случайных цветных блоков. После
    уменьшения до 160x120 остаётся около 19 000 уникальных цветов и заметный
    разброс яркости, поэтому ``Command._is_placeholder`` возвращает False —
    ровно как для обычного снимка. Результат кешируется: генерация 800x600
    занимает заметное время.
    """
    if seed not in _PHOTO_CACHE:
        rnd = random.Random(seed)
        block = 5
        small = Image.new("RGB", (width // block, height // block))
        small.putdata(
            [
                (rnd.randrange(256), rnd.randrange(256), rnd.randrange(256))
                for _ in range(small.width * small.height)
            ]
        )
        image = small.resize((width, height), Image.NEAREST)
        buffer = io.BytesIO()
        image.save(buffer, format="JPEG", quality=95)
        _PHOTO_CACHE[seed] = buffer.getvalue()
    return _PHOTO_CACHE[seed]


class FakeHTTPResponse:
    """Минимальный ответ ``urlopen``: ``read()`` и контекстный менеджер."""

    def __init__(self, payload: bytes):
        self.payload = payload

    def read(self) -> bytes:
        return self.payload

    def __enter__(self) -> FakeHTTPResponse:
        return self

    def __exit__(self, *exc_info) -> bool:
        return False


def wikimedia_payload(
    title: str = "File:Caffe latte art.jpg", width: int = 1600, height: int = 1200
) -> dict:
    """Ответ API Wikimedia Commons с одним подходящим файлом."""
    return {
        "query": {
            "pages": {
                "1": {
                    "title": title,
                    "imageinfo": [
                        {
                            "mime": "image/jpeg",
                            "width": width,
                            "height": height,
                            "thumburl": (
                                "https://upload.wikimedia.org/wikipedia/commons/thumb/"
                                "a/ab/Caffe_latte_art.jpg/1280px-Caffe_latte_art.jpg"
                            ),
                            "descriptionurl": (
                                "https://commons.wikimedia.org/wiki/File:Caffe_latte_art.jpg"
                            ),
                            "extmetadata": {
                                "Artist": {"value": "<a href='#'>John Doe</a>"},
                                "LicenseShortName": {"value": "CC BY-SA 4.0"},
                            },
                        }
                    ],
                }
            }
        }
    }


def http_router(payload, image: bytes):
    """Маршрутизатор запросов: API -> JSON, картинка -> байты, SSL-проба -> пусто."""

    def _urlopen(request, timeout=None, context=None):
        url = getattr(request, "full_url", request)
        if isinstance(url, str) and "w/api.php" in url:
            return FakeHTTPResponse(json.dumps(payload).encode("utf-8"))
        if isinstance(url, str) and url.endswith("/"):
            # проба сертификата в Command._ssl_context
            return FakeHTTPResponse(b"")
        return FakeHTTPResponse(image)

    return _urlopen


def offline_guard():
    """Мок, при котором любое обращение к сети падает.

    ``_ssl_context`` перехватывает исключение и работает по умолчанию,
    поэтому тест не ломается, но реальный запрос гарантированно не уходит.
    """
    return mock.patch(
        "urllib.request.urlopen",
        side_effect=OSError("тест не должен обращаться к сети"),
    )


# --------------------------------------------------------------------------- база


class TempMediaMixin:
    """Изолированный MEDIA_ROOT для каждого теста."""

    def setUp(self):
        super().setUp()
        self._media_dir = tempfile.mkdtemp(prefix="cafe-media-")
        self.addCleanup(shutil.rmtree, self._media_dir, ignore_errors=True)
        self._settings = override_settings(MEDIA_ROOT=Path(self._media_dir))
        self._settings.enable()
        self.addCleanup(self._settings.disable)

        self.media_root = Path(self._media_dir)
        self.dishes_dir = self.media_root / "dishes"
        self.dishes_dir.mkdir(parents=True, exist_ok=True)

    # --- вспомогательные методы ------------------------------------------
    def write_photo(self, name: str, data: bytes | None = None) -> Path:
        path = self.dishes_dir / name
        path.write_bytes(data if data is not None else photo_bytes())
        return path

    def write_placeholder(self, name: str) -> Path:
        """Кладёт на диск заглушку, которую рисует сама команда."""
        path = self.dishes_dir / name
        path.write_bytes(FetchPhotosCommand()._make_placeholder(name))
        return path

    def write_manifest(self, mapping: dict) -> Path:
        path = self.dishes_dir / "photos.json"
        path.write_text(json.dumps(mapping, ensure_ascii=False), encoding="utf-8")
        return path

    def write_raw_manifest(self, text: str) -> Path:
        path = self.dishes_dir / "photos.json"
        path.write_text(text, encoding="utf-8")
        return path

    def read_manifest(self):
        path = self.dishes_dir / "photos.json"
        if not path.exists():
            return None
        return json.loads(path.read_text(encoding="utf-8"))

    @property
    def credits_path(self) -> Path:
        return self.dishes_dir / "CREDITS.md"

    @staticmethod
    def make_category(name: str = "Кофе") -> Category:
        return Category.objects.create(name=name)

    @staticmethod
    def make_dish(category: Category, name: str = "Латте", price: str = "300.00") -> Dish:
        return Dish.objects.create(category=category, name=name, price=Decimal(price))


class CommandTestCase(TempMediaMixin, TestCase):
    """Запуск команды с перехватом вывода (без ANSI-раскраски)."""

    def run_command(self, name, *args, **options):
        out, err = io.StringIO(), io.StringIO()
        call_command(name, *args, stdout=out, stderr=err, no_color=True, **options)
        return out.getvalue(), err.getvalue()


# --------------------------------------------------------------------------- seed_demo


class SeedDemoArgumentsTests(CommandTestCase):
    def test_flags_are_parsed(self):
        parser = SeedDemoCommand().create_parser("manage.py", "seed_demo")

        self.assertFalse(parser.parse_args([]).reset)
        self.assertTrue(parser.parse_args(["--reset"]).reset)
        self.assertTrue(parser.parse_args(["--no-images"]).no_images)


class SeedDemoTests(CommandTestCase):
    def test_without_images_creates_categories_and_dishes_only(self):
        out, _ = self.run_command("seed_demo", "--no-images")

        from menu.management.commands.seed_demo import CATEGORIES

        self.assertEqual(Category.objects.count(), len(CATEGORIES))
        self.assertEqual(Dish.objects.count(), sum(len(items) for items in CATEGORIES.values()))
        self.assertIn("Блюд: 29", out)
        self.assertIn("Демо-данные готовы.", out)

        self.assertFalse(
            any(dish.image for dish in Dish.objects.all()),
            "с флагом --no-images изображения генерироваться не должны",
        )
        self.assertFalse(
            self.credits_path.exists(),
            "с флагом --no-images CREDITS.md писать не нужно",
        )
        self.assertFalse((self.dishes_dir / "photos.json").exists())

    def test_without_images_still_creates_orders_and_reviews(self):
        from orders.models import Order
        from reviews.models import Review

        self.run_command("seed_demo", "--no-images")

        self.assertGreater(Order.objects.count(), 0)
        self.assertGreater(Review.objects.count(), 0)

    def test_second_run_does_not_create_duplicates(self):
        from accounts.models import User
        from orders.models import Order
        from reviews.models import Review

        self.run_command("seed_demo", "--no-images")
        before = (
            Category.objects.count(),
            Dish.objects.count(),
            User.objects.count(),
            Order.objects.count(),
            Review.objects.count(),
        )

        out, _ = self.run_command("seed_demo", "--no-images")
        after = (
            Category.objects.count(),
            Dish.objects.count(),
            User.objects.count(),
            Order.objects.count(),
            Review.objects.count(),
        )

        self.assertEqual(before, after, "повторный запуск не должен плодить дубликаты")
        self.assertIn("Заказы уже есть", out)

    def test_dish_data_is_updated_on_repeated_run(self):
        self.run_command("seed_demo", "--no-images")
        dish = Dish.objects.get(name="Латте")
        dish.description = "испорченное описание"
        dish.price = Decimal("1.00")
        dish.save()

        self.run_command("seed_demo", "--no-images")

        dish.refresh_from_db()
        self.assertEqual(dish.price, Decimal("300.00"))
        self.assertNotEqual(dish.description, "испорченное описание")

    def test_reset_clears_previous_data(self):
        self.run_command("seed_demo", "--no-images")
        Dish.objects.create(
            category=Category.objects.first(), name="Лишнее блюдо", price=Decimal("10.00")
        )

        out, _ = self.run_command("seed_demo", "--reset", "--no-images")

        self.assertIn("Очищаю демо-данные", out)
        self.assertFalse(Dish.objects.filter(name="Лишнее блюдо").exists())
        self.assertEqual(Dish.objects.count(), 29)

    def test_failing_network_falls_back_to_placeholder_images(self):
        """Без сети команда рисует заглушки и пишет CREDITS.md, а не падает."""
        with offline_guard():
            out, err = self.run_command("seed_demo")

        self.assertTrue(
            all(dish.image for dish in Dish.objects.all()),
            "каждому блюду должен быть привязан файл-заглушка",
        )
        self.assertIn("Демо-данные готовы.", out)
        self.assertIn("фото для «", err)
        self.assertTrue(self.credits_path.exists())
        self.assertIn("заглушка (Pillow)", self.credits_path.read_text(encoding="utf-8"))

        saved = sorted(p.name for p in self.dishes_dir.glob("dish_*.jpg"))
        self.assertEqual(len(saved), 29)


class SeedDemoHelperTests(CommandTestCase):
    """Модульные проверки внутренних методов seed_demo."""

    def test_user_is_not_recreated_on_second_call(self):
        command = SeedDemoCommand()

        first = command._user("x@test.ru", "Str0ngPass!23", "Икс", "+7", "client")
        second = command._user("x@test.ru", "другой", "Другое имя", "+7", "client")

        self.assertEqual(first.pk, second.pk)
        self.assertEqual(second.full_name, "Икс", "существующий пользователь не перезаписывается")
        self.assertTrue(second.check_password("Str0ngPass!23"), "пароль не сбрасывается")

    def test_fetch_food_photo_builds_credit_from_wikimedia_metadata(self):
        command = SeedDemoCommand()
        photo = photo_bytes(seed=5)

        with mock.patch(
            "urllib.request.urlopen", side_effect=http_router(wikimedia_payload(), photo)
        ):
            info = command._fetch_food_photo("latte art", "Латте", "latte")

        self.assertIsNotNone(info)
        self.assertEqual(info["filename"], "latte.jpg")
        self.assertIn("John Doe", info["credit"])
        self.assertIn("CC BY-SA 4.0", info["credit"])
        self.assertIn("«Латте»", info["credit"])

        with Image.open(io.BytesIO(info["content"])) as image:
            self.assertEqual(image.size, (800, 600))

    def test_fetch_food_photo_returns_placeholder_when_network_fails(self):
        command = SeedDemoCommand()

        with offline_guard():
            info = command._fetch_food_photo("espresso", "Эспрессо", "espresso")

        self.assertEqual(info["filename"], "espresso.jpg")
        self.assertIn("заглушка", info["credit"])
        with Image.open(io.BytesIO(info["content"])) as image:
            self.assertEqual(image.size, (800, 600))

    def test_fetch_food_photo_skips_unsuitable_candidates(self):
        """Кадр не того формата, размера или пропорции не берём — доходим до заглушки."""
        command = SeedDemoCommand()
        payload = {
            "query": {
                "pages": {
                    "1": {
                        "title": "File:Logo.svg",
                        "imageinfo": [{"mime": "image/svg+xml", "width": 1600, "height": 1200}],
                    },
                    "2": {
                        "title": "File:Small.jpg",
                        "imageinfo": [{"mime": "image/jpeg", "width": 400, "height": 300}],
                    },
                    "3": {
                        "title": "File:Panorama.jpg",
                        "imageinfo": [{"mime": "image/jpeg", "width": 1600, "height": 600}],
                    },
                    "4": {
                        "title": "File:NoUrl.jpg",
                        "imageinfo": [{"mime": "image/jpeg", "width": 1600, "height": 1200}],
                    },
                }
            }
        }

        with offline_guard(), mock.patch.object(SeedDemoCommand, "_api", return_value=payload):
            info = command._fetch_food_photo("logo", "Латте", "latte")

        self.assertIn("заглушка", info["credit"])

    def test_write_credits_does_nothing_without_credits(self):
        command = SeedDemoCommand()

        command._write_credits([])

        self.assertFalse(self.credits_path.exists())

    def test_strip_html_removes_tags(self):
        command = SeedDemoCommand()

        self.assertEqual(command._strip_html("<b>Иван</b> <i>Петров</i>"), "Иван Петров")
        self.assertEqual(command._strip_html(""), "Wikimedia Commons")
        self.assertEqual(len(command._strip_html("я" * 400)), 120)


# ------------------------------------------------------------------- fetch_dish_photos


class FetchPhotosArgumentsTests(CommandTestCase):
    def test_all_flags_are_parsed(self):
        parser = FetchPhotosCommand().create_parser("manage.py", "fetch_dish_photos")

        options = vars(
            parser.parse_args(
                [
                    "--all",
                    "--offline",
                    "--dry-run",
                    "--no-credits",
                    "--dish",
                    "Латте",
                    "--dish",
                    "Эспрессо",
                    "--timeout",
                    "5",
                ]
            )
        )

        self.assertTrue(options["all"])
        self.assertTrue(options["offline"])
        self.assertTrue(options["dry_run"])
        self.assertTrue(options["no_credits"])
        self.assertEqual(options["dish"], ["Латте", "Эспрессо"])
        self.assertEqual(options["timeout"], 5)

    def test_timeout_has_a_default(self):
        parser = FetchPhotosCommand().create_parser("manage.py", "fetch_dish_photos")

        self.assertEqual(vars(parser.parse_args([]))["timeout"], 30)
        self.assertEqual(vars(parser.parse_args([]))["dish"], [])


class FetchPhotosManifestTests(CommandTestCase):
    """Режим --offline: работа по уже скачанным файлам и манифесту."""

    def setUp(self):
        super().setUp()
        self.category = self.make_category()
        self.latte = self.make_dish(self.category, "Латте")

    def test_offline_attaches_prepared_file_from_manifest(self):
        self.write_photo("latte.jpg")
        self.write_manifest(
            {
                "Латте": {
                    "file": "latte.jpg",
                    "source": "wikimedia",
                    "author": "John Doe",
                    "license": "CC0",
                    "url": "https://example.org/file",
                }
            }
        )

        with offline_guard():
            out, _ = self.run_command("fetch_dish_photos", "--offline")

        self.latte.refresh_from_db()
        self.assertEqual(self.latte.image.name, "dishes/latte.jpg")
        self.assertIn("готовый файл latte.jpg", out)
        self.assertIn("из манифеста: 1", out)
        self.assertIn("ошибок: 0", out)

        # CREDITS.md собирается по манифесту, без сети
        credits = self.credits_path.read_text(encoding="utf-8")
        self.assertIn("«Латте» — John Doe / CC0", credits)

    def test_missing_manifest_is_not_an_error(self):
        with offline_guard():
            out, _ = self.run_command("fetch_dish_photos", "--offline")

        self.assertIn("нарисована заглушка Pillow", out)
        self.latte.refresh_from_db()
        self.assertTrue(self.latte.image)

        entry = self.read_manifest()["Латте"]
        self.assertEqual(entry["source"], "pillow")
        self.assertTrue((self.dishes_dir / entry["file"]).exists())

    def test_broken_manifest_is_reported_and_ignored(self):
        self.write_raw_manifest("{ это точно не JSON ")

        with offline_guard():
            out, err = self.run_command("fetch_dish_photos", "--offline")

        self.assertIn("photos.json не прочитан", err)
        # команда продолжает работать и рисует заглушку
        self.assertIn("нарисована заглушка Pillow", out)
        self.latte.refresh_from_db()
        self.assertTrue(self.latte.image)

    def test_manifest_entry_missing_on_disk_falls_back_to_placeholder(self):
        self.write_manifest({"Латте": {"file": "такого-файла-нет.jpg"}})

        with offline_guard():
            out, _ = self.run_command("fetch_dish_photos", "--offline")

        self.assertIn("нарисована заглушка Pillow", out)
        self.latte.refresh_from_db()
        self.assertTrue(self.latte.image, "файл-заглушка должен быть создан")
        self.assertIn("заглушка", self.credits_path.read_text(encoding="utf-8"))

    def test_manifest_entry_with_empty_file_name_is_ignored(self):
        self.write_manifest({"Латте": {"file": ""}})

        with offline_guard():
            out, _ = self.run_command("fetch_dish_photos", "--offline")

        self.assertIn("нарисована заглушка Pillow", out)

    def test_no_credits_keeps_manifest_and_credits_untouched(self):
        with offline_guard():
            out, _ = self.run_command("fetch_dish_photos", "--offline", "--no-credits")

        self.assertNotIn("CREDITS.md обновлён", out)
        self.assertFalse(self.credits_path.exists())
        self.assertFalse(
            (self.dishes_dir / "photos.json").exists(),
            "--no-credits не должен перезаписывать манифест",
        )


class FetchPhotosDryRunTests(CommandTestCase):
    """Режим --dry-run действительно ничего не меняет."""

    def setUp(self):
        super().setUp()
        self.category = self.make_category()
        self.latte = self.make_dish(self.category, "Латте")

    def test_dry_run_reports_the_plan_without_touching_anything(self):
        self.write_photo("latte.jpg")
        manifest = {"Латте": {"file": "latte.jpg", "source": "wikimedia"}}
        self.write_manifest(manifest)

        with offline_guard():
            out, _ = self.run_command("fetch_dish_photos", "--dry-run", "--offline")

        self.assertIn("[dry-run] привязать latte.jpg", out)
        self.assertIn("Режим --dry-run: изменения не сохранены.", out)

        self.latte.refresh_from_db()
        self.assertFalse(self.latte.image, "dry-run не должен привязывать файл")
        self.assertFalse(self.credits_path.exists(), "dry-run не должен писать CREDITS.md")
        self.assertEqual(self.read_manifest(), manifest, "манифест не должен меняться")

    def test_dry_run_reports_download_when_nothing_is_prepared(self):
        with offline_guard():
            out, _ = self.run_command("fetch_dish_photos", "--dry-run", "--offline")

        self.assertIn("[dry-run] скачать с Wikimedia Commons", out)
        self.assertIn("нарисовать заглушку Pillow", out)
        self.latte.refresh_from_db()
        self.assertFalse(self.latte.image)
        self.assertFalse(self.credits_path.exists())
        self.assertFalse((self.dishes_dir / "photos.json").exists())

    def test_dry_run_does_not_touch_dish_with_real_photo(self):
        self.write_photo("latte.jpg")
        self.latte.image.name = "dishes/latte.jpg"
        self.latte.save(update_fields=["image"])

        with offline_guard():
            out, _ = self.run_command("fetch_dish_photos", "--dry-run", "--offline")

        self.assertIn("Пропущено (фото уже есть): 1", out)
        self.assertNotIn("• Латте", out)


class FetchPhotosSelectionTests(CommandTestCase):
    """Выбор блюд: --dish, --all и пропуск готовых снимков."""

    def setUp(self):
        super().setUp()
        self.category = self.make_category()
        self.latte = self.make_dish(self.category, "Латте")
        self.espresso = self.make_dish(self.category, "Эспрессо", "190.00")

    def test_dish_option_processes_only_the_named_dish(self):
        with offline_guard():
            out, _ = self.run_command("fetch_dish_photos", "--offline", "--dish", "Эспрессо")

        self.espresso.refresh_from_db()
        self.latte.refresh_from_db()
        self.assertTrue(self.espresso.image)
        self.assertFalse(self.latte.image, "блюдо вне --dish трогать нельзя")
        self.assertIn("• Эспрессо", out)
        self.assertNotIn("• Латте", out)

    def test_dish_option_can_be_repeated(self):
        with offline_guard():
            out, _ = self.run_command(
                "fetch_dish_photos",
                "--offline",
                "--dish",
                "Эспрессо",
                "--dish",
                "Латте",
            )

        self.espresso.refresh_from_db()
        self.latte.refresh_from_db()
        self.assertTrue(self.espresso.image)
        self.assertTrue(self.latte.image)
        self.assertIn("заглушек Pillow: 2", out)

    def test_dish_option_forces_reprocessing_of_existing_photo(self):
        self.write_photo("latte.jpg")
        self.latte.image.name = "dishes/latte.jpg"
        self.latte.save(update_fields=["image"])

        with offline_guard():
            out, _ = self.run_command("fetch_dish_photos", "--offline", "--dish", "Латте")

        self.assertIn("• Латте", out)
        self.assertIn("заглушек Pillow: 1", out)

    def test_all_option_forces_reprocessing_of_existing_photo(self):
        self.write_photo("latte.jpg")
        self.latte.image.name = "dishes/latte.jpg"
        self.latte.save(update_fields=["image"])

        with offline_guard():
            out, _ = self.run_command("fetch_dish_photos", "--offline", "--all")

        self.assertIn("заглушек Pillow: 2", out)

    def test_dish_with_real_photo_is_skipped(self):
        self.write_photo("latte.jpg")
        self.latte.image.name = "dishes/latte.jpg"
        self.latte.save(update_fields=["image"])

        with offline_guard():
            out, _ = self.run_command("fetch_dish_photos", "--offline", "--no-credits")

        self.assertIn("Пропущено (фото уже есть): 1", out)
        self.assertIn("заглушек Pillow: 1", out)
        self.latte.refresh_from_db()
        self.assertEqual(self.latte.image.name, "dishes/latte.jpg")

    def test_dish_with_pillow_placeholder_is_replaced(self):
        self.write_placeholder("latte.jpg")
        self.latte.image.name = "dishes/latte.jpg"
        self.latte.save(update_fields=["image"])

        with offline_guard():
            out, _ = self.run_command("fetch_dish_photos", "--offline", "--no-credits")

        self.assertIn("• Латте", out, "заглушку нужно заменить настоящим снимком")
        self.assertIn("нарисована заглушка Pillow", out)

    def test_too_small_image_file_is_replaced(self):
        self.write_photo("latte.jpg", data=photo_bytes()[:200])
        self.latte.image.name = "dishes/latte.jpg"
        self.latte.save(update_fields=["image"])

        with offline_guard():
            out, _ = self.run_command("fetch_dish_photos", "--offline", "--no-credits")

        self.assertIn("• Латте", out)

    def test_corrupt_image_file_is_treated_as_placeholder(self):
        self.write_photo("broken.jpg", data=b"\xff\xd8" + b"x" * (MIN_BYTES + 100))
        self.latte.image.name = "dishes/broken.jpg"
        self.latte.save(update_fields=["image"])

        with offline_guard():
            out, _ = self.run_command("fetch_dish_photos", "--offline", "--no-credits")

        self.assertIn("• Латте", out, "битый файл надо заменить")

    def test_missing_image_file_is_replaced(self):
        self.latte.image.name = "dishes/нет-файла.jpg"
        self.latte.save(update_fields=["image"])

        with offline_guard():
            out, _ = self.run_command("fetch_dish_photos", "--offline", "--no-credits")

        self.assertIn("• Латте", out)

    def test_manifest_replace_flag_forces_reprocessing(self):
        self.write_photo("latte.jpg")
        self.latte.image.name = "dishes/latte.jpg"
        self.latte.save(update_fields=["image"])
        self.write_manifest({"Латте": {"replace": True, "file": "latte.jpg"}})

        with offline_guard():
            out, _ = self.run_command("fetch_dish_photos", "--offline")

        self.assertIn("• Латте", out)

    def test_dish_option_with_unknown_name_does_nothing(self):
        with offline_guard():
            out, _ = self.run_command(
                "fetch_dish_photos", "--offline", "--dish", "Пицца", "--no-credits"
            )

        self.assertIn("Пропущено (фото уже есть): 0", out)
        self.assertIn("заглушек Pillow: 0", out)
        self.latte.refresh_from_db()
        self.assertFalse(self.latte.image)


class FetchPhotosDownloadTests(CommandTestCase):
    """Скачивание с Wikimedia Commons — только через моки, без настоящей сети."""

    def setUp(self):
        super().setUp()
        self.category = self.make_category()
        self.latte = self.make_dish(self.category, "Латте")

    def test_downloaded_photo_is_attached_and_described_in_credits(self):
        payload = wikimedia_payload()
        photo = photo_bytes(seed=11)

        with mock.patch("urllib.request.urlopen", side_effect=http_router(payload, photo)):
            out, _ = self.run_command("fetch_dish_photos")

        self.assertIn("скачано: File:Caffe latte art.jpg", out)
        self.assertIn("скачано: 1", out)
        self.assertIn("из манифеста: 0", out)

        self.latte.refresh_from_db()
        self.assertTrue(self.latte.image)

        entry = self.read_manifest()["Латте"]
        self.assertEqual(entry["source"], "wikimedia")
        self.assertEqual(entry["author"], "John Doe")
        self.assertEqual(entry["license"], "CC BY-SA 4.0")
        self.assertTrue(entry["prepared"])

        credits = self.credits_path.read_text(encoding="utf-8")
        self.assertIn("«Латте» — John Doe / CC BY-SA 4.0", credits)
        self.assertNotIn("заглушка", credits)

    def test_download_without_matches_uses_placeholder(self):
        payload = {"query": {"pages": {}}}

        with (
            mock.patch("urllib.request.urlopen", side_effect=http_router(payload, b"")),
            mock.patch("menu.management.commands.fetch_dish_photos.time.sleep"),
        ):
            out, err = self.run_command("fetch_dish_photos")

        self.assertIn("фото не найдено для «Латте»", err)
        self.assertIn("нарисована заглушка Pillow", out)
        self.assertIn("скачано: 0", out)

    def test_search_errors_are_reported_and_do_not_break_the_command(self):
        with (
            mock.patch("urllib.request.urlopen", side_effect=OSError("нет сети")),
            mock.patch("menu.management.commands.fetch_dish_photos.time.sleep"),
        ):
            out, err = self.run_command("fetch_dish_photos")

        self.assertIn("не удался", err)
        self.assertIn("нарисована заглушка Pillow", out)
        self.assertIn("ошибок: 0", out)

    def test_unsuitable_candidates_are_skipped(self):
        payload = {
            "query": {
                "pages": {
                    "1": {
                        "title": "File:Icon.svg",
                        "imageinfo": [{"mime": "image/svg+xml", "width": 1600, "height": 1200}],
                    },
                    "2": {
                        "title": "File:Small.jpg",
                        "imageinfo": [{"mime": "image/jpeg", "width": 400, "height": 300}],
                    },
                    "3": {
                        "title": "File:Wide.jpg",
                        "imageinfo": [{"mime": "image/jpeg", "width": 2000, "height": 400}],
                    },
                    "4": {
                        "title": "File:Logo of cafe.jpg",
                        "imageinfo": [{"mime": "image/jpeg", "width": 1600, "height": 1200}],
                    },
                }
            }
        }

        with (
            mock.patch("urllib.request.urlopen", side_effect=http_router(payload, photo_bytes())),
            mock.patch("menu.management.commands.fetch_dish_photos.time.sleep"),
        ):
            out, err = self.run_command("fetch_dish_photos")

        self.assertIn("фото не найдено для «Латте»", err)
        self.assertIn("нарисована заглушка Pillow", out)

    def test_too_small_downloaded_file_is_skipped(self):
        payload = wikimedia_payload()

        with (
            mock.patch("urllib.request.urlopen", side_effect=http_router(payload, b"x" * 100)),
            mock.patch("menu.management.commands.fetch_dish_photos.time.sleep"),
        ):
            out, err = self.run_command("fetch_dish_photos")

        self.assertIn("фото не найдено для «Латте»", err)
        self.assertIn("нарисована заглушка Pillow", out)

    def test_broken_image_download_is_reported_and_skipped(self):
        payload = wikimedia_payload()

        def _urlopen(request, timeout=None, context=None):
            url = getattr(request, "full_url", request)
            if isinstance(url, str) and "w/api.php" in url:
                return FakeHTTPResponse(json.dumps(payload).encode("utf-8"))
            if isinstance(url, str) and url.endswith("/"):
                return FakeHTTPResponse(b"")
            raise OSError("обрыв соединения")

        with (
            mock.patch("urllib.request.urlopen", side_effect=_urlopen),
            mock.patch("menu.management.commands.fetch_dish_photos.time.sleep"),
        ):
            out, err = self.run_command("fetch_dish_photos")

        self.assertIn("обрыв соединения", err)
        self.assertIn("нарисована заглушка Pillow", out)

    def test_offline_never_asks_the_network_for_images(self):
        """С --offline сеть не нужна даже когда манифеста нет."""
        payload = wikimedia_payload()

        with mock.patch(
            "urllib.request.urlopen", side_effect=http_router(payload, photo_bytes(seed=13))
        ):
            out, _ = self.run_command("fetch_dish_photos", "--offline")

        self.assertIn("скачано: 0", out)
        self.assertIn("нарисована заглушка Pillow", out)
        self.assertEqual(self.read_manifest()["Латте"]["source"], "pillow")


class FetchPhotosHelperTests(TempMediaMixin, TestCase):
    """Модульные проверки вспомогательных методов fetch_dish_photos."""

    def test_slug_transliterates_russian_names(self):
        self.assertEqual(FetchPhotosCommand._slug("Латте"), "_latte")
        self.assertEqual(FetchPhotosCommand._slug("Бургер «Фирменный»"), "_burger_firmennyy")
        self.assertEqual(FetchPhotosCommand._slug("***"), "")

    def test_strip_html_removes_tags_and_entities(self):
        self.assertEqual(
            FetchPhotosCommand._strip_html("<b>John &amp; Jane</b>&nbsp;Doe"),
            "John & Jane Doe",
        )
        self.assertEqual(len(FetchPhotosCommand._strip_html("x" * 500)), 160)

    def test_is_placeholder_detects_generated_gradient(self):
        path = self.write_placeholder("placeholder.jpg")

        self.assertTrue(FetchPhotosCommand._is_placeholder(str(path)))

    def test_is_placeholder_rejects_real_photo(self):
        path = self.write_photo("photo.jpg")

        self.assertFalse(FetchPhotosCommand._is_placeholder(str(path)))

    def test_is_placeholder_is_true_for_unreadable_file(self):
        self.assertTrue(FetchPhotosCommand._is_placeholder("/нет/такого/файла.jpg"))

    def test_usable_accepts_good_candidate(self):
        page = {
            "title": "File:Caffe latte art.jpg",
            "imageinfo": [{"mime": "image/jpeg", "width": 1600, "height": 1200}],
        }

        self.assertIsNotNone(FetchPhotosCommand._usable(page))

    def test_usable_rejects_bad_candidates(self):
        cases = {
            "не картинка": {
                "title": "File:A.svg",
                "imageinfo": [{"mime": "image/svg+xml", "width": 1600, "height": 1200}],
            },
            "слишком узкая": {
                "title": "File:A.jpg",
                "imageinfo": [{"mime": "image/jpeg", "width": 400, "height": 300}],
            },
            "слишком низкая": {
                "title": "File:A.jpg",
                "imageinfo": [{"mime": "image/jpeg", "width": 1600, "height": 300}],
            },
            "не та пропорция": {
                "title": "File:A.jpg",
                "imageinfo": [{"mime": "image/jpeg", "width": 2000, "height": 500}],
            },
            "посторонний заголовок": {
                "title": "File:Logo of cafe.jpg",
                "imageinfo": [{"mime": "image/jpeg", "width": 1600, "height": 1200}],
            },
        }

        for label, page in cases.items():
            with self.subTest(label=label):
                self.assertIsNone(FetchPhotosCommand._usable(page))

    def test_thumb_url_rewrites_upload_host_to_thumb(self):
        info = {
            "url": "https://upload.wikimedia.org/wikipedia/commons/a/ab/Foo.jpg",
            "width": 4000,
        }

        self.assertEqual(
            FetchPhotosCommand._thumb_url(info),
            "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Foo.jpg/" "1280px-Foo.jpg",
        )

    def test_thumb_url_keeps_existing_thumb_path(self):
        info = {
            "thumburl": "https://upload.wikimedia.org/wikipedia/commons/thumb/"
            "a/ab/Foo.jpg/500px-Foo.jpg",
            "width": 1600,
        }

        self.assertEqual(
            FetchPhotosCommand._thumb_url(info),
            "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Foo.jpg/" "1280px-Foo.jpg",
        )

    def test_thumb_url_returns_input_when_not_a_commons_url(self):
        info = {"url": "https://example.org/photo.jpg", "width": 2000}

        self.assertEqual(FetchPhotosCommand._thumb_url(info), "https://example.org/photo.jpg")

    def test_thumb_url_respects_original_width(self):
        info = {
            "url": "https://upload.wikimedia.org/wikipedia/commons/a/ab/Foo.jpg",
            "width": 100,
        }

        self.assertTrue(FetchPhotosCommand._thumb_url(info).endswith("/60px-Foo.jpg"))

    def test_thumb_url_falls_back_to_500_without_standard_sizes(self):
        info = {
            "url": "https://upload.wikimedia.org/wikipedia/commons/a/ab/Foo.jpg",
            "width": 10,
        }

        self.assertTrue(FetchPhotosCommand._thumb_url(info).endswith("/500px-Foo.jpg"))

    def test_score_prefers_candidates_matching_the_query(self):
        command = FetchPhotosCommand()

        matching = {
            "title": "File:Caffe latte art.jpg",
            "imageinfo": [
                {
                    "width": 1600,
                    "height": 1200,
                    "extmetadata": {"ImageDescription": {"value": "latte art coffee"}},
                }
            ],
        }
        unrelated = {
            "title": "File:Something.jpg",
            "imageinfo": [{"width": 1600, "height": 1200, "extmetadata": {}}],
        }

        self.assertGreater(
            command._score(matching, "caffe latte"),
            command._score(unrelated, "caffe latte"),
        )

    def test_ssl_context_falls_back_when_certificate_is_rejected(self):
        with mock.patch("urllib.request.urlopen", side_effect=ssl.SSLError("bad certificate")):
            context = FetchPhotosCommand._ssl_context()

        self.assertFalse(context.check_hostname)
        self.assertEqual(context.verify_mode, ssl.CERT_NONE)

    def test_ssl_context_survives_a_network_failure(self):
        with mock.patch("urllib.request.urlopen", side_effect=OSError("unreachable")):
            context = FetchPhotosCommand._ssl_context()

        self.assertTrue(context.check_hostname)

    def test_ssl_context_is_returned_on_success(self):
        with mock.patch("urllib.request.urlopen", return_value=FakeHTTPResponse(b"")):
            context = FetchPhotosCommand._ssl_context()

        self.assertTrue(context.check_hostname)

    def test_font_is_available(self):
        self.assertIsNotNone(FetchPhotosCommand()._font(64))

    def test_font_skips_broken_font_files(self):
        """Битый файл шрифта не должен ломать генерацию заглушки."""
        with (
            mock.patch(
                "menu.management.commands.fetch_dish_photos.os.path.exists", return_value=True
            ),
            mock.patch.object(ImageFont, "truetype", side_effect=OSError("битый файл шрифта")),
            mock.patch.object(ImageFont, "load_default", return_value="резервный шрифт"),
        ):
            font = FetchPhotosCommand()._font(64)

        self.assertEqual(font, "резервный шрифт")

    def test_font_falls_back_to_bitmap_font_without_size_support(self):
        """Если load_default не принимает размер — берём шрифт по умолчанию."""
        with (
            mock.patch(
                "menu.management.commands.fetch_dish_photos.os.path.exists", return_value=False
            ),
            mock.patch.object(
                ImageFont, "load_default", side_effect=[TypeError, "bitmap"]
            ) as load_default,
        ):
            font = FetchPhotosCommand()._font(64)

        self.assertEqual(font, "bitmap")
        self.assertEqual(load_default.call_count, 2)

    def test_make_placeholder_produces_a_real_jpeg(self):
        data = FetchPhotosCommand()._make_placeholder("Латте")

        with Image.open(io.BytesIO(data)) as image:
            self.assertEqual(image.size, (800, 600))
            self.assertEqual(image.format, "JPEG")

    def test_make_placeholder_shrinks_font_for_a_long_name(self):
        name = "Очень длинное название блюда " * 5

        data = FetchPhotosCommand()._make_placeholder(name)

        with Image.open(io.BytesIO(data)) as image:
            self.assertEqual(image.size, (800, 600))


class FetchPhotosAttachTests(CommandTestCase):
    """Регрессии на два падения _attach, найденные тестами.

    * отсутствие файла на диске и отсутствие содержимого — привязывать нечего,
      команда должна вернуть False, а не упасть с FileNotFoundError;
    * хранилище может вернуть None вместо сохранённого файла — имя в этом
      случае берётся у самого поля, иначе был AttributeError.
    """

    def setUp(self):
        super().setUp()
        self.category = self.make_category()
        self.latte = self.make_dish(self.category, "Латте")

    def make_command(self) -> FetchPhotosCommand:
        command = FetchPhotosCommand()
        command.dishes_dir = str(self.dishes_dir)
        command.manifest = {}
        return command

    def test_attach_returns_false_when_the_file_is_missing(self):
        command = self.make_command()

        result = command._attach(self.latte, "нет-такого-файла.jpg")

        self.assertFalse(result)
        self.assertEqual(command.manifest, {})
        self.latte.refresh_from_db()
        self.assertFalse(self.latte.image)

    def test_attach_uses_the_field_name_when_storage_returns_none(self):
        command = self.make_command()

        def fake_save(field_file, name, content, save=True):
            # хранилище записало файл, но вернуло None
            field_file.name = f"dishes/{name}"
            return None

        with mock.patch.object(type(self.latte.image), "save", fake_save):
            result = command._attach(self.latte, "photo.jpg", content=photo_bytes())

        self.assertTrue(result)
        self.assertEqual(command.manifest["Латте"]["file"], "photo.jpg")


# ----------------------------------------------------------------------- refetch_photos


class RefetchPhotosArgumentsTests(CommandTestCase):
    def test_all_flag_is_parsed(self):
        parser = RefetchPhotosCommand().create_parser("manage.py", "refetch_photos")

        self.assertFalse(vars(parser.parse_args([]))["all"])
        self.assertTrue(vars(parser.parse_args(["--all"]))["all"])


class RefetchPhotosTests(CommandTestCase):
    def setUp(self):
        super().setUp()
        self.category = self.make_category()
        self.latte = self.make_dish(self.category, "Латте")

    def test_dish_without_photo_gets_a_downloaded_file(self):
        payload = wikimedia_payload()

        with mock.patch(
            "urllib.request.urlopen", side_effect=http_router(payload, photo_bytes(seed=21))
        ):
            out, err = self.run_command("refetch_photos")

        self.assertIn("ok (", out)
        self.assertIn("Обновлено фото: 1", out)
        self.assertNotIn("не найдено", err)

        self.latte.refresh_from_db()
        self.assertTrue(self.latte.image)
        self.assertEqual(self.latte.image.name, f"dishes/dish_{self.latte.id}.jpg")

    def test_dish_with_big_photo_is_skipped(self):
        self.write_photo("latte.jpg")
        self.latte.image.name = "dishes/latte.jpg"
        self.latte.save(update_fields=["image"])

        with offline_guard():
            out, _ = self.run_command("refetch_photos")

        self.assertIn("Обновлено фото: 0", out)

    def test_all_option_refetches_existing_photo(self):
        self.write_photo("latte.jpg")
        self.latte.image.name = "dishes/latte.jpg"
        self.latte.save(update_fields=["image"])
        payload = wikimedia_payload()

        with mock.patch(
            "urllib.request.urlopen", side_effect=http_router(payload, photo_bytes(seed=23))
        ):
            out, _ = self.run_command("refetch_photos", "--all")

        self.assertIn("Обновлено фото: 1", out)

    def test_missing_match_is_reported(self):
        payload = {"query": {"pages": {}}}

        with (
            mock.patch("urllib.request.urlopen", side_effect=http_router(payload, b"")),
            mock.patch("menu.management.commands.refetch_photos.time.sleep"),
        ):
            out, err = self.run_command("refetch_photos")

        self.assertIn("не найдено для «Латте»", err)
        self.assertIn("Обновлено фото: 0", out)

    def test_request_errors_are_reported_and_do_not_crash(self):
        with (
            mock.patch("urllib.request.urlopen", side_effect=OSError("нет сети")),
            mock.patch("menu.management.commands.refetch_photos.time.sleep"),
        ):
            out, err = self.run_command("refetch_photos")

        self.assertIn("ошибка запроса", err)
        self.assertIn("Обновлено фото: 0", out)

    def test_too_small_downloaded_file_is_rejected(self):
        payload = wikimedia_payload()

        with (
            mock.patch("urllib.request.urlopen", side_effect=http_router(payload, b"x" * 1000)),
            mock.patch("menu.management.commands.refetch_photos.time.sleep"),
        ):
            out, err = self.run_command("refetch_photos")

        self.assertIn("не найдено для «Латте»", err)
        self.assertIn("Обновлено фото: 0", out)

    def test_unsuitable_candidates_are_rejected(self):
        payload = {
            "query": {
                "pages": {
                    "1": {
                        "title": "File:A.svg",
                        "imageinfo": [{"mime": "image/svg+xml", "width": 1600, "height": 1200}],
                    },
                    "2": {
                        "title": "File:B.jpg",
                        "imageinfo": [{"mime": "image/jpeg", "width": 400, "height": 300}],
                    },
                    "3": {
                        "title": "File:C.jpg",
                        "imageinfo": [{"mime": "image/jpeg", "width": 2000, "height": 400}],
                    },
                    "4": {
                        "title": "File:D.jpg",
                        "imageinfo": [
                            {"mime": "image/jpeg", "width": 1600, "height": 1200, "thumburl": ""}
                        ],
                    },
                }
            }
        }

        with (
            mock.patch("urllib.request.urlopen", side_effect=http_router(payload, b"")),
            mock.patch("menu.management.commands.refetch_photos.time.sleep"),
        ):
            out, err = self.run_command("refetch_photos")

        self.assertIn("не найдено для «Латте»", err)
        self.assertIn("Обновлено фото: 0", out)

    def test_default_query_is_used_for_dish_without_own_query(self):
        """У «Латте» нет своего списка запросов — используется «<название> food»."""
        payload = {"query": {"pages": {}}}
        seen = []

        def _urlopen(request, timeout=None, context=None):
            url = getattr(request, "full_url", request)
            if "w/api.php" in url:
                seen.append(url)
                return FakeHTTPResponse(json.dumps(payload).encode("utf-8"))
            return FakeHTTPResponse(b"")

        with (
            mock.patch("urllib.request.urlopen", side_effect=_urlopen),
            mock.patch("menu.management.commands.refetch_photos.time.sleep"),
        ):
            self.run_command("refetch_photos")

        from urllib.parse import unquote_plus

        self.assertTrue(seen)
        self.assertIn("Латте food", unquote_plus(seen[0]))

    def test_fetch_returns_none_when_image_is_broken(self):
        command = RefetchPhotosCommand()
        payload = wikimedia_payload()

        def _urlopen(request, timeout=None, context=None):
            url = getattr(request, "full_url", request)
            if "w/api.php" in url:
                return FakeHTTPResponse(json.dumps(payload).encode("utf-8"))
            if isinstance(url, str) and url.endswith("/"):
                return FakeHTTPResponse(b"")
            return FakeHTTPResponse(b"not an image at all" * 2000)

        with (
            mock.patch("urllib.request.urlopen", side_effect=_urlopen),
            mock.patch("menu.management.commands.refetch_photos.time.sleep"),
        ):
            info = command._fetch(self.latte)

        self.assertIsNone(info)
