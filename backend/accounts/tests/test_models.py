"""Тесты модели пользователя и её менеджера: email-логин, роли, суперпользователь."""
from django.contrib.auth import get_user_model
from django.test import TestCase

User = get_user_model()

PASSWORD = "Str0ngPass!23"


class UserManagerTests(TestCase):
    def test_create_user_requires_email(self):
        with self.assertRaisesMessage(ValueError, "Email обязателен"):
            User.objects.create_user(email="", password=PASSWORD)

    def test_create_user_fills_defaults(self):
        user = User.objects.create_user(
            email="client@test.ru", password=PASSWORD,
            full_name="Иван Петров", phone="+79990001122",
        )

        self.assertEqual(user.role, User.Role.CLIENT)
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)
        self.assertTrue(user.check_password(PASSWORD))
        self.assertTrue(user.is_active)

    def test_create_user_normalises_email_domain(self):
        user = User.objects.create_user(email="Mixed@Example.RU", password=PASSWORD)

        self.assertEqual(user.email, "Mixed@example.ru")

    def test_create_user_rejects_duplicate_email(self):
        from django.db import IntegrityError

        User.objects.create_user(email="client@test.ru", password=PASSWORD)

        with self.assertRaises(IntegrityError):
            User.objects.create_user(email="client@test.ru", password=PASSWORD)

    def test_create_superuser_sets_admin_flags(self):
        user = User.objects.create_superuser(email="root@test.ru", password=PASSWORD)

        self.assertTrue(user.is_staff)
        self.assertTrue(user.is_superuser)
        self.assertTrue(user.is_admin_role)

    def test_create_superuser_rejects_is_staff_false(self):
        with self.assertRaisesMessage(ValueError, "is_staff=True"):
            User.objects.create_superuser(
                email="root@test.ru", password=PASSWORD, is_staff=False
            )

    def test_create_superuser_rejects_is_superuser_false(self):
        with self.assertRaisesMessage(ValueError, "is_superuser=True"):
            User.objects.create_superuser(
                email="root@test.ru", password=PASSWORD, is_superuser=False
            )


class UserModelTests(TestCase):
    def test_str_uses_full_name_and_role(self):
        user = User.objects.create_user(
            email="client@test.ru", password=PASSWORD, full_name="Иван Петров"
        )

        self.assertEqual(str(user), "Иван Петров (Клиент)")

    def test_str_falls_back_to_email_without_full_name(self):
        user = User.objects.create_user(email="client@test.ru", password=PASSWORD)

        self.assertEqual(str(user), "client@test.ru (Клиент)")

    def test_admin_role_flag_is_true_for_role_admin(self):
        user = User.objects.create_user(
            email="admin@test.ru", password=PASSWORD, role=User.Role.ADMIN
        )

        self.assertTrue(user.is_admin_role)

    def test_admin_role_flag_is_true_for_superuser_without_role(self):
        user = User.objects.create_user(
            email="root@test.ru", password=PASSWORD, is_superuser=True
        )

        self.assertEqual(user.role, User.Role.CLIENT)
        self.assertTrue(user.is_admin_role)

    def test_client_role_flag_is_false(self):
        user = User.objects.create_user(email="client@test.ru", password=PASSWORD)

        self.assertFalse(user.is_admin_role)
