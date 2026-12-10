from django.utils import timezone
from rest_framework import serializers
from .models import VisitorPass
from .models import GroupVisit, VisitorPass, VisitorVisit

class VisitorPassVerificationSerializer(serializers.ModelSerializer):
    visit_details = serializers.SerializerMethodField()

    class Meta:
        model = VisitorPass
        fields = [
            "token",
            "pass_type",
            "is_active",
            "expires_at",
            "visit_details",
        ]

    def get_visit_details(self, obj):
        if obj.group_visit:
            return {
                "type": "GROUP",
                "organization_name": obj.group_visit.organization_name,
                "group_type": obj.group_visit.group_type,
                "expected_count": obj.group_visit.expected_count,
                "checked_in_count": obj.group_visit.checked_in_count,
                "checked_out_count": obj.group_visit.checked_out_count,
                "remaining_count": obj.group_visit.remaining_count,
                "purpose": obj.group_visit.purpose,
            }

        if obj.visitor_visit:
            return {
                "type": "INDIVIDUAL",
                "visitor": obj.visitor_visit.visitor.username,
                "purpose": obj.visitor_visit.purpose,
                "host_name": obj.visitor_visit.host_name,
                "host_department": obj.visitor_visit.host_department,
            }

        return None
    
    
class PendingIndividualVisitSerializer(serializers.ModelSerializer):
    visitor = serializers.CharField(source="visitor.username", read_only=True)

    class Meta:
        model = VisitorVisit
        fields = [
            "id",
            "visitor",
            "purpose",
            "host_name",
            "host_department",
            "expected_arrival",
            "expected_departure",
            "created_at",
        ]


class PendingGroupVisitSerializer(serializers.ModelSerializer):
    group_leader = serializers.CharField(
        source="group_leader.username",
        read_only=True,
    )

    class Meta:
        model = GroupVisit
        fields = [
            "id",
            "group_leader",
            "organization_name",
            "group_type",
            "expected_count",
            "purpose",
            "expected_arrival",
            "expected_departure",
            "created_at",
        ]
        
class NoShowIndividualVisitSerializer(serializers.ModelSerializer):
    visitor = serializers.CharField(source="visitor.username", read_only=True)

    class Meta:
        model = VisitorVisit
        fields = [
            "id",
            "visitor",
            "purpose",
            "host_name",
            "host_department",
            "expected_arrival",
            "expected_departure",
        ]


class NoShowGroupVisitSerializer(serializers.ModelSerializer):
    group_leader = serializers.CharField(
        source="group_leader.username",
        read_only=True,
    )

    class Meta:
        model = GroupVisit
        fields = [
            "id",
            "group_leader",
            "organization_name",
            "group_type",
            "expected_count",
            "purpose",
            "expected_arrival",
            "expected_departure",
        ]
        
class IndividualVisitRequestSerializer(serializers.ModelSerializer):
    class Meta:
        model = VisitorVisit
        fields = [
            "purpose",
            "host_name",
            "host_department",
            "expected_arrival",
            "expected_departure",
        ]

    def validate(self, attrs):
        arrival = attrs["expected_arrival"]
        departure = attrs["expected_departure"]

        if arrival <= timezone.now():
            raise serializers.ValidationError({
                "expected_arrival": "Arrival must be in the future."
            })

        if departure <= arrival:
            raise serializers.ValidationError({
                "expected_departure": "Departure must be after arrival."
            })

        return attrs

    def create(self, validated_data):
        return VisitorVisit.objects.create(
            visitor=self.context["request"].user,
            **validated_data,
        )
        
class GroupVisitRequestSerializer(serializers.ModelSerializer):
    class Meta:
        model = GroupVisit
        fields = [
            "organization_name",
            "group_type",
            "expected_count",
            "purpose",
            "expected_arrival",
            "expected_departure",
        ]

    def validate(self, attrs):
        arrival = attrs["expected_arrival"]
        departure = attrs["expected_departure"]

        if arrival <= timezone.now():
            raise serializers.ValidationError({
                "expected_arrival": "Arrival must be in the future."
            })

        if departure <= arrival:
            raise serializers.ValidationError({
                "expected_departure": "Departure must be after arrival."
            })

        if attrs["expected_count"] <= 0:
            raise serializers.ValidationError({
                "expected_count": "Group size must be greater than zero."
            })

        return attrs

    def create(self, validated_data):
        return GroupVisit.objects.create(
            group_leader=self.context["request"].user,
            **validated_data,
        )
        
class IndividualVisitHistorySerializer(serializers.ModelSerializer):
    pass_details = serializers.SerializerMethodField()

    class Meta:
        model = VisitorVisit
        fields = [
            "id",
            "purpose",
            "host_name",
            "host_department",
            "expected_arrival",
            "expected_departure",
            "approval_status",
            "visit_status",
            "actual_arrival",
            "actual_departure",
            "created_at",
            "pass_details",
        ]

    def get_pass_details(self, obj):
        try:
            visitor_pass = obj.visitor_pass
        except VisitorPass.DoesNotExist:
            return None

        return {
            "token": str(visitor_pass.token),
            "pass_type": visitor_pass.pass_type,
            "is_active": visitor_pass.is_active,
            "expires_at": visitor_pass.expires_at,
        }


class GroupVisitHistorySerializer(serializers.ModelSerializer):
    pass_details = serializers.SerializerMethodField()

    class Meta:
        model = GroupVisit
        fields = [
            "id",
            "organization_name",
            "group_type",
            "expected_count",
            "checked_in_count",
            "checked_out_count",
            "remaining_count",
            "purpose",
            "expected_arrival",
            "expected_departure",
            "approval_status",
            "visit_status",
            "actual_arrival",
            "actual_departure",
            "created_at",
            "pass_details",
        ]

    def get_pass_details(self, obj):
        try:
            visitor_pass = obj.group_pass
        except VisitorPass.DoesNotExist:
            return None

        return {
            "token": str(visitor_pass.token),
            "pass_type": visitor_pass.pass_type,
            "is_active": visitor_pass.is_active,
            "expires_at": visitor_pass.expires_at,
        }