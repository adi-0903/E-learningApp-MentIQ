from django.urls import path
from . import views

app_name = 'community'

urlpatterns = [
    path('posts/', views.CommunityPostListCreateView.as_view(), name='post-list-create'),
    path('posts/<uuid:post_id>/like/', views.CommunityPostLikeToggleView.as_view(), name='post-like'),
    path('posts/<uuid:post_id>/reply/', views.CommunityPostReplyCreateView.as_view(), name='post-reply'),
    path('groups/', views.StudyGroupListCreateView.as_view(), name='group-list-create'),
    path('groups/<uuid:group_id>/join/', views.StudyGroupJoinToggleView.as_view(), name='group-join'),
]
