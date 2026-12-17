from django.conf import settings
from django.http import HttpResponse, JsonResponse
from django.urls import include, path, re_path
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import ensure_csrf_cookie


@never_cache
@ensure_csrf_cookie
def website(request):
    """Every address that is not the API opens the React app."""
    index = settings.FRONTEND_DIST / "index.html"
    if not index.exists():
        return HttpResponse("The website is not built yet. Run `python run.py` from the project folder.",
                            status=503, content_type="text/plain")
    return HttpResponse(index.read_bytes(), content_type="text/html; charset=utf-8")


def api_missing(request):
    return JsonResponse({"code": "not_found", "message": "There is nothing at this address."}, status=404)


urlpatterns = [
    path("api/", include("accounts.urls")),
    path("api/", include("sales.urls")),
    path("api/", include("credit.urls")),
    path("api/", include("loans.urls")),
    re_path(r"^api/.*$", api_missing),
    re_path(r"^(?!static/|assets/).*$", website),
]
