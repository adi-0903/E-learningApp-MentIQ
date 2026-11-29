"""
Live class views - Create, start, end, join, leave, chat.
"""
import logging
import os
from django.conf import settings
from django.db.models import Q
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

logger = logging.getLogger(__name__)

from apps.core.pagination import StandardPagination
from apps.core.permissions import IsStudent, IsTeacher

from apps.enrollments.models import Enrollment
from apps.notifications.utils import create_notification
from apps.notifications.models import Notification
from apps.quizzes.models import Quiz, QuizAttempt
from apps.live_classes.models import SessionBooking
from apps.users.models import User
from .models import Attendance, LiveClass, LiveClassChat, LiveClassParticipant
from .serializers import (
    AttendanceSerializer,
    LiveClassChatSerializer,
    LiveClassCreateSerializer,
    LiveClassDetailSerializer,
    LiveClassListSerializer,
    LiveClassParticipantSerializer,
)


class LiveClassListCreateView(generics.ListCreateAPIView):
    """
    GET  /api/v1/live-classes/       - List live classes
    POST /api/v1/live-classes/       - Create (teacher only)
    """
    permission_classes = [IsAuthenticated]
    pagination_class = StandardPagination

    def get_serializer_class(self):
        if self.request.method == 'POST':
            return LiveClassCreateSerializer
        return LiveClassListSerializer

    def get_queryset(self):
        queryset = LiveClass.objects.select_related('teacher', 'course')
        user = self.request.user

        if user.role == 'teacher':
            queryset = queryset.filter(teacher=user)
        elif user.role == 'student':
            from apps.payments.entitlements import get_user_entitlements

            entitlements = get_user_entitlements(user)
            allowed_statuses = (
                ['scheduled', 'live', 'ended']
                if entitlements.get('live_classes_access')
                else ['ended']
            )
            queryset = queryset.filter(
                status__in=allowed_statuses
            ).filter(
                Q(course__isnull=True)
                | Q(course__enrollments__student=user, course__enrollments__is_active=True)
            ).distinct()
        elif user.role != 'admin':
            return LiveClass.objects.none()

        status_filter = self.request.query_params.get('status')
        if status_filter:
            queryset = queryset.filter(status=status_filter)

        return queryset

    def create(self, request, *args, **kwargs):
        if request.user.role != 'teacher':
            return Response(
                {'success': False, 'error': {'message': 'Only teachers can create live classes.'}},
                status=status.HTTP_403_FORBIDDEN,
            )
        serializer = LiveClassCreateSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        live_class = serializer.save()

        # 🔔 Notify enrolled students about the scheduled class
        try:
            from apps.notifications.utils import bulk_create_notifications
            from apps.notifications.models import Notification
            from apps.users.models import User

            if live_class.course:
                students = User.objects.filter(
                    enrollments__course=live_class.course,
                    enrollments__is_active=True
                ).distinct()

                title = f"Live Class Scheduled: {live_class.title}"
                body = f"Get ready! A new live session is scheduled in {live_class.course.title}."
                data = {
                    'course_id': str(live_class.course.id),
                    'live_class_id': str(live_class.id),
                    'type': 'live_class'
                }

                bulk_create_notifications(
                    students,
                    title=title,
                    body=body,
                    notification_type=Notification.TypeChoices.LIVE_CLASS,
                    data=data,
                )
        except Exception as e:
            logger.warning("Live Class Scheduled Notification Failure: %s", e)

        return Response({
            'success': True,
            'message': 'Live class created.',
            'data': LiveClassDetailSerializer(live_class).data,
        }, status=status.HTTP_201_CREATED)


