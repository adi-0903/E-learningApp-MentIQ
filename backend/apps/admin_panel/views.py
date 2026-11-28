"""
Admin Panel Views — Full platform management for Admin users.

Provides:
  • Dashboard with platform-wide statistics
  • Full CRUD for Teachers (list, create, detail, update, deactivate, reset password)
  • Full CRUD for Students (list, create, detail, update, deactivate, reset password)
  • Read-only views for Courses, Enrollments, Attendance, Quizzes, Payments,
    Announcements, and Live Classes
"""
import logging

from django.contrib.auth import get_user_model
from django.db.models import Avg, Case, Count, F, FloatField, Sum, Q, When
from rest_framework import generics, status, filters
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from django_filters.rest_framework import DjangoFilterBackend

from apps.core.permissions import IsAdmin
from apps.courses.models import Course
from apps.enrollments.models import Enrollment
from apps.quizzes.models import Quiz, QuizAttempt
from apps.lessons.models import Lesson
from apps.attendance.models import AttendanceSession, AttendanceRecord
from apps.payments.models import Payment
from apps.announcements.models import Announcement
from apps.live_classes.models import LiveClass

from .serializers import (
    AdminUserListSerializer,
    AdminUserDetailSerializer,
    AdminCreateTeacherSerializer,
    AdminCreateStudentSerializer,
    AdminCreateParentSerializer,
    AdminUpdateUserSerializer,
    AdminResetPasswordSerializer,
    AdminCourseListSerializer,
    AdminCourseDetailSerializer,
    AdminEnrollmentSerializer,
    AdminAttendanceSessionSerializer,
    AdminQuizSerializer,
    AdminPaymentSerializer,
    AdminAnnouncementSerializer,
    AdminCreateAnnouncementSerializer,
    AdminLiveClassSerializer,
)

User = get_user_model()
logger = logging.getLogger(__name__)


# ═══════════════════════════════════════════════════════════════
# DASHBOARD
# ═══════════════════════════════════════════════════════════════

class AdminDashboardView(APIView):
    """
    GET /api/v1/admin/dashboard/
    Returns platform-wide statistics for the admin dashboard.
    """
    permission_classes = [IsAuthenticated, IsAdmin]

    def get(self, request):
        user_stats = User.objects.aggregate(
            total_students=Count('id', filter=Q(role='student', is_active=True)),
            total_teachers=Count('id', filter=Q(role='teacher', is_active=True)),
        )
        course_stats = Course.objects.aggregate(
            total_courses=Count('id'),
            published_courses=Count('id', filter=Q(is_published=True)),
        )
        payment_stats = Payment.objects.aggregate(
            total_payments=Count('id'),
            total_revenue=Sum('amount', filter=Q(status='completed')),
        )
        total_revenue = payment_stats['total_revenue'] or 0

        recent_students = User.objects.filter(role='student').order_by('-created_at')[:5]
        recent_teachers = User.objects.filter(role='teacher').order_by('-created_at')[:5]

        data = {
            'total_students': user_stats['total_students'],
            'total_teachers': user_stats['total_teachers'],
            'total_courses': course_stats['total_courses'],
            'published_courses': course_stats['published_courses'],
            'total_enrollments': Enrollment.objects.filter(is_active=True).count(),
            'total_quizzes': Quiz.objects.count(),
            'total_quiz_attempts': QuizAttempt.objects.count(),
            'total_lessons': Lesson.objects.count(),
            'total_payments': payment_stats['total_payments'],
            'total_revenue': str(total_revenue),
            'total_live_classes': LiveClass.objects.count(),
            'total_announcements': Announcement.objects.count(),
            'recent_students': AdminUserListSerializer(recent_students, many=True).data,
            'recent_teachers': AdminUserListSerializer(recent_teachers, many=True).data,
        }

        return Response({
            'success': True,
            'data': data,
        })


# ═══════════════════════════════════════════════════════════════
# TEACHER MANAGEMENT
# ═══════════════════════════════════════════════════════════════

class AdminTeacherListView(generics.ListAPIView):
    """
    GET /api/v1/admin/teachers/
    List all teachers with search & filter support.
    """
    serializer_class = AdminUserListSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['name', 'email', 'teacher_id']
    ordering_fields = ['name', 'email', 'created_at', 'last_login']
    ordering = ['-created_at']

    def get_queryset(self):
        qs = User.objects.filter(role='teacher')
        is_active = self.request.query_params.get('is_active')
        if is_active is not None:
            qs = qs.filter(is_active=is_active.lower() == 'true')
        return qs

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        return Response({
            'success': True,
            'count': self.get_queryset().count(),
            'data': response.data,
        })


class AdminTeacherCreateView(generics.CreateAPIView):
    """
    POST /api/v1/admin/teachers/create/
    Admin creates a new teacher account.
    """
    serializer_class = AdminCreateTeacherSerializer
    permission_classes = [IsAuthenticated, IsAdmin]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()

        # Send welcome email
        try:
            from apps.emails.tasks import send_welcome_email_task
            send_welcome_email_task.delay(str(user.id))
        except Exception:
            pass

        return Response({
            'success': True,
            'message': f'Teacher account created successfully. Teacher ID: {user.teacher_id}',
            'data': AdminUserDetailSerializer(user).data,
        }, status=status.HTTP_201_CREATED)


