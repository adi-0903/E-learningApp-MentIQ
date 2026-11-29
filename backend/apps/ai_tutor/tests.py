"""
Regression tests for AI Tutor endpoints (GenerateQuizView authorization & error handling).
"""
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from rest_framework import status
from rest_framework.test import APIClient

from apps.courses.models import Course
from apps.enrollments.models import Enrollment
from apps.lessons.models import Lesson

User = get_user_model()


@override_settings(SECURE_SSL_REDIRECT=False, ALLOWED_HOSTS=['*'])
class GenerateQuizAuthorizationTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.teacher = User.objects.create_user(
            email='ai_tc@mentiq.com', password='Password123!', name='AITeacher', role='teacher'
        )
        self.other_teacher = User.objects.create_user(
            email='ai_tc2@mentiq.com', password='Password123!', name='AIOtherTeacher', role='teacher'
        )
        self.enrolled_student = User.objects.create_user(
            email='ai_st1@mentiq.com', password='Password123!', name='AIStudent1', role='student'
        )
        self.unenrolled_student = User.objects.create_user(
            email='ai_st2@mentiq.com', password='Password123!', name='AIStudent2', role='student'
        )
        self.course = Course.objects.create(
            teacher=self.teacher,
            title='AI Course',
            description='desc',
            category='technology',
            level='beginner',
            is_published=True,
            is_free=True,
        )
        self.lesson = Lesson.objects.create(
            course=self.course,
            title='AI Lesson',
            content='Python basics',
            sequence_number=1,
        )
        Enrollment.objects.create(student=self.enrolled_student, course=self.course, is_active=True)

        from apps.payments.models import PremiumPlan, StudentSubscription, ensure_default_premium_plans
        ensure_default_premium_plans()
        pro = PremiumPlan.objects.get(tier='pro')
        StudentSubscription.objects.create(student=self.enrolled_student, plan=pro, is_active=True)

        self.free_student = User.objects.create_user(
            email='ai_free@mentiq.com', password='Password123!', name='AIFree', role='student'
        )
        Enrollment.objects.create(student=self.free_student, course=self.course, is_active=True)

    def test_unenrolled_student_cannot_generate_quiz_for_lesson(self):
        self.client.force_authenticate(user=self.unenrolled_student)
        resp = self.client.post('/api/v1/ai/generate-quiz/', {
            'lesson_id': str(self.lesson.id),
        }, format='json')
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_free_student_blocked_from_ai_tutor_endpoints(self):
        self.client.force_authenticate(user=self.free_student)
        resp = self.client.post('/api/v1/ai/ask/', {'query': 'Explain recursion'}, format='json')
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(resp.data['code'], 'premium_required')

    def test_other_teacher_cannot_generate_quiz_for_lesson(self):
        self.client.force_authenticate(user=self.other_teacher)
        resp = self.client.post('/api/v1/ai/generate-quiz/', {
            'lesson_id': str(self.lesson.id),
        }, format='json')
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

    @patch('apps.ai_tutor.views.QbitService.generate_quiz', return_value='[{"question": "Q1"}]')
    def test_enrolled_student_can_generate_quiz_for_lesson(self, mock_gen):
        self.client.force_authenticate(user=self.enrolled_student)
        resp = self.client.post('/api/v1/ai/generate-quiz/', {
            'lesson_id': str(self.lesson.id),
        }, format='json')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        mock_gen.assert_called_once()

    @patch('apps.ai_tutor.views.QbitService.generate_quiz', return_value='not-json-raw-secret')
    def test_invalid_json_does_not_leak_raw_llm_output(self, mock_gen):
        self.client.force_authenticate(user=self.enrolled_student)
        resp = self.client.post('/api/v1/ai/generate-quiz/', {
            'topic': 'Python',
        }, format='json')
        self.assertEqual(resp.status_code, status.HTTP_500_INTERNAL_SERVER_ERROR)
        self.assertNotIn('not-json-raw-secret', str(resp.data))
