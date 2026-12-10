from django.urls import path
from .views import (
    MarkOverdueVisitsView,
    NoShowVisitsView,
    PendingVisitsView,
    SubmitGroupVisitRequestView,
    SubmitIndividualVisitRequestView,
    VerifyVisitorPassView,
    CheckInVisitorView,
    CheckOutGroupView,
    CheckOutVisitorView,
    ApproveIndividualVisitView,
    ApproveGroupVisitView,
    RejectIndividualVisitView,
    RejectGroupVisitView,
    VisitorVisitHistoryView,
)


urlpatterns = [
    path(
        "verify-pass/",
        VerifyVisitorPassView.as_view(),
        name="verify-pass",
    ),

    path(
        "check-in/",
        CheckInVisitorView.as_view(),
        name="check-in-visitor",
    ),

    path(
        "group-checkout/",
        CheckOutGroupView.as_view(),
        name="group-checkout",
    ),

    path(
        "visitor-checkout/",
        CheckOutVisitorView.as_view(),
        name="check-out-visitor",
    ),
    
    path(
        "mark-overdue/", 
         MarkOverdueVisitsView.as_view(), 
         name="mark-overdue"),
    
    path(
    "individual-visits/<int:visit_id>/approve/",
    ApproveIndividualVisitView.as_view(),
    name="approve-individual-visit",
),
path(
    "group-visits/<int:visit_id>/approve/",
    ApproveGroupVisitView.as_view(),
    name="approve-group-visit",
),
path(
    "individual-visits/<int:visit_id>/reject/",
    RejectIndividualVisitView.as_view(),
    name="reject-individual-visit",
),
path(
    "group-visits/<int:visit_id>/reject/",
    RejectGroupVisitView.as_view(),
    name="reject-group-visit",
),
path(
    "pending-visits/", 
    PendingVisitsView.as_view(), 
    name="pending-visits"),
path(
    "no-show-visits/",
    NoShowVisitsView.as_view(),
    name="no-show-visits",
),
path(
    "individual-visits/submit/",
    SubmitIndividualVisitRequestView.as_view(),
    name="submit-individual-visit",
),
path(
    "group-visits/submit/",
    SubmitGroupVisitRequestView.as_view(),
    name="submit-group-visit",
),
path(
    "my-visits/",
    VisitorVisitHistoryView.as_view(),
    name="visitor-visit-history",
),
]