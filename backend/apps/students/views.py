"""
Student-specific views.
All endpoints here are restricted to users with role='student'.
"""
import logging
from collections import defaultdict

from django.contrib.auth import get_user_model
from django.db import connection
from django.db.models import Avg, Count, ExpressionWrapper, F, FloatField, Q, Sum
from django.db.utils import DatabaseError
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.ai_tutor.models import FlashcardSession
from apps.analytics.models import UserActivityLog
from apps.core.pagination import StandardPagination
from apps.core.permissions import IsStudent
from apps.courses.models import Course
from apps.enrollments.models import Enrollment
from apps.lessons.models import Lesson
from apps.progress.models import CourseProgress, LessonProgress
from apps.quizzes.models import QuizAttempt

from apps.live_classes.models import SessionBooking, MentorMessage
from apps.attendance.models import AttendanceRecord, AttendanceSession
from .serializers import (
    StudentCourseSerializer,
    StudentDashboardSerializer,
    StudentProgressSummarySerializer,
    StudentQuizResultSerializer,
    TeacherMentorSerializer,
    StudentSessionBookingSerializer,
    MentorMessageSerializer,
)

User = get_user_model()


def _clamp(value, min_value=0.0, max_value=100.0):
    return max(min_value, min(max_value, value))


def _table_exists(table_name):
    try:
        return table_name in connection.introspection.table_names()
    except DatabaseError:
        return False


class StudentDashboardView(APIView):
    """
    GET /api/v1/students/dashboard/
    Returns aggregated dashboard data for the logged-in student.
    """
    permission_classes = [IsAuthenticated, IsStudent]

    def get(self, request):
        student = request.user

        # Fetch enrolled courses once with teacher and lesson counts
        enrolled_courses = list(
            Course.objects.filter(
                enrollments__student=student,
                enrollments__is_active=True,
                is_deleted=False,
            )
            .select_related('teacher')
            .annotate(_total_lessons=Count('lessons', filter=Q(lessons__is_deleted=False), distinct=True))
            .distinct()
            .order_by('-updated_at')
        )
        enrolled_ids = [c.id for c in enrolled_courses]
        enrolled_id_strs = {str(cid) for cid in enrolled_ids}
        total_enrolled = len(enrolled_courses)

        # Progress stats (single query)
        progress_rows = list(
            CourseProgress.objects.filter(student=student, course_id__in=enrolled_ids)
            .values('course_id', 'progress_percentage')
        )
        progress_map = {str(r['course_id']): float(r['progress_percentage'] or 0) for r in progress_rows}
        completed = sum(1 for r in progress_rows if float(r['progress_percentage'] or 0) >= 100.0)
        in_progress = max(0, total_enrolled - completed)
        overall = (sum(progress_map.values()) / len(progress_rows)) if progress_rows else 0.0

        # Lesson stats (single grouped query when enrolled, or simple count)
        completed_lessons_map = {
            str(row['lesson__course_id']): int(row['completed'])
            for row in LessonProgress.objects.filter(
                student=student, completed=True, lesson__course_id__in=enrolled_ids
            ).values('lesson__course_id').annotate(completed=Count('id'))
        } if enrolled_ids else {}
        total_lessons_completed = sum(completed_lessons_map.values()) if enrolled_ids else LessonProgress.objects.filter(
            student=student, completed=True
        ).count()

        # Quiz stats (single aggregated query)
        quiz_agg = QuizAttempt.objects.filter(student=student).aggregate(
            total=Count('id'),
            unique=Count('quiz', distinct=True),
            avg=Avg('score'),
        )
        total_quizzes = quiz_agg['total'] or 0
        unique_quizzes = quiz_agg['unique'] or 0
        avg_score = quiz_agg['avg'] or 0.0

        # Attendance stats (single aggregated query for overall + single grouped query per course)
        att_agg = AttendanceRecord.objects.filter(student=student).aggregate(
            total=Count('id'),
            present=Count('id', filter=Q(is_present=True)),
        )
        total_attendance = att_agg['total'] or 0
        present_count = att_agg['present'] or 0
        attendance_percentage = round((present_count / total_attendance) * 100, 1) if total_attendance > 0 else 0.0

        course_attendance_map = {
            str(row['session__course_id']): row
            for row in AttendanceRecord.objects.filter(
                student=student,
                session__course_id__in=enrolled_ids,
            ).values('session__course_id').annotate(
                total=Count('id'),
                present=Count('id', filter=Q(is_present=True)),
            )
        } if enrolled_ids else {}

        course_attendance_stats = []
        for course in enrolled_courses:
            stats = course_attendance_map.get(str(course.id))
            c_total = stats['total'] if stats else 0
            c_present = stats['present'] if stats else 0
            c_percentage = round((c_present / c_total) * 100, 1) if c_total > 0 else 0.0

            course_attendance_stats.append({
                'id': str(course.id),
                'title': course.title,
                'total': c_total,
                'present': c_present,
                'percentage': c_percentage,
            })

        recent_courses = enrolled_courses[:5]
        serializer_ctx = {
            'request': request,
            'completed_lessons_map': completed_lessons_map,
            'progress_map': progress_map,
            'enrolled_ids': enrolled_id_strs,
        }

        data = {
            'total_enrolled_courses': total_enrolled,
            'completed_courses': completed,
            'in_progress_courses': in_progress,
            'total_quizzes_taken': total_quizzes,
            'unique_quizzes_count': unique_quizzes,
            'average_quiz_score': round(avg_score, 1),
            'total_lessons_completed': total_lessons_completed,
            'total_attendance_marked': total_attendance,
            'total_present': present_count,
            'attendance_percentage': attendance_percentage,
            'course_attendance': course_attendance_stats,
            'recent_courses': StudentCourseSerializer(
                recent_courses, many=True, context=serializer_ctx
            ).data,
            'overall_progress': round(overall, 1),
        }

        return Response({'success': True, 'data': data})


