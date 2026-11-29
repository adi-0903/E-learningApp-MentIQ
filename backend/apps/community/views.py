from django.db.models import Count, F
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.payments.entitlements import require_feature_response
from .models import (
    CommunityPost,
    CommunityPostLike,
    CommunityReply,
    StudyGroup,
    StudyGroupMembership,
)
from .serializers import (
    CommunityPostSerializer,
    CommunityReplySerializer,
    StudyGroupSerializer,
)


class CommunityPostListCreateView(generics.ListCreateAPIView):
    """
    GET  /api/v1/community/posts/?tab=discussions|trending
    POST /api/v1/community/posts/
    """
    serializer_class = CommunityPostSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        qs = (
            CommunityPost.objects.select_related('author', 'group')
            .prefetch_related('replies__author')
            .annotate(
                likes_count=Count('likes', distinct=True),
                replies_count=Count('replies', distinct=True),
            )
        )
        tab = self.request.query_params.get('tab', 'discussions')
        if tab == 'trending':
            return qs.order_by(-(F('likes_count') + F('replies_count')), '-created_at')
        return qs.order_by('-created_at')

    def list(self, request, *args, **kwargs):
        blocked = require_feature_response(request.user, 'community_access')
        if blocked:
            return blocked
        posts = list(self.get_queryset()[:50])
        post_ids = [p.id for p in posts]
        liked_ids = set(
            CommunityPostLike.objects.filter(user=request.user, post_id__in=post_ids)
            .values_list('post_id', flat=True)
        ) if post_ids else set()
        serializer = self.get_serializer(
            posts,
            many=True,
            context={**self.get_serializer_context(), 'liked_post_ids': liked_ids},
        )
        return Response({'success': True, 'data': serializer.data})

    def create(self, request, *args, **kwargs):
        blocked = require_feature_response(request.user, 'community_access')
        if blocked:
            return blocked
        content = (request.data.get('content') or '').strip()
        if not content:
            return Response(
                {'success': False, 'error': {'message': 'Post content is required.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        group_id = request.data.get('group')
        group = None
        if group_id:
            group = StudyGroup.objects.filter(id=group_id).first()
        post = CommunityPost.objects.create(author=request.user, group=group, content=content)
        post = (
            CommunityPost.objects.select_related('author', 'group')
            .prefetch_related('replies__author')
            .annotate(likes_count=Count('likes', distinct=True))
            .get(id=post.id)
        )
        serializer = self.get_serializer(
            post,
            context={**self.get_serializer_context(), 'liked_post_ids': set()},
        )
        return Response({'success': True, 'data': serializer.data}, status=status.HTTP_201_CREATED)


class CommunityPostLikeToggleView(APIView):
    """POST /api/v1/community/posts/<uuid:post_id>/like/"""
    permission_classes = [IsAuthenticated]

    def post(self, request, post_id):
        blocked = require_feature_response(request.user, 'community_access')
        if blocked:
            return blocked
        post = CommunityPost.objects.filter(id=post_id).first()
        if not post:
            return Response({'success': False, 'error': {'message': 'Post not found.'}}, status=status.HTTP_404_NOT_FOUND)
        like, created = CommunityPostLike.objects.get_or_create(post=post, user=request.user)
        if not created:
            like.delete()
            liked = False
        else:
            liked = True
        likes_count = CommunityPostLike.objects.filter(post=post).count()
        return Response({'success': True, 'data': {'liked_by_me': liked, 'likes_count': likes_count}})


class CommunityPostReplyCreateView(APIView):
    """POST /api/v1/community/posts/<uuid:post_id>/reply/"""
    permission_classes = [IsAuthenticated]

    def post(self, request, post_id):
        blocked = require_feature_response(request.user, 'community_access')
        if blocked:
            return blocked
        post = CommunityPost.objects.filter(id=post_id).first()
        if not post:
            return Response({'success': False, 'error': {'message': 'Post not found.'}}, status=status.HTTP_404_NOT_FOUND)
        content = (request.data.get('content') or '').strip()
        if not content:
            return Response({'success': False, 'error': {'message': 'Reply content is required.'}}, status=status.HTTP_400_BAD_REQUEST)
        reply = CommunityReply.objects.create(post=post, author=request.user, content=content)
        return Response({'success': True, 'data': CommunityReplySerializer(reply).data}, status=status.HTTP_201_CREATED)


class StudyGroupListCreateView(generics.ListCreateAPIView):
    """
    GET  /api/v1/community/groups/
    POST /api/v1/community/groups/
    """
    serializer_class = StudyGroupSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        return StudyGroup.objects.annotate(member_count=Count('memberships', distinct=True)).order_by('name')

    def list(self, request, *args, **kwargs):
        blocked = require_feature_response(request.user, 'community_access')
        if blocked:
            return blocked
        groups = list(self.get_queryset())
        group_ids = [g.id for g in groups]
        joined_ids = set(
            StudyGroupMembership.objects.filter(user=request.user, group_id__in=group_ids)
            .values_list('group_id', flat=True)
        ) if group_ids else set()
        serializer = self.get_serializer(
            groups,
            many=True,
            context={**self.get_serializer_context(), 'joined_group_ids': joined_ids},
        )
        return Response({'success': True, 'data': serializer.data})

    def create(self, request, *args, **kwargs):
        blocked = require_feature_response(request.user, 'community_access')
        if blocked:
            return blocked
        name = (request.data.get('name') or '').strip()
        topic = (request.data.get('topic') or '').strip()
        if not name:
            return Response({'success': False, 'error': {'message': 'Group name is required.'}}, status=status.HTTP_400_BAD_REQUEST)
        group, created = StudyGroup.objects.get_or_create(
            name=name,
            defaults={'topic': topic, 'created_by': request.user},
        )
        StudyGroupMembership.objects.get_or_create(group=group, user=request.user)
        group = self.get_queryset().get(id=group.id)
        serializer = self.get_serializer(
            group,
            context={**self.get_serializer_context(), 'joined_group_ids': {group.id}},
        )
        return Response(
            {'success': True, 'data': serializer.data},
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class StudyGroupJoinToggleView(APIView):
    """POST /api/v1/community/groups/<uuid:group_id>/join/"""
    permission_classes = [IsAuthenticated]

    def post(self, request, group_id):
        blocked = require_feature_response(request.user, 'community_access')
        if blocked:
            return blocked
        group = StudyGroup.objects.filter(id=group_id).first()
        if not group:
            return Response({'success': False, 'error': {'message': 'Study group not found.'}}, status=status.HTTP_404_NOT_FOUND)
        membership, created = StudyGroupMembership.objects.get_or_create(group=group, user=request.user)
        if not created:
            membership.delete()
            is_member = False
        else:
            is_member = True
        member_count = StudyGroupMembership.objects.filter(group=group).count()
        return Response({'success': True, 'data': {'is_member': is_member, 'member_count': member_count}})
