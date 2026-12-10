import uuid
from django.core.exceptions import ValidationError
from django.utils import timezone
from .models import GroupVisit, VisitorPass, VisitorVisit
from .qr import verify_pass_token
from django.db.models import F
from django.db import transaction

def generate_visitor_pass(
    *,
    visitor_visit=None,
    group_visit=None,
    expires_at=None,
):
    
    #Generate a unique VisitorPass for an approved individual or group visit.
    
    if visitor_visit and group_visit:
        raise ValidationError(
            "A visitor pass cannot be linked to both an individual visit "
            "and a group visit."
        )

    if not visitor_visit and not group_visit:
        raise ValidationError(
            "A visitor pass must be linked to either an individual visit "
            "or a group visit."
        )

    if visitor_visit:
        if (
            visitor_visit.approval_status
            != VisitorVisit.ApprovalStatus.APPROVED
        ):
            raise ValidationError(
                "A visitor pass can only be generated for an "
                "approved individual visit."
            )

        if hasattr(visitor_visit, "visitor_pass"):
            raise ValidationError(
                "This individual visit already has a visitor pass."
            )

        pass_type = VisitorPass.PassType.INDIVIDUAL

    else:
        if (
            group_visit.approval_status
            != GroupVisit.ApprovalStatus.APPROVED
        ):
            raise ValidationError(
                "A visitor pass can only be generated for an "
                "approved group visit."
            )

        if hasattr(group_visit, "group_pass"):
            raise ValidationError(
                "This group visit already has a visitor pass."
            )

        pass_type = VisitorPass.PassType.GROUP

    if expires_at is None:
        expires_at = (
            visitor_visit.expected_departure
            if visitor_visit
            else group_visit.expected_departure
        )

    return VisitorPass.objects.create(
        visitor_visit=visitor_visit,
        group_visit=group_visit,
        pass_type=pass_type,
        token=uuid.uuid4(),
        expires_at=expires_at,
    )
    
def check_in_visitor(visitor_pass):

    if not isinstance(visitor_pass, VisitorPass):
        raise TypeError("visitor_pass must be a VisitorPass instance.")

    # Verify that the pass is still valid.
    verify_pass_token(visitor_pass.token)

    if visitor_pass.pass_type == VisitorPass.PassType.INDIVIDUAL:
        visit = visitor_pass.visitor_visit

        if visit.visit_status != VisitorVisit.VisitStatus.SCHEDULED:
            raise ValidationError(
                f"This visitor cannot check in because the visit is "
                f"{visit.visit_status}."
            )

        visit.actual_arrival = timezone.now()
        visit.visit_status = VisitorVisit.VisitStatus.ACTIVE
        visit.save(
            update_fields=[
                "actual_arrival",
                "visit_status",
            ]
        )

        return visit

    if visitor_pass.pass_type == VisitorPass.PassType.GROUP:
        visit = visitor_pass.group_visit

        if visit.visit_status != GroupVisit.VisitStatus.SCHEDULED:
            raise ValidationError(
                f"This group cannot check in because the visit is" 
                f"{visit.visit_status}."
            )

        visit.actual_arrival = timezone.now()
        visit.visit_status = GroupVisit.VisitStatus.ACTIVE
        visit.checked_in_count = visit.expected_count

        visit.save(
            update_fields=[
                "actual_arrival",
                "visit_status",
                "checked_in_count",
            ]
        )

        return visit

    raise ValidationError("Invalid visitor pass type.")

