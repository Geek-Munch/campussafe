from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView
from visitors.permissions import IsSecurityOrAdmin
from .services import get_admin_dashboard_stats
from rest_framework.permissions import IsAuthenticated, BasePermission
from presence.models import EmergencyAlert, PresenceRecord
from visitors.models import GroupVisit, VisitorVisit


class AdminDashboardStatsView(APIView):
    permission_classes = [IsSecurityOrAdmin]

    def get(self, request):
        stats = get_admin_dashboard_stats()
        return Response(stats, status=status.HTTP_200_OK)
    
class IsCampusAdmin(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and (user.is_staff or getattr(user, "role", "").upper() == "ADMIN")
        )

class AdminActivityHistoryView(APIView):
    permission_classes = [IsAuthenticated, IsCampusAdmin]

    def get(self, request):
        category = (request.query_params.get("category") or "ALL").upper()
        limit = min(int(request.query_params.get("limit", 50)), 200)
        events = []

        if category in ("ALL", "PRESENCE", "OVERDUE"):
            qs = PresenceRecord.objects.select_related(
                "user", "entry_gate", "exit_gate", "checked_in_by", "checked_out_by"
            ).order_by("-check_in_time")[:limit]
            for r in qs:
                events.append({
                    "id": f"presence-{r.id}",
                    "category": "PRESENCE",
                    "actor": r.user.get_full_name() or r.user.username,
                    "role": r.user.role,
                    "status": r.status,
                    "method": r.method,
                    "entry_gate": r.entry_gate.name if r.entry_gate else None,
                    "exit_gate": r.exit_gate.name if r.exit_gate else None,
                    "timestamp": r.check_out_time or r.check_in_time,
                    "check_in_time": r.check_in_time,
                    "check_out_time": r.check_out_time,
                })

        if category in ("ALL", "VISITORS"):
            for v in VisitorVisit.objects.select_related("visitor").order_by("-created_at")[:limit]:
                events.append({
                    "id": f"visitor-{v.id}",
                    "category": "INDIVIDUAL_VISITOR",
                    "actor": v.visitor.get_full_name() or v.visitor.username,
                    "role": "VISITOR",
                    "status": f"{v.approval_status} / {v.visit_status}",
                    "purpose": v.purpose,
                    "host": v.host_name,
                    "timestamp": v.actual_departure or v.actual_arrival or v.created_at,
                })
            for g in GroupVisit.objects.select_related("group_leader").order_by("-created_at")[:limit]:
                events.append({
                    "id": f"group-{g.id}",
                    "category": "GROUP_VISITOR",
                    "actor": f"{g.organization_name} ({g.checked_in_count}/{g.expected_count})",
                    "role": "GROUP_VISITOR",
                    "status": f"{g.approval_status} / {g.visit_status}",
                    "purpose": g.purpose,
                    "host": g.group_leader.get_full_name() or g.group_leader.username,
                    "timestamp": g.actual_departure or g.actual_arrival or g.created_at,
                })

        if category in ("ALL", "ALERTS"):
            for a in EmergencyAlert.objects.select_related(
                "student", "acknowledged_by", "resolved_by"
            ).order_by("-created_at")[:limit]:
                events.append({
                    "id": f"alert-{a.id}",
                    "category": "SOS_ALERT",
                    "actor": a.student.get_full_name() or a.student.username,
                    "role": "STUDENT",
                    "status": a.status,
                    "message": a.message,
                    "acknowledged_by": a.acknowledged_by.username if a.acknowledged_by else None,
                    "resolved_by": a.resolved_by.username if a.resolved_by else None,
                    "timestamp": a.resolved_at or a.acknowledged_at or a.created_at,
                })

        events.sort(key=lambda x: str(x.get("timestamp") or ""), reverse=True)
        return Response(events[:limit])