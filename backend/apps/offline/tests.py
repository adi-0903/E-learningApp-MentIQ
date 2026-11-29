import uuid
from django.contrib.auth import get_user_model
from django.test import TestCase

from apps.courses.models import Course
from apps.lessons.models import Lesson
from apps.offline.models import MicroLesson
from apps.offline.serializers import InitiateDownloadSerializer

User = get_user_model()


class InitiateDownloadSerializerTests(TestCase):
    def setUp(self):
        self.teacher = User.objects.create_user(
            email='teacher@mentiq.com',
            password='Password123!',
            name='Test Teacher',
            role='teacher',
        )
        self.course = Course.objects.create(
            title='Test Course',
            teacher=self.teacher,
            is_published=True,
        )
        self.lesson = Lesson.objects.create(
            course=self.course,
            title='Test Lesson',
            sequence_number=1,
        )
        self.micro_lesson = MicroLesson.objects.create(
            lesson=self.lesson,
            compressed_video_url='https://example.com/video.mp4',
            summary_text='Lesson summary',
            file_size_bytes=10485760,
            duration_seconds=300,
            compression_status=MicroLesson.CompressionStatus.COMPLETED,
        )

    def test_validate_micro_lesson_id_success(self):
        """Valid micro_lesson_id for a ready MicroLesson passes validation."""
        data = {
            'micro_lesson_id': str(self.micro_lesson.id),
            'device_info': 'Test Phone',
        }
        serializer = InitiateDownloadSerializer(data=data)
        self.assertTrue(serializer.is_valid())
        self.assertEqual(
            serializer.validated_data['micro_lesson_id'],
            self.micro_lesson.id,
        )
        self.assertEqual(serializer.validated_data['device_info'], 'Test Phone')

    def test_validate_micro_lesson_id_default_device_info(self):
        """device_info defaults to empty string if omitted."""
        data = {
            'micro_lesson_id': str(self.micro_lesson.id),
        }
        serializer = InitiateDownloadSerializer(data=data)
        self.assertTrue(serializer.is_valid())
        self.assertEqual(serializer.validated_data['device_info'], '')

    def test_validate_micro_lesson_id_not_found(self):
        """Non-existent micro_lesson_id raises validation error."""
        non_existent_id = uuid.uuid4()
        data = {
            'micro_lesson_id': str(non_existent_id),
        }
        serializer = InitiateDownloadSerializer(data=data)
        self.assertFalse(serializer.is_valid())
        self.assertIn('micro_lesson_id', serializer.errors)
        self.assertEqual(
            serializer.errors['micro_lesson_id'][0],
            'Micro-lesson not found.',
        )

    def test_validate_micro_lesson_id_not_ready(self):
        """MicroLesson with non-completed status raises validation error specifying status."""
        unready_statuses = [
            MicroLesson.CompressionStatus.PENDING,
            MicroLesson.CompressionStatus.PROCESSING,
            MicroLesson.CompressionStatus.FAILED,
        ]
        for idx, compression_status in enumerate(unready_statuses, start=2):
            unready_micro_lesson = MicroLesson.objects.create(
                lesson=Lesson.objects.create(
                    course=self.course,
                    title=f'Lesson {compression_status}',
                    sequence_number=idx,
                ),
                compression_status=compression_status,
            )
            data = {
                'micro_lesson_id': str(unready_micro_lesson.id),
            }
            serializer = InitiateDownloadSerializer(data=data)
            self.assertFalse(serializer.is_valid())
            self.assertIn('micro_lesson_id', serializer.errors)
            expected_msg = (
                f'This micro-lesson is not ready for download yet. '
                f'Current status: {compression_status}.'
            )
            self.assertEqual(
                serializer.errors['micro_lesson_id'][0],
                expected_msg,
            )

    def test_validate_micro_lesson_id_invalid_uuid(self):
        """Invalid UUID format raises standard DRF UUIDField validation error."""
        data = {
            'micro_lesson_id': 'invalid-uuid-string',
        }
        serializer = InitiateDownloadSerializer(data=data)
        self.assertFalse(serializer.is_valid())
        self.assertIn('micro_lesson_id', serializer.errors)


from django.test import override_settings
from rest_framework import status
from rest_framework.test import APIClient
from apps.enrollments.models import Enrollment
from apps.offline.models import OfflineDownload
from apps.progress.models import CourseProgress, LessonProgress


