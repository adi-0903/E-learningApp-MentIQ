"""
Regression tests for Announcement views.
Covers:
  - AnnouncementDetailView IDOR fix (issue #4): visibility filter applies on detail
"""
from django.test import TestCase, override_settings
from rest_framework import status
from rest_framework.test import APIClient
from django.contrib.auth import get_user_model

User = get_user_model()


def _u(email, role='student', name='User'):
    return User.objects.create_user(email=email, password='TestPass123!', name=name, role=role)


def _course(teacher, title='AnnCourse'):
    from apps.courses.models import Course
    return Course.objects.create(
        teacher=teacher,
        title=title,
        description='desc',
        category='mathematics',
        level='beginner',
        is_free=True,
        is_published=True,
        price=0.0,
    )


@override_settings(SECURE_SSL_REDIRECT=False, ALLOWED_HOSTS=['*'])
class AnnouncementIDORTest(TestCase):
    """AnnouncementDetailView must enforce visibility (issue #4 fix)."""

    def setUp(self):
        self.client = APIClient()
        self.teacher = _u('ann2_tc@mentiq.com', role='teacher', name='AnnTc2')
        self.student = _u('ann2_st@mentiq.com', role='student', name='AnnSt2')
        self.student2 = _u('ann2_st2@mentiq.com', role='student', name='AnnSt2b')
        self.course = _course(self.teacher)

    def test_student_cannot_read_private_announcement_by_uuid(self):
        """Regression: unenrolled/non-targeted student cannot read private announcement."""
        from apps.announcements.models import Announcement
        ann = Announcement.objects.create(
            teacher=self.teacher,
            title='Private msg',
            content='For student only',
            target_audience='students',
            target_student=self.student,
        )
        # student2 should NOT see this
        self.client.force_authenticate(user=self.student2)
        resp = self.client.get(f'/api/v1/announcements/{ann.id}/')
        self.assertEqual(resp.status_code, status.HTTP_404_NOT_FOUND)

    def test_target_student_can_read_their_private_announcement(self):
        from apps.announcements.models import Announcement
        ann = Announcement.objects.create(
            teacher=self.teacher,
            title='Private msg',
            content='For student only',
            target_audience='students',
            target_student=self.student,
        )
        self.client.force_authenticate(user=self.student)
        resp = self.client.get(f'/api/v1/announcements/{ann.id}/')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)

    def test_teacher_can_read_own_announcement(self):
        from apps.announcements.models import Announcement
        ann = Announcement.objects.create(
            teacher=self.teacher,
            title='My ann',
            content='stuff',
            target_audience='students',
        )
        self.client.force_authenticate(user=self.teacher)
        resp = self.client.get(f'/api/v1/announcements/{ann.id}/')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)

    def test_anonymous_cannot_access(self):
        from apps.announcements.models import Announcement
        import uuid
        self.client.force_authenticate()
        resp = self.client.get(f'/api/v1/announcements/{uuid.uuid4()}/')
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)
