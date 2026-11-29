from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APITestCase

from apps.courses.models import Course
from apps.enrollments.models import Enrollment

from .models import Quiz, QuizAttempt, QuizQuestion

User = get_user_model()


class QuizListStatusTests(APITestCase):
    def test_quiz_list_includes_student_attempt_stats(self):
        teacher = User.objects.create_user(
            email='qt@mentiq.com',
            password='Password123!',
            name='Quiz Teacher',
            role='teacher',
        )
        student = User.objects.create_user(
            email='qs@mentiq.com',
            password='Password123!',
            name='Quiz Student',
            role='student',
        )
        course = Course.objects.create(teacher=teacher, title='Quiz Course', is_published=True)
        Enrollment.objects.create(student=student, course=course, is_active=True)

        q1 = Quiz.objects.create(course=course, title='Python Basics', is_published=True)
        QuizQuestion.objects.create(
            quiz=q1,
            question_text='1+1?',
            option_a='2',
            option_b='3',
            correct_answer='a',
            sequence_number=1,
        )
        q2 = Quiz.objects.create(course=course, title='Pending Quiz', is_published=True)
        QuizAttempt.objects.create(student=student, quiz=q1, score=1, total_questions=1)

        self.client.force_authenticate(user=student)
        blocked = self.client.get('/api/v1/quizzes/')
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(blocked.data['feature'], 'quizzes_access')

        from apps.payments.models import PremiumPlan, StudentSubscription, ensure_default_premium_plans
        ensure_default_premium_plans()
        StudentSubscription.objects.create(
            student=student,
            plan=PremiumPlan.objects.get(tier='starter'),
            is_active=True,
        )

        res = self.client.get('/api/v1/quizzes/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        items = res.data.get('data', res.data.get('results', res.data))
        by_id = {str(item['id']): item for item in items}

        self.assertTrue(by_id[str(q1.id)]['is_completed'])
        self.assertEqual(by_id[str(q1.id)]['best_score'], 1)
        self.assertEqual(by_id[str(q1.id)]['total_marks'], 1)
        self.assertFalse(by_id[str(q2.id)]['is_completed'])
        self.assertIsNone(by_id[str(q2.id)]['best_score'])
