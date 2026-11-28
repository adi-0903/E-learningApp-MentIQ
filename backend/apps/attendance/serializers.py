from rest_framework import serializers
from apps.courses.models import Course
from .models import AttendanceSession, AttendanceRecord


class AttendanceRecordSerializer(serializers.ModelSerializer):
    student_name = serializers.CharField(source='student.name', read_only=True)
    student_uid = serializers.SerializerMethodField()

    class Meta:
        model = AttendanceRecord
        fields = ['id', 'student', 'student_name', 'student_uid', 'is_present']

    def get_student_uid(self, obj):
        return obj.student.student_id or str(obj.student.id)

class AttendanceRecordCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = AttendanceRecord
        fields = ['student', 'is_present']

class AttendanceSessionSerializer(serializers.ModelSerializer):
    records = AttendanceRecordSerializer(many=True, read_only=True)
    course_title = serializers.CharField(source='course.title', read_only=True)
    
    class Meta:
        model = AttendanceSession
        fields = ['id', 'course', 'course_title', 'date', 'start_time', 'records']

class AttendanceBulkCreateSerializer(serializers.Serializer):
    course_id = serializers.UUIDField()
    start_time = serializers.TimeField()
    records = AttendanceRecordCreateSerializer(many=True)

    def validate(self, attrs):
        request = self.context.get('request')
        course_id = attrs['course_id']
        if not Course.objects.filter(id=course_id, teacher=request.user, is_deleted=False).exists():
            raise serializers.ValidationError({'course_id': 'Course not found or you are not its teacher.'})
        for item in attrs.get('records', []):
            if getattr(item['student'], 'role', None) != 'student':
                raise serializers.ValidationError({'records': 'Attendance records can only target students.'})
        return attrs

    def create(self, validated_data):
        course_id = validated_data['course_id']
        start_time = validated_data['start_time']
        records_data = validated_data['records']
        teacher = self.context['request'].user
        
        session = AttendanceSession.objects.create(
            course_id=course_id,
            teacher=teacher,
            start_time=start_time
        )
        
        AttendanceRecord.objects.bulk_create([
            AttendanceRecord(
                session=session,
                student=record_item['student'],
                is_present=record_item['is_present'],
            )
            for record_item in records_data
        ])
        return session
