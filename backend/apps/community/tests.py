from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

User = get_user_model()


class CommunityAPITests(APITestCase):
    def setUp(self):
        self.student = User.objects.create_user(
            email='community_student@mentiq.com',
            password='Password123!',
            name='Community Student',
            role='student',
        )
        self.client.force_authenticate(user=self.student)

    def test_create_like_and_reply_post(self):
        create_res = self.client.post(reverse('community:post-list-create'), {
            'content': 'Any tips for dynamic programming?',
        }, format='json')
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        post_id = create_res.data['data']['id']

        like_res = self.client.post(reverse('community:post-like', kwargs={'post_id': post_id}))
        self.assertEqual(like_res.status_code, status.HTTP_200_OK)
        self.assertTrue(like_res.data['data']['liked_by_me'])
        self.assertEqual(like_res.data['data']['likes_count'], 1)

        reply_res = self.client.post(reverse('community:post-reply', kwargs={'post_id': post_id}), {
            'content': 'Start with memoization first!',
        }, format='json')
        self.assertEqual(reply_res.status_code, status.HTTP_201_CREATED)

        list_res = self.client.get(reverse('community:post-list-create'))
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(list_res.data['data']), 1)
        self.assertEqual(len(list_res.data['data'][0]['replies']), 1)

    def test_create_and_toggle_study_group(self):
        group_res = self.client.post(reverse('community:group-list-create'), {
            'name': 'DSA Builders',
            'topic': 'Trees and graphs',
        }, format='json')
        self.assertEqual(group_res.status_code, status.HTTP_201_CREATED)
        group_id = group_res.data['data']['id']
        self.assertTrue(group_res.data['data']['is_member'])

        leave_res = self.client.post(reverse('community:group-join', kwargs={'group_id': group_id}))
        self.assertEqual(leave_res.status_code, status.HTTP_200_OK)
        self.assertFalse(leave_res.data['data']['is_member'])
