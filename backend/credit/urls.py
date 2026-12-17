from django.urls import path

from . import views as v

urlpatterns = [
    path("desk/policy", v.PolicyView.as_view()),
    path("desk/lending", v.LendingSwitch.as_view()),
]
