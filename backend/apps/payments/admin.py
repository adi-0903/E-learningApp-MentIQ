from django.contrib import admin
from .models import Payment, PremiumPlan, StudentSubscription


@admin.register(Payment)
class PaymentAdmin(admin.ModelAdmin):
    list_display = ('student', 'course', 'amount', 'currency', 'status', 'payment_method', 'created_at')
    list_filter = ('status', 'payment_method', 'currency')
    search_fields = ('student__name', 'course__title', 'stripe_payment_intent_id')
    readonly_fields = ('stripe_payment_intent_id', 'stripe_charge_id')


@admin.register(PremiumPlan)
class PremiumPlanAdmin(admin.ModelAdmin):
    list_display = ('name', 'tier', 'quarterly_price', 'annual_price', 'currency', 'is_active', 'is_popular')
    list_filter = ('tier', 'is_active', 'is_popular')
    search_fields = ('name', 'description')


@admin.register(StudentSubscription)
class StudentSubscriptionAdmin(admin.ModelAdmin):
    list_display = ('student', 'plan', 'billing_cycle', 'amount_paid', 'currency', 'is_active', 'start_date', 'end_date')
    list_filter = ('billing_cycle', 'is_active')
    search_fields = ('student__name', 'student__email', 'plan__name')
