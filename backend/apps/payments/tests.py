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
