from django.contrib import admin
from accounts.models import User
from .models import GroupVisit, VisitorVisit, VisitorPass


@admin.register(VisitorVisit)
class VisitorVisitAdmin(admin.ModelAdmin):
    
    list_display = (
        "visitor",
        "purpose",
        "host_department",
        "expected_arrival",
        "expected_departure",
        "approval_status",
        "visit_status",
    )

    list_filter = (
        "approval_status",
        "visit_status",
    )

    search_fields = (
        "visitor__username",
        "visitor__email",
        "host_name",
        "host_department",
    )

    ordering = (
        "-expected_arrival",
    )


@admin.register(GroupVisit)
class GroupVisitAdmin(admin.ModelAdmin):

    def formfield_for_foreignkey(self, db_field, request, **kwargs):
        if db_field.name == "group_leader":
            kwargs["queryset"] = User.objects.filter(
                role=User.Role.VISITOR
            )

        return super().formfield_for_foreignkey(
            db_field,
            request,
            **kwargs,
        )

    list_display = (
        "organization_name",
        "group_type",
        "group_leader",
        "expected_count",
        "checked_in_count",
        "checked_out_count",
        "approval_status",
        "visit_status",
    )

    list_filter = (
        "group_type",
        "approval_status",
        "visit_status",
    )

    search_fields = (
        "organization_name",
        "group_leader__username",
        "group_leader__email",
    )

    ordering = (
        "-expected_arrival",
    )
    
@admin.register(VisitorPass)
class VisitorPassAdmin(admin.ModelAdmin):
    list_display = (
        "pass_type",
        "visitor_visit",
        "group_visit",
        "token",
        "issued_at",
        "expires_at",
        "is_active",
    )

    list_filter = (
        "pass_type",
        "is_active",
    )

    search_fields = (
        "token",
        "visitor_visit__visitor__username",
        "group_visit__organization_name",
    )

    ordering = (
        "-issued_at",
    )