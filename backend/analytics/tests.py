from django.test import TestCase
from rest_framework.test import APIClient
from accounts.models import User
from presence.models import CampusGate, EmergencyAlert, PresenceRecord
from django.utils import timezone


class AnalyticsDashboardTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin_user = User.objects.create_user(
            username="adminuser",
            password="test-password",
            role=User.Role.ADMIN,
        )
        self.student = User.objects.create_user(
            username="dashstudent",
            password="test-password",
            role=User.Role.STUDENT,
            is_residential=True,
        )
        self.officer = User.objects.create_user(
            username="dashofficer",
            password="test-password",
            role=User.Role.SECURITY_OFFICER,
        )
        self.gate = CampusGate.objects.create(name="Main Gate", is_active=True)
        self.dashboard_url = "/api/analytics/dashboard-stats/"

    def test_admin_can_retrieve_dashboard_stats(self):
        # Create an active presence record and an emergency alert
        PresenceRecord.objects.create(
            user=self.student,
            status=PresenceRecord.Status.CHECKED_IN,
            method=PresenceRecord.Method.QR,
            entry_gate=self.gate,
            checked_in_by=self.officer,
            check_in_time=timezone.now(),
        )
        EmergencyAlert.objects.create(
            student=self.student,
            message="Test SOS",
            status=EmergencyAlert.Status.ACTIVE,
        )

        self.client.force_authenticate(user=self.admin_user)
        response = self.client.get(self.dashboard_url)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["students"]["currently_checked_in"], 1)
        self.assertEqual(response.data["students"]["residential_checked_in"], 1)
        self.assertEqual(response.data["emergencies"]["active_alerts"], 1)
        self.assertEqual(len(response.data["gates"]), 1)