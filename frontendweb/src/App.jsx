import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import './App.css';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { LoginPage } from './components/LoginPage';
import { AnnouncementPopup } from './components/AnnouncementPopup';
import api from './api';

const RESTORABLE_PAGES = new Set([
    'dashboard', 'courses', 'assignments', 'quizzes', 'progress', 'community', 'classroom', 'doubts', 'badges', 'leaderboard', 'premium',
    'notifications', 'contact', 'profile', 'course_catalog', 'parents',
]);

const NAV_CTX_KEY = 'mentiq_nav_ctx';

function loadNavCtx() {
    if (typeof window === 'undefined') return {};
    try {
        const raw = sessionStorage.getItem(NAV_CTX_KEY);
        return raw ? JSON.parse(raw) : {};
    } catch {
        return {};
    }
}

function clearSessionRouteState() {
    if (typeof window === 'undefined') return;
    try {
        sessionStorage.removeItem(NAV_CTX_KEY);
        Object.keys(sessionStorage)
            .filter((k) => k === 'mentiq_ai_chat' || k.startsWith('mentiq_ai_chat_'))
            .forEach((k) => sessionStorage.removeItem(k));
    } catch {
        // Ignore sessionStorage errors
    }
}

function resolveRestorablePage(hashPage, navCtx = {}) {
    if (hashPage === 'course_detail') return navCtx.selectedCourseId ? 'course_detail' : 'courses';
    if (hashPage === 'lesson_view') {
        return navCtx.selectedLesson ? 'lesson_view' : (navCtx.selectedCourseId ? 'course_detail' : 'courses');
    }
    if (hashPage === 'curriculum_management' || hashPage === 'attendance') {
        return navCtx.selectedCourseId ? hashPage : 'dashboard';
    }
    if (hashPage === 'quiz') {
        return navCtx.selectedQuizId ? 'quiz' : (navCtx.selectedCourseId ? 'course_detail' : 'courses');
    }
    if (hashPage === 'quiz_result') {
        return navCtx.quizResult ? 'quiz_result' : (navCtx.selectedCourseId ? 'course_detail' : 'courses');
    }
    return RESTORABLE_PAGES.has(hashPage) ? hashPage : 'dashboard';
}

