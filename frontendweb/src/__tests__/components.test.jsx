import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiMocks = vi.hoisted(() => ({
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
}));

vi.mock('../api', () => ({
    default: apiMocks,
    API_URL: 'http://localhost:8000/api/v1/',
    cognitiveAPI: { sendPulse: vi.fn().mockResolvedValue({}) },
    premiumAPI: {
        getPlans: () => apiMocks.get('payments/plans/'),
        subscribe: (id, cycle) => apiMocks.post(`payments/plans/${id}/subscribe/`, { billing_cycle: cycle }),
    },
    assignmentAPI: {
        list: (params) => apiMocks.get('assignments/', { params }),
        submit: (id, payload) => apiMocks.post(`assignments/${id}/submit/`, payload),
    },
    studentAnalyticsAPI: {
        getDashboard: () => apiMocks.get('students/dashboard/'),
        getProgressAnalytics: (timeframe) => apiMocks.get('students/progress-analytics/', { params: { timeframe } }),
    },
}));

vi.mock('../api.js', () => ({
    default: apiMocks,
    API_URL: 'http://localhost:8000/api/v1/',
    cognitiveAPI: { sendPulse: vi.fn().mockResolvedValue({}) },
    premiumAPI: {
        getPlans: () => apiMocks.get('payments/plans/'),
        subscribe: (id, cycle) => apiMocks.post(`payments/plans/${id}/subscribe/`, { billing_cycle: cycle }),
    },
    assignmentAPI: {
        list: (params) => apiMocks.get('assignments/', { params }),
        submit: (id, payload) => apiMocks.post(`assignments/${id}/submit/`, payload),
    },
    studentAnalyticsAPI: {
        getDashboard: () => apiMocks.get('students/dashboard/'),
        getProgressAnalytics: (timeframe) => apiMocks.get('students/progress-analytics/', { params: { timeframe } }),
    },
}));

import { QuizResultPage } from '../components/QuizResultPage';
import { QuizTakingPage } from '../components/QuizTakingPage';
import { LessonViewPage } from '../components/LessonViewPage';
import BadgeCard from '../components/BadgeCard';
import { ContactUsPage } from '../components/ContactUsPage';
import { DoubtsPage } from '../components/DoubtsPage';
import { Header } from '../components/Header';
import { PremiumPage } from '../components/PremiumPage';
import { AnnouncementPopup } from '../components/AnnouncementPopup';
import { LoginPage } from '../components/LoginPage';
import { StudentDashboard } from '../components/StudentDashboard';
import { AssignmentsPage } from '../components/AssignmentsPage';
import { CourseCatalogPage } from '../components/CourseCatalogPage';
import { QuizzesPage } from '../components/QuizzesPage';
import { ClassroomPage } from '../components/ClassroomPage';

