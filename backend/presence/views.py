from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from .models import PresenceRecord, EmergencyAlert
from visitors.permissions import IsSecurityOrAdmin
from .permissions import IsStudent
from .serializers import StudentMovementSerializer, PresenceRecordSerializer, EmergencyAlertSerializer
from .services import issue_student_qr_token, process_student_movement, trigger_emergency_alert, update_alert_status, update_alert_status, get_overdue_presence_records, process_physical_id_scan
from rest_framework.generics import ListAPIView, ValidationError
from visitors.models import GroupVisit, VisitorVisit
class StudentQRTokenView(APIView):
    permission_classes = [IsAuthenticated, IsStudent]

    def post(self, request):
        qr_token = issue_student_qr_token(request.user)

        return Response(
            {
                "token": qr_token.token,
                "expires_at": qr_token.expires_at,
            },
            status=status.HTTP_201_CREATED,
        )


class ProcessStudentMovementView(APIView):
    permission_classes = [IsAuthenticated, IsSecurityOrAdmin]

    def post(self, request):
        serializer = StudentMovementSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        data = serializer.validated_data

        try:
            record = process_student_movement(
                officer=request.user,
                token_str=data["token"],
                gate_id=data["gate_id"],
                movement_type=data["movement_type"],
            )
        except DjangoValidationError as error:
            return Response(
                {"error": error.messages[0]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        action_word = "checked in" if record.status == "CHECKED_IN" else "checked out"
        return Response(
            {
                "message": f"Student successfully {action_word}.",
                "student": record.user.username,
                "status": record.status,
                "gate": record.entry_gate.name if record.status == "CHECKED_IN" else record.exit_gate.name,
                "timestamp": record.check_in_time if record.status == "CHECKED_IN" else record.check_out_time,
            },
            status=status.HTTP_200_OK,
        )


def _serialize_visitor_presence(visit_status):
    records = []

    individuals = VisitorVisit.objects.filter(
        visit_status=visit_status
    ).select_related("visitor").order_by("-actual_arrival")

    for visit in individuals:
        records.append({
            "id": f"visitor-{visit.id}",
            "visit_id": visit.id,
            "record_type": "INDIVIDUAL_VISITOR",
            "username": visit.visitor.username,
            "full_name": visit.visitor.get_full_name() or visit.visitor.username,
            "role": "VISITOR",
            "purpose": visit.purpose,
            "host_name": visit.host_name,
            "host_department": visit.host_department,
            "status": visit.visit_status,
            "check_in_time": visit.actual_arrival or visit.expected_arrival,
            "expected_departure": visit.expected_departure,
        })

    groups = GroupVisit.objects.filter(
        visit_status=visit_status
    ).select_related("group_leader").order_by("-actual_arrival")

    for group in groups:
        active_headcount = max(group.checked_in_count - group.checked_out_count, 0)
        records.append({
            "id": f"group-{group.id}",
            "visit_id": group.id,
            "record_type": "GROUP_VISITOR",
            "username": group.organization_name,
            "full_name": f"{group.organization_name} ({active_headcount} active)",
            "role": "GROUP_VISITOR",
            "purpose": group.purpose,
            "host_name": group.group_leader.get_full_name() or group.group_leader.username,
            "headcount": active_headcount,
            "status": group.visit_status,
            "check_in_time": group.actual_arrival or group.expected_arrival,
            "expected_departure": group.expected_departure,
        })

    return records


class ActivePresenceListView(APIView):
    permission_classes = [IsAuthenticated, IsSecurityOrAdmin]

    def get(self, request):
        queryset = PresenceRecord.objects.filter(
            status=PresenceRecord.Status.CHECKED_IN
        ).select_related("user", "entry_gate", "checked_in_by").order_by("-check_in_time")

        gate_id = request.query_params.get("gate_id")
        if gate_id:
            queryset = queryset.filter(entry_gate_id=gate_id)

        records = list(PresenceRecordSerializer(queryset, many=True).data)
        records.extend(_serialize_visitor_presence(VisitorVisit.VisitStatus.ACTIVE))
        return Response(records, status=status.HTTP_200_OK)


class MyPresenceHistoryView(ListAPIView):
    permission_classes = [IsAuthenticated, IsStudent]
    serializer_class = PresenceRecordSerializer

    def get_queryset(self):
        return PresenceRecord.objects.filter(
            user=self.request.user
        ).select_related("entry_gate", "exit_gate", "checked_in_by", "checked_out_by").order_by("-check_in_time")
        
        
class TriggerEmergencyAlertView(APIView):
    permission_classes = [IsAuthenticated, IsStudent]

    def post(self, request):
        message = request.data.get("message", "")
        alert = trigger_emergency_alert(request.user, message)
        serializer = EmergencyAlertSerializer(alert)
        return Response(
            {
                "message": "Emergency SOS alert triggered successfully.",
                "alert": serializer.data,
            },
            status=status.HTTP_201_CREATED,
        )


class EmergencyAlertListView(ListAPIView):
    permission_classes = [IsAuthenticated, IsSecurityOrAdmin]
    serializer_class = EmergencyAlertSerializer

    def get_queryset(self):
        queryset = EmergencyAlert.objects.select_related(
            "student", "acknowledged_by", "resolved_by"
        ).all()
        status_param = self.request.query_params.get("status")
        if status_param:
            queryset = queryset.filter(status=status_param.upper())
        return queryset


class UpdateEmergencyAlertView(APIView):
    permission_classes = [IsAuthenticated, IsSecurityOrAdmin]

    def patch(self, request, alert_id):
        new_status = request.data.get("status")
        if not new_status:
            return Response({"error": "Status is required."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            alert = update_alert_status(alert_id, request.user, new_status.upper())
        except DjangoValidationError as error:
            return Response({"error": error.messages[0]}, status=status.HTTP_400_BAD_REQUEST)

        serializer = EmergencyAlertSerializer(alert)
        return Response(
            {
                "message": f"Alert status updated to {alert.status}.",
                "alert": serializer.data,
            },
            status=status.HTTP_200_OK,
        )
        
class OverduePresenceListView(APIView):
    permission_classes = [IsAuthenticated, IsSecurityOrAdmin]

    def get(self, request):
        commuter_hours = int(request.query_params.get("commuter_hours", 14))
        residential_hours = int(request.query_params.get("residential_hours", 48))
        queryset = get_overdue_presence_records(
            commuter_hours=commuter_hours,
            residential_hours=residential_hours,
        )
        records = list(PresenceRecordSerializer(queryset, many=True).data)
        records.extend(_serialize_visitor_presence(VisitorVisit.VisitStatus.OVERDUE))
        return Response(records, status=status.HTTP_200_OK)
        
class PhysicalIDScanView(APIView):
    permission_classes = [IsAuthenticated, IsSecurityOrAdmin]

    def post(self, request):
        student_id_number = request.data.get("student_id_number")
        gate_id = request.data.get("gate_id")

        if not student_id_number or not gate_id:
            return Response(
                {"error": "Both 'student_id_number' and 'gate_id' are required."},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            result = process_physical_id_scan(
                student_id_number=student_id_number,
                gate_id=gate_id,
                officer=request.user
            )
            return Response(result, status=status.HTTP_200_OK)
        except ValidationError as e:
            return Response({"error": e.messages}, status=status.HTTP_400_BAD_REQUEST)  
        
class MyEmergencyAlertsView(ListAPIView):
    permission_classes = [IsAuthenticated, IsStudent]
    serializer_class = EmergencyAlertSerializer

    def get_queryset(self):
        return EmergencyAlert.objects.filter(
            student=self.request.user
        ).select_related("student", "acknowledged_by", "resolved_by").order_by("-created_at")