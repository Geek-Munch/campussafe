from datetime import timedelta
from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient 
from presence.models import CampusGate, PresenceRecord, StudentQRToken, EmergencyAlert


User = get_user_model()


class StudentQRTokenViewTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.student = User.objects.create_user(
            username="teststudent",
            password="test-password",
            role=User.Role.STUDENT,
        )
        self.url = "/api/presence/student-qr/"

    def test_student_can_request_short_lived_token(self):
        self.client.force_authenticate(user=self.student)

        response = self.client.post(self.url)

        self.assertEqual(response.status_code, 201)

        qr_token = StudentQRToken.objects.get(
            token=response.data["token"]
        )

        self.assertEqual(qr_token.user, self.student)
        self.assertIsNone(qr_token.used_at)
        self.assertGreater(qr_token.expires_at, timezone.now())
        self.assertLessEqual(
            qr_token.expires_at,
            timezone.now() + timedelta(seconds=60),
        )

    def test_requesting_new_token_invalidates_previous_unused_token(self):
        previous_token = StudentQRToken.objects.create(
            user=self.student,
            token="previous-test-token",
            expires_at=timezone.now() + timedelta(seconds=60),
        )

        self.client.force_authenticate(user=self.student)
        response = self.client.post(self.url)

        self.assertEqual(response.status_code, 201)

        previous_token.refresh_from_db()
        self.assertIsNotNone(previous_token.used_at)
        self.assertNotEqual(
            response.data["token"],
            previous_token.token,
        )

    def test_non_student_cannot_request_token(self):
        visitor = User.objects.create_user(
            username="testvisitor",
            password="test-password",
            role=User.Role.VISITOR,
        )
        self.client.force_authenticate(user=visitor)

        response = self.client.post(self.url)

        self.assertEqual(response.status_code, 403)
        self.assertEqual(StudentQRToken.objects.count(), 0)


class CampusMovementTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.student = User.objects.create_user(
            username="movestudent",
            password="test-password",
            role=User.Role.STUDENT,
        )
        self.officer = User.objects.create_user(
            username="moveofficer",
            password="test-password",
            role=User.Role.SECURITY_OFFICER,
        )
        self.gate = CampusGate.objects.create(name="Main Gate", is_active=True)
        self.qr_url = "/api/presence/student-qr/"
        self.movement_url = "/api/presence/movement/"

    def test_complete_entry_and_exit_flow(self):
        # 1. Student gets QR token
        self.client.force_authenticate(user=self.student)
        qr_res = self.client.post(self.qr_url)
        token_str = qr_res.data["token"]

        # 2. Officer processes ENTRY
        self.client.force_authenticate(user=self.officer)
        entry_payload = {
            "token": token_str,
            "gate_id": self.gate.id,
            "movement_type": "ENTRY",
        }
        entry_res = self.client.post(self.movement_url, entry_payload)

        self.assertEqual(entry_res.status_code, 200)
        self.assertEqual(entry_res.data["status"], PresenceRecord.Status.CHECKED_IN)

        # 3. Student gets new QR token for exit
        self.client.force_authenticate(user=self.student)
        qr_res_exit = self.client.post(self.qr_url)
        token_exit_str = qr_res_exit.data["token"]

        # 4. Officer processes EXIT
        self.client.force_authenticate(user=self.officer)
        exit_payload = {
            "token": token_exit_str,
            "gate_id": self.gate.id,
            "movement_type": "EXIT",
        }
        exit_res = self.client.post(self.movement_url, exit_payload)

        self.assertEqual(exit_res.status_code, 200)
        self.assertEqual(exit_res.data["status"], PresenceRecord.Status.CHECKED_OUT)
    
class ActivePresenceAndHistoryTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.student = User.objects.create_user(
            username="historystudent",
            password="test-password",
            role=User.Role.STUDENT,
        )
        self.officer = User.objects.create_user(
            username="historyofficer",
            password="test-password",
            role=User.Role.SECURITY_OFFICER,
        )
        self.gate = CampusGate.objects.create(name="Njoks Gate", is_active=True)
        self.active_url = "/api/presence/active/"
        self.history_url = "/api/presence/my-history/"

    def test_active_presence_list_security_access(self):
        # Create an active presence record with check_in_time specified
        PresenceRecord.objects.create(
            user=self.student,
            status=PresenceRecord.Status.CHECKED_IN,
            method=PresenceRecord.Method.QR,
            entry_gate=self.gate,
            checked_in_by=self.officer,
            check_in_time=timezone.now(),
        )

        # Officer should be able to view active presence
        self.client.force_authenticate(user=self.officer)
        response = self.client.get(self.active_url)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["student_username"], "historystudent")

    def test_student_can_view_own_history(self):
        # Create a record for the student with check_in_time specified
        PresenceRecord.objects.create(
            user=self.student,
            status=PresenceRecord.Status.CHECKED_OUT,
            method=PresenceRecord.Method.QR,
            entry_gate=self.gate,
            exit_gate=self.gate,
            checked_in_by=self.officer,
            checked_out_by=self.officer,
            check_in_time=timezone.now(),
            check_out_time=timezone.now(),
        )

        self.client.force_authenticate(user=self.student)
        response = self.client.get(self.history_url)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["status"], PresenceRecord.Status.CHECKED_OUT)
        
class EmergencyAlertTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.student = User.objects.create_user(
            username="sosstudent",
            password="test-password",
            role=User.Role.STUDENT,
        )
        self.officer = User.objects.create_user(
            username="sosofficer",
            password="test-password",
            role=User.Role.SECURITY_OFFICER,
        )
        self.trigger_url = "/api/presence/emergency/trigger/"
        self.alerts_list_url = "/api/presence/emergency/alerts/"

    def test_student_can_trigger_emergency_alert(self):
        self.client.force_authenticate(user=self.student)
        payload = {"message": "Medical emergency at Main Gate!"}
        response = self.client.post(self.trigger_url, payload)

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["alert"]["status"], "ACTIVE")
        self.assertEqual(response.data["alert"]["message"], "Medical emergency at Main Gate!")
        self.assertEqual(EmergencyAlert.objects.filter(student=self.student).count(), 1)

    def test_security_officer_can_list_and_update_alerts(self):
        # Create an alert as student
        alert = EmergencyAlert.objects.create(
            student=self.student,
            message="Danger test",
            status=EmergencyAlert.Status.ACTIVE,
        )

        # Officer views alerts
        self.client.force_authenticate(user=self.officer)
        list_response = self.client.get(self.alerts_list_url)
        self.assertEqual(list_response.status_code, 200)
        self.assertEqual(len(list_response.data), 1)

        # Officer acknowledges the alert
        update_url = f"/api/presence/emergency/alerts/{alert.id}/update/"
        update_response = self.client.patch(update_url, {"status": "ACKNOWLEDGED"})
        
        self.assertEqual(update_response.status_code, 200)
        self.assertEqual(update_response.data["alert"]["status"], "ACKNOWLEDGED")
        self.assertEqual(update_response.data["alert"]["acknowledged_by_username"], "sosofficer")
        
class OverduePresenceTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.commuter_student = User.objects.create_user(
            username="commuter1",
            password="test-password",
            role=User.Role.STUDENT,
            is_residential=False,
        )
        self.residential_student = User.objects.create_user(
            username="resident1",
            password="test-password",
            role=User.Role.STUDENT,
            is_residential=True,
        )
        self.officer = User.objects.create_user(
            username="overdueofficer",
            password="test-password",
            role=User.Role.SECURITY_OFFICER,
        )
        self.gate = CampusGate.objects.create(name="Ahero Gate", is_active=True)
        self.overdue_url = "/api/presence/overdue/"

    def test_commuter_vs_residential_overdue_filtering(self):
        old_time = timezone.now() - timedelta(hours=16)

        # 1. Commuter checked in 16 hours ago (should be overdue since threshold is 14)
        PresenceRecord.objects.create(
            user=self.commuter_student,
            status=PresenceRecord.Status.CHECKED_IN,
            method=PresenceRecord.Method.QR,
            entry_gate=self.gate,
            checked_in_by=self.officer,
            check_in_time=old_time,
        )

        # 2. Residential student checked in 16 hours ago (should NOT be overdue since threshold is 48)
        PresenceRecord.objects.create(
            user=self.residential_student,
            status=PresenceRecord.Status.CHECKED_IN,
            method=PresenceRecord.Method.QR,
            entry_gate=self.gate,
            checked_in_by=self.officer,
            check_in_time=old_time,
        )

        self.client.force_authenticate(user=self.officer)
        response = self.client.get(self.overdue_url)

        self.assertEqual(response.status_code, 200)
        # Only the commuter student should appear in the overdue list
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["student_username"], "commuter1")