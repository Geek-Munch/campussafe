import secrets
from datetime import timedelta
from django.db import transaction
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils import timezone
from accounts.models import User
from .models import CampusGate, PresenceRecord, StudentQRToken, EmergencyAlert
from django.core.exceptions import ValidationError

def issue_student_qr_token(user):
    now = timezone.now()

    # Invalidate any previous unused tokens for this student.
    StudentQRToken.objects.filter(
        user=user,
        used_at__isnull=True,
    ).update(used_at=now)

    return StudentQRToken.objects.create(
        user=user,
        token=secrets.token_urlsafe(32),
        expires_at=now + timedelta(seconds=60),
    )

def get_overdue_presence_records(commuter_hours=14, residential_hours=48):

    # Returns active presence records that exceed expected stay limits based on whether the student is residential or a commuter.

    now = timezone.now()
    commuter_cutoff = now - timedelta(hours=commuter_hours)
    residential_cutoff = now - timedelta(hours=residential_hours)

    # Commuter students checked in longer than commuter_hours
    commuter_overdue = PresenceRecord.objects.filter(
        status=PresenceRecord.Status.CHECKED_IN,
        user__is_residential=False,
        check_in_time__lt=commuter_cutoff,
    )

    # Residential students checked in longer than residential_hours (e.g., multi-day unmanaged)
    residential_overdue = PresenceRecord.objects.filter(
        status=PresenceRecord.Status.CHECKED_IN,
        user__is_residential=True,
        check_in_time__lt=residential_cutoff,
    )

    # Combine querysets
    return (commuter_overdue | residential_overdue).select_related(
        "user", "entry_gate", "checked_in_by"
    ).order_by("-check_in_time")

@transaction.atomic
def process_student_movement(officer, token_str, gate_id, movement_type):
    now = timezone.now()

    # 1. Fetch and lock the token to prevent race conditions / replays
    try:
        qr_token = StudentQRToken.objects.select_for_update().get(token=token_str)
    except StudentQRToken.DoesNotExist:
        raise DjangoValidationError("Invalid or unrecognized QR token.")

    if qr_token.used_at is not None:
        raise DjangoValidationError("This QR token has already been used.")

    if qr_token.expires_at < now:
        raise DjangoValidationError("This QR token has expired.")

    student = qr_token.user
    if student.role != User.Role.STUDENT:
        raise DjangoValidationError("This token does not belong to a student.")

    # 2. Validate Gate
    try:
        gate = CampusGate.objects.get(id=gate_id, is_active=True)
    except CampusGate.DoesNotExist:
        raise DjangoValidationError("Selected gate is invalid or inactive.")

    # 3. Handle ENTRY vs EXIT
    if movement_type == "ENTRY":
        active_record = PresenceRecord.objects.filter(
            user=student, status=PresenceRecord.Status.CHECKED_IN
        ).first()

        if active_record:
            raise DjangoValidationError("Student is already checked in.")

        record = PresenceRecord.objects.create(
            user=student,
            status=PresenceRecord.Status.CHECKED_IN,
            method=PresenceRecord.Method.QR,
            entry_gate=gate,
            checked_in_by=officer,
            check_in_time=now,
        )
    elif movement_type == "EXIT":
        active_record = PresenceRecord.objects.filter(
            user=student, status=PresenceRecord.Status.CHECKED_IN
        ).first()

        if not active_record:
            raise DjangoValidationError("No active check-in found for this student.")

        active_record.status = PresenceRecord.Status.CHECKED_OUT
        active_record.exit_gate = gate
        active_record.checked_out_by = officer
        active_record.check_out_time = now
        active_record.save()
        record = active_record
    else:
        raise DjangoValidationError("Invalid movement type specified.")

    # 4. Consume the token securely
    qr_token.used_at = now
    qr_token.save()

    return record

def trigger_emergency_alert(student, message=""):
    return EmergencyAlert.objects.create(
        student=student,
        message=message,
        status=EmergencyAlert.Status.ACTIVE,
    )


@transaction.atomic
def update_alert_status(alert_id, user, new_status):
    try:
        alert = EmergencyAlert.objects.select_for_update().get(id=alert_id)
    except EmergencyAlert.DoesNotExist:
        raise DjangoValidationError("Emergency alert not found.")

    now = timezone.now()
    if new_status == EmergencyAlert.Status.ACKNOWLEDGED:
        alert.status = EmergencyAlert.Status.ACKNOWLEDGED
        alert.acknowledged_by = user
        alert.acknowledged_at = now
    elif new_status == EmergencyAlert.Status.RESOLVED:
        alert.status = EmergencyAlert.Status.RESOLVED
        alert.resolved_by = user
        alert.resolved_at = now
    else:
        raise DjangoValidationError("Invalid alert status specified.")

    alert.save()
    return alert

def process_physical_id_scan(student_id_number, gate_id, officer):

    # Scans a student's physical ID at a gate and automatically toggles their presence state (Check In / Check Out).

    try:
        student = User.objects.get(
            student_id_number=student_id_number, 
            role=User.Role.STUDENT
        )
    except User.DoesNotExist:
        raise ValidationError("Invalid Student ID or unregistered physical card.")

    try:
        gate = CampusGate.objects.get(id=gate_id, is_active=True)
    except CampusGate.DoesNotExist:
        raise ValidationError("Invalid or inactive campus gate.")

    now = timezone.now()

    # Check if student is currently checked in
    active_record = PresenceRecord.objects.filter(
        user=student,
        status=PresenceRecord.Status.CHECKED_IN
    ).first()

    if active_record:
        # Toggle to CHECKED_OUT
        active_record.status = PresenceRecord.Status.CHECKED_OUT
        active_record.check_out_time = now
        active_record.exit_gate = gate
        active_record.save()
        return {
            "action": "CHECKED_OUT",
            "student": student.username,
            "student_id": student.student_id_number,
            "timestamp": now
        }
    else:
        # Toggle to CHECKED_IN
        new_record = PresenceRecord.objects.create(
            user=student,
            status=PresenceRecord.Status.CHECKED_IN,
            method=PresenceRecord.Method.PHYSICAL_ID,
            entry_gate=gate,
            checked_in_by=officer,
            check_in_time=now
        )
        return {
            "action": "CHECKED_IN",
            "student": student.username,
            "student_id": student.student_id_number,
            "timestamp": now
        }