from rest_framework import serializers
from .models import CommunityPost, CommunityReply, StudyGroup


class CommunityReplySerializer(serializers.ModelSerializer):
    author_name = serializers.CharField(source='author.name', read_only=True)

    class Meta:
        model = CommunityReply
        fields = ['id', 'author_name', 'content', 'created_at']
        read_only_fields = ['id', 'author_name', 'created_at']


class CommunityPostSerializer(serializers.ModelSerializer):
    author_name = serializers.CharField(source='author.name', read_only=True)
    group_name = serializers.CharField(source='group.name', read_only=True, default=None)
    likes_count = serializers.IntegerField(read_only=True, default=0)
    liked_by_me = serializers.SerializerMethodField()
    replies = CommunityReplySerializer(many=True, read_only=True)

    class Meta:
        model = CommunityPost
        fields = [
            'id', 'author_name', 'group', 'group_name', 'content',
            'likes_count', 'liked_by_me', 'replies', 'created_at',
        ]
        read_only_fields = ['id', 'author_name', 'group_name', 'likes_count', 'liked_by_me', 'replies', 'created_at']

    def get_liked_by_me(self, obj):
        liked_ids = self.context.get('liked_post_ids')
        if liked_ids is not None:
            return obj.id in liked_ids
        request = self.context.get('request')
        if request and request.user and request.user.is_authenticated:
            return obj.likes.filter(user=request.user).exists()
        return False


class StudyGroupSerializer(serializers.ModelSerializer):
    member_count = serializers.IntegerField(read_only=True, default=0)
    is_member = serializers.SerializerMethodField()

    class Meta:
        model = StudyGroup
        fields = ['id', 'name', 'topic', 'member_count', 'is_member', 'created_at']
        read_only_fields = ['id', 'member_count', 'is_member', 'created_at']

    def get_is_member(self, obj):
        joined_ids = self.context.get('joined_group_ids')
        if joined_ids is not None:
            return obj.id in joined_ids
        request = self.context.get('request')
        if request and request.user and request.user.is_authenticated:
            return obj.memberships.filter(user=request.user).exists()
        return False
