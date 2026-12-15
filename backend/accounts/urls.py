from django.urls import path
from .views import CurrentUserView, GoogleVisitorAuthView, RegisterVisitorView

urlpatterns = [
    path("me/", CurrentUserView.as_view(), name="current_user"),
    path("register-visitor/", RegisterVisitorView.as_view(), name="register-visitor"),
    path("google-visitor/", GoogleVisitorAuthView.as_view(), name="google-visitor"),
]