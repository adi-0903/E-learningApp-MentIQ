"""
Payment views - Stripe checkout, webhook, history.
"""
import logging

from django.conf import settings
from rest_framework import generics, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.pagination import StandardPagination
from apps.core.permissions import IsStudent
from apps.courses.models import Course
from apps.enrollments.models import Enrollment
from apps.progress.models import CourseProgress

from .models import Payment, PremiumPlan, StudentSubscription, ensure_default_premium_plans
from .serializers import (
    CreateCheckoutSerializer,
    PaymentSerializer,
    PremiumPlanSerializer,
    StudentSubscriptionSerializer,
)

logger = logging.getLogger(__name__)


class CreateCheckoutView(APIView):
    """
    POST /api/v1/payments/checkout/
    Creates a Stripe checkout session for a paid course.
    """
    permission_classes = [IsAuthenticated, IsStudent]

    def post(self, request):
        serializer = CreateCheckoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        course_id = serializer.validated_data['course_id']
        try:
            course = Course.objects.get(id=course_id, is_published=True, is_deleted=False)
        except Course.DoesNotExist:
            return Response(
                {'success': False, 'error': {'message': 'Course not found.'}},
                status=status.HTTP_404_NOT_FOUND,
            )

        # ── Guard: already enrolled? ──────────────────────────────────────
        existing = Enrollment.objects.filter(
            student=request.user, course=course, is_active=True
        ).first()
        if existing:
            return Response({
                'success': True,
                'message': 'You are already enrolled in this course.',
                'data': {'enrolled': True},
            })

        # Free course — enroll directly (respecting course limit)
        if course.is_free or course.price == 0:
            from .entitlements import check_course_enrollment_limit
            limit_resp = check_course_enrollment_limit(request.user, course_id=course.id)
            if limit_resp is not None:
                return limit_resp

            enrollment, created = Enrollment.objects.get_or_create(
                student=request.user, course=course,
                defaults={'is_active': True},
            )
            if not created and not enrollment.is_active:
                enrollment.is_active = True
                enrollment.unenrolled_at = None
                enrollment.save()

            CourseProgress.objects.get_or_create(
                student=request.user, course=course,
                defaults={'progress_percentage': 0},
            )

            Payment.objects.get_or_create(
                student=request.user, course=course, payment_method='free',
                defaults={'amount': 0, 'status': 'completed'},
            )

            return Response({
                'success': True,
                'message': 'Enrolled in free course.',
                'data': {'enrolled': True},
            })

        # Stripe checkout for paid courses (price > 0)
        try:
            import stripe
            stripe.api_key = settings.STRIPE_SECRET_KEY

            checkout_session = stripe.checkout.Session.create(
                payment_method_types=['card'],
                line_items=[{
                    'price_data': {
                        'currency': 'usd',
                        'product_data': {
                            'name': course.title,
                            'description': course.description[:255] if course.description else '',
                        },
                        'unit_amount': int(course.price * 100),  # cents
                    },
                    'quantity': 1,
                }],
                mode='payment',
                success_url=f"{settings.FRONTEND_URL}/payment/success?session_id={{CHECKOUT_SESSION_ID}}",
                cancel_url=f"{settings.FRONTEND_URL}/payment/cancel",
                metadata={
                    'student_id': str(request.user.id),
                    'course_id': str(course.id),
                },
            )

            # Create pending payment record — store session ID for webhook matching
            Payment.objects.create(
                student=request.user,
                course=course,
                amount=course.price,
                status='pending',
                payment_method='stripe',
                stripe_payment_intent_id=checkout_session.id,  # session.id is always set
            )

            return Response({
                'success': True,
                'data': {
                    'checkout_url': checkout_session.url,
                    'session_id': checkout_session.id,
                }
            })

        except ImportError:
            return Response(
                {'success': False, 'error': {'message': 'Stripe not configured.'}},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        except Exception as e:
            logger.error(f"Stripe checkout error: {e}")
            return Response(
                {'success': False, 'error': {'message': 'Payment processing error.'}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class StripeWebhookView(APIView):
    """
    POST /api/v1/payments/webhook/
    Handles Stripe webhook events.
    """
    permission_classes = [AllowAny]

    def post(self, request):
        import json
        try:
            import stripe
            stripe.api_key = settings.STRIPE_SECRET_KEY
            endpoint_secret = settings.STRIPE_WEBHOOK_SECRET

            sig_header = request.META.get('HTTP_STRIPE_SIGNATURE', '')
            payload = request.body

            try:
                event = stripe.Webhook.construct_event(payload, sig_header, endpoint_secret)
            except (ValueError, stripe.error.SignatureVerificationError):
                return Response(status=status.HTTP_400_BAD_REQUEST)

            if event['type'] == 'checkout.session.completed':
                session = event['data']['object']
                student_id = session['metadata']['student_id']
                course_id = session['metadata']['course_id']
                session_id = session.get('id', '')

                # Update payment — match by session ID stored at checkout creation
                payment = Payment.objects.filter(
                    stripe_payment_intent_id=session_id,
                    status='pending',
                ).first()

                if payment:
                    payment.status = 'completed'
                    # Store the actual payment_intent if available
                    payment.stripe_payment_intent_id = session.get('payment_intent') or session_id
                    payment.save()
                else:
                    # Fallback: match by student+course (handles legacy records)
                    payment = Payment.objects.filter(
                        student_id=student_id,
                        course_id=course_id,
                        status='pending',
                    ).first()
                    if payment:
                        payment.status = 'completed'
                        payment.stripe_payment_intent_id = session.get('payment_intent') or session_id
                        payment.save()
                    else:
                        logger.warning(
                            "Webhook: no pending Payment for session=%s student=%s course=%s",
                            session_id, student_id, course_id,
                        )

                # Create enrollment
                enrollment, _ = Enrollment.objects.get_or_create(
                    student_id=student_id, course_id=course_id,
                    defaults={'is_active': True},
                )
                if not enrollment.is_active:
                    enrollment.is_active = True
                    enrollment.save()

                CourseProgress.objects.get_or_create(
                    student_id=student_id, course_id=course_id,
                    defaults={'progress_percentage': 0},
                )

                # 🔔 Notify student about payment completion
                try:
                    from apps.notifications.utils import create_notification
                    from apps.notifications.models import Notification
                    from apps.users.models import User
                    from apps.courses.models import Course
                    
                    student = User.objects.get(id=student_id)
                    course = Course.objects.get(id=course_id)
                    
                    create_notification(
                        user=student,
                        title=f"Payment Successful: {course.title}",
                        body=f"Your payment was successful and you are now enrolled in {course.title}. Happy learning!",
                        notification_type=Notification.TypeChoices.ENROLLMENT,
                        data={'course_id': str(course.id), 'payment_status': 'completed'}
                    )
                except Exception as e:
                    logger.error(f"Payment Notification Failure: {e}")

                logger.info(f"Payment completed: student={student_id}, course={course_id}")

            return Response({'received': True})

        except ImportError:
            return Response(
                {'error': 'Stripe not configured'},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )


class PaymentHistoryView(generics.ListAPIView):
    """
    GET /api/v1/payments/history/
    Lists payment history for the current user.
    """
    serializer_class = PaymentSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = StandardPagination

    def get_queryset(self):
        user = self.request.user
        if user.role == 'teacher':
            return Payment.objects.filter(
                course__teacher=user
            ).select_related('student', 'course')
        return Payment.objects.filter(
            student=user
        ).select_related('course')


class StudentPremiumPlanListView(APIView):
    """
    GET /api/v1/payments/plans/
    Lists active MentiQ premium plans and the current user's active subscription.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from .entitlements import get_active_subscription, get_user_entitlements

        target_tiers = ('starter', 'pro', 'ultimate')
        if PremiumPlan.objects.filter(tier__in=target_tiers, is_active=True).count() < 3:
            ensure_default_premium_plans()

        plans = PremiumPlan.objects.filter(tier__in=target_tiers, is_active=True).order_by('quarterly_price')
        active_sub = get_active_subscription(request.user)
        return Response({
            'success': True,
            'count': plans.count(),
            'active_plan_id': str(active_sub.plan_id) if active_sub else None,
            'active_subscription': StudentSubscriptionSerializer(active_sub).data if active_sub else None,
            'entitlements': get_user_entitlements(request.user),
            'data': PremiumPlanSerializer(plans, many=True).data,
        })


class StudentPremiumPlanSubscribeView(APIView):
    """
    POST /api/v1/payments/plans/<uuid:plan_id>/subscribe/
    Activates or switches the authenticated student's MentiQ premium plan.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, plan_id):
        from datetime import timedelta
        from django.utils import timezone
        from .entitlements import get_user_entitlements

        try:
            plan = PremiumPlan.objects.get(id=plan_id, is_active=True)
        except PremiumPlan.DoesNotExist:
            return Response(
                {'success': False, 'message': 'Premium plan not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        billing_cycle = (request.data.get('billing_cycle') or 'annual').lower()
        if billing_cycle not in ('annual', 'quarterly'):
            billing_cycle = 'annual'

        amount_paid = plan.annual_price if billing_cycle == 'annual' else plan.quarterly_price
        end_date = timezone.now() + timedelta(days=365 if billing_cycle == 'annual' else 90)

        StudentSubscription.objects.filter(student=request.user, is_active=True).update(is_active=False)
        subscription = StudentSubscription.objects.create(
            student=request.user,
            plan=plan,
            billing_cycle=billing_cycle,
            amount_paid=amount_paid,
            currency=plan.currency or 'INR',
            end_date=end_date,
            is_active=True,
        )

        return Response({
            'success': True,
            'message': f'Welcome to {plan.name} ({billing_cycle.title()})!',
            'active_plan_id': str(plan.id),
            'active_subscription': StudentSubscriptionSerializer(subscription).data,
            'entitlements': get_user_entitlements(request.user),
        }, status=status.HTTP_200_OK)
