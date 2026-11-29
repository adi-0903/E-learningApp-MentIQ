from django.contrib import admin
from .models import (
    CommunityPost,
    CommunityPostLike,
    CommunityReply,
    StudyGroup,
    StudyGroupMembership,
)


@admin.register(StudyGroup)
class StudyGroupAdmin(admin.ModelAdmin):
    list_display = ('name', 'topic', 'created_by', 'created_at')
    search_fields = ('name', 'topic')


@admin.register(StudyGroupMembership)
class StudyGroupMembershipAdmin(admin.ModelAdmin):
    list_display = ('group', 'user', 'joined_at')
    search_fields = ('group__name', 'user__name', 'user__email')


@admin.register(CommunityPost)
class CommunityPostAdmin(admin.ModelAdmin):
    list_display = ('author', 'group', 'content_preview', 'created_at')
    list_filter = ('group', 'created_at')
    search_fields = ('author__name', 'content')

    @admin.display(description='Content')
    def content_preview(self, obj):
        return obj.content[:60]


@admin.register(CommunityPostLike)
class CommunityPostLikeAdmin(admin.ModelAdmin):
    list_display = ('post', 'user', 'created_at')


@admin.register(CommunityReply)
class CommunityReplyAdmin(admin.ModelAdmin):
    list_display = ('post', 'author', 'created_at')
    search_fields = ('author__name', 'content')
