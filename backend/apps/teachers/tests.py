from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from rest_framework import status
from rest_framework.test import APIClient

from apps.courses.models import Course
from apps.enrollments.models import Enrollment
from apps.lessons.models import Lesson
from apps.progress.models import CourseProgress, LessonProgress
from apps.quizzes.models import Quiz, QuizAttempt

User = get_user_model()


@override_settings(SECURE_SSL_REDIRECT=False, ALLOWED_HOSTS=['*'])
class TeacherStudentsViewsTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.teacher = User.objects.create_user(
            email='teacher@mentiq.com',
            password='Password123!',
            name='Test Teacher',
            role='teacher'
        )
        self.student = User.objects.create_user(
            email='student@mentiq.com',
            password='Password123!',
            name='Test Student',
            role='student'
        )
        self.course = Course.objects.create(
            title='Test Math Course',
            teacher=self.teacher,
            is_published=True
        )
        self.lesson = Lesson.objects.create(
            course=self.course,
            title='Lesson 1',
            sequence_number=1
        )
        self.quiz = Quiz.objects.create(
            course=self.course,
            title='Quiz 1'
        )
        self.enrollment = Enrollment.objects.create(
            student=self.student,
            course=self.course,
            is_active=True
        )
        self.course_progress = CourseProgress.objects.create(
            student=self.student,
            course=self.course,
            progress_percentage=75.0
        )
        self.lesson_progress = LessonProgress.objects.create(
            student=self.student,
            lesson=self.lesson,
            completed=True
        )
        self.quiz_attempt = QuizAttempt.objects.create(
            student=self.student,
            quiz=self.quiz,
            score=8,
            total_questions=10
        )

    def test_teacher_students_list(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.get('/api/v1/teachers/students/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data.get('success'))
        data = response.data.get('data')
        self.assertEqual(len(data), 1)
        self.assertEqual(data[0]['student_id'], self.student.id)
        self.assertEqual(data[0]['course_id'], self.course.id)
        self.assertEqual(data[0]['progress_percentage'], 75.0)
        self.assertEqual(data[0]['total_lessons'], 1)
        self.assertEqual(data[0]['lessons_completed'], 1)
        self.assertEqual(data[0]['average_quiz_score'], 8.0)

    def test_teacher_course_students_list(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.get(f'/api/v1/teachers/courses/{self.course.id}/students/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data.get('success'))
        data = response.data.get('data')
        self.assertEqual(len(data), 1)
        self.assertEqual(data[0]['student_id'], self.student.id)
        self.assertEqual(data[0]['progress_percentage'], 75.0)
        self.assertEqual(data[0]['total_lessons'], 1)
        self.assertEqual(data[0]['lessons_completed'], 1)
        self.assertEqual(data[0]['quiz_attempts'], 1)
        self.assertEqual(data[0]['avg_quiz_score'], 8.0)

    def test_unauthenticated_access(self):
        response = self.client.get('/api/v1/teachers/students/')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_teacher_dashboard_stats(self):
        from datetime import date, time
        from apps.live_classes.models import SessionBooking

        SessionBooking.objects.create(
            student=self.student,
            teacher=self.teacher,
            date=date.today(),
            time=time(10, 0),
            topic='Algebra doubt',
            status=SessionBooking.StatusChoices.PENDING
        )
        SessionBooking.objects.create(
            student=self.student,
            teacher=self.teacher,
            date=date.today(),
            time=time(11, 0),
            topic='Geometry question',
            status=SessionBooking.StatusChoices.CONFIRMED
        )

        self.client.force_authenticate(user=self.teacher)
        response = self.client.get('/api/v1/teachers/dashboard-stats/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data.get('success'))
        data = response.data.get('data')
        self.assertEqual(data['total_students'], 1)
        self.assertEqual(data['active_courses'], 1)
        self.assertEqual(data['pending_doubts'], 1)

    def test_booking_update_accepts_uuid_pk(self):
        from datetime import date, time
        from apps.live_classes.models import SessionBooking

        booking = SessionBooking.objects.create(
            student=self.student,
            teacher=self.teacher,
            date=date.today(),
            time=time(14, 0),
            topic='Revision session',
            status=SessionBooking.StatusChoices.PENDING,
        )

        self.client.force_authenticate(user=self.teacher)
        res = self.client.patch(
            f'/api/v1/teachers/bookings/{booking.id}/',
            {'status': 'confirmed'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        booking.refresh_from_db()
        self.assertEqual(booking.status, SessionBooking.StatusChoices.CONFIRMED)