@override_settings(SECURE_SSL_REDIRECT=False, ALLOWED_HOSTS=['*'])
class OfflineViewsAndSyncRegressionTests(TestCase):
    """Regression tests for offline micro-lesson gating and LessonProgress sync."""

    def setUp(self):
        self.client = APIClient()
        self.teacher = User.objects.create_user(
            email='off_tc@mentiq.com', password='Password123!', name='OffTeacher', role='teacher'
        )
        self.student = User.objects.create_user(
            email='off_st@mentiq.com', password='Password123!', name='OffStudent', role='student'
        )
        self.other_student = User.objects.create_user(
            email='off_st2@mentiq.com', password='Password123!', name='OffOther', role='student'
        )
        self.course = Course.objects.create(
            title='Offline Course', teacher=self.teacher, is_published=True, is_free=True
        )
        self.lesson = Lesson.objects.create(
            course=self.course, title='Offline Lesson 1', sequence_number=1
        )
        self.micro_lesson = MicroLesson.objects.create(
            lesson=self.lesson,
            compressed_video_url='https://example.com/v.mp4',
            file_size_bytes=2048,
            duration_seconds=120,
            compression_status=MicroLesson.CompressionStatus.COMPLETED,
        )
        Enrollment.objects.create(student=self.student, course=self.course, is_active=True)

    def test_micro_lesson_list_and_detail_require_enrollment(self):
        self.client.force_authenticate(user=self.other_student)
        list_resp = self.client.get('/api/v1/offline/micro-lessons/')
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        results = list_resp.data.get('results', list_resp.data.get('data', []))
        self.assertEqual(len(results), 0)

        detail_resp = self.client.get(f'/api/v1/offline/micro-lessons/{self.micro_lesson.id}/')
        self.assertEqual(detail_resp.status_code, status.HTTP_404_NOT_FOUND)

    def test_sync_progress_updates_lesson_and_course_progress(self):
        download = OfflineDownload.objects.create(
            student=self.student,
            micro_lesson=self.micro_lesson,
            download_status=OfflineDownload.DownloadStatus.COMPLETED,
        )
        self.client.force_authenticate(user=self.student)
        resp = self.client.post('/api/v1/offline/sync/', {
            'download_id': str(download.id),
            'progress_percentage': 100.0,
            'last_position_seconds': 120,
            'is_lesson_completed': True,
        }, format='json')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        lp = LessonProgress.objects.get(student=self.student, lesson=self.lesson)
        self.assertTrue(lp.completed)
        cp = CourseProgress.objects.get(student=self.student, course=self.course)
        self.assertEqual(cp.progress_percentage, 100.0)

    def test_bulk_sync_updates_lesson_progress(self):
        download = OfflineDownload.objects.create(
            student=self.student,
            micro_lesson=self.micro_lesson,
            download_status=OfflineDownload.DownloadStatus.COMPLETED,
        )
        self.client.force_authenticate(user=self.student)
        resp = self.client.post('/api/v1/offline/sync/bulk/', {
            'items': [{
                'download_id': str(download.id),
                'progress_percentage': 100.0,
                'last_position_seconds': 120,
                'is_lesson_completed': True,
            }]
        }, format='json')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        lp = LessonProgress.objects.get(student=self.student, lesson=self.lesson)
        self.assertTrue(lp.completed)

    def test_download_limits_per_plan(self):
        from apps.payments.models import PremiumPlan, StudentSubscription, ensure_default_premium_plans

        ensure_default_premium_plans()
        self.client.force_authenticate(user=self.student)

        # Free user blocked (0 downloads allowed)
        free_resp = self.client.post('/api/v1/offline/download/', {
            'micro_lesson_id': str(self.micro_lesson.id),
        }, format='json')
        self.assertEqual(free_resp.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(free_resp.data['feature'], 'offline_downloads')

        # Starter allows up to 15 downloads
        starter = PremiumPlan.objects.get(tier='starter')
        StudentSubscription.objects.create(student=self.student, plan=starter, is_active=True)

        extra_micros = []
        for idx in range(2, 18):
            ls = Lesson.objects.create(course=self.course, title=f'DL {idx}', sequence_number=idx)
            extra_micros.append(MicroLesson.objects.create(
                lesson=ls,
                compressed_video_url=f'https://example.com/v{idx}.mp4',
                file_size_bytes=1024,
                duration_seconds=60,
                compression_status=MicroLesson.CompressionStatus.COMPLETED,
            ))

        # Fill 15 distinct downloads on Starter
        self.assertEqual(
            self.client.post('/api/v1/offline/download/', {'micro_lesson_id': str(self.micro_lesson.id)}, format='json').status_code,
            status.HTTP_201_CREATED,
        )
        for m in extra_micros[:14]:
            r = self.client.post('/api/v1/offline/download/', {'micro_lesson_id': str(m.id)}, format='json')
            self.assertEqual(r.status_code, status.HTTP_201_CREATED)

        # 16th distinct download is blocked on Starter
        capped = self.client.post('/api/v1/offline/download/', {'micro_lesson_id': str(extra_micros[14].id)}, format='json')
        self.assertEqual(capped.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(capped.data['code'], 'download_limit_reached')

        # Re-downloading already-downloaded lesson still succeeds
        redownload = self.client.post('/api/v1/offline/download/', {'micro_lesson_id': str(self.micro_lesson.id)}, format='json')
        self.assertEqual(redownload.status_code, status.HTTP_200_OK)

        # Upgrading to Pro (50 downloads) unlocks the 16th download immediately
        StudentSubscription.objects.filter(student=self.student, is_active=True).update(is_active=False)
        StudentSubscription.objects.create(student=self.student, plan=PremiumPlan.objects.get(tier='pro'), is_active=True)
        pro_allowed = self.client.post('/api/v1/offline/download/', {'micro_lesson_id': str(extra_micros[14].id)}, format='json')
        self.assertEqual(pro_allowed.status_code, status.HTTP_201_CREATED)
