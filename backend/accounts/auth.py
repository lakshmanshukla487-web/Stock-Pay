from rest_framework.authentication import SessionAuthentication
from rest_framework.permissions import BasePermission


class SessionAuth(SessionAuthentication):
    """Session cookie + CSRF, and a 401 (not 403) when nobody is signed in."""

    def authenticate_header(self, request):
        return "Session"


class _Role(BasePermission):
    role = None

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.role == self.role)


class IsShop(_Role):
    role = "shop"


class IsDistributor(_Role):
    role = "distributor"


class IsLender(_Role):
    role = "lender"
