from django.urls import path
from . import views

app_name = 'students'

urlpatterns = [
    path('dashboard/', views.StudentDashboardView.as_view(), name='dashboard'),
    path('knowledge-graph/', views.StudentKnowledgeGraphView.as_view(), name='knowledge-graph'),
    path('courses/', views.StudentEnrolledCoursesView.as_view(), name='enrolled-courses'),
    path('my-teachers/', views.StudentTeachersView.as_view(), name='my-teachers'),
    path('book-session/', views.StudentSessionBookingCreateView.as_view(), name='book-session'),
    path('browse/', views.StudentBrowseCoursesView.as_view(), name='browse-courses'),
    path('progress/', views.StudentProgressView.as_view(), name='progress'),
    path('progress-analytics/', views.StudentProgressAnalyticsView.as_view(), name='progress-analytics'),
    path('quiz-history/', views.StudentQuizHistoryView.as_view(), name='quiz-history'),
    path('messages/send/', views.StudentMessageTeacherView.as_view(), name='send-message'),
    path('messages/history/<uuid:teacher_id>/', views.StudentMessageHistoryView.as_view(), name='message-history'),
]