class AdminTeacherDetailView(generics.RetrieveAPIView):
    """
    GET /api/v1/admin/teachers/<id>/
    View full details of a teacher.
    """
    serializer_class = AdminUserDetailSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    lookup_field = 'id'

    def get_queryset(self):
        return User.objects.filter(role='teacher')

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()
        return Response({
            'success': True,
            'data': AdminUserDetailSerializer(instance).data,
        })


class AdminTeacherUpdateView(generics.UpdateAPIView):
    """
    PUT/PATCH /api/v1/admin/teachers/<id>/update/
    Admin updates a teacher's profile.
    """
    serializer_class = AdminUpdateUserSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    lookup_field = 'id'

    def get_queryset(self):
        return User.objects.filter(role='teacher')

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({
            'success': True,
            'message': 'Teacher profile updated successfully.',
            'data': AdminUserDetailSerializer(instance).data,
        })


class AdminTeacherDeactivateView(APIView):
    """
    POST /api/v1/admin/teachers/<id>/deactivate/
    Deactivate or reactivate a teacher account.
    """
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request, id):
        try:
            teacher = User.objects.get(id=id, role='teacher')
        except User.DoesNotExist:
            return Response({
                'success': False,
                'message': 'Teacher not found.',
            }, status=status.HTTP_404_NOT_FOUND)

        teacher.is_active = not teacher.is_active
        teacher.save(update_fields=['is_active', 'updated_at'])

        action = 'activated' if teacher.is_active else 'deactivated'
        return Response({
            'success': True,
            'message': f'Teacher account {action} successfully.',
            'data': {'is_active': teacher.is_active},
        })


class AdminTeacherResetPasswordView(APIView):
    """
    POST /api/v1/admin/teachers/<id>/reset-password/
    Admin resets a teacher's password.
    """
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request, id):
        try:
            teacher = User.objects.get(id=id, role='teacher')
        except User.DoesNotExist:
            return Response({
                'success': False,
                'message': 'Teacher not found.',
            }, status=status.HTTP_404_NOT_FOUND)

        serializer = AdminResetPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        teacher.set_password(serializer.validated_data['new_password'])
        teacher.save()

        return Response({
            'success': True,
            'message': 'Teacher password reset successfully.',
        })


class AdminTeacherSendAnnouncementView(APIView):
    """
    POST /api/v1/admin/teachers/<id>/send-announcement/
    Send a personal announcement to a specific teacher.
    Body: { title, content, priority? }
    """
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request, id):
        try:
            teacher = User.objects.get(id=id, role='teacher')
        except User.DoesNotExist:
            return Response({
                'success': False,
                'error': {'message': 'Teacher not found.'},
            }, status=status.HTTP_404_NOT_FOUND)

        title = request.data.get('title', '').strip()
        content = request.data.get('content', '').strip()
        priority = request.data.get('priority', 'high')

        if not title or not content:
            return Response({
                'success': False,
                'error': {'message': 'Title and content are required.'},
            }, status=status.HTTP_400_BAD_REQUEST)

        announcement = Announcement.objects.create(
            title=title,
            content=content,
            priority=priority,
            target_audience='teachers',
            target_student=teacher,
            created_by_admin=True,
            teacher=None,
        )

        # Send in-app notification
        try:
            from apps.notifications.utils import create_notification
            from apps.notifications.models import Notification

            create_notification(
                user=teacher,
                title=f"📩 Personal Message: {title}",
                body=content[:100] + ('...' if len(content) > 100 else ''),
                notification_type=Notification.TypeChoices.ANNOUNCEMENT,
                data={'announcement_id': str(announcement.id), 'personal': True}
            )
        except Exception as e:
            logger.warning("Personal announcement notification failed: %s", e)

        return Response({
            'success': True,
            'message': f'Personal announcement sent to {teacher.name}.',
        }, status=status.HTTP_201_CREATED)


# ═══════════════════════════════════════════════════════════════
# STUDENT MANAGEMENT
# ═══════════════════════════════════════════════════════════════

class AdminStudentListView(generics.ListAPIView):
    """
    GET /api/v1/admin/students/
    List all students with search & filter support.
    """
    serializer_class = AdminUserListSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['name', 'email', 'student_id']
    ordering_fields = ['name', 'email', 'created_at', 'last_login']
    ordering = ['-created_at']

    def get_queryset(self):
        qs = User.objects.filter(role='student')
        is_active = self.request.query_params.get('is_active')
        if is_active is not None:
            qs = qs.filter(is_active=is_active.lower() == 'true')
        return qs

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        return Response({
            'success': True,
            'count': self.get_queryset().count(),
            'data': response.data,
        })


