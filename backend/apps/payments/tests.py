"""
Regression tests for Payments & Stripe Webhook endpoints.
"""
from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from rest_framework import status
from rest_framework.test import APIClient

from apps.courses.models import Course
from apps.enrollments.models import Enrollment
from apps.payments.models import Payment

User = get_user_model()


@override_settings(SECURE_SSL_REDIRECT=False, ALLOWED_HOSTS=['*'])
class PaymentCheckoutAndWebhookTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.teacher = User.objects.create_user(
            email='pay_tc@mentiq.com', password='Password123!', name='PayTeacher', role='teacher'
        )
        self.student = User.objects.create_user(
            email='pay_st@mentiq.com', password='Password123!', name='PayStudent', role='student'
        )
        self.zero_price_course = Course.objects.create(
            teacher=self.teacher,
            title='Zero Price Course',
            description='desc',
            category='mathematics',
            level='beginner',
            is_free=False,
            price=0,
            is_published=True,
        )
        self.paid_course = Course.objects.create(
            teacher=self.teacher,
            title='Paid Course',
            description='desc',
            category='mathematics',
            level='beginner',
            is_free=False,
            price=49.99,
            is_published=True,
        )

    def test_zero_price_course_enrolls_directly_without_stripe(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.post('/api/v1/payments/checkout/', {
            'course_id': str(self.zero_price_course.id),
        }, format='json')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertTrue(
            Enrollment.objects.filter(
                student=self.student, course=self.zero_price_course, is_active=True
            ).exists()
        )
        self.assertEqual(
            Payment.objects.filter(student=self.student, course=self.zero_price_course).count(),
            1,
        )

    def test_already_enrolled_student_does_not_create_duplicate_checkout(self):
        Enrollment.objects.create(student=self.student, course=self.paid_course, is_active=True)
        self.client.force_authenticate(user=self.student)
        resp = self.client.post('/api/v1/payments/checkout/', {
            'course_id': str(self.paid_course.id),
        }, format='json')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertTrue(resp.data.get('data', {}).get('enrolled'))
        self.assertEqual(
            Payment.objects.filter(student=self.student, course=self.paid_course).count(),
            0,
        )

    def test_webhook_rejects_invalid_signature(self):
        resp = self.client.post(
            '/api/v1/payments/webhook/',
            data='{}',
            content_type='application/json',
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)


@override_settings(SECURE_SSL_REDIRECT=False, ALLOWED_HOSTS=['*'])
class StudentPremiumPlanTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.student = User.objects.create_user(
            email='prem_st@mentiq.com',
            password='Password123!',
            name='PremStudent',
            role='student',
        )
        self.client.force_authenticate(user=self.student)

    def test_student_lists_and_subscribes_to_premium_plan(self):
        from apps.payments.models import StudentSubscription

        list_resp = self.client.get('/api/v1/payments/plans/')
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(list_resp.data['success'])
        plans = list_resp.data['data']
        self.assertEqual(len(plans), 3)
        by_tier = {p['tier']: p for p in plans}
        self.assertEqual(set(by_tier.keys()), {'starter', 'pro', 'ultimate'})
        self.assertEqual(by_tier['starter']['max_courses'], 5)
        self.assertFalse(by_tier['starter']['ai_tutor_access'])
        self.assertEqual(by_tier['pro']['max_courses'], -1)
        self.assertTrue(by_tier['pro']['ai_tutor_access'])
        self.assertFalse(by_tier['pro']['priority_support'])
        self.assertEqual(by_tier['ultimate']['max_downloads'], -1)
        self.assertTrue(by_tier['ultimate']['priority_support'])
        self.assertIsNone(list_resp.data['active_plan_id'])

        pro_plan = by_tier['pro']
        sub_resp = self.client.post(
            f"/api/v1/payments/plans/{pro_plan['id']}/subscribe/",
            {'billing_cycle': 'annual'},
            format='json',
        )
        self.assertEqual(sub_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(sub_resp.data['success'])
        self.assertEqual(sub_resp.data['active_plan_id'], str(pro_plan['id']))
        self.assertTrue(
            StudentSubscription.objects.filter(
                student=self.student, plan_id=pro_plan['id'], is_active=True
            ).exists()
        )

    def test_free_student_capped_at_5_courses_and_pro_unlocks_unlimited(self):
        from apps.payments.models import PremiumPlan, ensure_default_premium_plans

        ensure_default_premium_plans()
        teacher = User.objects.create_user(
            email='prem_teacher@mentiq.com',
            password='Password123!',
            name='PremTeacher',
            role='teacher',
        )
        free_courses = [
            Course.objects.create(
                teacher=teacher,
                title=f'Free Course {i}',
                is_free=True,
                price=0,
                is_published=True,
            )
            for i in range(6)
        ]

        self.client.force_authenticate(user=self.student)
        for i in range(5):
            res = self.client.post(
                '/api/v1/enrollments/enroll/',
                {'course_id': str(free_courses[i].id)},
                format='json',
            )
            self.assertEqual(res.status_code, status.HTTP_201_CREATED)

        blocked = self.client.post(
            '/api/v1/enrollments/enroll/',
            {'course_id': str(free_courses[5].id)},
            format='json',
        )
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(blocked.data['code'], 'course_limit_reached')

        pro = PremiumPlan.objects.get(tier='pro')
        sub = self.client.post(
            f'/api/v1/payments/plans/{pro.id}/subscribe/',
            {'billing_cycle': 'annual'},
            format='json',
        )
        self.assertEqual(sub.status_code, status.HTTP_200_OK)
        self.assertEqual(sub.data['entitlements']['max_courses'], -1)
        self.assertTrue(sub.data['entitlements']['assignments_access'])

        allowed = self.client.post(
            '/api/v1/enrollments/enroll/',
            {'course_id': str(free_courses[5].id)},
            format='json',
        )
        self.assertEqual(allowed.status_code, status.HTTP_201_CREATED)

    def test_plan_switching_strictly_isolates_entitlements_across_tiers(self):
        from datetime import timedelta
        from unittest.mock import patch
        from django.utils import timezone
        from apps.live_classes.models import LiveClass
        from apps.payments.models import PremiumPlan, ensure_default_premium_plans

        ensure_default_premium_plans()
        teacher = User.objects.create_user(
            email='iso_teacher@mentiq.com',
            password='Password123!',
            name='IsoTeacher',
            role='teacher',
        )
        courses = [
            Course.objects.create(
                teacher=teacher,
                title=f'Iso Course {i}',
                is_free=True,
                price=0,
                is_published=True,
            )
            for i in range(6)
        ]
        live_cls = LiveClass.objects.create(
            course=courses[0],
            teacher=teacher,
            title='Live Session',
            scheduled_at=timezone.now() + timedelta(minutes=10),
            status='live',
        )
        self.client.force_authenticate(user=self.student)

        # 1) Enroll in 5 courses on Free tier; verify features blocked
        for i in range(5):
            self.assertEqual(
                self.client.post('/api/v1/enrollments/enroll/', {'course_id': str(courses[i].id)}, format='json').status_code,
                status.HTTP_201_CREATED,
            )
        self.assertEqual(self.client.get('/api/v1/assignments/').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get('/api/v1/quizzes/').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get('/api/v1/community/posts/').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get('/api/v1/progress/leaderboard/').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get('/api/v1/progress/my-badges/').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get('/api/v1/students/progress-analytics/').status_code, status.HTTP_403_FORBIDDEN)

        # 2) Subscribe to Starter: assignments/quizzes/community/leaderboard/badges/analytics activate;
        # AI tutor, Live Classes, >5 courses, and Priority Support remain blocked
        starter = PremiumPlan.objects.get(tier='starter')
        self.assertEqual(
            self.client.post(f'/api/v1/payments/plans/{starter.id}/subscribe/', {'billing_cycle': 'annual'}, format='json').status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(self.client.get('/api/v1/assignments/').status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get('/api/v1/quizzes/').status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get('/api/v1/community/posts/').status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get('/api/v1/progress/leaderboard/').status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get('/api/v1/progress/my-badges/').status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get('/api/v1/students/progress-analytics/').status_code, status.HTTP_200_OK)

        self.assertEqual(self.client.post('/api/v1/ai/ask/', {'query': 'hi'}, format='json').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.post(f'/api/v1/live-classes/{live_cls.id}/join/').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.post('/api/v1/enrollments/enroll/', {'course_id': str(courses[5].id)}, format='json').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.client.post('/api/v1/emails/contact/', {'name': 'S', 'email': 's@m.com', 'subject': 'Help', 'message': 'Urgent', 'is_priority': True}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # 3) Switch to Pro: AI Tutor, Live Classes & 6th course activate; Priority Support still blocked
        pro = PremiumPlan.objects.get(tier='pro')
        self.assertEqual(
            self.client.post(f'/api/v1/payments/plans/{pro.id}/subscribe/', {'billing_cycle': 'annual'}, format='json').status_code,
            status.HTTP_200_OK,
        )
        with patch('apps.ai_tutor.views.QbitService.get_chat_response', return_value='Pro answer'):
            self.assertEqual(self.client.post('/api/v1/ai/ask/', {'query': 'hi'}, format='json').status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.post(f'/api/v1/live-classes/{live_cls.id}/join/').status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.post('/api/v1/enrollments/enroll/', {'course_id': str(courses[5].id)}, format='json').status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            self.client.post('/api/v1/emails/contact/', {'name': 'S', 'email': 's@m.com', 'subject': 'Help', 'message': 'Urgent', 'is_priority': True}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # 4) Switch to Ultimate: Priority Support activates
        ultimate = PremiumPlan.objects.get(tier='ultimate')
        self.assertEqual(
            self.client.post(f'/api/v1/payments/plans/{ultimate.id}/subscribe/', {'billing_cycle': 'annual'}, format='json').status_code,
            status.HTTP_200_OK,
        )
        pri_resp = self.client.post('/api/v1/emails/contact/', {'name': 'S', 'email': 's@m.com', 'subject': 'Help', 'message': 'Urgent', 'is_priority': True}, format='json')
        self.assertEqual(pri_resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(pri_resp.data['data']['is_priority'])

        # 5) Switch back to Starter: Pro/Ultimate-only features immediately lock again
        self.assertEqual(
            self.client.post(f'/api/v1/payments/plans/{starter.id}/subscribe/', {'billing_cycle': 'annual'}, format='json').status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(self.client.post('/api/v1/ai/ask/', {'query': 'hi'}, format='json').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.post(f'/api/v1/live-classes/{live_cls.id}/join/').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.client.post('/api/v1/emails/contact/', {'name': 'S', 'email': 's@m.com', 'subject': 'Help', 'message': 'Urgent', 'is_priority': True}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(self.client.get('/api/v1/assignments/').status_code, status.HTTP_200_OK)