class StudentKnowledgeGraphView(APIView):
    """
    GET /api/v1/students/knowledge-graph/
    Returns live course mastery nodes + inferred prerequisite edges for the student.
    """
    permission_classes = [IsAuthenticated, IsStudent]

    LEVEL_ORDER = {
        'beginner': 1,
        'all_levels': 2,
        'intermediate': 3,
        'advanced': 4,
    }

    def _build_edges(self, nodes):
        categorized_nodes = defaultdict(list)
        for node in nodes:
            categorized_nodes[node['category']].append(node)

        edge_set = set()
        edges = []

        for category_nodes in categorized_nodes.values():
            if len(category_nodes) < 2:
                continue

            ordered_nodes = sorted(
                category_nodes,
                key=lambda n: (self.LEVEL_ORDER.get(n['level'], 2), n['label'].lower()),
            )

            for idx in range(1, len(ordered_nodes)):
                source_id = ordered_nodes[idx - 1]['id']
                target_id = ordered_nodes[idx]['id']
                edge_key = (source_id, target_id)
                if edge_key in edge_set:
                    continue

                edge_set.add(edge_key)
                edges.append({
                    'source': source_id,
                    'target': target_id,
                    'relation': 'prerequisite',
                })

        return edges

    def _apply_layout(self, nodes, edges):
        if not nodes:
            return []

        node_map = {node['id']: node for node in nodes}

        if not edges:
            ordered_ids = sorted(node_map.keys(), key=lambda n_id: node_map[n_id]['label'].lower())
            columns = min(4, max(1, len(ordered_ids)))
            rows = (len(ordered_ids) + columns - 1) // columns

            for idx, node_id in enumerate(ordered_ids):
                row = idx // columns
                col = idx % columns
                x = 12.0 if columns == 1 else 12.0 + (col * (76.0 / (columns - 1)))
                y = 50.0 if rows == 1 else 20.0 + (row * (60.0 / (rows - 1)))
                node_map[node_id]['x'] = round(x, 2)
                node_map[node_id]['y'] = round(y, 2)

            return [node_map[node['id']] for node in nodes]

        adjacency = defaultdict(list)
        incoming_counts = {node_id: 0 for node_id in node_map.keys()}

        for edge in edges:
            source = edge['source']
            target = edge['target']
            if source not in node_map or target not in node_map or source == target:
                continue
            adjacency[source].append(target)
            incoming_counts[target] += 1

        levels = {node_id: 0 for node_id in node_map.keys()}
        queue = [node_id for node_id, in_degree in incoming_counts.items() if in_degree == 0]
        visited = set()

        while queue:
            current_id = queue.pop(0)
            visited.add(current_id)

            for neighbor_id in adjacency[current_id]:
                levels[neighbor_id] = max(levels[neighbor_id], levels[current_id] + 1)
                incoming_counts[neighbor_id] -= 1
                if incoming_counts[neighbor_id] == 0:
                    queue.append(neighbor_id)

        for node_id in node_map.keys():
            if node_id not in visited:
                levels[node_id] = 0

        max_level = max(levels.values()) if levels else 0
        level_buckets = defaultdict(list)
        for node_id, level in levels.items():
            level_buckets[level].append(node_id)

        for level, node_ids in level_buckets.items():
            node_ids.sort(key=lambda n_id: node_map[n_id]['label'].lower())
            x = 12.0 if max_level == 0 else 12.0 + (level * (76.0 / max_level))
            count = len(node_ids)

            for idx, node_id in enumerate(node_ids, start=1):
                y = (idx * (100.0 / (count + 1)))
                node_map[node_id]['x'] = round(x, 2)
                node_map[node_id]['y'] = round(_clamp(y, 10.0, 90.0), 2)

        return [node_map[node['id']] for node in nodes]

    def build_graph_payload(self, student):
        enrolled_courses = Course.objects.filter(
            enrollments__student=student,
            enrollments__is_active=True,
            is_deleted=False,
        ).distinct().order_by('category', 'created_at')
        course_ids = list(enrolled_courses.values_list('id', flat=True))

        progress_map = {
            str(row['course_id']): float(row['progress_percentage'])
            for row in CourseProgress.objects.filter(
                student=student,
                course_id__in=course_ids,
            ).values('course_id', 'progress_percentage')
        }

        total_lessons_map = {
            str(row['course']): int(row['total'])
            for row in Lesson.objects.filter(
                course_id__in=course_ids,
                is_deleted=False,
            ).values('course').annotate(total=Count('id'))
        }

        completed_lessons_map = {
            str(row['lesson__course']): int(row['completed'])
            for row in LessonProgress.objects.filter(
                student=student,
                completed=True,
                lesson__course_id__in=course_ids,
            ).values('lesson__course').annotate(completed=Count('id'))
        }

        percentage_expression = ExpressionWrapper(
            100.0 * F('score') / F('total_questions'),
            output_field=FloatField(),
        )

        course_quiz_stats = {
            str(row['quiz__course']): {
                'average_percentage': float(row['avg_percentage']) if row['avg_percentage'] is not None else None,
                'attempt_count': int(row['attempt_count']),
            }
            for row in QuizAttempt.objects.filter(
                student=student,
                quiz__course_id__in=course_ids,
                total_questions__gt=0,
            ).values('quiz__course').annotate(
                avg_percentage=Avg(percentage_expression),
                attempt_count=Count('id'),
            )
        }

        nodes = []
        for course in enrolled_courses:
            course_id = str(course.id)
            total_lessons = total_lessons_map.get(course_id, 0)
            completed_lessons = completed_lessons_map.get(course_id, 0)

            progress_percentage = progress_map.get(course_id)
            if progress_percentage is None:
                if total_lessons > 0:
                    progress_percentage = (completed_lessons / total_lessons) * 100.0
                else:
                    progress_percentage = 0.0

            quiz_stats = course_quiz_stats.get(course_id, {})
            quiz_average = quiz_stats.get('average_percentage')
            quiz_attempts = quiz_stats.get('attempt_count', 0)

            if quiz_average is None:
                mastery = progress_percentage
            else:
                mastery = (progress_percentage * 0.6) + (quiz_average * 0.4)

            level_rank = self.LEVEL_ORDER.get(course.level, 2)
            importance = 1
            if total_lessons >= 4:
                importance += 1
            if total_lessons >= 8:
                importance += 1
            if level_rank >= 3:
                importance += 1
            if quiz_attempts >= 3:
                importance += 1

            nodes.append({
                'id': course_id,
                'label': course.title,
                'mastery': round(_clamp(mastery), 1),
                'importance': min(5, max(1, importance)),
                'category': course.category,
                'level': course.level,
                'progress_percentage': round(_clamp(progress_percentage), 1),
                'quiz_average': round(quiz_average, 1) if quiz_average is not None else None,
            })

        edges = self._build_edges(nodes)
        positioned_nodes = self._apply_layout(nodes, edges)

        overall_quiz_accuracy = QuizAttempt.objects.filter(
            student=student,
            total_questions__gt=0,
        ).aggregate(avg=Avg(percentage_expression))['avg'] or 0.0

        lesson_time_seconds = LessonProgress.objects.filter(
            student=student,
            lesson__course_id__in=course_ids,
        ).aggregate(total=Sum('time_spent'))['total'] or 0

        quiz_time_seconds = QuizAttempt.objects.filter(
            student=student,
            quiz__course_id__in=course_ids,
        ).aggregate(total=Sum('time_taken'))['total'] or 0

        # Accurate course study time (Lessons + Quizzes) for the enrolled courses
        total_time_seconds = lesson_time_seconds + quiz_time_seconds
        warnings = []

        decks_generated = 0
        cards_generated = 0
        if _table_exists(FlashcardSession._meta.db_table):
            try:
                flashcard_qs = FlashcardSession.objects.filter(student=student)
                decks_generated = flashcard_qs.count()
                cards_generated = flashcard_qs.aggregate(total=Sum('cards_generated'))['total'] or 0
            except DatabaseError:
                warnings.append('flashcard_sessions_unavailable')
        else:
            warnings.append('flashcard_sessions_unavailable')

        expected_cards = max(20, len(positioned_nodes) * 20)
        flashcards_performance = (cards_generated / expected_cards) * 100 if cards_generated else 0.0

        doubts_asked = 0
        if _table_exists(SessionBooking._meta.db_table):
            try:
                doubts_asked = SessionBooking.objects.filter(student=student).count()
            except DatabaseError:
                warnings.append('session_bookings_unavailable')
        else:
            warnings.append('session_bookings_unavailable')

        data = {
            'nodes': positioned_nodes,
            'edges': edges,
            'signals': {
                'quiz_accuracy': round(_clamp(overall_quiz_accuracy), 1),
                'time_spent_hours': round(total_time_seconds / 3600.0, 1),
                'flashcards_performance': round(_clamp(flashcards_performance), 1),
                'flashcards_generated': decks_generated,
                'doubts_asked': doubts_asked,
            },
            'meta': {
                'node_count': len(positioned_nodes),
                'edge_count': len(edges),
                'source': 'live_backend',
                'warnings': warnings,
            }
        }

        return data

    def get(self, request):
        data = self.build_graph_payload(request.user)
        return Response({'success': True, 'data': data})


