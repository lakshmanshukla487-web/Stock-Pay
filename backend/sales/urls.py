from django.urls import path

from . import views as v

urlpatterns = [
    path("shop/sales", v.Sales.as_view()),
    path("shop/sales/upload", v.Upload.as_view()),
    path("shop/sales/day", v.Day.as_view()),
    path("shop/consent", v.Consent.as_view()),
]