describe('Component verification suite', () => {
    beforeEach(() => {
        apiMocks.get.mockReset();
        apiMocks.post.mockReset();
        apiMocks.put.mockReset();
        window.scrollTo = vi.fn();
    });

    it('QuizResultPage renders safe empty fallback when result is null', () => {
        const onBack = vi.fn();
        render(<QuizResultPage result={null} onBack={onBack} onRetake={vi.fn()} />);
        expect(screen.getByText('No quiz result available.')).toBeInTheDocument();
        fireEvent.click(screen.getByText('RETURN TO COURSE'));
        expect(onBack).toHaveBeenCalledTimes(1);
    });

    it('QuizTakingPage uses quiz.duration and submits selected answers', async () => {
        const onComplete = vi.fn();
        apiMocks.get.mockResolvedValue({
            data: {
                success: true,
                data: {
                    id: 'q1',
                    title: 'Algebra Basics',
                    duration: 15,
                    questions: [
                        {
                            id: 'ques-1',
                            question_text: 'What is 2 + 2?',
                            option_a: '3',
                            option_b: '4',
                            option_c: '5',
                            option_d: '6',
                        },
                    ],
                },
            },
        });
        apiMocks.post.mockResolvedValue({
            data: { success: true, data: { passed: true, percentage: 100, score: 1, total_questions: 1 } },
        });

        render(<QuizTakingPage quizId="q1" userRole="student" onBack={vi.fn()} onComplete={onComplete} />);

        expect(await screen.findByText('What is 2 + 2?')).toBeInTheDocument();
        expect(screen.getByText('15:00')).toBeInTheDocument();

        fireEvent.click(screen.getByText('4'));
        fireEvent.click(screen.getByText('SUBMIT ASSESSMENT'));

        await waitFor(() => {
            expect(apiMocks.post).toHaveBeenCalledWith(
                'quizzes/q1/submit/',
                expect.objectContaining({ answers: { 'ques-1': 'b' } })
            );
            expect(onComplete).toHaveBeenCalledWith({ passed: true, percentage: 100, score: 1, total_questions: 1 });
        });
    });

    it('LessonViewPage renders YouTube embed safely and ignores javascript: video URLs', async () => {
        apiMocks.get.mockResolvedValue({
            data: {
                success: true,
                data: {
                    id: 'l1',
                    title: 'Intro Video',
                    sequence_number: 1,
                    content: 'First paragraph',
                    video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
                },
            },
        });

        const { rerender } = render(
            <LessonViewPage
                lesson={{ id: 'l1', title: 'Intro Video', content: 'First paragraph', video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }}
                userRole="student"
                onBack={vi.fn()}
                onNext={vi.fn()}
                onPrev={vi.fn()}
                hasNext={false}
                hasPrev={false}
            />
        );

        const iframe = await screen.findByTitle('Intro Video');
        expect(iframe).toHaveAttribute('src', 'https://www.youtube.com/embed/dQw4w9WgXcQ');

        apiMocks.get.mockResolvedValue({
            data: {
                success: true,
                data: {
                    id: 'l2',
                    title: 'Unsafe Lesson',
                    sequence_number: 2,
                    content: 'Body',
                    video_url: 'javascript:alert(1)',
                },
            },
        });

        rerender(
            <LessonViewPage
                lesson={{ id: 'l2', title: 'Unsafe Lesson', content: 'Body', video_url: 'javascript:alert(1)' }}
                userRole="student"
                onBack={vi.fn()}
                onNext={vi.fn()}
                onPrev={vi.fn()}
                hasNext={false}
                hasPrev={false}
            />
        );

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Unsafe Lesson' })).toBeInTheDocument();
        });
        expect(screen.queryByText('Open Video')).not.toBeInTheDocument();
    });

    it('BadgeCard blocks unsafe javascript: certificate and icon URLs while allowing https links', () => {
        const { rerender } = render(
            <BadgeCard
                earned
                badge={{
                    name: 'Safe Badge',
                    rarity: 'EPIC',
                    icon_url: 'javascript:alert(1)',
                    certificate_url: 'javascript:alert(2)',
                }}
            />
        );
        expect(screen.getByAltText('Safe Badge')).toHaveAttribute('src', '/Qbit.png');
        expect(screen.queryByText(/View Certificate/)).not.toBeInTheDocument();

        rerender(
            <BadgeCard
                earned
                badge={{
                    name: 'Valid Badge',
                    rarity: 'LEGENDARY',
                    icon_url: 'https://cdn.mentiq.test/badge.png',
                    certificate_url: 'https://cdn.mentiq.test/cert.pdf',
                }}
            />
        );
        expect(screen.getByAltText('Valid Badge')).toHaveAttribute('src', 'https://cdn.mentiq.test/badge.png');
        expect(screen.getByText(/View Certificate/)).toHaveAttribute('href', 'https://cdn.mentiq.test/cert.pdf');
    });

    it('ContactUsPage posts form payload to emails/contact/', async () => {
        apiMocks.post.mockResolvedValue({ data: { success: true } });

        render(<ContactUsPage onBack={vi.fn()} userData={{ name: 'Maya', email: 'maya@example.com' }} />);

        fireEvent.change(screen.getByRole('combobox'), { target: { name: 'subject', value: 'Technical Support' } });
        fireEvent.change(screen.getByPlaceholderText('Write your message here...'), {
            target: { name: 'message', value: 'Need help with lesson playback' },
        });
        fireEvent.click(screen.getByRole('button', { name: /send message/i }));

        await waitFor(() => {
            expect(apiMocks.post).toHaveBeenCalledWith('emails/contact/', {
                name: 'Maya',
                email: 'maya@example.com',
                subject: 'Technical Support',
                message: 'Need help with lesson playback',
            });
            expect(screen.getByText('Message Sent!')).toBeInTheDocument();
        });
    });

    it('DoubtsPage routes AI mentor chat through POST ai/ask/ without hitting student history endpoints', async () => {
        apiMocks.get.mockResolvedValue({
            data: [
                {
                    id: 'ai-mentor',
                    name: 'Qbit AI Mentor',
                    role: 'AI Tutor',
                    subject: 'All Subjects',
                    expertise: ['Math', 'Science'],
                    availability: '24/7',
                    is_ai: true,
                    image: '/Qbit.png',
                    rating: '5.0',
                    reviews: 99,
                },
            ],
        });
        apiMocks.post.mockResolvedValue({ data: { answer: 'Photosynthesis converts light energy into chemical energy.' } });

        render(<DoubtsPage onBack={vi.fn()} userRole="student" />);

        expect(await screen.findByText('AI Tutor')).toBeInTheDocument();

        // Must not call students/messages/history/ai-mentor/
        expect(apiMocks.get).not.toHaveBeenCalledWith('students/messages/history/ai-mentor/');

        fireEvent.change(screen.getByPlaceholderText('Type your question here...'), {
            target: { value: 'Explain photosynthesis' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Send question' }));

        await waitFor(() => {
            expect(apiMocks.post).toHaveBeenCalledWith('ai/ask/', { query: 'Explain photosynthesis', scope: 'global' });
            expect(screen.getByText('Photosynthesis converts light energy into chemical energy.')).toBeInTheDocument();
        });
    });

    it('Header supports quick-jump search and scopes unread announcements per user', async () => {
        const onNavigate = vi.fn();
        apiMocks.get.mockResolvedValue({
            data: [
                { id: 'a1', title: 'Notice 1', content: 'Body', created_at: '2026-01-01T00:00:00Z' },
                { id: 'a2', title: 'Notice 2', content: 'Body', created_at: '2026-01-02T00:00:00Z' },
            ],
        });
        localStorage.setItem('read_announcements_u1', JSON.stringify(['a1']));

        render(
            <Header
                isLoggedIn
                currentPage="dashboard"
                userRole="student"
                userData={{ id: 'u1', name: 'Student One', role: 'student' }}
                onNavigate={onNavigate}
                onOpenProfile={vi.fn()}
                onOpenNotifications={vi.fn()}
                onGetStarted={vi.fn()}
            />
        );

        const searchInput = screen.getByPlaceholderText(/Search courses/i);
        fireEvent.change(searchInput, { target: { value: 'Prem' } });
        fireEvent.click(await screen.findByText('Go Premium'));
        expect(onNavigate).toHaveBeenCalledWith('premium');

        expect(await screen.findByText('1')).toBeInTheDocument();
    });

    it('PremiumPage renders plans and displays API error when fetch fails', async () => {
        apiMocks.get.mockRejectedValueOnce({ response: { data: { error: { message: 'Subscription service down' } } } });

        const { unmount } = render(<PremiumPage onContact={vi.fn()} onBrowseCourses={vi.fn()} />);
        expect(await screen.findByText('Subscription service down')).toBeInTheDocument();
        unmount();

        apiMocks.get.mockResolvedValueOnce({
            data: {
                success: true,
                active_plan_id: null,
                data: [
                    {
                        id: 'plan-pro',
                        tier: 'pro',
                        name: 'MentiQ Pro',
                        description: 'Pro access',
                        quarterly_price: '1999.00',
                        annual_price: '4999.00',
                        currency: 'INR',
                        max_courses: -1,
                        max_downloads: -1,
                        ai_tutor_access: true,
                        live_classes_access: true,
                        certificate_access: true,
                        analytics_access: true,
                        priority_support: false,
                        custom_features: [],
                        is_popular: true,
                        badge_text: 'Most Popular',
                    },
                ],
            },
        });
        render(<PremiumPage onContact={vi.fn()} onBrowseCourses={vi.fn()} />);
        expect((await screen.findAllByText('MentiQ Pro')).length).toBeGreaterThanOrEqual(1);
    });

    it('AnnouncementPopup scopes dismissed HIGH-priority announcements per user account', async () => {
        vi.useFakeTimers();
        try {
            apiMocks.get.mockResolvedValue({
                data: [
                    {
                        id: 'ann-1',
                        title: 'Exam Schedule',
                        content: 'Midterms start Monday',
                        priority: 'high',
                        target_audience: 'students',
                    },
                ],
            });
            localStorage.setItem('ann_popup_stu-1_ann-1', '2');

            const { rerender } = render(<AnnouncementPopup userRole="student" userData={{ id: 'stu-1' }} />);
            await act(async () => {
                await vi.advanceTimersByTimeAsync(900);
            });
            expect(screen.queryByText('Exam Schedule')).not.toBeInTheDocument();

            rerender(<AnnouncementPopup userRole="student" userData={{ id: 'stu-2' }} />);
            await act(async () => {
                await vi.advanceTimersByTimeAsync(900);
            });
            expect(screen.getByText('Exam Schedule')).toBeInTheDocument();
        } finally {
            vi.useRealTimers();
        }
    });

    it('LoginPage allows student-only account creation without teacher role option', async () => {
        const onBack = vi.fn();
        apiMocks.post.mockResolvedValue({
            data: {
                success: true,
                data: {
                    user: { id: 'stu-99', name: 'New Student', email: 'new@mentiq.com', role: 'student' },
                    tokens: { access: 'acc-123', refresh: 'ref-123' },
                },
            },
        });

        render(<LoginPage onBack={onBack} />);
        fireEvent.click(screen.getByText('Create Student Account'));

        expect(screen.getByText(/Students only/i)).toBeInTheDocument();
        expect(screen.queryByRole('combobox')).not.toBeInTheDocument();

        fireEvent.change(screen.getByPlaceholderText('Full Name'), { target: { value: 'New Student' } });
        fireEvent.change(screen.getByPlaceholderText('Student Email Address'), { target: { value: 'new@mentiq.com' } });
        fireEvent.change(screen.getByPlaceholderText('Password'), { target: { value: 'StrongPass123!' } });
        fireEvent.change(screen.getByPlaceholderText('Confirm Password'), { target: { value: 'StrongPass123!' } });

        fireEvent.click(screen.getByRole('button', { name: /Create Student Account/i }));

        await waitFor(() => {
            expect(apiMocks.post).toHaveBeenCalledWith('auth/register/', {
                name: 'New Student',
                email: 'new@mentiq.com',
                password: 'StrongPass123!',
                password_confirm: 'StrongPass123!',
                role: 'student',
            });
            expect(localStorage.getItem('accessToken')).toBe('acc-123');
            expect(localStorage.getItem('refreshToken')).toBe('ref-123');
            expect(onBack).toHaveBeenCalledWith({
                id: 'stu-99',
                name: 'New Student',
                email: 'new@mentiq.com',
                role: 'student',
            });
        });
    });

    it('StudentDashboard renders hero, KPIs, courses, and AI assistant from API data', async () => {
        apiMocks.get.mockImplementation((url) => {
            if (url === 'students/dashboard/') {
                return Promise.resolve({
                    data: {
                        success: true,
                        data: {
                            total_enrolled_courses: 3,
                            overall_progress: 72,
                            total_lessons_completed: 9,
                            attendance_percentage: 90,
                            total_quizzes_taken: 4,
                            recent_courses: [
                                { id: 'c-1', title: 'Machine Learning', progress_percentage: 70 },
                            ],
                        },
                    },
                });
            }
            return Promise.resolve({ data: { results: [] } });
        });

        const onContinueCourse = vi.fn();
        render(
            <StudentDashboard
                userData={{ id: 'stu-1', name: 'Aditya Singhal' }}
                onSeeAllCourses={vi.fn()}
                onContinueCourse={onContinueCourse}
                onEnrollCourse={vi.fn()}
                onOpenClassroom={vi.fn()}
                onOpenBadges={vi.fn()}
            />
        );

        expect(await screen.findByText('Machine Learning')).toBeInTheDocument();
        expect(screen.getByText('Courses Enrolled').previousElementSibling).toHaveTextContent('3');
        expect(screen.getByText('90%')).toBeInTheDocument();
        expect(screen.getAllByText(/Aditya!/).length).toBeGreaterThanOrEqual(2);

        fireEvent.click(screen.getByText('Machine Learning'));
        expect(onContinueCourse).toHaveBeenCalledWith('c-1');
    });

    it('AssignmentsPage locks Free-tier students with upgrade CTA and renders assignments for Paid students', async () => {
        const onUpgrade = vi.fn();
        const freeUser = {
            id: 'stu-free',
            role: 'student',
            entitlements: { is_free_tier: true, max_courses: 5, assignments_access: false },
        };
        const { rerender } = render(
            <AssignmentsPage userData={freeUser} onUpgrade={onUpgrade} onBrowseCourses={vi.fn()} />
        );

        expect(await screen.findByText('Assignments Require a Paid Plan')).toBeInTheDocument();
        expect(apiMocks.get).not.toHaveBeenCalledWith('assignments/', expect.anything());
        fireEvent.click(screen.getByRole('button', { name: /Upgrade to Unlock/i }));
        expect(onUpgrade).toHaveBeenCalledTimes(1);

        apiMocks.get.mockImplementation((url) => {
            if (url === 'assignments/') {
                return Promise.resolve({
                    data: {
                        success: true,
                        data: [{ id: 'asg-1', title: 'Neural Net Lab', course: 'c1', course_title: 'AI 101' }],
                    },
                });
            }
            return Promise.resolve({ data: { success: true, data: { overall_progress: 50 } } });
        });

        rerender(
            <AssignmentsPage
                userData={{
                    id: 'stu-paid',
                    role: 'student',
                    entitlements: { is_free_tier: false, max_courses: -1, assignments_access: true },
                }}
                onUpgrade={onUpgrade}
            />
        );
        expect(await screen.findByText('Neural Net Lab')).toBeInTheDocument();
    });

    it('CourseCatalogPage enforces 5-course cap for Free-tier students and routes excess enrollments to upgrade', async () => {
        const onUpgrade = vi.fn();
        const enrolledFive = Array.from({ length: 5 }, (_, i) => ({ id: `enr-${i}`, title: `Enrolled ${i}` }));
        apiMocks.get.mockImplementation((url) => {
            if (url === 'courses/') {
                return Promise.resolve({
                    data: {
                        data: [
                            ...enrolledFive,
                            { id: 'c-extra', title: 'Sixth Course', is_free: true, price: 0, lesson_count: 4 },
                        ],
                    },
                });
            }
            if (url === 'students/courses/') {
                return Promise.resolve({ data: { data: enrolledFive } });
            }
            return Promise.resolve({ data: { data: [] } });
        });

        render(
            <CourseCatalogPage
                userData={{
                    id: 'stu-free',
                    role: 'student',
                    entitlements: { is_free_tier: true, max_courses: 5 },
                }}
                onBack={vi.fn()}
                onUpgrade={onUpgrade}
            />
        );

        expect(await screen.findByText('Free Plan Course Limit Reached (5 / 5 Courses)')).toBeInTheDocument();
        const upgradeBtn = screen.getByRole('button', { name: /Upgrade to Enroll/i });
        fireEvent.click(upgradeBtn);
        expect(onUpgrade).toHaveBeenCalledTimes(1);
        expect(apiMocks.post).not.toHaveBeenCalledWith('enrollments/enroll/', expect.anything());
    });

    it('QuizzesPage and DoubtsPage isolate Starter vs Pro entitlements accurately', async () => {
        const onUpgrade = vi.fn();
        const starterUser = {
            id: 'stu-starter',
            role: 'student',
            entitlements: {
                tier: 'starter',
                plan_name: 'MentiQ Starter',
                is_free_tier: false,
                max_courses: 5,
                quizzes_access: true,
                ai_tutor_access: false,
            },
        };

        apiMocks.get.mockResolvedValue({ data: { data: [] } });
        const { unmount } = render(
            <DoubtsPage userRole="student" userData={starterUser} onUpgrade={onUpgrade} />
        );
        expect(await screen.findByText('24/7 AI Tutor Requires MentiQ Pro or Ultimate')).toBeInTheDocument();
        expect(screen.getByText(/MentiQ Starter/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Upgrade to Pro/i }));
        expect(onUpgrade).toHaveBeenCalledTimes(1);
        unmount();

        apiMocks.get.mockResolvedValue({
            data: {
                data: [{ id: 'qz-1', title: 'Python Basics', question_count: 5, duration: 10 }],
            },
        });
        render(
            <QuizzesPage userData={starterUser} onTakeQuiz={vi.fn()} onBrowseCourses={vi.fn()} onUpgrade={onUpgrade} />
        );
        expect(await screen.findByText('Python Basics')).toBeInTheDocument();
    });

    it('ContactUsPage locks Priority 24/7 Support for Pro and activates priority escalation for Ultimate', async () => {
        const onUpgrade = vi.fn();
        const proUser = {
            id: 'stu-pro',
            name: 'Pro Learner',
            email: 'pro@mentiq.com',
            role: 'student',
            entitlements: { tier: 'pro', plan_name: 'MentiQ Pro', priority_support: false },
        };
        const { rerender } = render(
            <ContactUsPage onBack={vi.fn()} userData={proUser} onUpgrade={onUpgrade} />
        );
        expect(screen.getByText(/Priority 24\/7 Support is locked on MentiQ Pro/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Upgrade to Ultimate/i }));
        expect(onUpgrade).toHaveBeenCalledTimes(1);

        apiMocks.post.mockResolvedValue({ data: { success: true } });
        rerender(
            <ContactUsPage
                onBack={vi.fn()}
                userData={{
                    ...proUser,
                    entitlements: { tier: 'ultimate', plan_name: 'MentiQ Ultimate', priority_support: true },
                }}
                onUpgrade={onUpgrade}
            />
        );
        expect(screen.getByText(/Priority 24\/7 Support active on your MentiQ Ultimate plan/)).toBeInTheDocument();
        fireEvent.change(screen.getByRole('combobox'), { target: { name: 'subject', value: 'Technical Support' } });
        fireEvent.change(screen.getByPlaceholderText('Write your message here...'), {
            target: { name: 'message', value: 'Need immediate priority help' },
        });
        fireEvent.click(screen.getByRole('button', { name: /send message/i }));

        await waitFor(() => {
            expect(apiMocks.post).toHaveBeenCalledWith('emails/contact/', {
                name: 'Pro Learner',
                email: 'pro@mentiq.com',
                subject: 'Technical Support',
                message: 'Need immediate priority help',
                is_priority: true,
            });
        });
    });

    it('ClassroomPage shows only recorded lectures for Free plan and unlocks live sessions for Pro plan', async () => {
        const onUpgrade = vi.fn();
        apiMocks.get.mockImplementation((url) => {
            if (url === 'live-classes/') {
                return Promise.resolve({
                    data: {
                        data: [
                            { id: 'live-1', title: 'Live Bootcamp', status: 'live', scheduled_at: '2026-12-01T10:00:00Z' },
                            { id: 'rec-1', title: 'Python Recording Replay', status: 'ended', recording_url: 'https://cdn.mentiq.test/rec.mp4', scheduled_at: '2026-11-20T10:00:00Z' },
                        ],
                    },
                });
            }
            return Promise.resolve({ data: { success: true, data: {} } });
        });

        const { rerender } = render(
            <ClassroomPage
                userRole="student"
                userData={{
                    id: 'stu-free',
                    role: 'student',
                    entitlements: { tier: 'free', plan_name: 'Free Plan', live_classes_access: false },
                }}
                onUpgrade={onUpgrade}
            />
        );

        expect(await screen.findByText('Python Recording Replay')).toBeInTheDocument();
        expect(screen.getByText('Recorded Lectures Included • Live Lectures Locked')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Join Live/i })).not.toBeInTheDocument();

        rerender(
            <ClassroomPage
                userRole="student"
                userData={{
                    id: 'stu-pro',
                    role: 'student',
                    entitlements: { tier: 'pro', plan_name: 'MentiQ Pro', live_classes_access: true },
                }}
                onUpgrade={onUpgrade}
            />
        );
        expect(await screen.findByRole('button', { name: /Join Live/i })).toBeInTheDocument();
    });
});