class StudentEnrolledCoursesView(generics.ListAPIView):
    """
    GET /api/v1/students/courses/
    Lists all courses the student is enrolled in with progress.
    """
    serializer_class = StudentCourseSerializer
    permission_classes = [IsAuthenticated, IsStudent]
    pagination_class = StandardPagination

    def get_queryset(self):
        enrolled_ids = Enrollment.objects.filter(
            student=self.request.user, is_active=True
        ).values_list('course_id', flat=True)
        return (
            Course.objects.filter(id__in=enrolled_ids)
            .select_related('teacher')
            .annotate(_total_lessons=Count('lessons', filter=Q(lessons__is_deleted=False), distinct=True))
        )

    def _with_course_context(self, courses_page):
        ctx = self.get_serializer_context()
        course_ids = [c.id for c in courses_page]
        if not course_ids:
            return ctx
        student = self.request.user
        ctx['enrolled_ids'] = {str(cid) for cid in course_ids}
        ctx['completed_lessons_map'] = {
            str(r['lesson__course_id']): int(r['completed'])
            for r in LessonProgress.objects.filter(
                student=student, completed=True, lesson__course_id__in=course_ids
            ).values('lesson__course_id').annotate(completed=Count('id'))
        }
        ctx['progress_map'] = {
            str(r['course_id']): float(r['progress_percentage'] or 0)
            for r in CourseProgress.objects.filter(
                student=student, course_id__in=course_ids
            ).values('course_id', 'progress_percentage')
        }
        return ctx

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = self.get_serializer_class()(page, many=True, context=self._with_course_context(page))
            return self.get_paginated_response(serializer.data)
        items = list(queryset)
        serializer = self.get_serializer_class()(items, many=True, context=self._with_course_context(items))
        return Response({'success': True, 'data': serializer.data})


