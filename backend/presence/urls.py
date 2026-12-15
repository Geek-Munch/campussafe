from django.urls import path
from .views import MyEmergencyAlertsView, ProcessStudentMovementView, StudentQRTokenView,MyPresenceHistoryView, ActivePresenceListView, TriggerEmergencyAlertView, EmergencyAlertListView, UpdateEmergencyAlertView, OverduePresenceListView, PhysicalIDScanView


urlpatterns = [
    path(
        "student-qr/",
        StudentQRTokenView.as_view(),
        name="student_qr_token",
    ),
    path(
        "movement/",
        ProcessStudentMovementView.as_view(),
        name="process_student_movement",
    ),
    path(
        "active/",
        ActivePresenceListView.as_view(),
        name="active_presence_list",
    ),
    path(
        "my-history/",
        MyPresenceHistoryView.as_view(),
        name="my_presence_history",
    ),
    path(
        "emergency/trigger/",
        TriggerEmergencyAlertView.as_view(),
        name="trigger_emergency",
    ),
    path(
        "emergency/alerts/",
        EmergencyAlertListView.as_view(),
        name="emergency_alerts_list",
    ),
    path(
        "emergency/alerts/<int:alert_id>/update/",
        UpdateEmergencyAlertView.as_view(),
        name="update_emergency_alert",
    ),
    path(
        "overdue/",
        OverduePresenceListView.as_view(),
        name="overdue_presence_list",
    ),
    path("gate-scan/", 
         PhysicalIDScanView.as_view(), 
         name="physical_id_scan"
         ),
    path(
        "emergency/my-alerts/",
        MyEmergencyAlertsView.as_view(),
        name="my_emergency_alerts",
    ),
]