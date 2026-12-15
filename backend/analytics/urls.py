from django.urls import path
from .views import AdminActivityHistoryView, AdminDashboardStatsView

urlpatterns = [
    path(
        "dashboard-stats/",
        AdminDashboardStatsView.as_view(),
        name="admin_dashboard_stats",
    ),
    path(
        "activity-history/",
        AdminActivityHistoryView.as_view(), 
        name="admin_activity_history"),
]