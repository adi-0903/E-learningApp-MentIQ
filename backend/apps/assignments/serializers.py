from rest_framework import serializers
from .models import Assignment, AssignmentSubmission


class AssignmentSubmissionSerializer(serializers.ModelSerializer):
    """Serializer for a student's submission record."""
    student_name = serializers.CharField(source='student.name', read_only=True)

    class Meta:
        model = AssignmentSubmission
        fields = [
            'id',
            'assignment',
            'student',
            'student_name',
            'content',
            'submission_url',
            'status',
            'score',
            'feedback',
            'submitted_at',
        ]
        read_only_fields = ['id', 'assignment', 'student', 'student_name', 'status', 'score', 'feedback', 'submitted_at']


class AssignmentSerializer(serializers.ModelSerializer):
    """Serializer returning assignment details along with the current student's status."""
    course_title = serializers.CharField(source='course.title', read_only=True)
    course_category = serializers.CharField(source='course.category', read_only=True)
    status = serializers.SerializerMethodField()
    is_submitted = serializers.SerializerMethodField()
    submission = serializers.SerializerMethodField()

    class Meta:
        model = Assignment
        fields = [
            'id',
            'course',
            'course_title',
            'course_category',
            'title',
            'description',
            'due_date',
            'max_points',
            'is_published',
            'status',
            'is_submitted',
            'submission',
            'created_at',
        ]
        read_only_fields = ['id', 'created_at', 'course_title', 'course_category', 'status', 'is_submitted', 'submission']

    def _get_submission(self, obj):
        submission_map = self.context.get('submission_map', {})
        return submission_map.get(obj.id)

    def get_is_submitted(self, obj):
        return self._get_submission(obj) is not None

    def get_status(self, obj):
        sub = self._get_submission(obj)
        return sub.status if sub else 'pending'

    def get_submission(self, obj):
        sub = self._get_submission(obj)
        if not sub:
            return None
        return {
            'id': str(sub.id),
            'content': sub.content,
            'submission_url': sub.submission_url,
            'status': sub.status,
            'score': sub.score,
            'feedback': sub.feedback,
            'submitted_at': sub.submitted_at,
        }
