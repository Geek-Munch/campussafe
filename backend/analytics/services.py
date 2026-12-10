from django.utils import timezone
from presence.models import CampusGate, EmergencyAlert, PresenceRecord
from presence.services import get_overdue_presence_records


def get_admin_dashboard_stats():

    # Aggregates real-time campus safety and presence metrics for administrators and security officers.

    now = timezone.now()

    # Student presence metrics
    active_presence = PresenceRecord.objects.filter(status=PresenceRecord.Status.CHECKED_IN)
    total_active_students = active_presence.count()
    residential_active = active_presence.filter(user__is_residential=True).count()
    commuter_active = active_presence.filter(user__is_residential=False).count()
    overdue_students = get_overdue_presence_records().count()

    # Emergency alert metrics
    active_emergencies = EmergencyAlert.objects.filter(status=EmergencyAlert.Status.ACTIVE).count()
    acknowledged_emergencies = EmergencyAlert.objects.filter(status=EmergencyAlert.Status.ACKNOWLEDGED).count()
    resolved_today = EmergencyAlert.objects.filter(
        status=EmergencyAlert.Status.RESOLVED,
        resolved_at__date=now.date(),
    ).count()

    # Campus gates
    gates = CampusGate.objects.filter(is_active=True).values("id", "name", "is_active")

    # Visitor metrics
    visitor_stats = {"currently_checked_in": 0, "pending_requests": 0, "overdue_count": 0}
    try:
        from visitors.models import VisitorRequest
        visitor_stats["pending_requests"] = VisitorRequest.objects.filter(status="PENDING").count()
        visitor_stats["currently_checked_in"] = VisitorRequest.objects.filter(status="CHECKED_IN").count()
        visitor_stats["overdue_count"] = VisitorRequest.objects.filter(status="OVERDUE").count()
    except Exception:
        pass

    return {
        "students": {
            "currently_checked_in": total_active_students,
            "residential_checked_in": residential_active,
            "commuter_checked_in": commuter_active,
            "overdue_count": overdue_students,
        },
        "visitors": visitor_stats,
        "emergencies": {
            "active_alerts": active_emergencies,
            "acknowledged_alerts": acknowledged_emergencies,
            "resolved_today": resolved_today,
        },
        "gates": list(gates),
    }