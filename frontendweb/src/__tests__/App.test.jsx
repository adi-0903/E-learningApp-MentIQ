import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiMocks = vi.hoisted(() => ({
    get: vi.fn(),
    post: vi.fn(),
}));

vi.mock('../api', () => ({
    default: apiMocks,
    API_URL: 'http://localhost:8000/api/v1/',
}));

vi.mock('../components/Sidebar', () => ({
    Sidebar: ({ currentPage }) => <div data-testid="sidebar" data-page={currentPage} />,
}));
vi.mock('../components/Header', () => ({
    Header: ({ userRole }) => <div data-testid="header" data-role={userRole} />,
}));
vi.mock('../components/LoginPage', () => ({
    LoginPage: () => <div data-testid="login-page">Login Page</div>,
}));
vi.mock('../components/AnnouncementPopup', () => ({
    AnnouncementPopup: () => null,
}));
vi.mock('../components/StudentDashboard', () => ({
    StudentDashboard: () => <div data-testid="student-dashboard">Student Dashboard</div>,
}));
vi.mock('../components/CourseDetailPage', () => ({
    CourseDetailPage: ({ courseId }) => <div data-testid="course-detail" data-course-id={courseId} />,
}));
vi.mock('../components/LessonViewPage', () => ({
    LessonViewPage: ({ lesson }) => <div data-testid="lesson-view" data-lesson-id={lesson?.id} />,
}));
vi.mock('../components/QuizResultPage', () => ({
    QuizResultPage: ({ result }) => <div data-testid="quiz-result" data-score={result?.percentage} />,
}));
vi.mock('../admin/AdminDashboard', () => ({
    AdminDashboard: () => <div data-testid="admin-dashboard">Admin Dashboard</div>,
}));
vi.mock('../admin/AdminTeachers', () => ({
    AdminTeachers: ({ autoOpenCreate }) => (
        <div data-testid="admin-teachers" data-auto-open={String(Boolean(autoOpenCreate))}>
            Admin Teachers
        </div>
    ),
}));

import App from '../App';

describe('App routing, role guards, and session expiration', () => {
    beforeEach(() => {
        localStorage.clear();
        window.location.hash = '';
        apiMocks.get.mockReset();
        apiMocks.post.mockReset();
    });

    it('renders LoginPage directly when unauthenticated without showing splash or onboarding', () => {
        render(<App />);
        expect(screen.getByTestId('login-page')).toBeInTheDocument();
        expect(screen.queryByTestId('onboarding-screen')).not.toBeInTheDocument();
    });

    it('blocks non-admin user from restoring #/admin_teachers hash and falls back to StudentDashboard', async () => {
        localStorage.setItem('accessToken', 'student-token');
        window.location.hash = '#/admin_teachers';
        apiMocks.get.mockResolvedValue({
            data: { data: { user: { id: '1', name: 'Riya', role: 'student' } } },
        });

        render(<App />);

        await waitFor(() => {
            expect(screen.getByTestId('student-dashboard')).toBeInTheDocument();
        });
        expect(screen.queryByTestId('admin-teachers')).not.toBeInTheDocument();
    });

    it('allows admin to restore #/admin_add_teacher and passes autoOpenCreate=true', async () => {
        localStorage.setItem('accessToken', 'admin-token');
        window.location.hash = '#/admin_add_teacher';
        apiMocks.get.mockResolvedValue({
            data: { data: { user: { id: '2', name: 'Admin', role: 'admin' } } },
        });

        render(<App />);

        const el = await screen.findByTestId('admin-teachers');
        expect(el).toHaveAttribute('data-auto-open', 'true');
    });

    it('redirects to LoginPage and clears hash on auth:session_expired event', async () => {
        localStorage.setItem('accessToken', 'student-token');
        window.location.hash = '#/courses';
        apiMocks.get.mockResolvedValue({
            data: { data: { user: { id: '1', name: 'Riya', role: 'student' } } },
        });

        render(<App />);
        await waitFor(() => {
            expect(screen.getByTestId('sidebar')).toBeInTheDocument();
        });

        act(() => {
            window.dispatchEvent(new CustomEvent('auth:session_expired'));
        });

        await waitFor(() => {
            expect(screen.getByTestId('login-page')).toBeInTheDocument();
        });
        expect(window.location.hash).toBe('');
        expect(sessionStorage.getItem('mentiq_nav_ctx')).toBeNull();
    });

    it('restores #/course_detail from persisted sessionStorage navigation context', async () => {
        localStorage.setItem('accessToken', 'student-token');
        sessionStorage.setItem('mentiq_nav_ctx', JSON.stringify({ selectedCourseId: 'course-99' }));
        window.location.hash = '#/course_detail';
        apiMocks.get.mockResolvedValue({
            data: { data: { user: { id: '1', name: 'Riya', role: 'student' } } },
        });

        render(<App />);

        const detail = await screen.findByTestId('course-detail');
        expect(detail).toHaveAttribute('data-course-id', 'course-99');
    });

    it('restores #/lesson_view and #/quiz_result from persisted sessionStorage navigation context', async () => {
        localStorage.setItem('accessToken', 'student-token');
        sessionStorage.setItem(
            'mentiq_nav_ctx',
            JSON.stringify({ selectedLesson: { id: 'lesson-7', title: 'Vectors' }, quizResult: { percentage: 85 } })
        );
        window.location.hash = '#/lesson_view';
        apiMocks.get.mockResolvedValue({
            data: { data: { user: { id: '1', name: 'Riya', role: 'student' } } },
        });

        const { unmount } = render(<App />);
        const lesson = await screen.findByTestId('lesson-view');
        expect(lesson).toHaveAttribute('data-lesson-id', 'lesson-7');
        unmount();

        window.location.hash = '#/quiz_result';
        render(<App />);
        const resultEl = await screen.findByTestId('quiz-result');
        expect(resultEl).toHaveAttribute('data-score', '85');
    });
});
