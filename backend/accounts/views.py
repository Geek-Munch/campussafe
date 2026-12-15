import uuid
from django.conf import settings
from django.contrib.auth import get_user_model
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView
from .serializers import (
    CustomTokenObtainPairSerializer,
    UserProfileSerializer,
    VisitorRegistrationSerializer,
)

User = get_user_model()


class CustomTokenObtainPairView(TokenObtainPairView):
    serializer_class = CustomTokenObtainPairSerializer


class CurrentUserView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(
            UserProfileSerializer(request.user).data,
            status=status.HTTP_200_OK,
        )

    def patch(self, request):
        user = request.user
        allowed_fields = {"first_name", "last_name", "email", "phone"}
        if user.role == "STUDENT":
            allowed_fields.update({"student_id_number", "is_residential"})

        filtered_data = {
            k: v for k, v in request.data.items() if k in allowed_fields
        }
        serializer = UserProfileSerializer(
            user, data=filtered_data, partial=True
        )
        if serializer.is_valid():
            serializer.save()
            return Response(serializer.data, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def post(self, request):
        return self.patch(request)

class RegisterVisitorView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = VisitorRegistrationSerializer(data=request.data)
        if serializer.is_valid():
            user = serializer.save()
            return Response(
                {
                    "message": "Visitor account created. You can now sign in.",
                    "username": user.username,
                    "role": user.role,
                },
                status=status.HTTP_201_CREATED,
            )
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class GoogleVisitorAuthView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        credential = (request.data.get("credential") or "").strip()
        if not credential:
            return Response(
                {"detail": "Google credential token is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        client_id = getattr(settings, "GOOGLE_CLIENT_ID", "").strip()
        if not client_id:
            return Response(
                {"detail": "GOOGLE_CLIENT_ID is not set in Django settings."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        try:
            idinfo = id_token.verify_oauth2_token(
                credential,
                google_requests.Request(),
                client_id,
            )
        except Exception as exc:
            return Response(
                {"detail": f"Google token verification failed: {exc}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not idinfo.get("email_verified"):
            return Response(
                {"detail": "Google account email is not verified."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        email = (idinfo.get("email") or "").strip().lower()
        first_name = (idinfo.get("given_name") or "").strip()
        last_name = (idinfo.get("family_name") or "").strip()

        user = User.objects.filter(email__iexact=email).order_by("id").first()
        if user:
            if user.role != "VISITOR":
                return Response(
                    {
                        "detail": "This email belongs to a campus account. Please sign in with your credentials."
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )
        else:
            base_username = email.split("@")[0][:24] or "visitor"
            candidate = base_username
            while User.objects.filter(username__iexact=candidate).exists():
                candidate = f"{base_username}_{uuid.uuid4().hex[:5]}"

            user = User(
                username=candidate,
                email=email,
                first_name=first_name,
                last_name=last_name,
                role="VISITOR",
            )
            user.set_unusable_password()
            user.save()

        refresh = RefreshToken.for_user(user)
        return Response(
            {
                "access": str(refresh.access_token),
                "refresh": str(refresh),
                "user": UserProfileSerializer(user).data,
            },
            status=status.HTTP_200_OK,
        )