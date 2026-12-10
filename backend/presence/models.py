from django.utils import timezone
from accounts.models import User
from django.conf import settings
from django.db import models
from django.db.models import Q


class CampusGate(models.Model):
    name = models.CharField(
        max_length=100,
        unique=True,
    )

    is_active = models.BooleanField(default=True)

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class PresenceRecord(models.Model):
    class Status(models.TextChoices):
        CHECKED_IN = "CHECKED_IN", "Checked In"
        CHECKED_OUT = "CHECKED_OUT", "Checked Out"

    class Method(models.TextChoices):
        QR = "QR", "QR Code"
        PHYSICAL_ID = "PHYSICAL_ID", "Physical ID Card"
        MANUAL = "MANUAL", "Manual Guard Override"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="presence_records",
    )

    check_in_time = models.DateTimeField(
        default=timezone.now,
        db_index=True
    )
    
    check_out_time = models.DateTimeField(
        null=True,
        blank=True,
    )

    status = models.CharField(
        max_length=20, 
        choices=Status.choices, 
        default=Status.CHECKED_IN, 
        db_index=True
    )

    method = models.CharField(
        max_length=20,
        choices=Method.choices,
        default=Method.QR,
    )

    location = models.CharField(
        max_length=100,
        blank=True,
    )

    entry_gate = models.ForeignKey(
        CampusGate,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="entry_records",
    )

    exit_gate = models.ForeignKey(
        CampusGate,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="exit_records",
    )

    checked_in_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="student_checkins_processed",
    )

    checked_out_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="student_checkouts_processed",
    )

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user"],
                condition=Q(status="CHECKED_IN"),
                name="one_active_presence_per_user",
            ),
        ]

    def __str__(self):
        return f"{self.user.username} - {self.status}"

class StudentQRToken(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="student_qr_tokens",
    )

    token = models.CharField(
        max_length=64,
        unique=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)

    expires_at = models.DateTimeField()

    used_at = models.DateTimeField(
        null=True,
        blank=True,
    )

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"QR token for {self.user.username}"
    
class EmergencyAlert(models.Model):
    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        ACKNOWLEDGED = "ACKNOWLEDGED", "Acknowledged"
        RESOLVED = "RESOLVED", "Resolved"

    student = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="emergency_alerts",
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.ACTIVE,
        db_index=True
    )
    message = models.TextField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    acknowledged_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="acknowledged_alerts",
    )
    acknowledged_at = models.DateTimeField(null=True, blank=True)
    resolved_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="resolved_alerts",
    )
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"SOS by {self.student.username} at {self.created_at} [{self.status}]"