class StudentTeachersView(generics.ListAPIView):
    """
    GET /api/v1/students/my-teachers/
    Lists all teachers of the courses the student is enrolled in.
    """
    serializer_class = TeacherMentorSerializer
    permission_classes = [IsAuthenticated, IsStudent]

    def get_queryset(self):
        enrolled_course_ids = Enrollment.objects.filter(
            student=self.request.user, is_active=True
        ).values_list('course_id', flat=True)
        
        teacher_ids = Course.objects.filter(id__in=enrolled_course_ids).values_list('teacher_id', flat=True)
        return User.objects.filter(id__in=teacher_ids, role='teacher', is_active=True)

    def list(self, request, *args, **kwargs):
        queryset = self.get_queryset()
        serializer = self.get_serializer(queryset, many=True)
        data = serializer.data

        # Inject Personal AI Mentor at the top
        ai_mentor = {
            'id': 'ai-mentor',
            'name': 'MentIQ AI Mentor',
            'role': 'Advanced AI Assistant',
            'bio': 'I am available 24/7 to help you with any doubts.',
            'expertise': ['Any Subject', 'Code Debugging', 'Concept Explanation'],
            'availability': 'Available 24/7',
            'rating': 5.0,
            'reviews': '10k+',
            'image': '/Logo.png',
            'phone_number': '+1 (800) MentIQ-AI',
            'subject': 'All Subjects',
            'is_ai': True
        }

        # Mark human teachers
        for mentor in data:
            mentor['is_ai'] = False

        data.insert(0, ai_mentor)

        return Response({'success': True, 'data': data})


