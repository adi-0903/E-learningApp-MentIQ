"""
Student-specific serializers.
Handles student dashboard, enrolled courses, progress, and student-facing data.
"""
from django.contrib.auth import get_user_model
from rest_framework import serializers

from apps.courses.models import Course
from apps.enrollments.models import Enrollment
from apps.progress.models import CourseProgress, LessonProgress
from apps.quizzes.models import QuizAttempt
from apps.live_classes.models import SessionBooking, MentorMessage

User = get_user_model()


class TeacherMentorSerializer(serializers.ModelSerializer):
    """Serializer for the Doubts Page to show enrolled teachers."""
    expertise = serializers.SerializerMethodField()
    availability = serializers.SerializerMethodField()
    rating = serializers.SerializerMethodField()
    reviews = serializers.SerializerMethodField()
    image = serializers.SerializerMethodField()
    subject = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'name', 'role', 'bio', 'expertise', 
            'availability', 'rating', 'reviews', 'image',
            'phone_number', 'subject'
        ]

    def get_subject(self, obj):
        titles = obj.courses.filter(is_deleted=False).values_list('title', flat=True).distinct()
        if titles:
            return ", ".join(list(titles)[:2])
        return "General Subject"

    def get_expertise(self, obj):
        # Could be tied to course categories, defaulting to bio or generic for now.
        if obj.bio:
            return [cat.strip() for cat in obj.bio.split(',')[:3] if cat]
        return ['Course Instructor']

    def get_availability(self, obj):
        return 'Available 9AM - 5PM'

    def get_rating(self, obj):
        return 4.8  # Default mockup rating or calculated later

    def get_reviews(self, obj):
        return '150+'  # Default mockup reviews

    def get_image(self, obj):
        request = self.context.get('request')
        if obj.profile_image:
            return request.build_absolute_uri(obj.profile_image.url) if request else obj.profile_image.url
        return 'https://i.pravatar.cc/150?u=' + str(obj.id)


class StudentCourseSerializer(serializers.ModelSerializer):
    """Course data as seen by a student (with progress info)."""
    teacher_name = serializers.CharField(source='teacher.name', read_only=True)
    total_lessons = serializers.SerializerMethodField()
    completed_lessons = serializers.SerializerMethodField()
    progress_percentage = serializers.SerializerMethodField()
    is_enrolled = serializers.SerializerMethodField()

    class Meta:
        model = Course
        fields = [
            'id', 'title', 'description', 'category', 'level',
            'cover_image', 'duration', 'teacher_name',
            'total_lessons', 'completed_lessons', 'progress_percentage',
            'is_enrolled', 'created_at',
        ]

    def get_total_lessons(self, obj):
        if hasattr(obj, '_total_lessons'):
            return int(obj._total_lessons or 0)
        return obj.lessons.filter(is_deleted=False).count()

    def get_completed_lessons(self, obj):
        completed_map = self.context.get('completed_lessons_map')
        if completed_map is not None:
            return int(completed_map.get(str(obj.id), 0))
        user = self.context.get('request')
        if user and hasattr(user, 'user'):
            user = user.user
            return LessonProgress.objects.filter(
                student=user, lesson__course=obj, completed=True
            ).count()
        return 0

    def get_progress_percentage(self, obj):
        progress_map = self.context.get('progress_map')
        if progress_map is not None:
            return progress_map.get(str(obj.id), 0)
        user = self.context.get('request')
        if user and hasattr(user, 'user'):
            user = user.user
            try:
                progress = CourseProgress.objects.get(student=user, course=obj)
                return progress.progress_percentage
            except CourseProgress.DoesNotExist:
                return 0
        return 0

    def get_is_enrolled(self, obj):
        enrolled_ids = self.context.get('enrolled_ids')
        if enrolled_ids is not None:
            return str(obj.id) in enrolled_ids
        user = self.context.get('request')
        if user and hasattr(user, 'user'):
            user = user.user
            return Enrollment.objects.filter(
                student=user, course=obj, is_active=True
            ).exists()
        return False


class StudentDashboardSerializer(serializers.Serializer):
    """Aggregated data for the student dashboard."""
    total_enrolled_courses = serializers.IntegerField()
    completed_courses = serializers.IntegerField()
    in_progress_courses = serializers.IntegerField()
    total_quizzes_taken = serializers.IntegerField()
    average_quiz_score = serializers.FloatField()
    total_lessons_completed = serializers.IntegerField()
    recent_courses = StudentCourseSerializer(many=True)
    overall_progress = serializers.FloatField()


class StudentProgressSummarySerializer(serializers.Serializer):
    """Overall progress summary for a student."""
    course_id = serializers.UUIDField()
    course_title = serializers.CharField()
    total_lessons = serializers.IntegerField()
    completed_lessons = serializers.IntegerField()
    progress_percentage = serializers.FloatField()
    last_accessed = serializers.DateTimeField()
    quiz_average = serializers.FloatField(allow_null=True)


class StudentQuizResultSerializer(serializers.ModelSerializer):
    """Quiz results as seen by the student."""
    quiz_title = serializers.CharField(source='quiz.title', read_only=True)
    course_title = serializers.CharField(source='quiz.course.title', read_only=True)
    percentage = serializers.SerializerMethodField()

    class Meta:
        model = QuizAttempt
        fields = [
            'id', 'quiz_title', 'course_title', 'score',
            'total_questions', 'percentage', 'completed_at',
        ]

    def get_percentage(self, obj):
        if obj.total_questions > 0:
            return round((obj.score / obj.total_questions) * 100, 1)
        return 0


class StudentSessionBookingSerializer(serializers.ModelSerializer):
    """Serializer for students to book a session."""
    class Meta:
        model = SessionBooking
        fields = ['id', 'teacher', 'date', 'time', 'topic', 'status', 'created_at']
        read_only_fields = ['id', 'status', 'created_at']


class MentorMessageSerializer(serializers.ModelSerializer):
    """Messages between students and mentors."""
    sender_name = serializers.CharField(source='sender.name', read_only=True)
    receiver_name = serializers.CharField(source='receiver.name', read_only=True)

    class Meta:
        model = MentorMessage
        fields = ['id', 'sender', 'sender_name', 'receiver', 'receiver_name', 'message', 'is_read', 'created_at']
        read_only_fields = ['id', 'sender', 'is_read', 'created_at']
