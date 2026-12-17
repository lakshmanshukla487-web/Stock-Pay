from django.urls import path

from . import views as v

urlpatterns = [
    path("me", v.Me.as_view()),
    path("login", v.Login.as_view()),
    path("logout", v.Logout.as_view()),
    path("register/shop", v.RegisterShop.as_view()),
    path("register/distributor", v.RegisterDistributor.as_view()),
    path("password", v.Password.as_view()),
    path("profile", v.Profile.as_view()),
    path("notifications", v.Notifications.as_view()),
    path("terms", v.PublicTerms.as_view()),
]
