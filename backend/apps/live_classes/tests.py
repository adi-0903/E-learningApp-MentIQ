from datetime import timedelta
from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from apps.courses.models import Course
from apps.enrollments.models import Enrollment
from apps.live_classes.models import LiveClass
from apps.payments.models import PremiumPlan, StudentSubscription, ensure_default_premium_plans

User = get_user_model()


@override_settings(SECURE_SSL_REDIRECT=False, ALLOWED_HOSTS=['*'])
class LiveVsRecordedAccessTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.teacher = User.objects.create_user(
            email='lc_teacher@mentiq.com',
            password='Password123!',
            name='LC Teacher',
            role='teacher',
        )
        self.free_student = User.objects.create_user(
            email='lc_free@mentiq.com',
            password='Password123!',
            name='LC Free',
            role='student',
        )
        self.course = Course.objects.create(
            teacher=self.teacher,
            title='Recorded vs Live Course',
            is_free=True,
            is_published=True,
        )
        Enrollment.objects.create(student=self.free_student, course=self.course, is_active=True)

        self.live_session = LiveClass.objects.create(
            teacher=self.teacher,
            course=self.course,
            title='Live Now Session',
            scheduled_at=timezone.now(),
            status='live',
            channel_name='mentiq-live-1',
        )
        self.scheduled_session = LiveClass.objects.create(
            teacher=self.teacher,
            course=self.course,
            title='Upcoming Live Session',
            scheduled_at=timezone.now() + timedelta(days=1),
            status='scheduled',
            channel_name='mentiq-sched-1',
        )
        self.recorded_session = LiveClass.objects.create(
            teacher=self.teacher,
            course=self.course,
            title='Recorded Replay Lecture',
            scheduled_at=timezone.now() - timedelta(days=2),
            status='ended',
            recording_url='https://cdn.mentiq.test/recordings/replay.mp4',
            channel_name='mentiq-rec-1',
        )

    def test_free_and_starter_see_only_recorded_lectures_not_live(self):
        ensure_default_premium_plans()
        self.client.force_authenticate(user=self.free_student)

        list_resp = self.client.get('/api/v1/live-classes/')
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        rows = list_resp.data.get('data', list_resp.data.get('results', []))
        titles = {row['title'] for row in rows}
        self.assertEqual(titles, {'Recorded Replay Lecture'})

        # Direct detail & join on live/scheduled sessions must be blocked (403)
        self.assertEqual(
            self.client.get(f'/api/v1/live-classes/{self.live_session.id}/').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(f'/api/v1/live-classes/{self.live_session.id}/join/').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Recorded lecture detail IS allowed on Free tier
        rec_detail = self.client.get(f'/api/v1/live-classes/{self.recorded_session.id}/')
        self.assertEqual(rec_detail.status_code, status.HTTP_200_OK)
        self.assertEqual(rec_detail.data['data']['recording_url'], 'https://cdn.mentiq.test/recordings/replay.mp4')

        # Upgrading to Pro unlocks live and scheduled lectures too
        pro = PremiumPlan.objects.get(tier='pro')
        StudentSubscription.objects.create(student=self.free_student, plan=pro, is_active=True)

        pro_list = self.client.get('/api/v1/live-classes/')
        self.assertEqual(pro_list.status_code, status.HTTP_200_OK)
        pro_rows = pro_list.data.get('data', pro_list.data.get('results', []))
        pro_titles = {row['title'] for row in pro_rows}
        self.assertEqual(pro_titles, {'Live Now Session', 'Upcoming Live Session', 'Recorded Replay Lecture'})
        self.assertEqual(
            self.client.post(f'/api/v1/live-classes/{self.live_session.id}/join/').status_code,
            status.HTTP_200_OK,
        )