def check_out_group(group_visit, count):

    # Check out a specified number of visitors from a group visit.

    if not isinstance(group_visit, GroupVisit):
        raise TypeError("group_visit must be a GroupVisit instance.")

    if group_visit.visit_status != GroupVisit.VisitStatus.ACTIVE:
        raise ValidationError(
            "This group is not currently checked in."
        )

    if count <= 0:
        raise ValidationError(
            "Checkout count must be greater than zero."
        )

    remaining = (
        group_visit.checked_in_count
        - group_visit.checked_out_count
    )

    if count > remaining:
        raise ValidationError(
            f"Cannot check out {count} visitors. "
            f"Only {remaining} visitors remain checked in."
        )

    group_visit.checked_out_count += count

    update_fields = ["checked_out_count"]

    if group_visit.checked_out_count == group_visit.checked_in_count:
        group_visit.actual_departure = timezone.now()
        group_visit.visit_status = GroupVisit.VisitStatus.COMPLETED

        update_fields.extend([
            "actual_departure",
            "visit_status",
        ])

    group_visit.save(update_fields=update_fields)

    # Deactivate the pass only after the entire group checks out.
    if group_visit.visit_status == GroupVisit.VisitStatus.COMPLETED:
        try:
            group_pass = group_visit.group_pass
            group_pass.is_active = False
            group_pass.save(update_fields=["is_active"])
        except VisitorPass.DoesNotExist:
            pass

    return group_visit

def check_out_visitor(visitor_visit):

    # Check out an individual visitor.

    if not isinstance(visitor_visit, VisitorVisit):
        raise TypeError(
            "visitor_visit must be a VisitorVisit instance."
        )

    if visitor_visit.visit_status != VisitorVisit.VisitStatus.ACTIVE:
        raise ValidationError(
            "This visitor is not currently checked in."
        )

    visitor_visit.actual_departure = timezone.now()
    visitor_visit.visit_status = VisitorVisit.VisitStatus.COMPLETED

    visitor_visit.save(
        update_fields=[
            "actual_departure",
            "visit_status",
        ]
    )

    # Deactivate the visitor's pass after successful checkout.
    try:
        visitor_pass = visitor_visit.visitor_pass
        visitor_pass.is_active = False
        visitor_pass.save(update_fields=["is_active"])
    except VisitorPass.DoesNotExist:
        pass

    return visitor_visit

def mark_overdue_visits():
    
    #Mark active individual and group visits as overdue when their expected departure time has passed.
    

    now = timezone.now()

    overdue_individuals = VisitorVisit.objects.filter(
        visit_status=VisitorVisit.VisitStatus.ACTIVE,
        expected_departure__lt=now,
    ).update(
        visit_status=VisitorVisit.VisitStatus.OVERDUE,
    )

    overdue_groups = GroupVisit.objects.filter(
        visit_status=GroupVisit.VisitStatus.ACTIVE,
        expected_departure__lt=now,
        checked_out_count__lt=F("checked_in_count"),
    ).update(
        visit_status=GroupVisit.VisitStatus.OVERDUE,
    )

    return {
        "individual_visits": overdue_individuals,
        "group_visits": overdue_groups,
    }
    
@transaction.atomic
def approve_individual_visit(visitor_visit):
    if visitor_visit.approval_status != VisitorVisit.ApprovalStatus.PENDING:
        raise ValidationError(
            "Only pending individual visits can be reviewed."
        )

    visitor_visit.approval_status = VisitorVisit.ApprovalStatus.APPROVED
    visitor_visit.save(update_fields=["approval_status"])

    visitor_pass = generate_visitor_pass(
        visitor_visit=visitor_visit
    )

    return visitor_pass


@transaction.atomic
def approve_group_visit(group_visit):
    if group_visit.approval_status != GroupVisit.ApprovalStatus.PENDING:
        raise ValidationError(
            "Only pending group visits can be reviewed."
        )

    group_visit.approval_status = GroupVisit.ApprovalStatus.APPROVED
    group_visit.save(update_fields=["approval_status"])

    visitor_pass = generate_visitor_pass(
        group_visit=group_visit
    )

    return visitor_pass


def reject_individual_visit(visitor_visit):
    if visitor_visit.approval_status != VisitorVisit.ApprovalStatus.PENDING:
        raise ValidationError(
            "Only pending individual visits can be reviewed."
        )

    visitor_visit.approval_status = VisitorVisit.ApprovalStatus.REJECTED
    visitor_visit.save(update_fields=["approval_status"])

    return visitor_visit


def reject_group_visit(group_visit):
    if group_visit.approval_status != GroupVisit.ApprovalStatus.PENDING:
        raise ValidationError(
            "Only pending group visits can be reviewed."
        )

    group_visit.approval_status = GroupVisit.ApprovalStatus.REJECTED
    group_visit.save(update_fields=["approval_status"])

    return group_visit