class LiveClassDetailView(generics.RetrieveUpdateDestroyAPIView):
    """GET/PUT/DELETE /api/v1/live-classes/<id>/"""
    serializer_class = LiveClassDetailSerializer
    permission_classes = [IsAuthenticated]
    lookup_field = 'id'

    def get_queryset(self):
        return LiveClass.objects.select_related('teacher', 'course')

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()
        user = request.user
        if getattr(user, 'role', None) == 'student':
            from apps.payments.entitlements import get_user_entitlements, require_feature_response

            if not get_user_entitlements(user).get('live_classes_access') and instance.status != 'ended':
                denied = require_feature_response(
                    user,
                    'live_classes_access',
                    'Live lectures are not available on your current plan. You can only access recorded lectures.',
                )
                if denied is not None:
                    return denied

        if instance.teacher != user and getattr(user, 'role', None) != 'admin':
            if instance.course and not Enrollment.objects.filter(
                student=user, course=instance.course, is_active=True
            ).exists():
                return Response(
                    {'success': False, 'error': {'message': 'You must be enrolled in this course.'}},
                    status=status.HTTP_403_FORBIDDEN,
                )
        return Response({'success': True, 'data': LiveClassDetailSerializer(instance).data})

    def update(self, request, *args, **kwargs):
        instance = self.get_object()
        if instance.teacher != request.user and getattr(request.user, 'role', None) != 'admin':
            return Response(
                {'success': False, 'error': {'message': 'Only the host teacher can update this live class.'}},
                status=status.HTTP_403_FORBIDDEN,
            )
        return super().update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        if instance.teacher != request.user and getattr(request.user, 'role', None) != 'admin':
            return Response(
                {'success': False, 'error': {'message': 'Only the host teacher can delete this live class.'}},
                status=status.HTTP_403_FORBIDDEN,
            )
        instance.delete()
        return Response({'success': True, 'message': 'Live class deleted successfully.'})


class StartLiveClassView(APIView):
    """POST /api/v1/live-classes/<id>/start/ - Teacher starts the class."""
    permission_classes = [IsAuthenticated, IsTeacher]

    def post(self, request, id):
        try:
            live_class = LiveClass.objects.get(id=id, teacher=request.user)
        except LiveClass.DoesNotExist:
            return Response({'success': False, 'error': {'message': 'Not found.'}}, status=404)

        live_class.status = 'live'
        live_class.started_at = timezone.now()
        live_class.save()

        # 🚀 Notify enrolled students that class is LIVE NOW
        try:
            from apps.notifications.utils import bulk_create_notifications
            from apps.notifications.models import Notification
            from apps.users.models import User

            if live_class.course:
                students = User.objects.filter(
                    enrollments__course=live_class.course,
                    enrollments__is_active=True
                ).distinct()

                title = f"🔴 Live Now: {live_class.title}"
                body = f"Class has started in {live_class.course.title}. Click to join now!"
                data = {
                    'course_id': str(live_class.course.id),
                    'live_class_id': str(live_class.id),
                    'type': 'live_class',
                    'action': 'join'
                }

                bulk_create_notifications(
                    students,
                    title=title,
                    body=body,
                    notification_type=Notification.TypeChoices.LIVE_CLASS,
                    data=data,
                )
        except Exception as e:
            logger.warning("Live Class Started Notification Failure: %s", e)

        # Jitsi doesn't require server-side token generation for free public rooms
        # But we return the necessary config for the frontend to embed the jitsi frame

        return Response({
            'success': True,
            'message': 'Live class started.',
            'data': {
                'room_name': live_class.channel_name,
                'jitsi_domain': settings.JITSI_DOMAIN,
                'is_class_host': True,
                'meeting_url': f"{live_class.jitsi_room_url}#config.fileRecordingsEnabled=true",
            }
        })


class EndLiveClassView(APIView):
    """POST /api/v1/live-classes/<id>/end/ - Teacher ends the class."""
    permission_classes = [IsAuthenticated, IsTeacher]

    def post(self, request, id):
        try:
            live_class = LiveClass.objects.get(id=id, teacher=request.user)
        except LiveClass.DoesNotExist:
            return Response({'success': False, 'error': {'message': 'Not found.'}}, status=404)

        live_class.status = 'ended'
        live_class.ended_at = timezone.now()
        live_class.save()

        # Mark all participants as left
        LiveClassParticipant.objects.filter(
            live_class=live_class, left_at__isnull=True
        ).update(left_at=timezone.now())

        return Response({'success': True, 'message': 'Live class ended.'})


