from django.urls import path
from . import views

app_name = 'payments'

urlpatterns = [
    path('checkout/', views.CreateCheckoutView.as_view(), name='checkout'),
    path('webhook/', views.StripeWebhookView.as_view(), name='webhook'),
    path('history/', views.PaymentHistoryView.as_view(), name='history'),
    path('plans/', views.StudentPremiumPlanListView.as_view(), name='student-premium-plans'),
    path('plans/<uuid:plan_id>/subscribe/', views.StudentPremiumPlanSubscribeView.as_view(), name='student-premium-subscribe'),
]
