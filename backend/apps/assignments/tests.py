from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APITestCase

from apps.courses.models import Course
from apps.enrollments.models import Enrollment

from .models import Assignment

User = get_user_model()


class AssignmentAPITests(APITestCase):
    def setUp(self):
        self.teacher = User.objects.create_user(
            email='teacher@example.com',
            name='Teacher One',
            password='Password123!',
            role='teacher',
        )
        self.student = User.objects.create_user(
            email='student@example.com',
            name='Student One',
            password='Password123!',
            role='student',
        )
        self.other_student = User.objects.create_user(
            email='other@example.com',
            name='Other Student',
            password='Password123!',
            role='student',
        )
        self.course = Course.objects.create(
            teacher=self.teacher,
            title='Python Bootcamp',
            category='technology',
            is_published=True,
        )
        Enrollment.objects.create(student=self.student, course=self.course, is_active=True)
        self.assignment = Assignment.objects.create(
            course=self.course,
            created_by=self.teacher,
            title='Build a REST CLI',
            description='Submit your repository link or summary.',
            max_points=100,
        )

    def test_enrolled_student_lists_and_submits_assignment(self):
        self.client.force_authenticate(user=self.student)

        res = self.client.get('/api/v1/assignments/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res.data['data']), 1)
        self.assertEqual(res.data['data'][0]['status'], 'pending')
        self.assertFalse(res.data['data'][0]['is_submitted'])

        submit_res = self.client.post(
            f'/api/v1/assignments/{self.assignment.id}/submit/',
            {'content': 'Completed all CLI subcommands and unit tests.'},
            format='json',
        )
        self.assertEqual(submit_res.status_code, status.HTTP_200_OK)
        self.assertTrue(submit_res.data['data']['is_submitted'])
        self.assertEqual(submit_res.data['data']['status'], 'submitted')

    def test_unenrolled_student_cannot_see_or_submit_assignment(self):
        self.client.force_authenticate(user=self.other_student)

        res = self.client.get('/api/v1/assignments/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['data'], [])

        submit_res = self.client.post(
            f'/api/v1/assignments/{self.assignment.id}/submit/',
            {'content': 'Attempt without enrollment'},
            format='json',
        )
        self.assertEqual(submit_res.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_creates_assignment(self):
        self.client.force_authenticate(user=self.teacher)

        res = self.client.post(
            '/api/v1/assignments/',
            {
                'course': str(self.course.id),
                'title': 'Asyncio Exercise',
                'description': 'Write an async scraper.',
                'max_points': 50,
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['data']['title'], 'Asyncio Exercise')
