"""Тесты аутентификации: регистрация, вход, refresh, /me/."""
from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from testutils.factories import STRONG_PASSWORD, bearer, make_user

User = get_user_model()

REGISTER_URL = "/api/auth/register/"
LOGIN_URL = "/api/auth/login/"
REFRESH_URL = "/api/auth/refresh/"
ME_URL = "/api/auth/me/"


class RegisterApiTests(APITestCase):
    def test_register_creates_client_and_returns_working_token(self):
        payload = {
            "email": "New.User@Example.RU",
            "password": STRONG_PASSWORD,
            "full_name": "Новый Клиент",
            "phone": "+79990001122",
        }
        response = self.client.post(REGISTER_URL, payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)
        self.assertEqual(response.data["user"]["role"], "client")

        # email нормализуется и хешируется пароль
        user = User.objects.get(email="new.user@example.ru")
        self.assertEqual(user.role, User.Role.CLIENT)
        self.assertFalse(user.is_staff)
        self.assertTrue(user.check_password(STRONG_PASSWORD))

        # выданный access-токен действительно авторизует
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
        me = self.client.get(ME_URL)
        self.assertEqual(me.status_code, status.HTTP_200_OK, me.data)
        self.assertEqual(me.data["email"], "new.user@example.ru")

    def test_register_rejects_duplicate_email_ignoring_case(self):
        make_user(email="taken@example.ru")

        response = self.client.post(
            REGISTER_URL,
            {"email": "TAKEN@example.ru", "password": STRONG_PASSWORD,
             "full_name": "Дубликат"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("email", response.data)
        self.assertEqual(User.objects.filter(email__iexact="taken@example.ru").count(), 1)

    def test_register_rejects_password_shorter_than_8(self):
        response = self.client.post(
            REGISTER_URL,
            {"email": "short@example.ru", "password": "Ab1!", "full_name": "Короткий"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("password", response.data)
        self.assertFalse(User.objects.filter(email="short@example.ru").exists())

    def test_register_rejects_all_numeric_password(self):
        """Валидаторы пароля Django подключены и к API-регистрации."""
        response = self.client.post(
            REGISTER_URL,
            {"email": "numeric@example.ru", "password": "12345678", "full_name": "Цифры"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("password", response.data)

    def test_register_requires_full_name(self):
        response = self.client.post(
            REGISTER_URL,
            {"email": "noname@example.ru", "password": STRONG_PASSWORD},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("full_name", response.data)


class LoginApiTests(APITestCase):
    def setUp(self):
        self.user = make_user(email="login@example.ru", full_name="Иван Петров")

    def test_login_returns_tokens_and_user_payload(self):
        response = self.client.post(
            LOGIN_URL,
            {"email": "login@example.ru", "password": STRONG_PASSWORD},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)
        self.assertEqual(response.data["user"]["email"], "login@example.ru")
        self.assertEqual(response.data["user"]["full_name"], "Иван Петров")
        # пароль в ответе не утекает
        self.assertNotIn("password", response.data["user"])

    def test_login_with_wrong_password_returns_401(self):
        response = self.client.post(
            LOGIN_URL,
            {"email": "login@example.ru", "password": "WrongPass!23"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertNotIn("access", response.data)

    def test_login_with_unknown_email_returns_401(self):
        response = self.client.post(
            LOGIN_URL,
            {"email": "ghost@example.ru", "password": STRONG_PASSWORD},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_login_email_lookup_is_case_sensitive(self):
        """Найденное расхождение (см. отчёт): регистрация приводит email к нижнему
        регистру (`RegisterSerializer.validate_email` делает `.lower()`), а вход
        ищет пользователя точным совпадением (`ModelBackend.get_by_natural_key`),
        поэтому email в другом регистре не пускает в систему.

        Тест фиксирует текущее поведение; если вход сделают регистронезависимым,
        он должен упасть — это ожидаемый сигнал.
        """
        response = self.client.post(
            LOGIN_URL,
            {"email": "LOGIN@example.ru", "password": STRONG_PASSWORD},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        # То же самое с точным регистром работает — дело именно в регистре.
        ok = self.client.post(
            LOGIN_URL,
            {"email": "login@example.ru", "password": STRONG_PASSWORD},
            format="json",
        )
        self.assertEqual(ok.status_code, status.HTTP_200_OK, ok.data)


class RefreshTokenApiTests(APITestCase):
    def setUp(self):
        self.user = make_user(email="refresh@example.ru")

    def test_refresh_returns_new_access_token(self):
        refresh = str(RefreshToken.for_user(self.user))

        response = self.client.post(REFRESH_URL, {"refresh": refresh}, format="json")

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertIn("access", response.data)

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
        me = self.client.get(ME_URL)
        self.assertEqual(me.status_code, status.HTTP_200_OK)
        self.assertEqual(me.data["email"], "refresh@example.ru")

    def test_refresh_rejects_invalid_token(self):
        response = self.client.post(REFRESH_URL, {"refresh": "not-a-jwt"}, format="json")

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertNotIn("access", response.data)


class MeApiTests(APITestCase):
    def setUp(self):
        self.user = make_user(email="me@example.ru", full_name="Иван Петров")

    def test_me_requires_authentication(self):
        response = self.client.get(ME_URL)

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_me_rejects_garbage_token(self):
        response = self.client.get(ME_URL, HTTP_AUTHORIZATION="Bearer garbage-token")

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_me_returns_current_user(self):
        response = self.client.get(ME_URL, **bearer(self.user))

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(response.data["id"], self.user.id)
        self.assertEqual(response.data["email"], "me@example.ru")
        self.assertEqual(response.data["role"], "client")

    def test_me_patch_updates_profile(self):
        response = self.client.patch(
            ME_URL,
            {"full_name": "Пётр Сидоров", "phone": "+79995554433"},
            format="json",
            **bearer(self.user),
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(response.data["full_name"], "Пётр Сидоров")
        self.assertEqual(response.data["phone"], "+79995554433")

        self.user.refresh_from_db()
        self.assertEqual(self.user.full_name, "Пётр Сидоров")
        self.assertEqual(self.user.phone, "+79995554433")

    def test_me_patch_cannot_escalate_role_or_email(self):
        """Клиент не может сделать себя админом или сменить email через /me/."""
        response = self.client.patch(
            ME_URL,
            {"full_name": "Хитрый Клиент", "role": "admin", "email": "hacked@example.ru"},
            format="json",
            **bearer(self.user),
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.user.refresh_from_db()
        self.assertEqual(self.user.role, User.Role.CLIENT)
        self.assertEqual(self.user.email, "me@example.ru")
        self.assertFalse(self.user.is_staff)