function getPageFromHash() {
    if (typeof window === 'undefined') return '';
    return window.location.hash.replace(/^#\/?/, '').trim();
}

// Lazy-loaded role dashboards & feature pages
const StudentDashboard = lazy(() => import('./components/StudentDashboard').then(m => ({ default: m.StudentDashboard })));
const TeacherDashboard = lazy(() => import('./components/TeacherDashboard').then(m => ({ default: m.TeacherDashboard })));
const ParentDashboard = lazy(() => import('./components/ParentDashboard').then(m => ({ default: m.ParentDashboard })));
const ProfilePage = lazy(() => import('./components/ProfilePage').then(m => ({ default: m.ProfilePage })));
const NotificationsPage = lazy(() => import('./components/NotificationsPage').then(m => ({ default: m.NotificationsPage })));
const ContactUsPage = lazy(() => import('./components/ContactUsPage').then(m => ({ default: m.ContactUsPage })));
const MyCoursesPage = lazy(() => import('./components/MyCoursesPage').then(m => ({ default: m.MyCoursesPage })));
const AssignmentsPage = lazy(() => import('./components/AssignmentsPage').then(m => ({ default: m.AssignmentsPage })));
const QuizzesPage = lazy(() => import('./components/QuizzesPage').then(m => ({ default: m.QuizzesPage })));
const ProgressPage = lazy(() => import('./components/ProgressPage').then(m => ({ default: m.ProgressPage })));
const CommunityPage = lazy(() => import('./components/CommunityPage').then(m => ({ default: m.CommunityPage })));
const CourseDetailPage = lazy(() => import('./components/CourseDetailPage').then(m => ({ default: m.CourseDetailPage })));
const QuizTakingPage = lazy(() => import('./components/QuizTakingPage').then(m => ({ default: m.QuizTakingPage })));
const QuizResultPage = lazy(() => import('./components/QuizResultPage').then(m => ({ default: m.QuizResultPage })));
const DoubtsPage = lazy(() => import('./components/DoubtsPage').then(m => ({ default: m.DoubtsPage })));
const CurriculumManagementPage = lazy(() => import('./components/CurriculumManagementPage').then(m => ({ default: m.CurriculumManagementPage })));
const AttendanceMarkingPage = lazy(() => import('./components/AttendanceMarkingPage').then(m => ({ default: m.AttendanceMarkingPage })));
const CourseCatalogPage = lazy(() => import('./components/CourseCatalogPage').then(m => ({ default: m.CourseCatalogPage })));
const ClassroomPage = lazy(() => import('./components/ClassroomPage').then(m => ({ default: m.ClassroomPage })));
const LessonViewPage = lazy(() => import('./components/LessonViewPage').then(m => ({ default: m.LessonViewPage })));
const TeacherParents = lazy(() => import('./components/TeacherParents').then(m => ({ default: m.TeacherParents })));
const BadgeGallery = lazy(() => import('./components/BadgeGallery'));
const LeaderboardPage = lazy(() => import('./components/LeaderboardPage'));
const PremiumPage = lazy(() => import('./components/PremiumPage'));

class PageErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false };
    }

    static getDerivedStateFromError() {
        return { hasError: true };
    }

    componentDidCatch(error, info) {
        console.error('View render error:', error, info);
    }

    componentDidUpdate(prevProps) {
        if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
            this.setState({ hasError: false });
        }
    }

    render() {
        if (this.state.hasError) {
            return (
                <div className="premium-page-wrapper" style={{ textAlign: 'center', padding: '4rem 2rem' }}>
                    <h2 style={{ color: 'white', marginBottom: '0.75rem' }}>Something went wrong loading this view</h2>
                    <p style={{ color: '#94a3b8', marginBottom: '1.5rem' }}>Please return to your dashboard and try again.</p>
                    <button
                        className="cyber-submit-btn"
                        onClick={() => {
                            this.setState({ hasError: false });
                            this.props.onRecover?.();
                        }}
                    >
                        RETURN TO DASHBOARD
                    </button>
                </div>
            );
        }
        return this.props.children;
    }
}

const PageLoader = () => (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '60vh', gap: '1rem' }}>
        <div className="splash-loader" style={{ width: '160px' }}>
            <div className="splash-loader-bar"></div>
        </div>
        <span style={{ color: '#94a3b8', fontSize: '0.9rem' }}>Loading workspace...</span>
    </div>
);