class AdminStudentCreateView(generics.CreateAPIView):
    """
    POST /api/v1/admin/students/create/
    Admin creates a new student account.
    """
    serializer_class = AdminCreateStudentSerializer
    permission_classes = [IsAuthenticated, IsAdmin]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()

        # Send welcome email
        try:
            from apps.emails.tasks import send_welcome_email_task
            send_welcome_email_task.delay(str(user.id))
        except Exception:
            pass

        return Response({
            'success': True,
            'message': f'Student account created successfully. Student ID: {user.student_id}',
            'data': AdminUserDetailSerializer(user).data,
        }, status=status.HTTP_201_CREATED)


class AdminStudentDetailView(generics.RetrieveAPIView):
    """
    GET /api/v1/admin/students/<id>/
    View full details of a student.
    """
    serializer_class = AdminUserDetailSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    lookup_field = 'id'

    def get_queryset(self):
        return User.objects.filter(role='student')

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()
        return Response({
            'success': True,
            'data': AdminUserDetailSerializer(instance).data,
        })


class AdminStudentUpdateView(generics.UpdateAPIView):
    """
    PUT/PATCH /api/v1/admin/students/<id>/update/
    Admin updates a student's profile.
    """
    serializer_class = AdminUpdateUserSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    lookup_field = 'id'

    def get_queryset(self):
        return User.objects.filter(role='student')

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({
            'success': True,
            'message': 'Student profile updated successfully.',
            'data': AdminUserDetailSerializer(instance).data,
        })


class AdminStudentDeactivateView(APIView):
    """
    POST /api/v1/admin/students/<id>/deactivate/
    Deactivate or reactivate a student account.
    """
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request, id):
        try:
            student = User.objects.get(id=id, role='student')
        except User.DoesNotExist:
            return Response({
                'success': False,
                'message': 'Student not found.',
            }, status=status.HTTP_404_NOT_FOUND)

        student.is_active = not student.is_active
        student.save(update_fields=['is_active', 'updated_at'])

        action = 'activated' if student.is_active else 'deactivated'
        return Response({
            'success': True,
            'message': f'Student account {action} successfully.',
            'data': {'is_active': student.is_active},
        })


class AdminStudentResetPasswordView(APIView):
    """
    POST /api/v1/admin/students/<id>/reset-password/
    Admin resets a student's password.
    """
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request, id):
        try:
            student = User.objects.get(id=id, role='student')
        except User.DoesNotExist:
            return Response({
                'success': False,
                'message': 'Student not found.',
            }, status=status.HTTP_404_NOT_FOUND)

        serializer = AdminResetPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        student.set_password(serializer.validated_data['new_password'])
        student.save()

        return Response({
            'success': True,
            'message': 'Student password reset successfully.',
        })


class AdminStudentSendAnnouncementView(APIView):
    """
    POST /api/v1/admin/students/<id>/send-announcement/
    Send a personal announcement to a specific student.
    Body: { title, content, priority? }
    """
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request, id):
        try:
            student = User.objects.get(id=id, role='student')
        except User.DoesNotExist:
            return Response({
                'success': False,
                'error': {'message': 'Student not found.'},
            }, status=status.HTTP_404_NOT_FOUND)

        title = request.data.get('title', '').strip()
        content = request.data.get('content', '').strip()
        priority = request.data.get('priority', 'high')

        if not title or not content:
            return Response({
                'success': False,
                'error': {'message': 'Title and content are required.'},
            }, status=status.HTTP_400_BAD_REQUEST)

        announcement = Announcement.objects.create(
            title=title,
            content=content,
            priority=priority,
            target_audience='students',
            target_student=student,
            created_by_admin=True,
            teacher=None,
        )

        # Send in-app notification
        try:
            from apps.notifications.utils import create_notification
            from apps.notifications.models import Notification

            create_notification(
                user=student,
                title=f"📩 Personal Message: {title}",
                body=content[:100] + ('...' if len(content) > 100 else ''),
                notification_type=Notification.TypeChoices.ANNOUNCEMENT,
                data={'announcement_id': str(announcement.id), 'personal': True}
            )
        except Exception as e:
            logger.warning("Personal announcement notification failed: %s", e)

        return Response({
            'success': True,
            'message': f'Personal announcement sent to {student.name}.',
        }, status=status.HTTP_201_CREATED)


# ═══════════════════════════════════════════════════════════════
# COURSE OVERVIEW (Read-Only for Admin)
# ═══════════════════════════════════════════════════════════════

class AdminCourseListView(generics.ListAPIView):
    """
    GET /api/v1/admin/courses/
    List all courses on the platform.
    """
    serializer_class = AdminCourseListSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['title', 'teacher__name', 'category']
    ordering_fields = ['title', 'created_at', 'price']
    ordering = ['-created_at']

    def get_queryset(self):
        qs = (
            Course.objects.select_related('teacher')
            .annotate(
                _student_count=Count('enrollments', filter=Q(enrollments__is_active=True), distinct=True),
                _lesson_count=Count('lessons', filter=Q(lessons__is_deleted=False), distinct=True),
                _quiz_count=Count('quizzes', distinct=True),
            )
            .all()
        )
        is_published = self.request.query_params.get('is_published')
        if is_published is not None:
            qs = qs.filter(is_published=is_published.lower() == 'true')
        category = self.request.query_params.get('category')
        if category:
            qs = qs.filter(category=category)
        return qs


