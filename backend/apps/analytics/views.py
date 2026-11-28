"""
Analytics views - Platform and course analytics (teacher/admin only).
"""
import logging

from django.db.models import Avg, Sum
from rest_framework import generics
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.permissions import IsAdminOrTeacher
from apps.courses.models import Course

from .models import CourseAnalytics, DailyAnalytics, UserActivityLog
from .serializers import CourseAnalyticsSerializer, DailyAnalyticsSerializer, UserActivityLogSerializer

logger = logging.getLogger(__name__)

_MAX_DAYS = 365
_DEFAULT_DAYS = 30


def _parse_days(params, default=_DEFAULT_DAYS):
    """Return a safe positive int for 'days' query param (1 – MAX_DAYS)."""
    try:
        days = int(params.get('days', default))
        return max(1, min(days, _MAX_DAYS))
    except (TypeError, ValueError):
        return default


class PlatformAnalyticsView(APIView):
    """
    GET /api/v1/analytics/platform/
    Returns the latest platform-wide analytics snapshot.
    Admin or teacher only.
    """
    permission_classes = [IsAuthenticated, IsAdminOrTeacher]

    def get(self, request):
        latest = DailyAnalytics.objects.first()
        if not latest:
            return Response({'success': True, 'data': None})
        return Response({
            'success': True,
            'data': DailyAnalyticsSerializer(latest).data,
        })


class PlatformAnalyticsHistoryView(generics.ListAPIView):
    """
    GET /api/v1/analytics/platform/history/?days=30
    Returns daily analytics for the last N days (max 365).
    Admin or teacher only.
    """
    serializer_class = DailyAnalyticsSerializer
    permission_classes = [IsAuthenticated, IsAdminOrTeacher]

    def get_queryset(self):
        days = _parse_days(self.request.query_params)
        return DailyAnalytics.objects.all()[:days]


class CourseAnalyticsView(APIView):
    """
    GET /api/v1/analytics/course/<course_id>/
    Returns analytics for a specific course.
    Only the owning teacher or an admin may access this.
    """
    permission_classes = [IsAuthenticated, IsAdminOrTeacher]

    def get(self, request, course_id):
        # ── SECURITY: teacher may only view their own course's analytics ──
        if request.user.role == 'teacher':
            if not Course.objects.filter(
                id=course_id,
                teacher=request.user,
                is_deleted=False,
            ).exists():
                return Response(
                    {'success': False, 'error': {'message': 'Course not found or not yours.'}},
                    status=404,
                )

        days = _parse_days(request.query_params)
        analytics = CourseAnalytics.objects.filter(
            course_id=course_id
        ).order_by('-date')[:days]

        # Aggregates
        totals = CourseAnalytics.objects.filter(course_id=course_id).aggregate(
            total_views=Sum('views'),
            total_enrollments=Sum('enrollments'),
            total_completions=Sum('completions'),
            avg_progress=Avg('avg_progress'),
            avg_quiz_score=Avg('avg_quiz_score'),
            total_revenue=Sum('revenue'),
        )

        return Response({
            'success': True,
            'data': {
                'history': CourseAnalyticsSerializer(analytics, many=True).data,
                'totals': totals,
            },
        })


class UserActivityLogView(APIView):
    """
    View to record and fetch user activity sessions.
    GET: Get own activity logs.
    POST: Start a new activity session.
    PATCH: Update/End an existing activity session.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        logs = UserActivityLog.objects.filter(user=request.user)[:50]
        return Response({
            'success': True,
            'data': UserActivityLogSerializer(logs, many=True).data
        })

    def post(self, request):
        device_info = request.data.get('device_info', '')
        log = UserActivityLog.objects.create(
            user=request.user,
            device_info=device_info
        )
        return Response({
            'success': True,
            'data': UserActivityLogSerializer(log).data
        })

    def patch(self, request):
        log_id = request.data.get('log_id')
        duration = request.data.get('duration_seconds')

        if not log_id:
            return Response({'success': False, 'message': 'log_id is required'}, status=400)

        try:
            log = UserActivityLog.objects.get(id=log_id, user=request.user)
            if duration is not None:
                try:
                    log.duration_seconds = int(duration)
                except (TypeError, ValueError):
                    return Response(
                        {'success': False, 'message': 'duration_seconds must be an integer'},
                        status=400,
                    )

            # If they pass is_ending, set end_time
            if request.data.get('is_ending'):
                from django.utils import timezone
                log.end_time = timezone.now()

            log.save()
            return Response({
                'success': True,
                'data': UserActivityLogSerializer(log).data
            })
        except UserActivityLog.DoesNotExist:
            return Response({'success': False, 'message': 'Log not found'}, status=404)