function App() {
    const initialCtx = loadNavCtx();
    const [currentPage, setCurrentPage] = useState('login');
    const [userRole, setUserRole] = useState('student');
    const [userData, setUserData] = useState(null);
    const [isInitializing, setIsInitializing] = useState(() =>
        typeof window !== 'undefined' ? Boolean(localStorage.getItem('accessToken')) : false
    );
    const [selectedCourseId, setSelectedCourseId] = useState(initialCtx.selectedCourseId || null);
    const [selectedQuizId, setSelectedQuizId] = useState(initialCtx.selectedQuizId || null);
    const [quizResult, setQuizResult] = useState(initialCtx.quizResult || null);
    const [selectedCourseTitle, setSelectedCourseTitle] = useState(initialCtx.selectedCourseTitle || '');
    const [selectedLesson, setSelectedLesson] = useState(initialCtx.selectedLesson || null);
    const [courseLessons, setCourseLessons] = useState([]);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        try {
            sessionStorage.setItem(
                NAV_CTX_KEY,
                JSON.stringify({
                    selectedCourseId,
                    selectedCourseTitle,
                    selectedQuizId,
                    quizResult,
                    selectedLesson,
                })
            );
        } catch {
            // Ignore sessionStorage errors
        }
    }, [selectedCourseId, selectedCourseTitle, selectedQuizId, quizResult, selectedLesson]);

    const navigateTo = useCallback((page, replace = false) => {
        setCurrentPage(page);
        if (typeof window !== 'undefined' && page !== 'onboarding' && page !== 'login') {
            const targetHash = `#/${page}`;
            if (window.location.hash !== targetHash) {
                if (replace) {
                    window.history.replaceState({ page }, '', targetHash);
                } else {
                    window.history.pushState({ page }, '', targetHash);
                }
            }
        }
    }, []);

    const handleSubscriptionUpdated = useCallback((subscription, entitlements) => {
        setUserData((prev) => {
            if (!prev) return prev;
            return {
                ...prev,
                ...(entitlements ? { entitlements } : {}),
                ...(subscription ? { active_subscription: subscription } : {}),
            };
        });
    }, []);

    useEffect(() => {
        const token = localStorage.getItem('accessToken');

        if (token) {
            api.get('auth/profile/')
                .then(res => {
                    if (res.data && res.data.data) {
                        const user = res.data.data.user || res.data.data;
                        setUserData(user);
                        if (user.role) setUserRole(user.role.toLowerCase());
                        const hashPage = getPageFromHash();
                        const initialPage = resolveRestorablePage(hashPage, loadNavCtx());
                        navigateTo(initialPage, true);
                    } else {
                        localStorage.removeItem('accessToken');
                        localStorage.removeItem('refreshToken');
                        setCurrentPage('login');
                    }
                })
                .catch(() => {
                    localStorage.removeItem('accessToken');
                    localStorage.removeItem('refreshToken');
                    setCurrentPage('login');
                })
                .finally(() => {
                    setIsInitializing(false);
                });
        } else {
            setCurrentPage('login');
            setIsInitializing(false);
        }
    }, [navigateTo]);

    useEffect(() => {
        const handlePopState = () => {
            if (!userData) return;
            const hashPage = getPageFromHash() || 'dashboard';
            if (hashPage === 'course_detail' && !selectedCourseId) {
                setCurrentPage('courses');
            } else if (hashPage === 'lesson_view' && !selectedLesson) {
                setCurrentPage(selectedCourseId ? 'course_detail' : 'courses');
            } else if (hashPage === 'quiz' && !selectedQuizId) {
                setCurrentPage(selectedCourseId ? 'course_detail' : 'courses');
            } else if (hashPage === 'quiz_result' && !quizResult) {
                setCurrentPage(selectedCourseId ? 'course_detail' : 'courses');
            } else if ((hashPage === 'curriculum_management' || hashPage === 'attendance') && !selectedCourseId) {
                setCurrentPage('dashboard');
            } else {
                setCurrentPage(hashPage);
            }
        };

        window.addEventListener('popstate', handlePopState);
        return () => window.removeEventListener('popstate', handlePopState);
    }, [quizResult, selectedCourseId, selectedLesson, selectedQuizId, userData]);

    useEffect(() => {
        const handleSessionExpired = () => {
            setUserData(null);
            setUserRole('student');
            setSelectedCourseId(null);
            setSelectedCourseTitle('');
            setSelectedQuizId(null);
            setQuizResult(null);
            setSelectedLesson(null);
            clearSessionRouteState();
            setCurrentPage('login');
            if (typeof window !== 'undefined' && window.location.hash) {
                window.history.replaceState(null, '', window.location.pathname + window.location.search);
            }
        };

        window.addEventListener('auth:session_expired', handleSessionExpired);
        return () => window.removeEventListener('auth:session_expired', handleSessionExpired);
    }, []);

    if (isInitializing) {
        return (
            <div className="splash-screen" role="status" aria-live="polite" aria-label="Preparing your MentiQ workspace">
                <div className="splash-grid-bg" aria-hidden="true" />
                <div className="splash-glow splash-glow-primary" aria-hidden="true" />
                <div className="splash-glow splash-glow-secondary" aria-hidden="true" />

                <div className="splash-card">
                    <div className="splash-orb-stage" aria-hidden="true">
                        <div className="splash-orbit-ring" />
                        <div className="splash-orb">
                            <div className="splash-orb-inner">
                                <img src="/Logo.png" alt="MentiQ" className="splash-logo-img" />
                            </div>
                        </div>
                    </div>

                    <h1 className="splash-title">MentiQ</h1>
                    <div className="splash-pill-tag">Learn &bull; Practice &bull; Grow</div>

                    <div className="splash-status-row">
                        <span className="splash-live-dot" aria-hidden="true" />
                        <p className="splash-subtitle">Syncing your learning workspace...</p>
                    </div>

                    <div className="splash-loader">
                        <div className="splash-loader-bar" />
                    </div>

                    <div className="splash-modules" aria-hidden="true">
                        <span className="splash-module-chip">Courses</span>
                        <span className="splash-module-chip delay-1">Progress</span>
                        <span className="splash-module-chip delay-2">AI Tutor</span>
                    </div>
                </div>
            </div>
        );
    }

    const handleLoginSuccess = (userObj) => {
        if (userObj) {
            if (userObj.role) setUserRole(userObj.role.toLowerCase());
            setUserData(userObj);
        }
        navigateTo('dashboard', true);
    };

    const handleLogout = async () => {
        try {
            const refreshToken = localStorage.getItem('refreshToken');
            if (refreshToken) {
                await api.post('auth/logout/', { refresh: refreshToken });
            }
        } catch {
            // Proceed with local logout even if backend call fails
        }
        localStorage.removeItem('accessToken');
        localStorage.removeItem('refreshToken');
        clearSessionRouteState();
        setUserData(null);
        setUserRole('student');
        setSelectedCourseId(null);
        setSelectedCourseTitle('');
        setSelectedQuizId(null);
        setQuizResult(null);
        setSelectedLesson(null);
        setCurrentPage('login');
        if (typeof window !== 'undefined' && window.location.hash) {
            window.history.replaceState(null, '', window.location.pathname + window.location.search);
        }
    };

    if (currentPage === 'login') {
        return <LoginPage onBack={handleLoginSuccess} />;
    }

    const isTeacher = userRole === 'teacher';
    const isStudent = userRole === 'student';
    const isParent = userRole === 'parent';
    const shouldHideHeader = currentPage !== 'dashboard';

    const renderPageContent = () => {
        // ══════════ SHARED / ROLE-SPECIFIC PAGES ══════════
        if (currentPage === 'profile') {
            return (
                <ProfilePage
                    userData={userData}
                    onBackToDashboard={() => navigateTo('dashboard')}
                    onLogout={handleLogout}
                    onUpdateProfile={(newProfile) => setUserData(prev => ({ ...prev, ...newProfile }))}
                />
            );
        }
        if (currentPage === 'notifications') {
            return <NotificationsPage userData={userData} onBack={() => navigateTo('dashboard')} />;
        }
        if (currentPage === 'contact') {
            return (
                <ContactUsPage
                    onBack={() => navigateTo('dashboard')}
                    userData={userData}
                    onUpgrade={() => navigateTo('premium')}
                />
            );
        }

        if (!isParent) {
            if (currentPage === 'community') {
                return <CommunityPage userData={userData} onUpgrade={() => navigateTo('premium')} />;
            }
            if (currentPage === 'progress') {
                return <ProgressPage userData={userData} onUpgrade={() => navigateTo('premium')} />;
            }
            if (currentPage === 'quizzes') {
                return (
                    <QuizzesPage
                        userData={userData}
                        onUpgrade={() => navigateTo('premium')}
                        onTakeQuiz={(id) => {
                            setSelectedQuizId(id);
                            navigateTo('quiz');
                        }}
                        onBrowseCourses={() => navigateTo('course_catalog')}
                    />
                );
            }
            if (currentPage === 'assignments') {
                return (
                    <AssignmentsPage
                        userData={userData}
                        onUpgrade={() => navigateTo('premium')}
                        onSelectCourse={(id) => {
                            setSelectedCourseId(id);
                            navigateTo('course_detail');
                        }}
                        onBrowseCourses={() => navigateTo('course_catalog')}
                    />
                );
            }
            if (currentPage === 'courses') {
                return (
                    <MyCoursesPage
                        userData={userData}
                        onUpgrade={() => navigateTo('premium')}
                        onBack={() => navigateTo('dashboard')}
                        onSelectCourse={(id) => {
                            setSelectedCourseId(id);
                            navigateTo(isTeacher ? 'curriculum_management' : 'course_detail');
                        }}
                        onBrowseCourses={() => navigateTo('course_catalog')}
                        onOpenRewards={() => navigateTo('badges')}
                        userRole={userRole}
                    />
                );
            }
            if (currentPage === 'classroom') {
                return (
                    <ClassroomPage
                        onBack={() => navigateTo('dashboard')}
                        userRole={userRole}
                        userData={userData}
                        onUpgrade={() => navigateTo('premium')}
                    />
                );
            }
            if (currentPage === 'doubts') {
                return (
                    <DoubtsPage
                        onBack={() => navigateTo('dashboard')}
                        userRole={userRole}
                        userData={userData}
                        onUpgrade={() => navigateTo('premium')}
                    />
                );
            }
            if (currentPage === 'course_detail') {
                return (
                    <CourseDetailPage
                        courseId={selectedCourseId}
                        userData={userData}
                        onUpgrade={() => navigateTo('premium')}
                        onBack={() => navigateTo('dashboard')}
                        onTakeQuiz={(id) => { setSelectedQuizId(id); navigateTo('quiz'); }}
                        onStartLesson={(lesson, allLessons) => {
                            setSelectedLesson(lesson);
                            setCourseLessons(allLessons);
                            navigateTo('lesson_view');
                        }}
                    />
                );
            }
            if (currentPage === 'lesson_view') {
                return (
                    <LessonViewPage
                        lesson={selectedLesson}
                        userRole={userRole}
                        userData={userData}
                        onBack={() => navigateTo('course_detail')}
                        onNext={() => {
                            const idx = courseLessons.findIndex(l => l.id === selectedLesson?.id);
                            if (idx >= 0 && idx < courseLessons.length - 1) setSelectedLesson(courseLessons[idx + 1]);
                        }}
                        onPrev={() => {
                            const idx = courseLessons.findIndex(l => l.id === selectedLesson?.id);
                            if (idx > 0) setSelectedLesson(courseLessons[idx - 1]);
                        }}
                        hasNext={courseLessons.findIndex(l => l.id === selectedLesson?.id) < courseLessons.length - 1}
                        hasPrev={courseLessons.findIndex(l => l.id === selectedLesson?.id) > 0}
                    />
                );
            }
            if (currentPage === 'quiz') {
                return (
                    <QuizTakingPage
                        quizId={selectedQuizId}
                        userRole={userRole}
                        onBack={() => navigateTo('course_detail')}
                        onComplete={(result) => { setQuizResult(result); navigateTo('quiz_result'); }}
                    />
                );
            }
            if (currentPage === 'quiz_result') {
                return (
                    <QuizResultPage
                        result={quizResult}
                        quizId={selectedQuizId}
                        onBack={() => navigateTo('course_detail')}
                        onRetake={() => navigateTo('quiz')}
                    />
                );
            }
        }

        if (isTeacher) {
            if (currentPage === 'parents') {
                return <TeacherParents onBack={() => navigateTo('dashboard')} />;
            }
            if (currentPage === 'curriculum_management') {
                return (
                    <CurriculumManagementPage
                        courseId={selectedCourseId}
                        onBack={() => navigateTo('courses')}
                    />
                );
            }
            if (currentPage === 'attendance') {
                return (
                    <AttendanceMarkingPage
                        courseId={selectedCourseId}
                        courseTitle={selectedCourseTitle}
                        onBack={() => navigateTo('dashboard')}
                    />
                );
            }
        }

        if (isStudent) {
            if (currentPage === 'course_catalog') {
                return (
                    <CourseCatalogPage
                        userData={userData}
                        onUpgrade={() => navigateTo('premium')}
                        onBack={() => navigateTo('dashboard')}
                        onEnrollSuccess={(courseId) => {
                            setSelectedCourseId(courseId);
                            navigateTo('course_detail');
                        }}
                    />
                );
            }
            if (currentPage === 'badges') {
                return (
                    <BadgeGallery
                        userData={userData}
                        onUpgrade={() => navigateTo('premium')}
                        onNavigate={(page) => navigateTo(page)}
                    />
                );
            }
            if (currentPage === 'leaderboard') {
                return <LeaderboardPage userData={userData} onUpgrade={() => navigateTo('premium')} />;
            }
            if (currentPage === 'premium') {
                return (
                    <PremiumPage
                        onContact={() => navigateTo('contact')}
                        onBrowseCourses={() => navigateTo('course_catalog')}
                        onSubscriptionUpdated={handleSubscriptionUpdated}
                    />
                );
            }
        }

        // ══════════ ROLE DASHBOARD FALLBACKS ══════════
        if (isParent) {
            return <ParentDashboard userData={userData} />;
        }
        if (isTeacher) {
            return (
                <TeacherDashboard
                    userData={userData}
                    userRole={userRole}
                    onMarkAttendance={(id, title) => {
                        setSelectedCourseId(id);
                        setSelectedCourseTitle(title);
                        navigateTo('attendance');
                    }}
                    onOpenCourses={() => navigateTo('courses')}
                onOpenAssignments={() => navigateTo('assignments')}
                onOpenQuizzes={() => navigateTo('quizzes')}
                onOpenProgress={() => navigateTo('progress')}
                onOpenCommunity={() => navigateTo('community')}
                    onOpenClassroom={() => navigateTo('classroom')}
                    onOpenDoubts={() => navigateTo('doubts')}
                    onOpenParents={() => navigateTo('parents')}
                />
            );
        }
        return (
            <StudentDashboard
                userData={userData}
                userRole={userRole}
                onSeeAllCourses={() => navigateTo('courses')}
                onContinueCourse={(id) => { setSelectedCourseId(id); navigateTo('course_detail'); }}
                onEnrollCourse={() => navigateTo('course_catalog')}
                onOpenClassroom={() => navigateTo('classroom')}
                onOpenBadges={() => navigateTo('badges')}
                onUpgrade={() => navigateTo('premium')}
            />
        );
    };

    return (
        <>
            <Sidebar
                onOpenContact={() => navigateTo('contact')}
                onGoHome={() => navigateTo('dashboard')}
                onOpenCourses={() => navigateTo('courses')}
                onOpenAssignments={() => navigateTo('assignments')}
                onOpenQuizzes={() => navigateTo('quizzes')}
                onOpenProgress={() => navigateTo('progress')}
                onOpenCommunity={() => navigateTo('community')}
                onOpenClassroom={() => navigateTo('classroom')}
                onOpenDoubts={() => navigateTo('doubts')}
                onLogout={handleLogout}
                currentPage={currentPage}
                userRole={userRole}
                userData={userData}
                onOpenBadges={() => navigateTo('badges')}
                onOpenLeaderboard={() => navigateTo('leaderboard')}
                onOpenParents={() => navigateTo('parents')}
                onOpenCatalog={() => navigateTo('course_catalog')}
                onOpenPremium={() => navigateTo('premium')}
                onOpenProfile={() => navigateTo('profile')}
                onOpenNotifications={() => navigateTo('notifications')}
            />
            <div className={`main-content ${currentPage === 'classroom' ? 'classroom-mode' : ''} ${currentPage === 'lesson_view' ? 'lesson-view-mode' : ''} ${currentPage === 'doubts' ? 'mentorship-mode' : ''}`}>
                {!shouldHideHeader && (
                    <Header
                        onGetStarted={() => setCurrentPage('login')}
                        userData={userData}
                        isLoggedIn={!!userData}
                        onOpenProfile={() => navigateTo('profile')}
                        onOpenNotifications={() => navigateTo('notifications')}
                        onNavigate={(page) => navigateTo(page)}
                        currentPage={currentPage}
                        userRole={userRole}
                    />
                )}

                <PageErrorBoundary resetKey={currentPage} onRecover={() => navigateTo('dashboard')}>
                    <Suspense fallback={<PageLoader />}>
                        {renderPageContent()}
                    </Suspense>
                </PageErrorBoundary>
            </div>

            {currentPage === 'dashboard' && userData && (
                <AnnouncementPopup userRole={userRole} userData={userData} />
            )}
        </>
    );
}

export default App;