class StudentProgressView(APIView):
    """
    GET /api/v1/students/progress/
    Returns progress summary for all enrolled courses.
    """
    permission_classes = [IsAuthenticated, IsStudent]

    def get(self, request):
        student = request.user
        enrolled_ids = Enrollment.objects.filter(
            student=student, is_active=True
        ).values_list('course_id', flat=True)

        courses = Course.objects.filter(id__in=enrolled_ids)
        progress_data = []

        for course in courses:
            total_lessons = course.lessons.count()
            completed_lessons = LessonProgress.objects.filter(
                student=student, lesson__course=course, completed=True
            ).count()

            progress_pct = 0
            if total_lessons > 0:
                progress_pct = round((completed_lessons / total_lessons) * 100, 1)

            # Course progress record
            cp, _ = CourseProgress.objects.get_or_create(
                student=student, course=course,
                defaults={'progress_percentage': progress_pct}
            )

            # Quiz average for this course
            quiz_avg = QuizAttempt.objects.filter(
                student=student, quiz__course=course
            ).aggregate(avg=Avg('score'))['avg']

            progress_data.append({
                'course_id': course.id,
                'course_title': course.title,
                'total_lessons': total_lessons,
                'completed_lessons': completed_lessons,
                'progress_percentage': progress_pct,
                'last_accessed': cp.updated_at,
                'quiz_average': round(quiz_avg, 1) if quiz_avg else None,
            })

        return Response({'success': True, 'data': progress_data})


class StudentQuizHistoryView(generics.ListAPIView):
    """
    GET /api/v1/students/quiz-history/
    Lists all quiz attempts by the student.
    """
    serializer_class = StudentQuizResultSerializer
    permission_classes = [IsAuthenticated, IsStudent]
    pagination_class = StandardPagination

    def get_queryset(self):
        return QuizAttempt.objects.filter(
            student=self.request.user
        ).select_related('quiz', 'quiz__course').order_by('-completed_at')


