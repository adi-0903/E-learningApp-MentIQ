"""
Progress views - Mark lessons complete, get progress, and Badge System.
"""
import logging

from django.db.models import Count, Q
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.generics import ListAPIView, RetrieveAPIView

from apps.core.permissions import IsStudent
from apps.enrollments.models import Enrollment
from apps.lessons.models import Lesson

from .models import CourseProgress, LessonProgress, AchievementBadge, StudentBadge
from .serializers import (
    CourseProgressSerializer,
    LessonProgressSerializer,
    MarkLessonCompleteSerializer,
    AchievementBadgeSerializer,
    StudentBadgeSerializer,
    LeaderboardEntrySerializer,
)

logger = logging.getLogger(__name__)


class MarkLessonCompleteView(APIView):
    """
    POST /api/v1/progress/complete/
    Mark a lesson as completed for the current student.
    Automatically recalculates course progress.
    Student must have an active enrollment in the course and the course must
    be published (or the student already enrolled before it was unpublished).
    """
    permission_classes = [IsAuthenticated, IsStudent]

    def post(self, request):
        serializer = MarkLessonCompleteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        lesson_id = serializer.validated_data['lesson_id']
        time_spent = serializer.validated_data.get('time_spent', 0)

        try:
            lesson = Lesson.objects.select_related('course').get(id=lesson_id, is_deleted=False)
        except Lesson.DoesNotExist:
            return Response(
                {'success': False, 'error': {'message': 'Lesson not found.'}},
                status=status.HTTP_404_NOT_FOUND,
            )

        # ── SECURITY: student must be actively enrolled in the course ──────
        if not Enrollment.objects.filter(
            student=request.user,
            course=lesson.course,
            is_active=True,
        ).exists():
            logger.warning(
                "MarkLessonComplete denied: user=%s not enrolled in course=%s",
                request.user.id, lesson.course.id,
            )
            return Response(
                {'success': False, 'error': {'message': 'You are not enrolled in this course.'}},
                status=status.HTTP_403_FORBIDDEN,
            )

        # Create or update lesson progress
        lp, created = LessonProgress.objects.get_or_create(
            student=request.user,
            lesson=lesson,
            defaults={'completed': True, 'completed_at': timezone.now(), 'time_spent': time_spent},
        )

        if not created and not lp.completed:
            lp.completed = True
            lp.completed_at = timezone.now()
            lp.time_spent += time_spent
            lp.save()

        # Update course progress
        cp, _ = CourseProgress.objects.get_or_create(
            student=request.user,
            course=lesson.course,
        )
        cp.last_lesson = lesson
        cp.recalculate()

        return Response({
            'success': True,
            'message': 'Lesson marked as completed.',
            'data': {
                'lesson_progress': LessonProgressSerializer(lp).data,
                'course_progress': CourseProgressSerializer(cp).data,
            }
        })