class AdminCourseDetailView(generics.RetrieveAPIView):
    """
    GET /api/v1/admin/courses/<id>/
    View full details of a course.
    """
    serializer_class = AdminCourseDetailSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    lookup_field = 'id'
    queryset = (
        Course.objects.select_related('teacher')
        .annotate(
            _student_count=Count('enrollments', filter=Q(enrollments__is_active=True), distinct=True),
            _lesson_count=Count('lessons', filter=Q(lessons__is_deleted=False), distinct=True),
            _quiz_count=Count('quizzes', distinct=True),
        )
        .all()
    )

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()
        return Response({
            'success': True,
            'data': AdminCourseDetailSerializer(instance).data,
        })


class AdminCourseTogglePublishView(APIView):
    """
    POST /api/v1/admin/courses/<id>/toggle-publish/
    Admin can publish or unpublish any course.
    """
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request, id):
        try:
            course = Course.objects.get(id=id)
        except Course.DoesNotExist:
            return Response({
                'success': False,
                'message': 'Course not found.',
            }, status=status.HTTP_404_NOT_FOUND)

        course.is_published = not course.is_published
        course.save(update_fields=['is_published', 'updated_at'])

        action = 'published' if course.is_published else 'unpublished'
        return Response({
            'success': True,
            'message': f'Course {action} successfully.',
            'data': {'is_published': course.is_published},
        })


# ═══════════════════════════════════════════════════════════════
# ENROLLMENT OVERVIEW
# ═══════════════════════════════════════════════════════════════

class AdminEnrollmentListView(generics.ListAPIView):
    """
    GET /api/v1/admin/enrollments/
    List all enrollments on the platform.
    """
    serializer_class = AdminEnrollmentSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['student__name', 'student__email', 'course__title']
    ordering = ['-enrolled_at']

    def get_queryset(self):
        qs = Enrollment.objects.select_related('student', 'course', 'course__teacher').all()
        is_active = self.request.query_params.get('is_active')
        if is_active is not None:
            qs = qs.filter(is_active=is_active.lower() == 'true')
        return qs


# ═══════════════════════════════════════════════════════════════
# ATTENDANCE OVERVIEW
# ═══════════════════════════════════════════════════════════════

class AdminAttendanceListView(generics.ListAPIView):
    """
    GET /api/v1/admin/attendance/
    List all attendance sessions on the platform.
    """
    serializer_class = AdminAttendanceSessionSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['course__title', 'teacher__name']
    ordering = ['-date', '-start_time']

    def get_queryset(self):
        qs = (
            AttendanceSession.objects.select_related('course', 'teacher')
            .annotate(
                _total_records=Count('records', distinct=True),
                _present_count=Count('records', filter=Q(records__is_present=True), distinct=True),
            )
            .all()
        )
        course_id = self.request.query_params.get('course')
        if course_id:
            qs = qs.filter(course_id=course_id)
        return qs

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        return Response({
            'success': True,
            'count': self.get_queryset().count(),
            'data': response.data,
        })


