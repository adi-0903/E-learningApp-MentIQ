from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response

from apps.enrollments.models import Enrollment

FREE_MAX_COURSES = 5

FEATURE_DESCRIPTIONS = {
    'assignments_access': 'Assignments require MentiQ Starter, Pro, or Ultimate.',
    'quizzes_access': 'Quizzes require MentiQ Starter, Pro, or Ultimate.',
    'community_access': 'Community & Study Groups require MentiQ Starter, Pro, or Ultimate.',
    'leaderboard_access': 'Leaderboard access requires MentiQ Starter, Pro, or Ultimate.',
    'ai_tutor_access': 'AI Tutor requires MentiQ Pro or Ultimate.',
    'live_classes_access': 'Interactive Live Classes require MentiQ Pro or Ultimate.',
    'certificate_access': 'Verified Certificates & Badges require MentiQ Starter, Pro, or Ultimate.',
    'analytics_access': 'Progress Analytics require MentiQ Starter, Pro, or Ultimate.',
    'priority_support': 'Priority 24/7 Support is exclusively available on MentiQ Ultimate.',
    'offline_downloads': 'Offline lesson downloads require MentiQ Starter (15), Pro (50), or Ultimate (Unlimited).',
}


def get_active_subscription(user):
    """Return active, unexpired StudentSubscription for a user if present."""
    if not user or not getattr(user, 'is_authenticated', False):
        return None
    from .models import StudentSubscription

    now = timezone.now()
    sub = (
        StudentSubscription.objects.filter(student=user, is_active=True)
        .select_related('plan')
        .first()
    )
    if not sub:
        return None
    if sub.end_date and sub.end_date <= now:
        sub.is_active = False
        sub.save(update_fields=['is_active', 'updated_at'])
        return None
    return sub


def get_user_entitlements(user):
    """
    Compute effective feature entitlements and course limits for any user.
    Free students (no active subscription) get at most 5 courses, no assignments,
    and no premium features (AI tutor, live classes, analytics, certificates).
    """
    role = (getattr(user, 'role', 'student') or 'student').lower()
    if role != 'student':
        return {
            'tier': role,
            'plan_name': role.title(),
            'is_free_tier': False,
            'max_courses': -1,
            'max_downloads': -1,
            'offline_downloads': True,
            'assignments_access': True,
            'quizzes_access': True,
            'community_access': True,
            'leaderboard_access': True,
            'ai_tutor_access': True,
            'live_classes_access': True,
            'certificate_access': True,
            'analytics_access': True,
            'priority_support': True,
        }

    sub = get_active_subscription(user)
    if not sub or not sub.plan:
        return {
            'tier': 'free',
            'plan_name': 'Free Plan',
            'is_free_tier': True,
            'max_courses': FREE_MAX_COURSES,
            'max_downloads': 0,
            'offline_downloads': False,
            'assignments_access': False,
            'quizzes_access': False,
            'community_access': False,
            'leaderboard_access': False,
            'ai_tutor_access': False,
            'live_classes_access': False,
            'certificate_access': False,
            'analytics_access': False,
            'priority_support': False,
        }

    plan = sub.plan
    return {
        'tier': plan.tier,
        'plan_name': plan.name,
        'is_free_tier': False,
        'max_courses': plan.max_courses,
        'max_downloads': plan.max_downloads,
        'offline_downloads': plan.max_downloads != 0,
        'assignments_access': True,
        'quizzes_access': True,
        'community_access': True,
        'leaderboard_access': True,
        'ai_tutor_access': bool(plan.ai_tutor_access),
        'live_classes_access': bool(plan.live_classes_access),
        'certificate_access': bool(plan.certificate_access),
        'analytics_access': bool(plan.analytics_access),
        'priority_support': bool(plan.priority_support),
    }


def require_feature_response(user, feature_key, custom_message=None):
    """Return a 403 Response if the student lacks access to `feature_key`, else None."""
    entitlements = get_user_entitlements(user)
    if entitlements.get(feature_key, False):
        return None
    base_msg = custom_message or FEATURE_DESCRIPTIONS.get(
        feature_key,
        'This feature requires an upgraded MentiQ plan.',
    )
    msg = f"Not included in your {entitlements['plan_name']}. {base_msg}"
    return Response(
        {
            'success': False,
            'code': 'premium_required',
            'upgrade_required': True,
            'feature': feature_key,
            'current_tier': entitlements.get('tier'),
            'plan_name': entitlements.get('plan_name'),
            'error': {'message': msg},
            'message': msg,
        },
        status=status.HTTP_403_FORBIDDEN,
    )


def check_download_limit(user, micro_lesson_id=None):
    """Return a 403 Response if student cannot download or reached plan download cap, else None."""
    entitlements = get_user_entitlements(user)
    limit = entitlements.get('max_downloads', 0)
    if limit == -1:
        return None
    if limit <= 0:
        return require_feature_response(user, 'offline_downloads')

    from apps.offline.models import OfflineDownload

    active_qs = OfflineDownload.objects.filter(student=user).exclude(
        download_status=OfflineDownload.DownloadStatus.DELETED,
    )
    if micro_lesson_id and active_qs.filter(micro_lesson_id=micro_lesson_id).exists():
        return None

    if active_qs.count() >= limit:
        msg = (
            f"Your {entitlements['plan_name']} allows up to {limit} offline downloads. "
            'Upgrade to MentiQ Pro or Ultimate for higher download limits.'
        )
        return Response(
            {
                'success': False,
                'code': 'download_limit_reached',
                'upgrade_required': True,
                'feature': 'offline_downloads',
                'limit': limit,
                'current_tier': entitlements.get('tier'),
                'error': {'message': msg},
                'message': msg,
            },
            status=status.HTTP_403_FORBIDDEN,
        )
    return None


def check_course_enrollment_limit(user, course_id=None):
    """Return a 403 Response if student reached max allowed courses, else None."""
    entitlements = get_user_entitlements(user)
    limit = entitlements.get('max_courses', -1)
    if limit == -1:
        return None

    active_qs = Enrollment.objects.filter(student=user, is_active=True)
    if course_id and active_qs.filter(course_id=course_id).exists():
        return None

    if active_qs.count() >= limit:
        msg = (
            f"Your {entitlements['plan_name']} allows up to {limit} courses. "
            'Upgrade to MentiQ Pro or Ultimate for unlimited courses.'
        )
        return Response(
            {
                'success': False,
                'code': 'course_limit_reached',
                'upgrade_required': True,
                'limit': limit,
                'error': {'message': msg},
                'message': msg,
            },
            status=status.HTTP_403_FORBIDDEN,
        )
    return None
