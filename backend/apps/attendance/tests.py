from django.test import TestCase
from rest_framework.test import APIClient
from rest_framework import status
from django.contrib.auth import get_user_model
from apps.courses.models import Course

User = get_user_model()


class AttendanceTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.teacher = User.objects.create_user(
            email='teacher@mentiq.com',
            password='password123',
            name='Test Teacher',
            role='teacher'
        )
        self.other_teacher = User.objects.create_user(
            email='teacher2@mentiq.com',
            password='password123',
            name='Other Teacher',
            role='teacher'
        )
        self.student = User.objects.create_user(
            email='student@mentiq.com',
            password='password123',
            name='Test Student',
            role='student'
        )
        self.course = Course.objects.create(
            teacher=self.teacher,
            title='Science 101',
            description='Science',
            is_published=True,
        )

    def test_attendance_mark_and_history_serializes_student_uid_cleanly(self):
        self.client.force_authenticate(user=self.teacher)
        mark_res = self.client.post('/api/v1/attendance/mark/', {
            'course_id': str(self.course.id),
            'start_time': '09:30:00',
            'records': [{'student': str(self.student.id), 'is_present': True}],
        }, format='json')
        self.assertEqual(mark_res.status_code, status.HTTP_201_CREATED)
        records = mark_res.data['data']['records']
        self.assertEqual(records[0]['student_uid'], self.student.student_id)

        hist_res = self.client.get(f'/api/v1/attendance/history/?course_id={self.course.id}')
        self.assertEqual(hist_res.status_code, status.HTTP_200_OK)

    def test_other_teacher_cannot_mark_attendance_for_unowned_course(self):
        self.client.force_authenticate(user=self.other_teacher)
        res = self.client.post('/api/v1/attendance/mark/', {
            'course_id': str(self.course.id),
            'start_time': '09:30:00',
            'records': [{'student': str(self.student.id), 'is_present': True}],
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