class AdminAttendanceStudentSummaryView(APIView):
    """
    GET /api/v1/admin/attendance/students/
    Returns attendance summary for all students across all courses.
    Supports ?search= and ?course= query params.
    """
    permission_classes = [IsAuthenticated, IsAdmin]

    def get(self, request):
        from collections import defaultdict
        from apps.enrollments.models import Enrollment
        from django.db.models import Count, Q

        search = request.query_params.get('search', '')
        course_id = request.query_params.get('course', '')

        # Get all enrolled students
        students_qs = User.objects.filter(role='student', is_active=True)
        if search:
            students_qs = students_qs.filter(
                Q(name__icontains=search) | Q(email__icontains=search) | Q(student_id__icontains=search)
            )

        students = list(students_qs[:100])  # Cap at 100
        if not students:
            return Response({
                'success': True,
                'count': 0,
                'data': [],
            })

        student_ids = [s.id for s in students]

        # Get all active enrollments for these students upfront
        enrollments_qs = Enrollment.objects.filter(
            student_id__in=student_ids, is_active=True
        ).select_related('course')

        if course_id:
            enrollments_qs = enrollments_qs.filter(course_id=course_id)

        enrollments = list(enrollments_qs)

        # Group enrollments by student_id and collect course_ids
        student_enrollments = defaultdict(list)
        course_ids = set()
        for enrollment in enrollments:
            student_enrollments[enrollment.student_id].append(enrollment)
            course_ids.add(enrollment.course_id)

        # Pre-query session counts per course
        session_counts = {}
        if course_ids:
            session_counts_qs = (
                AttendanceSession.objects.filter(course_id__in=course_ids)
                .values('course_id')
                .annotate(total=Count('id'))
            )
            session_counts = {item['course_id']: item['total'] for item in session_counts_qs}

        # Pre-query student attendance per course: (student_id, course_id) -> (present_count, absent_count)
        course_attendance_map = {}
        if course_ids and student_ids:
            records_qs = (
                AttendanceRecord.objects.filter(
                    student_id__in=student_ids,
                    session__course_id__in=course_ids
                )
                .values('student_id', 'session__course_id')
                .annotate(
                    present_count=Count('id', filter=Q(is_present=True)),
                    absent_count=Count('id', filter=Q(is_present=False))
                )
            )
            for row in records_qs:
                key = (row['student_id'], row['session__course_id'])
                course_attendance_map[key] = (row['present_count'], row['absent_count'])

        # Pre-query overall student attendance records: student_id -> (overall_total, overall_present)
        overall_attendance_map = {}
        if student_ids:
            overall_qs = (
                AttendanceRecord.objects.filter(student_id__in=student_ids)
                .values('student_id')
                .annotate(
                    total=Count('id'),
                    present=Count('id', filter=Q(is_present=True))
                )
            )
            for row in overall_qs:
                overall_attendance_map[row['student_id']] = (row['total'], row['present'])

        result = []
        for student in students:
            student_enrolls = student_enrollments.get(student.id, [])
            courses_data = []

            for enrollment in student_enrolls:
                course = enrollment.course
                session_count = session_counts.get(course.id, 0)

                present_count, absent_count = course_attendance_map.get((student.id, course.id), (0, 0))
                recorded = present_count + absent_count
                percentage = round((present_count / recorded) * 100, 1) if recorded > 0 else 0

                courses_data.append({
                    'course_id': str(course.id),
                    'course_title': course.title,
                    'total_sessions': session_count,
                    'present': present_count,
                    'absent': absent_count,
                    'percentage': percentage,
                })

            overall_total, overall_present = overall_attendance_map.get(student.id, (0, 0))
            overall_pct = round((overall_present / overall_total) * 100, 1) if overall_total > 0 else 0

            result.append({
                'student_id': str(student.id),
                'student_uid': getattr(student, 'student_id', str(student.id)),
                'name': student.name,
                'email': student.email,
                'profile_image_url': student.profile_image_url if hasattr(student, 'profile_image_url') else '',
                'overall_percentage': overall_pct,
                'total_present': overall_present,
                'total_records': overall_total,
                'courses': courses_data,
            })

        # Sort by attendance percentage ascending (lowest first)
        result.sort(key=lambda x: x['overall_percentage'])

        return Response({
            'success': True,
            'count': len(result),
            'data': result,
        })


