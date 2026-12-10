from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .qr import verify_pass_token
from .serializers import (
    VisitorPassVerificationSerializer,
    PendingGroupVisitSerializer,
    PendingIndividualVisitSerializer,
    NoShowGroupVisitSerializer,
    NoShowIndividualVisitSerializer,
    IndividualVisitRequestSerializer,
    GroupVisitRequestSerializer,
    IndividualVisitHistorySerializer,
    GroupVisitHistorySerializer,
)
from .models import GroupVisit, VisitorVisit, VisitorPass
from .services import (
    check_in_visitor,
    check_out_group,
    check_out_visitor,
    mark_overdue_visits,
    approve_individual_visit,
    approve_group_visit,
    reject_individual_visit,
    reject_group_visit,
)
from .permissions import IsAdmin, IsSecurityOrAdmin, IsVisitor


class VerifyVisitorPassView(APIView):
    permission_classes = [IsAuthenticated, IsSecurityOrAdmin]

    def post(self, request):
        token = request.data.get("token")

        if not token:
            return Response(
                {"error": "QR pass token is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            visitor_pass = verify_pass_token(token)
        except DjangoValidationError as error:
            return Response(
                {"error": error.messages[0]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = VisitorPassVerificationSerializer(visitor_pass)

        return Response(
            {
                "valid": True,
                "pass": serializer.data,
            },
            status=status.HTTP_200_OK,
        )


class CheckInVisitorView(APIView):
    permission_classes = [IsAuthenticated, IsSecurityOrAdmin]

    def post(self, request):
        token = request.data.get("token")

        if not token:
            return Response(
                {"error": "QR pass token is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            visitor_pass = verify_pass_token(token)
            visit = check_in_visitor(visitor_pass)

        except DjangoValidationError as error:
            return Response(
                {"error": error.messages[0]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "message": "Visitor checked in successfully.",
                "visit_status": visit.visit_status,
                "actual_arrival": visit.actual_arrival,
            },
            status=status.HTTP_200_OK,
        )


class CheckOutGroupView(APIView):
    permission_classes = [IsAuthenticated, IsSecurityOrAdmin]

    def post(self, request):
        token = request.data.get("token")
        count = request.data.get("count")

        if not token:
            return Response(
                {"error": "QR pass token is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if count is None:
            return Response(
                {"error": "Checkout count is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            count = int(count)
        except (TypeError, ValueError):
            return Response(
                {"error": "Checkout count must be a valid number."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            visitor_pass = verify_pass_token(token, allow_expired=True)

            if visitor_pass.pass_type != VisitorPass.PassType.GROUP:
                raise DjangoValidationError(
                    "This endpoint is only for group visitor passes."
                )

            visit = check_out_group(
                visitor_pass.group_visit,
                count,
            )

        except DjangoValidationError as error:
            return Response(
                {"error": error.messages[0]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "message": "Group checkout recorded successfully.",
                "visit_status": visit.visit_status,
                "checked_in_count": visit.checked_in_count,
                "checked_out_count": visit.checked_out_count,
                "remaining_count": visit.remaining_count,
                "actual_departure": visit.actual_departure,
            },
            status=status.HTTP_200_OK,
        )


class CheckOutVisitorView(APIView):
    permission_classes = [IsAuthenticated, IsSecurityOrAdmin]

    def post(self, request):
        token = request.data.get("token")

        if not token:
            return Response(
                {"error": "QR pass token is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            visitor_pass = verify_pass_token(token, allow_expired=True)

            if visitor_pass.pass_type != VisitorPass.PassType.INDIVIDUAL:
                raise DjangoValidationError(
                    "This endpoint is only for individual visitor passes."
                )

            visit = check_out_visitor(
                visitor_pass.visitor_visit,
            )

        except DjangoValidationError as error:
            return Response(
                {"error": error.messages[0]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "message": "Visitor checked out successfully.",
                "visit_status": visit.visit_status,
                "actual_departure": visit.actual_departure,
            },
            status=status.HTTP_200_OK,
        )


class MarkOverdueVisitsView(APIView):
    permission_classes = [IsAuthenticated, IsSecurityOrAdmin]

    def post(self, request):
        result = mark_overdue_visits()
        return Response(
            {
                "message": "Overdue visits updated.",
                **result,
            },
            status=200,
        )


class ApproveIndividualVisitView(APIView):
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request, visit_id):
        visit = get_object_or_404(VisitorVisit, id=visit_id)

        try:
            visitor_pass = approve_individual_visit(visit)
        except DjangoValidationError as error:
            return Response(
                {"error": error.messages[0]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "message": "Individual visit approved successfully.",
                "approval_status": visit.approval_status,
                "pass_token": str(visitor_pass.token),
                "expires_at": visitor_pass.expires_at,
            },
            status=status.HTTP_200_OK,
        )


class ApproveGroupVisitView(APIView):
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request, visit_id):
        visit = get_object_or_404(GroupVisit, id=visit_id)

        try:
            visitor_pass = approve_group_visit(visit)
        except DjangoValidationError as error:
            return Response(
                {"error": error.messages[0]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "message": "Group visit approved successfully.",
                "approval_status": visit.approval_status,
                "pass_token": str(visitor_pass.token),
                "expires_at": visitor_pass.expires_at,
            },
            status=status.HTTP_200_OK,
        )


class RejectIndividualVisitView(APIView):
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request, visit_id):
        visit = get_object_or_404(VisitorVisit, id=visit_id)

        try:
            reject_individual_visit(visit)
        except DjangoValidationError as error:
            return Response(
                {"error": error.messages[0]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "message": "Individual visit rejected.",
                "approval_status": visit.approval_status,
            },
            status=status.HTTP_200_OK,
        )


class RejectGroupVisitView(APIView):
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request, visit_id):
        visit = get_object_or_404(GroupVisit, id=visit_id)

        try:
            reject_group_visit(visit)
        except DjangoValidationError as error:
            return Response(
                {"error": error.messages[0]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "message": "Group visit rejected.",
                "approval_status": visit.approval_status,
            },
            status=status.HTTP_200_OK,
        )


class PendingVisitsView(APIView):
    permission_classes = [IsAuthenticated, IsSecurityOrAdmin]

    def get(self, request):
        individual_visits = VisitorVisit.objects.filter(
            approval_status=VisitorVisit.ApprovalStatus.PENDING
        ).select_related("visitor").order_by("created_at")

        group_visits = GroupVisit.objects.filter(
            approval_status=GroupVisit.ApprovalStatus.PENDING
        ).select_related("group_leader").order_by("created_at")

        return Response({
            "individual_visits": PendingIndividualVisitSerializer(
                individual_visits, many=True
            ).data,
            "group_visits": PendingGroupVisitSerializer(
                group_visits, many=True
            ).data,
        })


class NoShowVisitsView(APIView):
    permission_classes = [IsAuthenticated, IsSecurityOrAdmin]

    def get(self, request):
        individual_visits = VisitorVisit.objects.filter(
            approval_status=VisitorVisit.ApprovalStatus.APPROVED,
            visit_status=VisitorVisit.VisitStatus.SCHEDULED,
            expected_arrival__lt=timezone.now(),
        ).select_related("visitor").order_by("expected_arrival")

        group_visits = GroupVisit.objects.filter(
            approval_status=GroupVisit.ApprovalStatus.APPROVED,
            visit_status=GroupVisit.VisitStatus.SCHEDULED,
            expected_arrival__lt=timezone.now(),
        ).select_related("group_leader").order_by("expected_arrival")

        return Response({
            "individual_no_shows": NoShowIndividualVisitSerializer(
                individual_visits, many=True
            ).data,
            "group_no_shows": NoShowGroupVisitSerializer(
                group_visits, many=True
            ).data,
        })


class SubmitIndividualVisitRequestView(APIView):
    permission_classes = [IsAuthenticated, IsVisitor]

    def post(self, request):
        serializer = IndividualVisitRequestSerializer(
            data=request.data,
            context={"request": request},
        )

        if serializer.is_valid():
            visit = serializer.save()

            return Response(
                {
                    "message": "Visit request submitted successfully.",
                    "visit_id": visit.id,
                    "approval_status": visit.approval_status,
                    "visit_status": visit.visit_status,
                },
                status=status.HTTP_201_CREATED,
            )

        return Response(
            serializer.errors,
            status=status.HTTP_400_BAD_REQUEST,
        )


class SubmitGroupVisitRequestView(APIView):
    permission_classes = [IsAuthenticated, IsVisitor]

    def post(self, request):
        serializer = GroupVisitRequestSerializer(
            data=request.data,
            context={"request": request},
        )

        if serializer.is_valid():
            group_visit = serializer.save()

            return Response(
                {
                    "message": "Group visit request submitted successfully.",
                    "visit_id": group_visit.id,
                    "approval_status": group_visit.approval_status,
                    "visit_status": group_visit.visit_status,
                },
                status=status.HTTP_201_CREATED,
            )

        return Response(
            serializer.errors,
            status=status.HTTP_400_BAD_REQUEST,
        )


class VisitorVisitHistoryView(APIView):
    permission_classes = [IsAuthenticated, IsVisitor]

    def get(self, request):
        individual_visits = VisitorVisit.objects.filter(
            visitor=request.user
        ).order_by("-created_at")

        group_visits = GroupVisit.objects.filter(
            group_leader=request.user
        ).order_by("-created_at")

        individual_serializer = IndividualVisitHistorySerializer(
            individual_visits,
            many=True,
        )

        group_serializer = GroupVisitHistorySerializer(
            group_visits,
            many=True,
        )

        return Response(
            {
                "individual_visits": individual_serializer.data,
                "group_visits": group_serializer.data,
            },
            status=status.HTTP_200_OK,
        )