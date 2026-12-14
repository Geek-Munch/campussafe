from django.db.models import F, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone
from presence.models import CampusGate, EmergencyAlert, PresenceRecord
from presence.services import get_overdue_presence_records
from visitors.models import GroupVisit, VisitorVisit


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

    # Visitor metrics (individual + group visits)
    pending_individual = VisitorVisit.objects.filter(
        approval_status=VisitorVisit.ApprovalStatus.PENDING
    ).count()
    pending_group = GroupVisit.objects.filter(
        approval_status=GroupVisit.ApprovalStatus.PENDING
    ).count()

    active_individual = VisitorVisit.objects.filter(
        visit_status=VisitorVisit.VisitStatus.ACTIVE
    ).count()
    active_group_agg = GroupVisit.objects.filter(
        visit_status=GroupVisit.VisitStatus.ACTIVE
    ).aggregate(
        total=Coalesce(Sum(F("checked_in_count") - F("checked_out_count")), 0)
    )["total"]

    overdue_individual = VisitorVisit.objects.filter(
        visit_status=VisitorVisit.VisitStatus.OVERDUE
    ).count()
    overdue_group = GroupVisit.objects.filter(
        visit_status=GroupVisit.VisitStatus.OVERDUE
    ).count()

    visitor_stats = {
        "currently_checked_in": active_individual + max(active_group_agg, 0),
        "pending_requests": pending_individual + pending_group,
        "overdue_count": overdue_individual + overdue_group,
    }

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
