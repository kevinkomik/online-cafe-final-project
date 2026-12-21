from rest_framework.permissions import BasePermission, SAFE_METHODS


class IsAdminRole(BasePermission):
    """Доступ только пользователям с role='admin' (или суперпользователю)."""

    message = "Доступ только для администратора."

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and user.is_admin_role)


class IsOwnerOrAdmin(BasePermission):
    """Владелец объекта или администратор."""

    def has_object_permission(self, request, view, obj):
        if request.user and request.user.is_authenticated and request.user.is_admin_role:
            return True
        owner = getattr(obj, "user", None)
        return owner == request.user
