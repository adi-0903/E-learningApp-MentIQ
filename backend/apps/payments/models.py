"""
Payment & Subscription models.
"""
import uuid
from django.conf import settings
from django.db import models
from apps.core.models import TimeStampedModel


class PremiumPlan(models.Model):
    """Subscription plans available to MentiQ learners."""

    class TierChoices(models.TextChoices):
        STARTER = 'starter', 'Starter'
        PRO = 'pro', 'Pro'
        ULTIMATE = 'ultimate', 'Ultimate'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tier = models.CharField(
        max_length=12,
        choices=TierChoices.choices,
        unique=True,
        help_text='Plan tier (starter / pro / ultimate)',
    )
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True, default='')
    quarterly_price = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    annual_price = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    currency = models.CharField(max_length=3, default='INR')

    max_courses = models.IntegerField(default=5, help_text='-1 = unlimited')
    max_downloads = models.IntegerField(default=10, help_text='-1 = unlimited')
    ai_tutor_access = models.BooleanField(default=False)
    live_classes_access = models.BooleanField(default=False)
    certificate_access = models.BooleanField(default=False)
    priority_support = models.BooleanField(default=False)
    analytics_access = models.BooleanField(default=False)
    custom_features = models.JSONField(default=list, blank=True)

    is_active = models.BooleanField(default=True)
    is_popular = models.BooleanField(default=False)
    badge_text = models.CharField(max_length=30, blank=True, default='')
    color = models.CharField(max_length=7, default='#7c3aed')

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'student_premium_plans'
        ordering = ['quarterly_price']

    def __str__(self):
        return f"{self.name} ({self.tier})"


DEFAULT_PREMIUM_PLANS = [
    {
        'tier': 'starter',
        'name': 'MentiQ Starter',
        'description': 'Essential self-paced access to build core skills step by step.',
        'quarterly_price': 799.00,
        'annual_price': 2499.00,
        'max_courses': 5,
        'max_downloads': 15,
        'ai_tutor_access': False,
        'live_classes_access': False,
        'certificate_access': True,
        'priority_support': False,
        'analytics_access': True,
        'custom_features': [
            'Quizzes & leaderboard access',
            'Community study groups',
        ],
        'color': '#38bdf8',
        'badge_text': 'Essential',
        'is_popular': False,
    },
    {
        'tier': 'pro',
        'name': 'MentiQ Pro',
        'description': 'Unlock AI tutoring, live interactive classes, and unlimited courses.',
        'quarterly_price': 1999.00,
        'annual_price': 5999.00,
        'max_courses': -1,
        'max_downloads': 50,
        'ai_tutor_access': True,
        'live_classes_access': True,
        'certificate_access': True,
        'priority_support': False,
        'analytics_access': True,
        'custom_features': [
            'Everything in Starter',
            'Qbit 24/7 AI Tutor & flashcards',
        ],
        'color': '#7c3aed',
        'badge_text': 'Most Popular',
        'is_popular': True,
    },
    {
        'tier': 'ultimate',
        'name': 'MentiQ Ultimate',
        'description': 'Complete all-access pass with unlimited offline downloads and 24/7 priority support.',
        'quarterly_price': 3499.00,
        'annual_price': 9999.00,
        'max_courses': -1,
        'max_downloads': -1,
        'ai_tutor_access': True,
        'live_classes_access': True,
        'certificate_access': True,
        'priority_support': True,
        'analytics_access': True,
        'custom_features': [
            'Everything in Pro',
            '1-on-1 mentor session priority',
            'Early access to new learning tracks',
        ],
        'color': '#f59e0b',
        'badge_text': 'Best Value',
        'is_popular': False,
    },
]


def ensure_default_premium_plans():
    """Ensure the 3 progressive MentiQ student subscription tiers exist in DB."""
    PremiumPlan.objects.exclude(tier__in=['starter', 'pro', 'ultimate']).update(is_active=False)
    created = []
    for plan_data in DEFAULT_PREMIUM_PLANS:
        tier = plan_data['tier']
        _, was_created = PremiumPlan.objects.update_or_create(tier=tier, defaults={**plan_data, 'is_active': True})
        if was_created:
            created.append(tier)
    return created


class Payment(TimeStampedModel):
    """Records a payment transaction."""

    class StatusChoices(models.TextChoices):
        PENDING = 'pending', 'Pending'
        COMPLETED = 'completed', 'Completed'
        FAILED = 'failed', 'Failed'
        REFUNDED = 'refunded', 'Refunded'
        CANCELLED = 'cancelled', 'Cancelled'

    class MethodChoices(models.TextChoices):
        STRIPE = 'stripe', 'Stripe'
        FREE = 'free', 'Free Enrollment'

    student = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='payments',
        limit_choices_to={'role': 'student'},
    )
    course = models.ForeignKey(
        'courses.Course',
        on_delete=models.CASCADE,
        related_name='payments',
    )
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    currency = models.CharField(max_length=3, default='USD')
    status = models.CharField(
        max_length=20,
        choices=StatusChoices.choices,
        default=StatusChoices.PENDING,
        db_index=True,
    )
    payment_method = models.CharField(
        max_length=20,
        choices=MethodChoices.choices,
        default=MethodChoices.STRIPE,
    )

    stripe_payment_intent_id = models.CharField(max_length=255, blank=True, default='')
    stripe_charge_id = models.CharField(max_length=255, blank=True, default='')
    receipt_url = models.URLField(blank=True, default='')
    refund_reason = models.TextField(blank=True, default='')

    class Meta:
        db_table = 'payments'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['student', 'status']),
            models.Index(fields=['course', 'status']),
            models.Index(fields=['stripe_payment_intent_id']),
        ]

    def __str__(self):
        return f"{self.student.name} - {self.course.title} ({self.amount} {self.currency}) [{self.status}]"


class StudentSubscription(TimeStampedModel):
    """Tracks an individual learner's active MentiQ Premium subscription."""

    class BillingCycleChoices(models.TextChoices):
        ANNUAL = 'annual', 'Annual'
        QUARTERLY = 'quarterly', 'Quarterly'

    student = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='premium_subscriptions',
    )
    plan = models.ForeignKey(
        PremiumPlan,
        on_delete=models.CASCADE,
        related_name='student_subscriptions',
    )
    billing_cycle = models.CharField(
        max_length=15,
        choices=BillingCycleChoices.choices,
        default=BillingCycleChoices.ANNUAL,
    )
    amount_paid = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    currency = models.CharField(max_length=3, default='INR')
    start_date = models.DateTimeField(auto_now_add=True)
    end_date = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        db_table = 'mentiq_student_subscriptions'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['student', 'is_active']),
        ]

    def __str__(self):
        return f"{self.student.name} - {self.plan.name} ({self.billing_cycle})"
