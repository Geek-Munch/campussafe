import re
from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

User = get_user_model()

REG_NO_REGEX = re.compile(r"^[A-Z]\d{2}/\d{5}/\d{2}$")


class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    """
    Allows students to sign in with their Registration Number (e.g., S13/03005/23)
    while also supporting standard username login across all roles.
    """

    def validate(self, attrs):
        raw_identifier = (attrs.get(self.username_field) or "").strip()
        password = attrs.get("password") or ""

        if not raw_identifier or not password:
            raise serializers.ValidationError(
                {"detail": "Registration number / username and password are required."}
            )

        resolved_username = raw_identifier
        matched_user = (
            User.objects.filter(student_id_number__iexact=raw_identifier).first()
            or User.objects.filter(username__iexact=raw_identifier).first()
        )
        if matched_user:
            resolved_username = matched_user.username

        user = authenticate(
            request=self.context.get("request"),
            username=resolved_username,
            password=password,
        )
        if user is None or not user.is_active:
            raise serializers.ValidationError(
                {"detail": "Invalid registration number / username or password."}
            )

        attrs[self.username_field] = resolved_username
        return super().validate(attrs)


class UserProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "first_name",
            "last_name",
            "role",
            "phone",
            "student_id_number",
            "is_residential",
        ]
        read_only_fields = ["id", "username", "role"]

    def validate_student_id_number(self, value):
        if value is None or str(value).strip() == "":
            return None
        normalized = str(value).strip().upper()
        if not REG_NO_REGEX.match(normalized):
            raise serializers.ValidationError(
                "Invalid Registration Number format. Use e.g. S13/03005/23."
            )
        qs = User.objects.filter(student_id_number__iexact=normalized)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError(
                "This Registration Number is already linked to another account."
            )
        return normalized

    def validate_email(self, value):
        normalized = (value or "").strip().lower()
        if not normalized:
            raise serializers.ValidationError("Email address is required.")
        qs = User.objects.filter(email__iexact=normalized)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError(
                "An account with this email address already exists."
            )
        return normalized


class VisitorRegistrationSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8)
    first_name = serializers.CharField(required=True, allow_blank=False, max_length=150)
    last_name = serializers.CharField(required=True, allow_blank=False, max_length=150)
    email = serializers.EmailField(required=True, allow_blank=False)

    class Meta:
        model = User
        fields = [
            "username",
            "email",
            "password",
            "first_name",
            "last_name",
        ]

    def validate_username(self, value):
        cleaned = (value or "").strip()
        if len(cleaned) < 3:
            raise serializers.ValidationError(
                "Username must be at least 3 characters long."
            )
        if User.objects.filter(username__iexact=cleaned).exists():
            raise serializers.ValidationError("This username is already taken.")
        return cleaned

    def validate_email(self, value):
        normalized = (value or "").strip().lower()
        if User.objects.filter(email__iexact=normalized).exists():
            raise serializers.ValidationError(
                "A user with this email address already exists."
            )
        return normalized

    def validate_first_name(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("First name is required.")
        return cleaned

    def validate_last_name(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Last name is required.")
        return cleaned

    def validate_password(self, value):
        validate_password(value)
        return value

    def create(self, validated_data):
        password = validated_data.pop("password")
        user = User(**validated_data, role="VISITOR")
        user.set_password(password)
        user.save()
        return user