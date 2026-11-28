"""
Authentication and user management views.
"""
import logging
import os
import secrets
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils import timezone
from rest_framework import generics, parsers, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView
from twilio.rest import Client

logger = logging.getLogger(__name__)
from .models import PhoneOTP
from .serializers import (
    ChangePasswordSerializer,
    CustomTokenObtainPairSerializer,
    FCMTokenSerializer,
    PhoneOTPVerifySerializer,
    RegisterSerializer,
    UserProfileSerializer,
    UserUpdateSerializer,
)
from .throttles import PasswordResetRequestThrottle, PasswordResetVerifyThrottle

User = get_user_model()


class LoginView(TokenObtainPairView):
    """Login endpoint - returns JWT access & refresh tokens with user data."""
    serializer_class = CustomTokenObtainPairSerializer
    permission_classes = [AllowAny]


class RegisterView(generics.CreateAPIView):
    """Register a new student or teacher account."""
    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()

        # Send welcome email asynchronously
        try:
            from apps.emails.tasks import send_welcome_email_task
            send_welcome_email_task.delay(str(user.id))
        except Exception:
            pass  # Don't block registration if email fails

        # Generate tokens for the new user
        refresh = RefreshToken.for_user(user)
        return Response({
            'success': True,
            'message': 'Account created successfully.',
            'data': {
                'user': {
                    'id': str(user.id),
                    'email': user.email,
                    'name': user.name,
                    'role': user.role,
                    'bio': user.bio,
                    'phone_number': user.phone_number,
                    'profile_image': user.profile_image_url,
                    'teacher_id': user.teacher_id,
                    'student_id': user.student_id,
                    'profile_avatar': user.profile_avatar,
                },
                'tokens': {
                    'access': str(refresh.access_token),
                    'refresh': str(refresh),
                }
            }
        }, status=status.HTTP_201_CREATED)


