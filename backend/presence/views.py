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
        
class ActivePresenceListView(ListAPIView):
    permission_classes = [IsAuthenticated, IsSecurityOrAdmin]
    serializer_class = PresenceRecordSerializer

    def get_queryset(self):
        queryset = PresenceRecord.objects.filter(
            status=PresenceRecord.Status.CHECKED_IN
        ).select_related("user", "entry_gate", "checked_in_by").order_by("-check_in_time")
        
        gate_id = self.request.query_params.get("gate_id")
        if gate_id:
            queryset = queryset.filter(entry_gate_id=gate_id)
            
        return queryset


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
        
class OverduePresenceListView(ListAPIView):
    permission_classes = [IsAuthenticated, IsSecurityOrAdmin]
    serializer_class = PresenceRecordSerializer

    def get_queryset(self):
        # Optional custom thresholds via query params
        commuter_hours = int(self.request.query_params.get("commuter_hours", 14))
        residential_hours = int(self.request.query_params.get("residential_hours", 48))
        return get_overdue_presence_records(
            commuter_hours=commuter_hours,
            residential_hours=residential_hours,
        )
        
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