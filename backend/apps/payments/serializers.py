from rest_framework import serializers
from .models import Payment, PremiumPlan, StudentSubscription


class PremiumPlanSerializer(serializers.ModelSerializer):
    """Serializer for MentiQ subscription plans."""

    class Meta:
        model = PremiumPlan
        fields = [
            'id', 'tier', 'name', 'description',
            'quarterly_price', 'annual_price', 'currency',
            'max_courses', 'max_downloads',
            'ai_tutor_access', 'live_classes_access',
            'certificate_access', 'priority_support', 'analytics_access',
            'custom_features', 'is_active', 'is_popular', 'badge_text', 'color',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']


class PaymentSerializer(serializers.ModelSerializer):
    student_name = serializers.CharField(source='student.name', read_only=True)
    course_title = serializers.CharField(source='course.title', read_only=True)

    class Meta:
        model = Payment
        fields = [
            'id', 'student', 'student_name', 'course', 'course_title',
            'amount', 'currency', 'status', 'payment_method',
            'receipt_url', 'created_at',
        ]
        read_only_fields = fields


class CreateCheckoutSerializer(serializers.Serializer):
    """Input for creating a Stripe checkout session."""
    course_id = serializers.UUIDField()


class StudentSubscriptionSerializer(serializers.ModelSerializer):
    """Serializes an individual user's active premium subscription."""
    plan_id = serializers.UUIDField(source='plan.id', read_only=True)
    plan_name = serializers.CharField(source='plan.name', read_only=True)
    tier = serializers.CharField(source='plan.tier', read_only=True)

    class Meta:
        model = StudentSubscription
        fields = [
            'id', 'plan_id', 'plan_name', 'tier', 'billing_cycle',
            'amount_paid', 'currency', 'start_date', 'end_date', 'is_active',
        ]
        read_only_fields = fields