class AdminSendAttendanceAlertView(APIView):
    """
    POST /api/v1/admin/attendance/alert/
    Send an attendance alert notification to a specific student.
    Body: { student_id, message }
    """
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request):
        student_id = request.data.get('student_id')
        message = request.data.get('message', '')

        if not student_id:
            return Response({
                'success': False,
                'error': {'message': 'student_id is required.'}
            }, status=status.HTTP_400_BAD_REQUEST)

        try:
            student = User.objects.get(id=student_id, role='student')
        except User.DoesNotExist:
            return Response({
                'success': False,
                'error': {'message': 'Student not found.'}
            }, status=status.HTTP_404_NOT_FOUND)

        if not message:
            message = f"Your attendance is below the required threshold. Please ensure regular attendance to avoid academic penalties."

        try:
            from apps.notifications.utils import create_notification
            from apps.notifications.models import Notification

            create_notification(
                user=student,
                title="⚠️ Attendance Alert",
                body=message,
                notification_type=Notification.TypeChoices.SYSTEM,
                data={'type': 'attendance_alert', 'from': 'admin'}
            )
        except Exception as e:
            return Response({
                'success': False,
                'error': {'message': f'Failed to send notification: {str(e)}'}
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        return Response({
            'success': True,
            'message': f'Attendance alert sent to {student.name} successfully.',
        })


# ═══════════════════════════════════════════════════════════════
# QUIZ OVERVIEW
# ═══════════════════════════════════════════════════════════════

class AdminQuizListView(generics.ListAPIView):
    """
    GET /api/v1/admin/quizzes/
    List all quizzes on the platform.
    """
    serializer_class = AdminQuizSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['title', 'course__title']
    ordering = ['-created_at']

    def get_queryset(self):
        qs = (
            Quiz.objects.select_related('course')
            .annotate(
                _attempts_count=Count('attempts', distinct=True),
                _avg_score=Avg(
                    Case(
                        When(
                            attempts__total_questions__gt=0,
                            then=F('attempts__score') * 100.0 / F('attempts__total_questions'),
                        ),
                        output_field=FloatField(),
                    )
                ),
            )
            .all()
        )
        is_published = self.request.query_params.get('is_published')
        if is_published is not None:
            qs = qs.filter(is_published=is_published.lower() == 'true')
        return qs


# ═══════════════════════════════════════════════════════════════
# PAYMENT OVERVIEW
# ═══════════════════════════════════════════════════════════════

class AdminPaymentListView(generics.ListAPIView):
    """
    GET /api/v1/admin/payments/
    List all payment transactions.
    """
    serializer_class = AdminPaymentSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['student__name', 'student__email', 'course__title']
    ordering = ['-created_at']

    def get_queryset(self):
        qs = Payment.objects.select_related('student', 'course').all()
        payment_status = self.request.query_params.get('status')
        if payment_status:
            qs = qs.filter(status=payment_status)
        return qs


# ═══════════════════════════════════════════════════════════════
# ANNOUNCEMENTS OVERVIEW
# ═══════════════════════════════════════════════════════════════

class AdminAnnouncementListView(generics.ListAPIView):
    """
    GET /api/v1/admin/announcements/
    List all announcements on the platform.
    """
    serializer_class = AdminAnnouncementSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['title', 'teacher__name', 'course__title']
    ordering = ['-created_at']

    def get_queryset(self):
        return Announcement.objects.select_related('teacher', 'course').all()


class AdminAnnouncementCreateView(APIView):
    """
    POST /api/v1/admin/announcements/create/
    Admin creates an announcement targeted to students, teachers, or all.
    """
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request):
        serializer = AdminCreateAnnouncementSerializer(
            data=request.data, context={'request': request}
        )
        serializer.is_valid(raise_exception=True)
        announcement = serializer.save()

        # Send notifications to the targeted audience
        try:
            from apps.notifications.utils import bulk_create_notifications
            from apps.notifications.models import Notification

            title = f"Admin Announcement: {announcement.title}"
            body = announcement.content[:100] + ('...' if len(announcement.content) > 100 else '')
            data = {'announcement_id': str(announcement.id)}
            type_val = Notification.TypeChoices.ANNOUNCEMENT

            target = announcement.target_audience
            recipient_roles = []
            if target == 'students' or target == 'all':
                recipient_roles.append('student')
            if target == 'teachers' or target == 'all':
                recipient_roles.append('teacher')
            if target == 'parents' or target == 'all':
                recipient_roles.append('parent')

            if recipient_roles:
                recipients = User.objects.filter(role__in=recipient_roles, is_active=True).distinct()
                bulk_create_notifications(
                    users=recipients,
                    title=title,
                    body=body,
                    notification_type=type_val,
                    data=data
                )
        except Exception as e:
            logger.warning("Admin Announcement Notification Error: %s", e)

        return Response({
            'success': True,
            'message': f'Announcement sent to {announcement.get_target_audience_display()}.',
            'data': AdminAnnouncementSerializer(announcement).data,
        }, status=status.HTTP_201_CREATED)


# ═══════════════════════════════════════════════════════════════
# LIVE CLASSES OVERVIEW
# ═══════════════════════════════════════════════════════════════

class AdminLiveClassListView(generics.ListAPIView):
    """
    GET /api/v1/admin/live-classes/
    List all live classes on the platform.
    """
    serializer_class = AdminLiveClassSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['title', 'teacher__name']
    ordering = ['-scheduled_at']

    def get_queryset(self):
        qs = LiveClass.objects.select_related('teacher', 'course').all()
        live_status = self.request.query_params.get('status')
        if live_status:
            qs = qs.filter(status=live_status)
        return qs


# ═══════════════════════════════════════════════════════════════
# PREMIUM PLAN MANAGEMENT
# ═══════════════════════════════════════════════════════════════

from .models import PremiumPlan, SchoolSubscription
from .serializers import AdminPremiumPlanSerializer


class AdminPremiumPlanListView(APIView):
    """
    GET  /api/v1/admin/premium/
    POST /api/v1/admin/premium/init/  (auto-create 3 default tiers)
    """
    permission_classes = [IsAuthenticated, IsAdmin]

    def get(self, request):
        plans = PremiumPlan.objects.all().order_by('quarterly_price')
        
        # Also include current school subscription if any
        subscription = SchoolSubscription.objects.filter(is_active=True).first()
        active_plan_id = subscription.plan_id if subscription else None
        
        serializer = AdminPremiumPlanSerializer(plans, many=True)
        return Response({
            'success': True,
            'count': plans.count(),
            'active_plan_id': active_plan_id,
            'data': serializer.data,
        })


class AdminPremiumPlanInitView(APIView):
    """
    POST /api/v1/admin/premium/init/
    Auto-create the 3 default tiers if they don't exist.
    """
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request):
        defaults = [
            {
                'tier': 'custom',
                'name': 'MentiQ Custom',
                'description': 'Customized pricing and features tailored specifically for your large school network.',
                'quarterly_price': 0.00,
                'annual_price': 0.00,
                'max_courses': -1,
                'max_downloads': -1,
                'ai_tutor_access': True,
                'live_classes_access': True,
                'certificate_access': True,
                'priority_support': True,
                'analytics_access': True,
                'custom_features': ['Everything in Enterprise', 'Custom development integration', 'Multi-school support'],
                'color': '#10b981',
                'badge_text': 'Let\'s Talk',
                'is_popular': False,
            },
            {
                'tier': 'pro',
                'name': 'MentiQ Pro',
                'description': 'Unlock advanced features and accelerate your learning journey.',
                'quarterly_price': 1999.00,
                'annual_price': 4999.00,
                'max_courses': -1,
                'max_downloads': -1,
                'ai_tutor_access': True,
                'live_classes_access': True,
                'certificate_access': True,
                'priority_support': False,
                'analytics_access': True,
                'custom_features': [
                    'Unlimited courses', 'AI-powered tutoring',
                    'Live classes', 'Certificates', 'Advanced analytics',
                ],
                'color': '#7c3aed',
                'badge_text': 'Most Popular',
                'is_popular': True,
            },
            {
                'tier': 'enterprise',
                'name': 'MentiQ Enterprise',
                'description': 'Complete platform access with priority support for institutions.',
                'quarterly_price': 3999.00,
                'annual_price': 8999.00,
                'max_courses': -1,
                'max_downloads': -1,
                'ai_tutor_access': True,
                'live_classes_access': True,
                'certificate_access': True,
                'priority_support': True,
                'analytics_access': True,
                'custom_features': [
                    'Everything in Pro', 'Priority 24/7 support',
                    'Custom branding', 'API access', 'Team management',
                    'Dedicated account manager',
                ],
                'color': '#f59e0b',
                'badge_text': 'Best Value',
                'is_popular': False,
            },
        ]

        created = []
        for plan_data in defaults:
            tier = plan_data['tier']
            if 'price' in plan_data:
                del plan_data['price']
            obj, was_created = PremiumPlan.objects.get_or_create(
                tier=tier, defaults=plan_data
            )
            if was_created:
                created.append(tier)

        plans = PremiumPlan.objects.all().order_by('quarterly_price')
        return Response({
            'success': True,
            'message': f'Initialized {len(created)} plans.' if created else 'All plans already exist.',
            'created': created,
            'data': AdminPremiumPlanSerializer(plans, many=True).data,
        }, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


class AdminPremiumPlanSubscribeView(APIView):
    """
    POST /api/v1/admin/premium/<id>/subscribe/
    Marks the given premium plan as the active plan for the school.
    """
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request, id):
        try:
            plan = PremiumPlan.objects.get(id=id)
        except PremiumPlan.DoesNotExist:
            return Response({'success': False, 'message': 'Plan not found.'}, status=404)
            
        billing_cycle = request.data.get('billing_cycle', 'annual')
        
        # Deactivate current subscriptions
        SchoolSubscription.objects.update(is_active=False)
        
        # Create new subscription
        from datetime import timedelta
        from django.utils import timezone
        
        end_date = timezone.now() + timedelta(days=365) if billing_cycle == 'annual' else timezone.now() + timedelta(days=90)
        
        subscription = SchoolSubscription.objects.create(
            plan=plan,
            billing_cycle=billing_cycle,
            is_active=True,
            end_date=end_date
        )
        
        return Response({
            'success': True,
            'message': f'Successfully subscribed your school to {plan.name}!'
        })


