from django.urls import path
from . import views

urlpatterns = [
    path('', views.AssignmentListCreateView.as_view(), name='assignment-list-create'),
    path('<uuid:pk>/submit/', views.AssignmentSubmitView.as_view(), name='assignment-submit'),
]