class LogoutView(APIView):
    """Logout - blacklists the refresh token."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        try:
            refresh_token = request.data.get('refresh')
            if refresh_token:
                token = RefreshToken(refresh_token)
                token.blacklist()
            return Response({
                'success': True,
                'message': 'Logged out successfully.'
            }, status=status.HTTP_200_OK)
        except Exception:
            return Response({
                'success': True,
                'message': 'Logged out successfully.'
            }, status=status.HTTP_200_OK)


class ProfileView(generics.RetrieveUpdateAPIView):
    """Get or update the current user's profile."""
    permission_classes = [IsAuthenticated]
    parser_classes = [parsers.MultiPartParser, parsers.FormParser, parsers.JSONParser]

    def get_serializer_class(self):
        if self.request.method in ('PUT', 'PATCH'):
            return UserUpdateSerializer
        return UserProfileSerializer

    def get_object(self):
        return self.request.user

    def retrieve(self, request, *args, **kwargs):
        serializer = UserProfileSerializer(request.user)
        return Response({
            'success': True,
            'data': serializer.data
        })

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', False)
        serializer = UserUpdateSerializer(request.user, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({
            'success': True,
            'message': 'Profile updated successfully.',
            'data': UserProfileSerializer(request.user).data
        })


class ChangePasswordView(APIView):
    """Change the current user's password."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)

        request.user.set_password(serializer.validated_data['new_password'])
        request.user.save()

        return Response({
            'success': True,
            'message': 'Password changed successfully.'
        })


class UpdateFCMTokenView(APIView):
    """Update the user's FCM token for push notifications."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = FCMTokenSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        request.user.fcm_token = serializer.validated_data['fcm_token']
        request.user.save(update_fields=['fcm_token', 'updated_at'])

        return Response({
            'success': True,
            'message': 'FCM token updated.'
        })


class RequestPhoneOTPView(APIView):
    """View to request a phone verification OTP."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user
        phone_number = request.data.get('phone_number') or user.phone_number

        if not phone_number:
            return Response({
                'success': False,
                'message': 'Phone number is required.'
            }, status=status.HTTP_400_BAD_REQUEST)

        # Normalize to E.164 format (Twilio requirement)
        import re
        target_phone = re.sub(r'[^\d+]', '', phone_number)
        if not target_phone.startswith('+'):
            target_phone = f'+91{target_phone}'  # Default to India country code

        logger.debug("Attempting to send OTP to %s via Twilio", target_phone)

        # Update user's phone number if provided and different
        if phone_number != user.phone_number:
            user.phone_number = phone_number
            user.is_phone_verified = False
            user.save(update_fields=['phone_number', 'is_phone_verified'])

        # Generate a 4-digit OTP
        otp_code = str(secrets.randbelow(9000) + 1000)
        expires_at = timezone.now() + timedelta(minutes=10)

        # Invalidate old OTPs
        PhoneOTP.objects.filter(user=user, is_used=False).update(is_used=True)

        # Save new OTP
        PhoneOTP.objects.create(
            user=user,
            otp_code=otp_code,
            expires_at=expires_at
        )

        # Try sending SMS via Twilio
        try:
            account_sid = os.environ.get('TWILIO_ACCOUNT_SID')
            auth_token = os.environ.get('TWILIO_AUTH_TOKEN')
            twilio_phone = os.environ.get('TWILIO_PHONE_NUMBER')

            if account_sid and auth_token and twilio_phone:
                client = Client(account_sid, auth_token)
                message = client.messages.create(
                    body=f"Your verification code is: {otp_code}",
                    from_=twilio_phone,
                    to=target_phone
                )
                logger.info("Twilio SMS sent: sid=%s", message.sid)
            else:
                logger.warning("Twilio credentials missing; phone OTP queued in DB only.")

        except Exception as e:
            logger.warning("Twilio Error sending phone OTP: %s", e)

        return Response({
            'success': True,
            'message': f'OTP sent to {phone_number}.',
        })


class VerifyPhoneOTPView(APIView):
    """View to verify a phone verification OTP."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = PhoneOTPVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        otp_code = serializer.validated_data['otp_code']
        user = request.user


        # Standard database OTP verification (Fallback)
        # Find the latest valid OTP
        otp_obj = PhoneOTP.objects.filter(
            user=user,
            is_used=False,
            expires_at__gt=timezone.now()
        ).first()

        if not otp_obj:
            return Response({
                'success': False,
                'message': 'Invalid or expired OTP.'
            }, status=status.HTTP_400_BAD_REQUEST)

        MAX_ATTEMPTS = 5
        if otp_obj.attempts >= MAX_ATTEMPTS:
            otp_obj.is_used = True
            otp_obj.save(update_fields=['is_used'])
            return Response({
                'success': False,
                'message': 'Maximum OTP verification attempts reached. Please request a new OTP.'
            }, status=status.HTTP_400_BAD_REQUEST)

        if otp_obj.otp_code != str(otp_code):
            otp_obj.attempts += 1
            if otp_obj.attempts >= MAX_ATTEMPTS:
                otp_obj.is_used = True
                otp_obj.save(update_fields=['attempts', 'is_used'])
                return Response({
                    'success': False,
                    'message': 'Maximum OTP verification attempts reached. Please request a new OTP.'
                }, status=status.HTTP_400_BAD_REQUEST)
            otp_obj.save(update_fields=['attempts'])
            return Response({
                'success': False,
                'message': 'Invalid or expired OTP.'
            }, status=status.HTTP_400_BAD_REQUEST)

        # Mark OTP as used and user as verified
        otp_obj.is_used = True
        otp_obj.save(update_fields=['is_used'])

        user.is_phone_verified = True
        user.save(update_fields=['is_phone_verified'])

        return Response({
            'success': True,
            'message': 'Phone number verified successfully.',
            'data': UserProfileSerializer(user).data
        })

class ForgotPasswordRequestView(APIView):
    """View to request a password reset OTP (Public)."""
    permission_classes = [AllowAny]
    throttle_classes = [PasswordResetRequestThrottle]

    def post(self, request):
        identifier = request.data.get('identifier')
        if not identifier:
            return Response({
                'success': False,
                'message': 'Email, Phone, or ID is required.'
            }, status=status.HTTP_400_BAD_REQUEST)

        # Normalize identifier if it looks like a phone
        normalized_id = identifier.strip().replace(' ', '').replace('-', '')
        
        from django.db.models import Q
        user = User.objects.filter(
            Q(email__iexact=identifier) | 
            Q(phone_number=identifier) | 
            Q(phone_number=normalized_id) |
            Q(teacher_id=identifier) | 
            Q(student_id=identifier)
        ).first()

        if not user:
            return Response({
                'success': False,
                'message': 'No account found with this information.'
            }, status=status.HTTP_404_NOT_FOUND)

        # Generate a 4-digit OTP
        otp_code = str(secrets.randbelow(9000) + 1000)
        expires_at = timezone.now() + timedelta(minutes=10)

        # Invalidate old OTPs
        PhoneOTP.objects.filter(user=user, is_used=False).update(is_used=True)

        # Save new OTP
        PhoneOTP.objects.create(
            user=user,
            otp_code=otp_code,
            expires_at=expires_at
        )

        sent_via = []

        # Try sending via email
        if user.email:
            try:
                from apps.emails.tasks import send_otp_email_task
                # Use a smaller timeout for connection to avoid hanging the request
                send_otp_email_task.apply_async(args=[str(user.id), otp_code], connect_timeout=2)
                sent_via.append("Email")
            except Exception as e:
                logger.warning("Celery Error sending password reset OTP: %s. Falling back to sync email.", e)
                try:
                    from apps.emails.email_utils import send_otp_email
                    if send_otp_email(user, otp_code):
                        sent_via.append("Email")
                except Exception as sync_e:
                    logger.warning("Sync Email Error sending password reset OTP: %s", sync_e)

        # Try sending via SMS if phone exists
        if user.phone_number:
            try:
                account_sid = os.environ.get('TWILIO_ACCOUNT_SID')
                auth_token = os.environ.get('TWILIO_AUTH_TOKEN')
                twilio_phone = os.environ.get('TWILIO_PHONE_NUMBER')

                if account_sid and auth_token and twilio_phone:
                    # Normalize for Twilio
                    import re
                    target_phone = re.sub(r'[^\d+]', '', user.phone_number)
                    if not target_phone.startswith('+'):
                        target_phone = f'+91{target_phone}'

                    logger.debug("Attempting to send Password Reset OTP via Twilio for user=%s", user.id)

                    client = Client(account_sid, auth_token)
                    client.messages.create(
                        body=f"Your MentiQ password reset code is: {otp_code}. Valid for 10 minutes.",
                        from_=twilio_phone,
                        to=target_phone
                    )
                    sent_via.append("SMS")
            except Exception as e:
                logger.warning("Twilio Error during password reset: %s", e)

        if not sent_via:
            logger.warning("Password reset OTP generated for user=%s with no active delivery channel.", user.id)
            return Response({
                'success': True,
                'message': 'If your delivery channels are configured, a verification code has been dispatched.',
            })

        return Response({
            'success': True,
            'message': f"Verification code sent via {' & '.join(sent_via)}.",
        })


class ForgotPasswordVerifyView(APIView):
    """View to verify OTP and reset password (Public)."""
    permission_classes = [AllowAny]
    throttle_classes = [PasswordResetVerifyThrottle]

    def post(self, request):
        identifier = request.data.get('identifier')
        otp_code = request.data.get('otp_code')
        new_password = request.data.get('new_password')

        if not all([identifier, otp_code, new_password]):
            return Response({
                'success': False,
                'message': 'All fields (identifier, code, new password) are required.'
            }, status=status.HTTP_400_BAD_REQUEST)

        # Normalize identifier if it looks like a phone
        normalized_id = identifier.strip().replace(' ', '').replace('-', '')

        from django.db.models import Q
        user = User.objects.filter(
            Q(email__iexact=identifier) | 
            Q(phone_number=identifier) | 
            Q(phone_number=normalized_id) |
            Q(teacher_id=identifier) | 
            Q(student_id=identifier)
        ).first()

        if not user:
            return Response({
                'success': False,
                'message': 'User not found.'
            }, status=status.HTTP_404_NOT_FOUND)

        # Find the latest valid OTP
        otp_obj = PhoneOTP.objects.filter(
            user=user,
            is_used=False,
            expires_at__gt=timezone.now()
        ).first()

        if not otp_obj:
            return Response({
                'success': False,
                'message': 'Invalid or expired verification code.'
            }, status=status.HTTP_400_BAD_REQUEST)

        MAX_ATTEMPTS = 5
        if otp_obj.attempts >= MAX_ATTEMPTS:
            otp_obj.is_used = True
            otp_obj.save(update_fields=['is_used'])
            return Response({
                'success': False,
                'message': 'Maximum verification attempts exceeded. Please request a new code.'
            }, status=status.HTTP_400_BAD_REQUEST)

        if otp_obj.otp_code != str(otp_code):
            otp_obj.attempts += 1
            if otp_obj.attempts >= MAX_ATTEMPTS:
                otp_obj.is_used = True
                otp_obj.save(update_fields=['attempts', 'is_used'])
                return Response({
                    'success': False,
                    'message': 'Maximum verification attempts exceeded. Please request a new code.'
                }, status=status.HTTP_400_BAD_REQUEST)
            otp_obj.save(update_fields=['attempts'])
            return Response({
                'success': False,
                'message': 'Invalid or expired verification code.'
            }, status=status.HTTP_400_BAD_REQUEST)

        try:
            validate_password(new_password, user)
        except DjangoValidationError as exc:
            return Response({
                'success': False,
                'message': ' '.join(exc.messages),
            }, status=status.HTTP_400_BAD_REQUEST)

        # Mark OTP as used
        otp_obj.is_used = True
        otp_obj.save(update_fields=['is_used'])

        # Update password
        user.set_password(new_password)
        user.save()

        return Response({
            'success': True,
            'message': 'Password has been reset successfully. You can now log in.'
        })