class AdminPremiumPlanDetailView(APIView):
    """
    GET    /api/v1/admin/premium/<id>/
    PUT    /api/v1/admin/premium/<id>/
    """
    permission_classes = [IsAuthenticated, IsAdmin]

    def get_object(self, id):
        try:
            return PremiumPlan.objects.get(id=id)
        except PremiumPlan.DoesNotExist:
            return None

    def get(self, request, id):
        plan = self.get_object(id)
        if not plan:
            return Response(
                {'success': False, 'message': 'Plan not found.'},
                status=status.HTTP_404_NOT_FOUND
            )
        return Response({
            'success': True,
            'data': AdminPremiumPlanSerializer(plan).data,
        })

    def put(self, request, id):
        plan = self.get_object(id)
        if not plan:
            return Response(
                {'success': False, 'message': 'Plan not found.'},
                status=status.HTTP_404_NOT_FOUND
            )
        serializer = AdminPremiumPlanSerializer(plan, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({
            'success': True,
            'message': f'{plan.name} updated successfully.',
            'data': AdminPremiumPlanSerializer(plan).data,
        })


# ═══════════════════════════════════════════════════════════════
# PARENT MANAGEMENT
# ═══════════════════════════════════════════════════════════════

class AdminParentListView(APIView):
    """
    GET /api/v1/admin/parents/
    Lists all parents and their linked children.
    """
    permission_classes = [IsAuthenticated, IsAdmin]

    def get(self, request):
        from apps.parents.models import ParentAccount
        parents = ParentAccount.objects.select_related('user').prefetch_related('children').all()
        data = []
        for p in parents:
            base_user = p.user
            data.append({
                'id': str(base_user.id),
                'parent_id': base_user.parent_id,
                'name': base_user.name,
                'email': base_user.email,
                'phone_number': base_user.phone_number,
                'is_active': base_user.is_active,
                'created_at': base_user.created_at,
                'children': [{
                    'id': str(c.id),
                    'name': c.name,
                    'student_id': c.student_id,
                    'email': c.email
                } for c in p.children.all()]
            })
        return Response({
            'success': True,
            'count': len(data),
            'data': data
        })


class AdminParentDetailView(APIView):
    """
    GET /api/v1/admin/parents/<id>/
    Returns full profile detail for a specific parent account.
    """
    permission_classes = [IsAuthenticated, IsAdmin]

    def get(self, request, id):
        from apps.parents.models import ParentAccount
        try:
            parent_account = ParentAccount.objects.select_related('user').prefetch_related('children').get(user__id=id)
        except ParentAccount.DoesNotExist:
            return Response({
                'success': False,
                'message': 'Parent not found.',
            }, status=status.HTTP_404_NOT_FOUND)

        u = parent_account.user
        data = {
            'id': str(u.id),
            'parent_id': u.parent_id,
            'name': u.name,
            'email': u.email,
            'phone_number': u.phone_number,
            'bio': getattr(u, 'bio', ''),
            'is_active': u.is_active,
            'is_email_verified': getattr(u, 'is_email_verified', False),
            'is_phone_verified': getattr(u, 'is_phone_verified', False),
            'last_login': u.last_login,
            'created_at': u.created_at,
            'role': 'parent',
            'profile_image_url': u.profile_image_url if hasattr(u, 'profile_image_url') else '',
            'profile_avatar': u.profile_avatar if hasattr(u, 'profile_avatar') else '',
            'children': [{
                'id': str(c.id),
                'name': c.name,
                'student_id': c.student_id,
                'email': c.email,
                'grade_level': getattr(c, 'grade_level', ''),
                'is_active': c.is_active,
            } for c in parent_account.children.all()]
        }
        return Response({'success': True, 'data': data})


class AdminParentDeactivateView(APIView):
    """
    POST /api/v1/admin/parents/<id>/deactivate/
    Toggle active status of a parent account.
    """
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request, id):
        try:
            parent = User.objects.get(id=id, role='parent')
        except User.DoesNotExist:
            return Response({
                'success': False,
                'message': 'Parent not found.',
            }, status=status.HTTP_404_NOT_FOUND)

        parent.is_active = not parent.is_active
        parent.save(update_fields=['is_active', 'updated_at'])

        action = 'activated' if parent.is_active else 'deactivated'
        return Response({
            'success': True,
            'message': f'Parent account {action} successfully.',
            'data': {'is_active': parent.is_active},
        })


