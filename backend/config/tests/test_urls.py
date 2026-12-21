"""Тесты config/urls.py: имена маршрутов, resolve/reverse и отдача SPA-сборки.

Собранный фронтенд (``frontend/dist``) в репозиторий не попадает
(он в .gitignore) и в контейнер не монтируется, поэтому здесь используется
временный каталог: ``FRONTEND_DIST`` подменяется через ``override_settings``.
"""
from __future__ import annotations

import shutil
import tempfile
from pathlib import Path

from django.conf import settings
from django.http import Http404
from django.test import RequestFactory, TestCase, override_settings
from django.urls import resolve, reverse
from django.views.static import serve

from config.urls import static_with_cache

# (имя маршрута, аргументы для reverse, ожидаемый адрес)
NAMED_ROUTES = [
    ("auth-register", [], "/api/auth/register/"),
    ("auth-login", [], "/api/auth/login/"),
    ("auth-refresh", [], "/api/auth/refresh/"),
    ("auth-me", [], "/api/auth/me/"),
    ("category-list", [], "/api/categories/"),
    ("dish-list", [], "/api/dishes/"),
    ("dish-detail", [1], "/api/dishes/1/"),
    ("order-list-create", [], "/api/orders/"),
    ("order-my", [], "/api/orders/my/"),
    ("order-detail", [1], "/api/orders/1/"),
    ("order-cancel", [1], "/api/orders/1/cancel/"),
    ("review-create", [], "/api/reviews/"),
    ("dish-reviews", [1], "/api/dishes/1/reviews/"),
    ("admin-category-list", [], "/api/admin/categories/"),
    ("admin-category-detail", [1], "/api/admin/categories/1/"),
    ("admin-dish-list", [], "/api/admin/dishes/"),
    ("admin-dish-detail", [1], "/api/admin/dishes/1/"),
    ("admin-orders", [], "/api/admin/orders/"),
    ("admin-order-status", [1], "/api/admin/orders/1/status/"),
    ("admin-reviews", [], "/api/admin/reviews/"),
    ("admin-review-approve", [1], "/api/admin/reviews/1/approve/"),
    ("admin-stats", [], "/api/admin/stats/"),
]


class UrlRoutingTests(TestCase):
    def test_named_routes_reverse_to_expected_paths(self):
        for name, args, path in NAMED_ROUTES:
            with self.subTest(route=name):
                self.assertEqual(reverse(name, args=args), path)

    def test_paths_resolve_back_to_their_route_name(self):
        for name, _args, path in NAMED_ROUTES:
            with self.subTest(route=name):
                self.assertEqual(resolve(path).url_name, name)

    def test_django_admin_is_mounted(self):
        self.assertEqual(reverse("admin:index"), "/django-admin/")
        self.assertEqual(resolve("/django-admin/").url_name, "index")

    def test_django_admin_redirects_anonymous_user_to_login(self):
        response = self.client.get(reverse("admin:index"))

        self.assertEqual(response.status_code, 302)
        self.assertIn("/django-admin/login/", response["Location"])

    def test_public_api_endpoints_respond(self):
        for path in (
            "/api/categories/",
            "/api/dishes/",
            "/api/dishes/1/reviews/",
        ):
            with self.subTest(path=path):
                self.assertEqual(self.client.get(path).status_code, 200)

    def test_protected_endpoint_asks_for_authentication(self):
        response = self.client.get("/api/auth/me/")

        self.assertIn(response.status_code, (401, 403))

    def test_media_route_serves_files_from_media_root(self):
        match = resolve("/media/dishes/photo.jpg")

        self.assertIs(match.func, serve)
        self.assertEqual(Path(match.kwargs["document_root"]), Path(settings.MEDIA_ROOT))
        self.assertEqual(match.kwargs["path"], "dishes/photo.jpg")

    def test_api_paths_are_not_caught_by_the_spa_fallback(self):
        self.assertEqual(self.client.get("/api/нет-такого-маршрута/").status_code, 404)


class FrontendServingTests(TestCase):
    """SPA-сборка отдаётся из FRONTEND_DIST, которого нет в контейнере."""

    def setUp(self):
        super().setUp()
        self.dist = Path(tempfile.mkdtemp(prefix="cafe-dist-"))
        self.addCleanup(shutil.rmtree, self.dist, ignore_errors=True)

        (self.dist / "assets").mkdir()
        (self.dist / "index.html").write_text(
            "<html><body>КафеОнлайн</body></html>", encoding="utf-8"
        )
        (self.dist / "assets" / "index-abc123.js").write_text(
            "console.log('app');", encoding="utf-8"
        )
        (self.dist / "favicon.svg").write_text("<svg/>", encoding="utf-8")

        self._override = override_settings(FRONTEND_DIST=self.dist)
        self._override.enable()
        self.addCleanup(self._override.disable)

    def test_spa_index_is_served_for_unknown_route(self):
        response = self.client.get("/какой-то/маршрут")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response["Cache-Control"], "no-store, no-cache, must-revalidate, max-age=0"
        )
        self.assertEqual(response["Pragma"], "no-cache")
        body = b"".join(response.streaming_content).decode("utf-8")
        self.assertIn("КафеОнлайн", body)

    def test_spa_index_is_404_when_frontend_is_not_built(self):
        empty = Path(tempfile.mkdtemp(prefix="cafe-empty-"))
        self.addCleanup(shutil.rmtree, empty, ignore_errors=True)

        with override_settings(FRONTEND_DIST=empty):
            response = self.client.get("/какой-то/маршрут")

        self.assertEqual(response.status_code, 404)

    def test_vite_assets_are_served_with_immutable_cache(self):
        response = self.client.get("/assets/index-abc123.js")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response["Cache-Control"], "public, max-age=31536000, immutable"
        )
        self.assertIn(b"console.log('app');", b"".join(response.streaming_content))

    def test_dist_static_files_are_served_with_short_cache(self):
        request = RequestFactory().get("/favicon.svg")

        response = static_with_cache(request, "favicon.svg", document_root=self.dist)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Cache-Control"], "public, max-age=3600")
        self.assertEqual(b"".join(response.streaming_content), b"<svg/>")

    def test_static_view_raises_404_for_unknown_file(self):
        request = RequestFactory().get("/нет-такого.svg")

        with self.assertRaises(Http404):
            static_with_cache(request, "нет-такого.svg", document_root=self.dist)
