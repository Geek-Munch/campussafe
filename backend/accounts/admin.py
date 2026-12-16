from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import User


@admin.register(User)
class CustomUserAdmin(UserAdmin):
    fieldsets = UserAdmin.fieldsets + (
        ("CampusSafe Information", {"fields": ("role", "phone", "student_id_number", "is_residential")}),
    )

    add_fieldsets = UserAdmin.add_fieldsets + (
        ("CampusSafe Information", {"fields": ("role", "phone", "student_id_number", "is_residential")}),
    )