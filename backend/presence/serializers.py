from rest_framework import serializers
from .models import CampusGate, EmergencyAlert, PresenceRecord


class StudentMovementSerializer(serializers.Serializer):
    token = serializers.CharField(required=True)
    gate_id = serializers.IntegerField(required=True)
    movement_type = serializers.ChoiceField(
        choices=["ENTRY", "EXIT"], required=True
    )


class PresenceRecordSerializer(serializers.ModelSerializer):
    student_username = serializers.CharField(source="user.username", read_only=True)
    student_email = serializers.CharField(source="user.email", read_only=True)
    entry_gate_name = serializers.CharField(source="entry_gate.name", read_only=True, allow_null=True)
    exit_gate_name = serializers.CharField(source="exit_gate.name", read_only=True, allow_null=True)
    checked_in_by_username = serializers.CharField(source="checked_in_by.username", read_only=True, allow_null=True)
    checked_out_by_username = serializers.CharField(source="checked_out_by.username", read_only=True, allow_null=True)

    class Meta:
        model = PresenceRecord
        fields = [
            "id",
            "student_username",
            "student_email",
            "status",
            "method",
            "check_in_time",
            "entry_gate_name",
            "checked_in_by_username",
            "check_out_time",
            "exit_gate_name",
            "checked_out_by_username",
        ]


class EmergencyAlertSerializer(serializers.ModelSerializer):
    student_username = serializers.CharField(source="student.username", read_only=True)
    student_email = serializers.CharField(source="student.email", read_only=True)
    acknowledged_by_username = serializers.CharField(source="acknowledged_by.username", read_only=True, allow_null=True)
    resolved_by_username = serializers.CharField(source="resolved_by.username", read_only=True, allow_null=True)

    class Meta:
        model = EmergencyAlert
        fields = [
            "id",
            "student_username",
            "student_email",
            "status",
            "message",
            "created_at",
            "acknowledged_by_username",
            "acknowledged_at",
            "resolved_by_username",
            "resolved_at",
        ]
        read_only_fields = ["id", "status", "created_at", "acknowledged_at", "resolved_at"]