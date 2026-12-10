from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView
from visitors.permissions import IsSecurityOrAdmin
from .services import get_admin_dashboard_stats


class AdminDashboardStatsView(APIView):
    permission_classes = [IsSecurityOrAdmin]

    def get(self, request):
        stats = get_admin_dashboard_stats()
        return Response(stats, status=status.HTTP_200_OK)