class CourseProgressView(APIView):
    """
    GET /api/v1/progress/course/<course_id>/
    Get lesson-by-lesson progress for a course.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, course_id):
        # Course progress
        try:
            cp = CourseProgress.objects.get(student=request.user, course_id=course_id)
        except CourseProgress.DoesNotExist:
            cp = None

        # Lesson progress
        lesson_progresses = LessonProgress.objects.filter(
            student=request.user,
            lesson__course_id=course_id,
        ).select_related('lesson').order_by('lesson__sequence_number')

        return Response({
            'success': True,
            'data': {
                'course_progress': CourseProgressSerializer(cp).data if cp else None,
                'lessons': LessonProgressSerializer(lesson_progresses, many=True).data,
            }
        })


# ─────────────────────────────────────────────────────────────
# 🎮 BADGE SYSTEM VIEWS
# ─────────────────────────────────────────────────────────────

class AvailableBadgesView(ListAPIView):
    """
    GET /api/v1/progress/badges/
    List all available badges that can be earned.
    """
    serializer_class = AchievementBadgeSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        return AchievementBadge.objects.filter(total_awarded__gte=0).order_by('-rarity', 'name')


class MyBadgesView(ListAPIView):
    """
    GET /api/v1/progress/my-badges/
    Get current user's earned badges.
    """
    serializer_class = StudentBadgeSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        return StudentBadge.objects.filter(
            student=self.request.user
        ).select_related('badge').order_by('-awarded_at')

    def list(self, request, *args, **kwargs):
        from apps.payments.entitlements import require_feature_response
        blocked = require_feature_response(request.user, 'certificate_access')
        if blocked:
            return blocked
        return super().list(request, *args, **kwargs)


class LeaderboardView(APIView):
    """
    GET /api/v1/progress/leaderboard/
    Get leaderboard with filters (global/school/class) and timeframe (all_time/this_month/this_week).
    Query params: scope (default: 'global'), timeframe (default: 'all_time')
    """
    permission_classes = [IsAuthenticated]
    
    def get(self, request):
        from apps.payments.entitlements import require_feature_response
        blocked = require_feature_response(request.user, 'leaderboard_access')
        if blocked:
            return blocked

        scope = request.query_params.get('scope', 'global')
        timeframe = request.query_params.get('timeframe', 'all_time')
        
        # Base query for students with badges
        from datetime import timedelta
        from django.db.models import Count, Q
        from django.utils import timezone
        from apps.users.models import User
        
        query = StudentBadge.objects.filter(is_claimed=True)
        if timeframe == 'this_week':
            cutoff = timezone.now() - timedelta(days=7)
            query = query.filter(Q(awarded_at__gte=cutoff) | Q(awarded_at__isnull=True, created_at__gte=cutoff))
        elif timeframe == 'this_month':
            cutoff = timezone.now() - timedelta(days=30)
            query = query.filter(Q(awarded_at__gte=cutoff) | Q(awarded_at__isnull=True, created_at__gte=cutoff))

        query = query.values('student').annotate(
            total_badges=Count('id'),
            rare_badges=Count('id', filter=Q(badge__rarity__in=['RARE', 'EPIC', 'LEGENDARY', 'MYTHIC']))
        )
        
        # Apply scope filter
        if scope == 'school' and hasattr(request.user, 'school'):
            query = query.filter(student__school=request.user.school)
        elif scope == 'class' and hasattr(request.user, 'class_section'):
            query = query.filter(student__class_section=request.user.class_section)
        
        # Build leaderboard data
        top_entries = list(query.order_by('-rare_badges', '-total_badges')[:100])
        student_ids = [entry['student'] for entry in top_entries]
        users_by_id = {user.id: user for user in User.objects.filter(id__in=student_ids)}

        leaderboard_data = []
        for idx, entry in enumerate(top_entries):
            student = users_by_id.get(entry['student'])
            if not student:
                continue
            leaderboard_data.append({
                'rank': idx + 1,
                'student_id': str(entry['student']),
                'student_name': student.name,
                'student_email': student.email,
                'total_badges': entry['total_badges'],
                'rare_badges': entry['rare_badges'],
                'score': entry['rare_badges'] * 10 + entry['total_badges']
            })
        
        serializer = LeaderboardEntrySerializer(leaderboard_data, many=True)
        return Response(serializer.data)


class AwardBadgeView(APIView):
    """
    POST /api/v1/progress/badges/earn/
    Server-side badge evaluation — criteria_type must be a known server-side
    type; all client-supplied numeric shortcut values (streak, current_value)
    are IGNORED. The server queries its own data to determine eligibility.
    Only a student can call this endpoint.
    """
    permission_classes = [IsAuthenticated, IsStudent]

    # Whitelist: only these types are accepted; unknown strings are rejected.
    _SERVER_SIDE_CRITERIA = {
        'first_quiz', 'quiz_novice', 'quiz_warrior', 'quiz_master',
        'perfect_score', 'speed_demon', 'course_completion', 'streak_7days',
        'elite_scholar',
    }

    def post(self, request):
        from .services import check_and_award_badge

        criteria_type = request.data.get('criteria_type')

        if not criteria_type:
            return Response(
                {'success': False, 'error': {'message': 'criteria_type is required'}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # ── SECURITY: reject unknown / generic criteria to prevent spoofing ──
        if criteria_type not in self._SERVER_SIDE_CRITERIA:
            logger.warning(
                "AwardBadge rejected unknown criteria_type=%r for user=%s",
                criteria_type, request.user.id,
            )
            return Response(
                {'success': False, 'error': {'message': 'Unknown badge criteria type.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        from apps.payments.entitlements import require_feature_response
        denied = require_feature_response(request.user, 'certificate_access')
        if denied is not None:
            return denied

        # Pass an empty context so services.py always queries from DB,
        # never trusting client-supplied numeric values.
        result = check_and_award_badge(request.user, criteria_type, context_data={})

        if result.get('awarded'):
            return Response({
                'success': True,
                'message': f"🏆 Badge earned: {result['badge_name']}",
                'data': result,
            })
        return Response({
            'success': False,
            'message': result.get('message', 'Criteria not met yet'),
            'data': result,
        }, status=status.HTTP_400_BAD_REQUEST)
