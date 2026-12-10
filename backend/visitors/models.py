import uuid
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models


class VisitorVisit(models.Model):
    class ApprovalStatus(models.TextChoices):
        PENDING = "PENDING", "Pending"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"

    class VisitStatus(models.TextChoices):
        SCHEDULED = "SCHEDULED", "Scheduled"
        ACTIVE = "ACTIVE", "Active"
        COMPLETED = "COMPLETED", "Completed"
        OVERDUE = "OVERDUE", "Overdue"
        RESOLVED = "RESOLVED", "Resolved"

    visitor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="visitor_visits",
    )

    purpose = models.CharField(
        max_length=255,
    )

    host_name = models.CharField(
        max_length=150,
    )

    host_department = models.CharField(
        max_length=150,
    )

    expected_arrival = models.DateTimeField(db_index=True)

    expected_departure = models.DateTimeField()

    approval_status = models.CharField(
        max_length=20,
        choices=ApprovalStatus.choices,
        default=ApprovalStatus.PENDING,
        db_index=True,
    )

    visit_status = models.CharField(
        max_length=20,
        choices=VisitStatus.choices,
        default=VisitStatus.SCHEDULED,
        db_index=True,
    )

    actual_arrival = models.DateTimeField(
        null=True,
        blank=True,
    )

    actual_departure = models.DateTimeField(
        null=True,
        blank=True,
    )

    created_at = models.DateTimeField(
        auto_now_add=True,
        db_index=True,
    )

    def __str__(self):
        return f"{self.visitor.username} - {self.visit_status}"


class GroupVisit(models.Model):
    class GroupType(models.TextChoices):
        PRIMARY_SCHOOL = "PRIMARY_SCHOOL", "Primary School"
        SECONDARY_SCHOOL = "SECONDARY_SCHOOL", "Secondary School"
        COLLEGE = "COLLEGE", "College"
        ORGANIZATION = "ORGANIZATION", "Organization"
        OTHER = "OTHER", "Other"

    class ApprovalStatus(models.TextChoices):
        PENDING = "PENDING", "Pending"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"

    class VisitStatus(models.TextChoices):
        SCHEDULED = "SCHEDULED", "Scheduled"
        ACTIVE = "ACTIVE", "Active"
        COMPLETED = "COMPLETED", "Completed"
        OVERDUE = "OVERDUE", "Overdue"
        RESOLVED = "RESOLVED", "Resolved"

    organization_name = models.CharField(
        max_length=200,
    )

    group_type = models.CharField(
        max_length=30,
        choices=GroupType.choices,
    )

    group_leader = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="led_group_visits",
    )

    expected_count = models.PositiveIntegerField()

    checked_in_count = models.PositiveIntegerField(
        default=0,
    )

    checked_out_count = models.PositiveIntegerField(
        default=0,
    )

    purpose = models.CharField(
        max_length=255,
    )

    expected_arrival = models.DateTimeField(db_index=True)

    expected_departure = models.DateTimeField()

    approval_status = models.CharField(
        max_length=20,
        choices=ApprovalStatus.choices,
        default=ApprovalStatus.PENDING,
        db_index=True,
    )

    visit_status = models.CharField(
        max_length=20,
        choices=VisitStatus.choices,
        default=VisitStatus.SCHEDULED,
        db_index=True,
    )

    actual_arrival = models.DateTimeField(
        null=True,
        blank=True,
    )

    actual_departure = models.DateTimeField(
        null=True,
        blank=True,
    )

    created_at = models.DateTimeField(
        auto_now_add=True,
        db_index=True,
    )

    @property
    def remaining_count(self):
        return max(
            self.expected_count - self.checked_out_count,
            0,
        )

    def save(self, *args, **kwargs):
        if self.group_leader and self.group_leader.role != "VISITOR":
            raise ValidationError(
                {
                    "group_leader": (
                        "The group leader must be a registered visitor."
                    )
                }
            )
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.organization_name} - {self.visit_status}"
    
class VisitorPass(models.Model):
    class PassType(models.TextChoices):
        INDIVIDUAL = "INDIVIDUAL", "Individual Visitor"
        GROUP = "GROUP", "Group Visit"

    visitor_visit = models.OneToOneField(
        VisitorVisit,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="visitor_pass",
    )

    group_visit = models.OneToOneField(
        GroupVisit,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="group_pass",
    )

    pass_type = models.CharField(
        max_length=20,
        choices=PassType.choices,
    )

    token = models.UUIDField(
        default=uuid.uuid4,
        unique=True,
        editable=False,
    )

    issued_at = models.DateTimeField(
        auto_now_add=True,
    )

    expires_at = models.DateTimeField()

    is_active = models.BooleanField(
        default=True,
        db_index=True,
    )

    def clean(self):
        if self.visitor_visit and self.group_visit:
            raise ValidationError(
                "A visitor pass cannot be linked to both an individual visit and a group visit."
            )

        if not self.visitor_visit and not self.group_visit:
            raise ValidationError(
                "A visitor pass must be linked to either an individual visit or a group visit."
            )

        if self.pass_type == self.PassType.INDIVIDUAL and not self.visitor_visit:
            raise ValidationError(
                "An individual pass must be linked to an individual visitor visit."
            )

        if self.pass_type == self.PassType.GROUP and not self.group_visit:
            raise ValidationError(
                "A group pass must be linked to a group visit."
            )

    def __str__(self):
        return f"{self.pass_type} - {self.token}"