class JoinLiveClassView(APIView):
    """POST /api/v1/live-classes/<id>/join/ - Student joins the class."""
    permission_classes = [IsAuthenticated]

    def post(self, request, id):
        try:
            live_class = LiveClass.objects.select_related('course').get(id=id, status='live')
        except LiveClass.DoesNotExist:
            return Response({'success': False, 'error': {'message': 'Class not live.'}}, status=404)

        if live_class.teacher != request.user and getattr(request.user, 'role', None) != 'admin':
            from apps.payments.entitlements import require_feature_response
            denied = require_feature_response(request.user, 'live_classes_access')
            if denied is not None:
                return denied

            if live_class.course and not Enrollment.objects.filter(
                student=request.user, course=live_class.course, is_active=True
            ).exists():
                return Response(
                    {'success': False, 'error': {'message': 'You must be enrolled in this course to join.'}},
                    status=status.HTTP_403_FORBIDDEN,
                )

        # Check capacity
        if live_class.participant_count >= live_class.max_participants:
            return Response(
                {'success': False, 'error': {'message': 'Class is full.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        participant, created = LiveClassParticipant.objects.get_or_create(
            live_class=live_class,
            user=request.user,
            defaults={'joined_at': timezone.now()},
        )
        if not created and participant.left_at:
            participant.left_at = None
            participant.save()

        # Jitsi Logic
        return Response({
            'success': True,
            'message': 'Joined live class.',
            'data': {
                'room_name': live_class.channel_name,
                'jitsi_domain': settings.JITSI_DOMAIN,
                'is_class_host': False,
                'meeting_url': live_class.jitsi_room_url,
            }
        })


class LeaveLiveClassView(APIView):
    """POST /api/v1/live-classes/<id>/leave/"""
    permission_classes = [IsAuthenticated]

    def post(self, request, id):
        try:
            participant = LiveClassParticipant.objects.get(
                live_class_id=id, user=request.user, left_at__isnull=True
            )
        except LiveClassParticipant.DoesNotExist:
            return Response({'success': False, 'error': {'message': 'Not in this class.'}}, status=404)

        participant.left_at = timezone.now()
        participant.save()
        return Response({'success': True, 'message': 'Left live class.'})


class LiveClassParticipantsView(generics.ListAPIView):
    """GET /api/v1/live-classes/<id>/participants/"""
    serializer_class = LiveClassParticipantSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return LiveClassParticipant.objects.filter(
            live_class_id=self.kwargs['id']
        ).select_related('user')


class LiveClassChatView(APIView):
    """
    GET  /api/v1/live-classes/<id>/chat/ - Get chat history
    POST /api/v1/live-classes/<id>/chat/ - Send a message
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, id):
        messages = LiveClassChat.objects.filter(
            live_class_id=id
        ).select_related('user').order_by('timestamp')[:200]
        serializer = LiveClassChatSerializer(messages, many=True)
        return Response({'success': True, 'data': serializer.data})

    def post(self, request, id):
        message_text = request.data.get('message', '').strip()
        if not message_text:
            return Response(
                {'success': False, 'error': {'message': 'Message cannot be empty.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        msg = LiveClassChat.objects.create(
            live_class_id=id,
            user=request.user,
            message=message_text,
        )
        return Response({
            'success': True,
            'data': LiveClassChatSerializer(msg).data,
        }, status=status.HTTP_201_CREATED)


class LiveClassAttendanceView(APIView):
    """
    GET  /api/v1/live-classes/<id>/attendance/ - Get attendance list
    POST /api/v1/live-classes/<id>/attendance/ - Bulk mark attendance
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, id):
        try:
            live_class = LiveClass.objects.get(id=id)
        except LiveClass.DoesNotExist:
            return Response({'success': False, 'error': {'message': 'Not found.'}}, status=404)

        # Check if user is teacher of this class or student enrolled in the course
        if request.user.role == 'teacher' and live_class.teacher != request.user:
             return Response({'success': False, 'error': {'message': 'Forbidden.'}}, status=403)

        # Get existing attendance
        attendance_records = Attendance.objects.filter(live_class=live_class).select_related('student')
        
        if request.user.role == 'student':
            # Students only see their own attendance
            record = attendance_records.filter(student=request.user).first()
            return Response({
                'success': True,
                'data': AttendanceSerializer(record).data if record else None
            })

        # Teacher View: 
        # If class linked to course, show all enrolled students merged with records
        if live_class.course:
            enrolled_students = Enrollment.objects.filter(course=live_class.course, is_active=True).select_related('student')
            records_dict = {str(r.student_id): r for r in attendance_records}
            
            data = []
            for enrollment in enrolled_students:
                student = enrollment.student
                record = records_dict.get(str(student.id))
                data.append({
                    'student': student.id,
                    'student_name': student.name,
                    'student_id': student.student_id, # User custom ID
                    'is_present': record.is_present if record else False,
                    'marked_at': record.marked_at if record else None
                })
            return Response({'success': True, 'data': data})

        # Fallback for classes without a assigned course
        serializer = AttendanceSerializer(attendance_records, many=True)
        return Response({'success': True, 'data': serializer.data})

    def post(self, request, id):
        if request.user.role != 'teacher':
             return Response({'success': False, 'error': {'message': 'Only teachers can mark attendance.'}}, status=403)
             
        try:
            live_class = LiveClass.objects.get(id=id, teacher=request.user)
        except LiveClass.DoesNotExist:
            return Response({'success': False, 'error': {'message': 'Not found.'}}, status=404)

        attendance_data = request.data.get('attendance', []) # List of {student_id: int, is_present: bool}
        
        results = []
        for item in attendance_data:
            student_id = item.get('student_id')
            is_present = item.get('is_present', False)
            
            if not student_id: continue
            
            record, created = Attendance.objects.update_or_create(
                live_class=live_class,
                student_id=student_id,
                defaults={'is_present': is_present}
            )
            results.append(AttendanceSerializer(record).data)

        return Response({
            'success': True,
            'message': 'Attendance updated.',
            'data': results
        })


class UploadRecordingView(APIView):
    """POST /api/v1/live-classes/<id>/upload-recording/ - Teacher uploads a recording."""
    permission_classes = [IsAuthenticated, IsTeacher]

    def post(self, request, id):
        try:
            live_class = LiveClass.objects.get(id=id, teacher=request.user)
        except LiveClass.DoesNotExist:
            return Response({'success': False, 'error': {'message': 'Not found.'}}, status=404)

        recording_file = request.FILES.get('recording')
        if not recording_file:
            return Response({'success': False, 'error': {'message': 'No recording file provided.'}}, status=400)

        allowed_exts = {'.webm', '.mp4', '.mkv', '.mov', '.avi'}
        ext = os.path.splitext(recording_file.name or '')[1].lower()
        if ext not in allowed_exts:
            return Response(
                {'success': False, 'error': {'message': 'Unsupported video format.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if getattr(recording_file, 'size', 0) > getattr(settings, 'MAX_UPLOAD_SIZE', 104857600):
            return Response(
                {'success': False, 'error': {'message': 'Recording file exceeds maximum upload size.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        from django.core.files.storage import default_storage
        file_path = f"recordings/{live_class.channel_name}/{recording_file.name}"
        saved_path = default_storage.save(file_path, recording_file)

        # Get URL depending on storage backend (Cloudinary or local)
        try:
            file_url = default_storage.url(saved_path)
        except Exception:
            file_url = f"/media/{saved_path}"

        live_class.recording_url = file_url
        live_class.save(update_fields=['recording_url'])

        # 📼 Notify enrolled students that recording is AVAILABLE
        try:
            from apps.notifications.utils import bulk_create_notifications
            from apps.notifications.models import Notification
            from apps.users.models import User

            if live_class.course:
                students = User.objects.filter(
                    enrollments__course=live_class.course,
                    enrollments__is_active=True
                ).distinct()

                title = f"📼 Recording Available: {live_class.title}"
                body = f"Missed the live session? Recording for {live_class.title} is now available."
                data = {
                    'course_id': str(live_class.course.id),
                    'live_class_id': str(live_class.id),
                    'type': 'course',
                    'action': 'watch_recording'
                }

                bulk_create_notifications(
                    students,
                    title=title,
                    body=body,
                    notification_type=Notification.TypeChoices.COURSE,
                    data=data,
                )
        except Exception as e:
            logger.warning("Live Class Recording Notification Failure: %s", e)

        return Response({
            'success': True,
            'message': 'Recording uploaded successfully.',
            'data': {'recording_url': file_url}
        })