class AdminParentCreateView(APIView):
    """
    POST /api/v1/admin/parents/create/
    Admin creates a parent account and optionally links to existing students.
    Body: { name, email, password, phone_number?, children?: [uuid, ...] }
    """
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request):
        serializer = AdminCreateParentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user, parent_account = serializer.save()

        children_data = [{
            'id': str(c.id),
            'name': c.name,
            'student_id': c.student_id,
            'email': c.email,
        } for c in parent_account.children.all()]

        return Response({
            'success': True,
            'message': f'Parent account for {user.name} created successfully.',
            'data': {
                'id': str(user.id),
                'name': user.name,
                'email': user.email,
                'parent_id': user.parent_id,
                'phone_number': user.phone_number,
                'is_active': user.is_active,
                'children': children_data,
                'created_at': user.created_at,
            }
        }, status=status.HTTP_201_CREATED)


class AdminStudentSearchView(APIView):
    """
    GET /api/v1/admin/students/search/?q=<name>
    Lightweight endpoint for searching students to link to a parent.
    """
    permission_classes = [IsAuthenticated, IsAdmin]

    def get(self, request):
        q = request.query_params.get('q', '').strip()
        students = User.objects.filter(role='student', is_active=True)
        if q:
            students = students.filter(
                Q(name__icontains=q) | Q(email__icontains=q) | Q(student_id__icontains=q)
            )
        data = [{
            'id': str(s.id),
            'name': s.name,
            'email': s.email,
            'student_id': s.student_id,
        } for s in students[:20]]
        return Response({'success': True, 'data': data})


class AdminParentUpdateView(generics.UpdateAPIView):
    """
    PUT/PATCH /api/v1/admin/parents/<id>/update/
    Admin updates a parent's profile.
    """
    serializer_class = AdminUpdateUserSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    lookup_field = 'id'

    def get_queryset(self):
        return User.objects.filter(role='parent')

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        serializer.save()

        # Return full detail including children to avoid UI inconsistencies
        from apps.parents.models import ParentAccount
        try:
            p_acc = ParentAccount.objects.prefetch_related('children').get(user=instance)
            children = [{
                'id': str(c.id),
                'name': c.name,
                'student_id': c.student_id,
                'email': c.email,
            } for c in p_acc.children.all()]
        except ParentAccount.DoesNotExist:
            children = []

        data = AdminUserDetailSerializer(instance).data
        data['children'] = children

        return Response({
            'success': True,
            'message': 'Parent profile updated successfully.',
            'data': data,
        })


class AdminParentResetPasswordView(APIView):
    """
    POST /api/v1/admin/parents/<id>/reset-password/
    Admin resets a parent's password.
    """
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request, id):
        try:
            parent = User.objects.get(id=id, role='parent')
        except User.DoesNotExist:
            return Response({
                'success': False,
                'message': 'Parent not found.',
            }, status=status.HTTP_404_NOT_FOUND)

        serializer = AdminResetPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        parent.set_password(serializer.validated_data['new_password'])
        parent.save()

        return Response({
            'success': True,
            'message': 'Parent password reset successfully.',
        })