class StudentBrowseCoursesView(generics.ListAPIView):
    """
    GET /api/v1/students/browse/
    Browse all available courses with search & filter.
    """
    serializer_class = StudentCourseSerializer
    permission_classes = [IsAuthenticated, IsStudent]
    pagination_class = StandardPagination

    def get_queryset(self):
        user = self.request.user
        queryset = Course.objects.filter(
            is_published=True, is_deleted=False
        ).select_related('teacher')

        # Filter by grade_level for students if they have one assigned
        if user.grade_level:
            queryset = queryset.filter(grade_level=user.grade_level)

        # Search
        search = self.request.query_params.get('search', '')
        if search:
            queryset = queryset.filter(
                Q(title__icontains=search) |
                Q(description__icontains=search) |
                Q(category__icontains=search)
            )

        # Filter by category
        category = self.request.query_params.get('category', '')
        if category:
            queryset = queryset.filter(category__iexact=category)

        # Filter by level
        level = self.request.query_params.get('level', '')
        if level:
            queryset = queryset.filter(level__iexact=level)

        # Sorting
        sort = self.request.query_params.get('sort', '-created_at')
        allowed_sorts = ['created_at', '-created_at', 'title', '-title']
        if sort in allowed_sorts:
            queryset = queryset.order_by(sort)

        return queryset
class StudentSessionBookingCreateView(generics.CreateAPIView):
    """
    POST /api/v1/students/book-session/
    Allows students to book a 1:1 session with a teacher.
    """
    serializer_class = StudentSessionBookingSerializer
    permission_classes = [IsAuthenticated, IsStudent]

    def perform_create(self, serializer):
        serializer.save(student=self.request.user)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        booking = serializer.instance

        # 🔔 Notify TEACHER about the new session booking
        try:
            from apps.notifications.utils import create_notification
            from apps.notifications.models import Notification
            
            create_notification(
                user=booking.teacher,
                title=f"New Session Request: {booking.student.name}",
                body=f"A student has requested a 1:1 session on {booking.date} regarding: {booking.topic[:50]}...",
                notification_type=Notification.TypeChoices.SYSTEM,
                data={'booking_id': str(booking.id), 'type': 'booking'}
            )
        except Exception as e:
            logging.getLogger(__name__).warning("Booking Notification Failure: %s", e)

        return Response({
            'success': True, 
            'message': 'Session booked successfully.',
            'data': serializer.data
        }, status=status.HTTP_201_CREATED)


class StudentMessageTeacherView(generics.CreateAPIView):
    """
    POST /api/v1/students/messages/send/
    Allows students to send a message to a teacher.
    """
    serializer_class = MentorMessageSerializer
    permission_classes = [IsAuthenticated, IsStudent]

    def perform_create(self, serializer):
        msg = serializer.save(sender=self.request.user)
        
        # 🔔 Notify TEACHER
        try:
            from apps.notifications.utils import create_notification
            from apps.notifications.models import Notification
            
            create_notification(
                user=msg.receiver,
                title=f"New Message from {msg.sender.name}",
                body=msg.message[:100],
                notification_type=Notification.TypeChoices.MESSAGE,
                data={'sender_id': str(msg.sender.id), 'type': 'direct_message'}
            )
        except Exception as e:
            logging.getLogger(__name__).warning("Message Notification Failure: %s", e)

class StudentMessageHistoryView(generics.ListAPIView):
    """
    GET /api/v1/students/messages/history/<uuid:teacher_id>/
    Returns message history between student and teacher.
    """
    serializer_class = MentorMessageSerializer
    permission_classes = [IsAuthenticated, IsStudent]

    def get_queryset(self):
        teacher_id = self.kwargs.get('teacher_id')
        student = self.request.user
        return MentorMessage.objects.filter(
            (Q(sender=student) & Q(receiver_id=teacher_id)) |
            (Q(sender_id=teacher_id) & Q(receiver=student))
        ).order_by('created_at')


