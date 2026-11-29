from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.courses.models import Course
from apps.enrollments.models import Enrollment

from .models import Assignment, AssignmentSubmission
from .serializers import AssignmentSerializer


class AssignmentListCreateView(generics.ListCreateAPIView):
    """
    GET  /api/v1/assignments/  - List assignments for enrolled courses (or teacher's own courses)
    POST /api/v1/assignments/  - Teacher/Admin creates an assignment for a course
    """
    serializer_class = AssignmentSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        user = self.request.user
        base_qs = Assignment.objects.select_related('course')
        if getattr(user, 'role', None) == 'admin' or getattr(user, 'is_superuser', False):
            return base_qs.all()
        if getattr(user, 'role', None) == 'teacher':
            return base_qs.filter(course__teacher=user)
        enrolled_course_ids = Enrollment.objects.filter(
            student=user,
            is_active=True,
        ).values_list('course_id', flat=True)
        return base_qs.filter(course_id__in=enrolled_course_ids, is_published=True)

    def list(self, request, *args, **kwargs):
        if getattr(request.user, 'role', 'student') == 'student':
            from apps.payments.entitlements import require_feature_response
            denied = require_feature_response(request.user, 'assignments_access')
            if denied is not None:
                return denied

        assignments = list(self.get_queryset())
        assignment_ids = [a.id for a in assignments]
        submissions = (
            AssignmentSubmission.objects.filter(
                student=request.user,
                assignment_id__in=assignment_ids,
            )
            if assignment_ids
            else []
        )
        submission_map = {sub.assignment_id: sub for sub in submissions}
        serializer = self.get_serializer(
            assignments,
            many=True,
            context={**self.get_serializer_context(), 'submission_map': submission_map},
        )
        return Response({'success': True, 'data': serializer.data})

    def create(self, request, *args, **kwargs):
        user = request.user
        if getattr(user, 'role', None) not in ('teacher', 'admin') and not getattr(user, 'is_superuser', False):
            return Response(
                {'success': False, 'message': 'Only teachers or admins can create assignments.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        course_id = request.data.get('course')
        course = get_object_or_404(Course, id=course_id, is_deleted=False)
        if getattr(user, 'role', None) == 'teacher' and course.teacher_id != user.id:
            return Response(
                {'success': False, 'message': 'You can only add assignments to your own courses.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        assignment = serializer.save(created_by=user)
        out = self.get_serializer(assignment, context={**self.get_serializer_context(), 'submission_map': {}})
        return Response({'success': True, 'data': out.data}, status=status.HTTP_201_CREATED)


class AssignmentSubmitView(APIView):
    """POST /api/v1/assignments/<uuid:pk>/submit/ - Submit or update student work."""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        if getattr(request.user, 'role', 'student') == 'student':
            from apps.payments.entitlements import require_feature_response
            denied = require_feature_response(request.user, 'assignments_access')
            if denied is not None:
                return denied

        assignment = get_object_or_404(Assignment.objects.select_related('course'), id=pk, is_published=True)
        user = request.user

        is_enrolled = Enrollment.objects.filter(
            student=user,
            course=assignment.course,
            is_active=True,
        ).exists()
        if not is_enrolled and getattr(user, 'role', None) not in ('teacher', 'admin'):
            return Response(
                {'success': False, 'message': 'You must be enrolled in this course to submit the assignment.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        content = (request.data.get('content') or '').strip()
        submission_url = (request.data.get('submission_url') or '').strip()
        if not content and not submission_url:
            return Response(
                {'success': False, 'message': 'Provide a written answer or submission link.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        submission, _ = AssignmentSubmission.objects.update_or_create(
            assignment=assignment,
            student=user,
            defaults={
                'content': content,
                'submission_url': submission_url,
                'status': AssignmentSubmission.StatusChoices.SUBMITTED,
            },
        )
        serializer = AssignmentSerializer(
            assignment,
            context={'request': request, 'submission_map': {assignment.id: submission}},
        )
        return Response({'success': True, 'data': serializer.data}, status=status.HTTP_200_OK)
