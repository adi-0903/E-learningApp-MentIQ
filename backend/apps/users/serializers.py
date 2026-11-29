"""
User serializers for authentication, registration, profile management.
"""
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

User = get_user_model()


class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    """Custom JWT token that includes user role and name in claims."""

    def validate(self, attrs):
        # Allow login via Email OR Teacher ID OR Student ID
        username_value = attrs.get(User.USERNAME_FIELD)
        
        if username_value:
            cleaned_username = username_value.strip()
            
            # Check if username_value is a 5-digit Teacher ID
            if cleaned_username.isdigit() and len(cleaned_username) == 5:
                try:
                    # If a user with this teacher_id exists, switch to email auth
                    user = User.objects.get(teacher_id=cleaned_username)
                    attrs[User.USERNAME_FIELD] = user.email
                except User.DoesNotExist:
                    pass # Let standard validation fail naturally
            
            # Check if username_value is an 8-digit Student ID
            elif cleaned_username.isdigit() and len(cleaned_username) == 8:
                try:
                    # If a user with this student_id exists, switch to email auth
                    user = User.objects.get(student_id=cleaned_username)
                    attrs[User.USERNAME_FIELD] = user.email
                except User.DoesNotExist:
                    pass # Let standard validation fail naturally
            
            # Check if username_value is a 6-digit Parent ID
            elif cleaned_username.isdigit() and len(cleaned_username) == 6:
                try:
                    # If a user with this parent_id exists, switch to email auth
                    user = User.objects.get(parent_id=cleaned_username)
                    attrs[User.USERNAME_FIELD] = user.email
                except User.DoesNotExist:
                    pass # Let standard validation fail naturally

        data = super().validate(attrs)
        user = self.user

        # Handle Remember Me - Set token lifetime to 3 days if checked
        remember_me = self.initial_data.get('remember_me', False)
        if remember_me:
            from datetime import timedelta
            from rest_framework_simplejwt.tokens import RefreshToken
            
            # Generate new tokens with longer lifetime
            refresh = RefreshToken.for_user(user)
            refresh.set_exp(lifetime=timedelta(days=3))
            
            data['refresh'] = str(refresh)
            data['access'] = str(refresh.access_token)

        # Add custom claims
        from apps.payments.entitlements import get_user_entitlements

        data['user'] = {
            'id': str(user.id),
            'email': user.email,
            'name': user.name,
            'role': user.role,
            'bio': user.bio,
            'phone_number': user.phone_number,
            'profile_image': user.profile_image_url,
            'is_email_verified': user.is_email_verified,
            'is_phone_verified': user.is_phone_verified,
            'teacher_id': user.teacher_id,
            'student_id': user.student_id,
            'parent_id': user.parent_id,
            'profile_avatar': user.profile_avatar,
            'grade_level': user.grade_level,
            'entitlements': get_user_entitlements(user),
        }
        return data

    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token['role'] = user.role
        token['name'] = user.name
        token['email'] = user.email
        if user.teacher_id:
            token['teacher_id'] = user.teacher_id
        if user.student_id:
            token['student_id'] = user.student_id
        if user.parent_id:
            token['parent_id'] = user.parent_id
        return token


class RegisterSerializer(serializers.ModelSerializer):
    """Handles user registration with password validation."""
    password = serializers.CharField(
        write_only=True, required=True, validators=[validate_password],
        style={'input_type': 'password'}
    )
    password_confirm = serializers.CharField(
        write_only=True, required=True,
        style={'input_type': 'password'}
    )

    class Meta:
        model = User
        fields = ['email', 'name', 'password', 'password_confirm', 'role']

    def validate_email(self, value):
        if User.objects.filter(email=value.lower()).exists():
            raise serializers.ValidationError('A user with this email already exists.')
        return value.lower()

    def validate(self, attrs):
        if attrs['password'] != attrs['password_confirm']:
            raise serializers.ValidationError({'password_confirm': 'Passwords do not match.'})
        if attrs.get('role') not in ['student', 'teacher', 'parent']:
            raise serializers.ValidationError({'role': 'Role must be either student, teacher or parent.'})
        return attrs

    def create(self, validated_data):
        validated_data.pop('password_confirm')
        user = User.objects.create_user(**validated_data)
        return user


class UserProfileSerializer(serializers.ModelSerializer):
    """Full user profile serializer."""
    profile_image_url = serializers.ReadOnlyField()
    entitlements = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'email', 'name', 'role', 'bio', 'phone_number',
            'profile_image', 'profile_image_url', 'teacher_id', 'student_id', 'parent_id', 'profile_avatar',
            'grade_level', 'is_email_verified', 'is_phone_verified', 'entitlements', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'email', 'role', 'teacher_id', 'student_id', 'parent_id', 'grade_level', 'is_email_verified', 'is_phone_verified', 'entitlements', 'created_at', 'updated_at']

    def get_entitlements(self, obj):
        from apps.payments.entitlements import get_user_entitlements
        return get_user_entitlements(obj)


class UserUpdateSerializer(serializers.ModelSerializer):
    """Serializer for updating user profile."""
    class Meta:
        model = User
        fields = ['name', 'bio', 'phone_number', 'profile_image', 'profile_avatar']

    def validate_name(self, value):
        if len(value.strip()) < 2:
            raise serializers.ValidationError('Name must be at least 2 characters.')
        return value.strip()


class ChangePasswordSerializer(serializers.Serializer):
    """Serializer for password change."""
    old_password = serializers.CharField(required=True, style={'input_type': 'password'})
    new_password = serializers.CharField(
        required=True, validators=[validate_password],
        style={'input_type': 'password'}
    )
    new_password_confirm = serializers.CharField(required=True, style={'input_type': 'password'})

    def validate(self, attrs):
        if attrs['new_password'] != attrs['new_password_confirm']:
            raise serializers.ValidationError({'new_password_confirm': 'Passwords do not match.'})
        return attrs

    def validate_old_password(self, value):
        user = self.context['request'].user
        if not user.check_password(value):
            raise serializers.ValidationError('Current password is incorrect.')
        return value


class UserListSerializer(serializers.ModelSerializer):
    """Lightweight serializer for user lists."""
    class Meta:
        model = User
        fields = ['id', 'name', 'email', 'role', 'profile_image_url']
        read_only_fields = fields


class FCMTokenSerializer(serializers.Serializer):
    """Serializer for updating FCM push notification token."""
    fcm_token = serializers.CharField(required=True, max_length=255)


class PhoneOTPVerifySerializer(serializers.Serializer):
    """Serializer to verify phone OTP."""
    otp_code = serializers.CharField(required=True, max_length=4)
    # We might want to pass phone number too to double check, but requester is authenticated
