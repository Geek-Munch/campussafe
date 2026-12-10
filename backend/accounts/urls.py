from django.urls import path
from .views import CurrentUserView, RegisterVisitorView

urlpatterns = [
    path("me/", CurrentUserView.as_view(), name="current_user"),
    path("register-visitor/", RegisterVisitorView.as_view(), name="register-visitor"),
]