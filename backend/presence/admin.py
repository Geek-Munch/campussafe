from django.contrib import admin

from .models import CampusGate, PresenceRecord, StudentQRToken


@admin.register(CampusGate)
class CampusGateAdmin(admin.ModelAdmin):
    list_display = (
        "name",
        "is_active",
        "created_at",
    )

    list_filter = (
        "is_active",
    )

    search_fields = (
        "name",
    )

    ordering = (
        "name",
    )


@admin.register(PresenceRecord)
class PresenceRecordAdmin(admin.ModelAdmin):
    list_display = (
        "user",
        "status",
        "method",
        "check_in_time",
        "entry_gate",
        "checked_in_by",
        "check_out_time",
        "exit_gate",
        "checked_out_by",
    )

    list_filter = (
        "status",
        "method",
        "entry_gate",
        "exit_gate",
    )

    search_fields = (
        "user__username",
        "user__email",
        "checked_in_by__username",
        "checked_out_by__username",
    )

    ordering = (
        "-check_in_time",
    )
    
@admin.register(StudentQRToken)
class StudentQRTokenAdmin(admin.ModelAdmin):
    list_display = (
        "user",
        "created_at",
        "expires_at",
        "used_at",
    )

    list_filter = (
        "created_at",
        "expires_at",
        "used_at",
    )

    search_fields = (
        "user__username",
        "user__email",
    )

    ordering = (
        "-created_at",
    )

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False