class StudentProgressAnalyticsView(APIView):
    """
    GET /api/v1/students/progress-analytics/?timeframe=6m|3m|1y
    Returns aggregated real student analytics and monthly time-series points.
    """
    permission_classes = [IsAuthenticated, IsStudent]

    def get(self, request):
        from datetime import timedelta
        from django.utils import timezone
        from apps.payments.entitlements import require_feature_response

        denied = require_feature_response(request.user, 'analytics_access')
        if denied is not None:
            return denied

        student = request.user
        timeframe = (request.query_params.get('timeframe') or '6m').lower()
        month_count = 3 if timeframe == '3m' else 12 if timeframe == '1y' else 6

        enrolled_ids = list(
            Enrollment.objects.filter(student=student, is_active=True).values_list('course_id', flat=True)
        )

        progress_rows = list(
            CourseProgress.objects.filter(student=student, course_id__in=enrolled_ids)
            .values('course_id', 'progress_percentage')
        ) if enrolled_ids else []
        progress_map = {r['course_id']: float(r['progress_percentage'] or 0.0) for r in progress_rows}

        overall_progress = (
            round(sum(progress_map.get(cid, 0.0) for cid in enrolled_ids) / len(enrolled_ids), 1)
            if enrolled_ids else 0.0
        )
        courses_done = sum(1 for pct in progress_map.values() if pct >= 100.0)

        lesson_seconds = (
            LessonProgress.objects.filter(student=student).aggregate(total=Sum('time_spent'))['total'] or 0
        )
        quiz_rows = list(
            QuizAttempt.objects.filter(student=student)
            .values('score', 'total_questions', 'time_taken', 'completed_at')
        )
        quiz_seconds = sum((r['time_taken'] or 0) for r in quiz_rows)
        learning_hours = round((lesson_seconds + quiz_seconds) / 3600.0, 1)

        pct_scores = [
            (r['score'] / r['total_questions']) * 100.0
            for r in quiz_rows
            if r.get('total_questions')
        ]
        quiz_accuracy = round(sum(pct_scores) / len(pct_scores), 1) if pct_scores else 0.0

        # Build calendar-month buckets ending with current month
        now = timezone.now()
        buckets = []
        year = now.year
        month = now.month
        for _ in range(month_count):
            buckets.append((year, month))
            month -= 1
            if month == 0:
                month = 12
                year -= 1
        buckets.reverse()

        total_enrolled_lessons = (
            Lesson.objects.filter(course_id__in=enrolled_ids, is_deleted=False).count()
            if enrolled_ids else 0
        )
        completed_lessons = list(
            LessonProgress.objects.filter(
                student=student,
                completed=True,
                lesson__course_id__in=enrolled_ids,
            ).values('completed_at', 'updated_at', 'time_spent')
        ) if enrolled_ids else []

        import calendar
        series = []
        for b_year, b_month in buckets:
            last_day = calendar.monthrange(b_year, b_month)[1]
            # Quiz accuracy inside this month
            month_quiz_pcts = [
                (r['score'] / r['total_questions']) * 100.0
                for r in quiz_rows
                if r.get('total_questions') and r.get('completed_at')
                and r['completed_at'].year == b_year and r['completed_at'].month == b_month
            ]
            # Cumulative lessons completed on or before end of this month
            cum_completed = 0
            month_lessons_done = 0
            for lp in completed_lessons:
                ts = lp.get('completed_at') or lp.get('updated_at')
                if not ts:
                    continue
                if (ts.year, ts.month) <= (b_year, b_month):
                    cum_completed += 1
                if (ts.year, ts.month) == (b_year, b_month):
                    month_lessons_done += 1

            cum_progress_pct = (
                round((cum_completed / total_enrolled_lessons) * 100.0, 1)
                if total_enrolled_lessons > 0 else 0.0
            )
            if month_quiz_pcts:
                value = round(sum(month_quiz_pcts) / len(month_quiz_pcts))
            elif month_lessons_done > 0 or cum_completed > 0:
                value = round(cum_progress_pct)
            else:
                value = 0

            series.append({
                'label': f"{calendar.month_abbr[b_month]}",
                'year': b_year,
                'month': b_month,
                'value': value,
                'completed_lessons': month_lessons_done,
                'quiz_accuracy': round(sum(month_quiz_pcts) / len(month_quiz_pcts), 1) if month_quiz_pcts else None,
            })

        return Response({
            'success': True,
            'data': {
                'timeframe': timeframe if timeframe in ('3m', '6m', '1y') else '6m',
                'overall_progress': overall_progress,
                'courses_done': courses_done,
                'total_courses': len(enrolled_ids),
                'learning_hours': learning_hours,
                'quiz_accuracy': quiz_accuracy,
                'series': series,
            },
        })
