import React, { useState, useEffect, useMemo } from 'react';
import {
    Play,
    Trophy,
    Flame,
    Calendar as CalendarIcon,
    ChevronLeft,
    ChevronRight,
    Video,
    ArrowRight,
    Send,
    BookOpen,
    Award,
    Compass,
    Bot,
    Crown,
    TrendingUp,
} from 'lucide-react';
import './StudentDashboard.css';
import api from '../api';
import { extractList, hasFeatureAccess, isUpgradeRequiredError } from '../utils/helpers';

function getTimeGreeting() {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good Morning';
    if (hour < 17) return 'Good Afternoon';
    return 'Good Evening';
}

function getCourseBadge(progress) {
    if (progress >= 100) return { label: 'Completed', cls: 'completed' };
    if (progress > 0) return { label: 'In Progress', cls: 'in-progress' };
    return { label: 'Enrolled', cls: 'enrolled' };
}

function buildCalendarGrid(year, month) {
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();
    const cells = [];

    for (let i = firstDay - 1; i >= 0; i -= 1) {
        cells.push({ day: prevMonthDays - i, currentMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
        cells.push({ day: d, currentMonth: true });
    }
    while (cells.length < 35) {
        cells.push({ day: cells.length - (firstDay + daysInMonth) + 1, currentMonth: false });
    }
    return cells.slice(0, 35);
}

const CATEGORY_GRADIENTS = [
    'linear-gradient(135deg, #0ea5e9 0%, #3b82f6 55%, #1e1b4b 100%)',
    'linear-gradient(135deg, #6366f1 0%, #8b5cf6 55%, #1e1b4b 100%)',
    'linear-gradient(135deg, #2563eb 0%, #06b6d4 55%, #0f172a 100%)',
    'linear-gradient(135deg, #7c3aed 0%, #ec4899 55%, #1e1b4b 100%)',
];

export function StudentDashboard({
    userData,
    onSeeAllCourses,
    onContinueCourse,
    onEnrollCourse,
    onOpenClassroom,
    onOpenBadges,
    onUpgrade,
}) {
    const hasAiAccess = hasFeatureAccess(userData, 'ai_tutor_access');
    const hasLiveAccess = hasFeatureAccess(userData, 'live_classes_access');
    const [aiUpgradeLocked, setAiUpgradeLocked] = useState(false);
    const [dashboardData, setDashboardData] = useState(null);
    const [liveClasses, setLiveClasses] = useState([]);
    const [earnedBadges, setEarnedBadges] = useState([]);
    const [isLoading, setIsLoading] = useState(true);

    const today = useMemo(() => new Date(), []);
    const [calMonth, setCalMonth] = useState(() => ({
        year: new Date().getFullYear(),
        month: new Date().getMonth(),
    }));

    const [aiInput, setAiInput] = useState('');
    const [aiReply, setAiReply] = useState('');
    const [aiLoading, setAiLoading] = useState(false);

    useEffect(() => {
        let mounted = true;
        const loadAll = async () => {
            const [dashRes, liveRes, badgeRes] = await Promise.allSettled([
                api.get('students/dashboard/'),
                api.get('live-classes/'),
                api.get('progress/my-badges/'),
            ]);

            if (!mounted) return;

            if (dashRes.status === 'fulfilled' && dashRes.value?.data?.success) {
                setDashboardData(dashRes.value.data.data);
            }
            if (liveRes.status === 'fulfilled') {
                setLiveClasses(extractList(liveRes.value).slice(0, 3));
            }
            if (badgeRes.status === 'fulfilled') {
                setEarnedBadges(extractList(badgeRes.value).slice(0, 3));
            }
            setIsLoading(false);
        };

        loadAll();
        return () => { mounted = false; };
    }, []);

    const firstName = (userData?.name || 'Learner').trim().split(' ')[0];
    const enrolledCount = dashboardData?.total_enrolled_courses ?? 0;
    const overallProgress = Math.round(dashboardData?.overall_progress ?? 0);
    const lessonsCompleted = dashboardData?.total_lessons_completed ?? 0;
    const attendancePct = Math.round(dashboardData?.attendance_percentage ?? 0);
    const recentCourses = dashboardData?.recent_courses ?? [];

    const monthLabel = new Date(calMonth.year, calMonth.month, 1).toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
    });
    const calendarCells = useMemo(
        () => buildCalendarGrid(calMonth.year, calMonth.month),
        [calMonth.year, calMonth.month]
    );

    const shiftMonth = (delta) => {
        setCalMonth((prev) => {
            const next = new Date(prev.year, prev.month + delta, 1);
            return { year: next.getFullYear(), month: next.getMonth() };
        });
    };

    const handleContinueHero = () => {
        if (recentCourses.length > 0 && onContinueCourse) {
            onContinueCourse(recentCourses[0].id);
        } else if (onEnrollCourse) {
            onEnrollCourse();
        }
    };

    const handleAskQbit = async (e) => {
        e.preventDefault();
        if (!hasAiAccess || aiUpgradeLocked) {
            setAiUpgradeLocked(true);
            return;
        }
        const q = aiInput.trim();
        if (!q || aiLoading) return;
        setAiLoading(true);
        try {
            const res = await api.post('ai/ask/', { query: q, scope: 'global' });
            const answer = res.data?.answer || res.data?.data?.answer || 'I am ready to help with your studies!';
            setAiReply(answer);
            setAiInput('');
        } catch (err) {
            if (isUpgradeRequiredError(err)) {
                setAiUpgradeLocked(true);
            } else {
                setAiReply('Could not reach Qbit right now. Please try again in a moment.');
            }
        } finally {
            setAiLoading(false);
        }
    };

    const ringRadius = 38;
    const ringCircumference = 2 * Math.PI * ringRadius;
    const ringOffset = ringCircumference - (Math.min(100, Math.max(0, overallProgress)) / 100) * ringCircumference;

    // Sparkline points scaled softly by overallProgress
    const pScale = Math.max(0.12, overallProgress / 100);
    const sparkPoints = [
        [8, 52 - 10 * pScale],
        [34, 52 - 18 * pScale],
        [60, 52 - 15 * pScale],
        [86, 52 - 28 * pScale],
        [112, 52 - 25 * pScale],
        [138, 52 - 36 * pScale],
        [164, 52 - 42 * pScale],
    ];
    const linePath = sparkPoints.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x} ${y.toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L 164 58 L 8 58 Z`;

    return (
        <div className="sd-shell">
            {/* Main 2-Column Workspace: Left (Hero+KPIs + My Courses) | Right (Calendar + Upcoming Classes) */}
            <div className="sd-workspace-grid">
                <div className="sd-main-col">
                    {/* Hero + 3 KPI Stack */}
                    <div className="sd-hero-row">
                        <section className="sd-hero-banner">
                            <div className="sd-hero-content">
                                <span className="sd-hero-greeting">
                                    {getTimeGreeting()}, {firstName}! <span aria-hidden="true">👋</span>
                                </span>
                                <h1 className="sd-hero-title">
                                    Keep Learning,
                                    <br />
                                    Keep <span className="sd-hero-accent">Growing!</span>
                                </h1>
                                <p className="sd-hero-sub">
                                    Your next big achievement is just a lesson away.
                                </p>
                                <button
                                    type="button"
                                    className="sd-hero-cta"
                                    onClick={handleContinueHero}
                                >
                                    <span>{recentCourses.length > 0 ? 'Continue Learning' : 'Explore Courses'}</span>
                                    <ArrowRight size={16} />
                                </button>
                            </div>

                            <div className="sd-hero-visual" aria-hidden="true">
                                <div className="sd-hero-play-card">
                                    <Play size={22} fill="#ffffff" />
                                </div>
                            </div>
                        </section>

                        <section className="sd-kpi-stack">
                            <div className="sd-kpi-card">
                                <div className="sd-kpi-icon violet">
                                    <Play size={16} fill="currentColor" />
                                </div>
                                <div className="sd-kpi-meta">
                                    <div className="sd-kpi-value">{isLoading ? '—' : enrolledCount}</div>
                                    <div className="sd-kpi-label">Courses Enrolled</div>
                                </div>
                            </div>

                            <div className="sd-kpi-card">
                                <div className="sd-kpi-icon amber">
                                    <Trophy size={16} />
                                </div>
                                <div className="sd-kpi-meta">
                                    <div className="sd-kpi-value">{isLoading ? '—' : `${overallProgress}%`}</div>
                                    <div className="sd-kpi-label">Overall Progress</div>
                                </div>
                            </div>

                            <div className="sd-kpi-card">
                                <div className="sd-kpi-icon flame">
                                    <Flame size={16} />
                                </div>
                                <div className="sd-kpi-meta">
                                    <div className="sd-kpi-value">
                                        {isLoading ? '—' : (attendancePct > 0 ? `${attendancePct}%` : lessonsCompleted)}
                                    </div>
                                    <div className="sd-kpi-label">
                                        {attendancePct > 0 ? 'Attendance Rate' : 'Lessons Completed'}
                                    </div>
                                </div>
                            </div>
                        </section>
                    </div>

                    {/* My Courses Row */}
                    <section className="sd-courses-section">
                        <div className="sd-section-head">
                            <div className="sd-section-title">
                                <BookOpen size={17} className="sd-title-icon" />
                                <h2>My Courses</h2>
                            </div>
                            <button type="button" className="sd-link-btn" onClick={() => onSeeAllCourses?.()}>
                                View All Courses <ArrowRight size={13} />
                            </button>
                        </div>

                        {recentCourses.length > 0 ? (
                            <div className="sd-courses-grid">
                                {recentCourses.slice(0, 4).map((course, idx) => {
                                    const pct = Math.round(course.progress_percentage ?? 0);
                                    const badge = getCourseBadge(pct);
                                    return (
                                        <div
                                            key={course.id}
                                            className="sd-course-card"
                                            onClick={() => onContinueCourse?.(course.id)}
                                        >
                                            <div
                                                className="sd-course-thumb"
                                                style={{
                                                    background: course.cover_image
                                                        ? `url(${course.cover_image}) center/cover no-repeat`
                                                        : CATEGORY_GRADIENTS[idx % CATEGORY_GRADIENTS.length],
                                                }}
                                            >
                                                <span className={`sd-course-pill ${badge.cls}`}>{badge.label}</span>
                                            </div>
                                            <div className="sd-course-body">
                                                <h3>{course.title}</h3>
                                                <div className="sd-course-foot">
                                                    <div className="sd-course-bar-wrap">
                                                        <div className="sd-course-bar">
                                                            <div className="sd-course-bar-fill" style={{ width: `${pct}%` }} />
                                                        </div>
                                                        <span>{pct}%</span>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        className="sd-course-play"
                                                        aria-label={`Continue ${course.title}`}
                                                    >
                                                        <Play size={12} fill="#ffffff" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="sd-empty-courses" style={{ padding: '28px 18px', textAlign: 'center', borderRadius: '14px', background: 'rgba(255,255,255,0.03)', border: '1px dashed rgba(148,163,184,0.22)' }}>
                                <p style={{ margin: '0 0 12px', color: '#94a3b8', fontSize: '0.92rem' }}>
                                    You haven&apos;t enrolled in any courses yet.
                                </p>
                                <button
                                    type="button"
                                    className="sd-link-btn"
                                    onClick={() => onEnrollCourse?.()}
                                    style={{ margin: '0 auto', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                                >
                                    <span>Browse Course Catalog</span>
                                    <ArrowRight size={13} />
                                </button>
                            </div>
                        )}
                    </section>
                </div>

                {/* Right Rail: My Calendar + Upcoming Classes */}
                <aside className="sd-right-rail">
                    <div className="sd-panel sd-calendar-panel">
                        <div className="sd-panel-head">
                            <span className="sd-panel-title">
                                <CalendarIcon size={15} className="sd-title-icon" />
                                My Calendar
                            </span>
                            <button type="button" className="sd-link-btn" onClick={() => onOpenClassroom?.()}>
                                View All <ArrowRight size={12} />
                            </button>
                        </div>

                        <div className="sd-cal-nav">
                            <button type="button" aria-label="Previous month" onClick={() => shiftMonth(-1)}>
                                <ChevronLeft size={14} />
                            </button>
                            <span>{monthLabel}</span>
                            <button type="button" aria-label="Next month" onClick={() => shiftMonth(1)}>
                                <ChevronRight size={14} />
                            </button>
                        </div>

                        <div className="sd-cal-weekdays">
                            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                                <span key={d}>{d}</span>
                            ))}
                        </div>

                        <div className="sd-cal-grid">
                            {calendarCells.map((cell, idx) => {
                                const isToday =
                                    cell.currentMonth &&
                                    cell.day === today.getDate() &&
                                    calMonth.month === today.getMonth() &&
                                    calMonth.year === today.getFullYear();
                                return (
                                    <span
                                        key={`${idx}-${cell.day}`}
                                        className={`sd-cal-day ${cell.currentMonth ? '' : 'muted'} ${isToday ? 'today' : ''}`}
                                    >
                                        {cell.day}
                                    </span>
                                );
                            })}
                        </div>

                        <div className="sd-cal-next-event">
                            <div className="sd-cal-next-copy">
                                <strong>{liveClasses[0]?.title || 'No Live Class Today'}</strong>
                                <span>
                                    {liveClasses[0]?.scheduled_at
                                        ? new Date(liveClasses[0].scheduled_at).toLocaleString()
                                        : 'Check Upcoming Classes'}
                                </span>
                            </div>
                            <Video size={15} />
                        </div>
                    </div>

                    <div className="sd-panel sd-classes-panel">
                        <div className="sd-panel-head">
                            <span className="sd-panel-title">
                                <Video size={15} className="sd-title-icon" />
                                Upcoming Classes
                            </span>
                            <button type="button" className="sd-link-btn" onClick={() => onOpenClassroom?.()}>
                                View All <ArrowRight size={12} />
                            </button>
                        </div>

                        {!hasLiveAccess ? (
                            <div className="sd-empty-mini">
                                <span>Live lectures require Pro or Ultimate. Recorded lectures are available in Classroom.</span>
                                <button type="button" className="sd-link-btn" onClick={() => onOpenClassroom?.()}>
                                    Recorded Lectures
                                </button>
                            </div>
                        ) : liveClasses.filter((cls) => cls.status !== 'ended').length > 0 ? (
                            <div className="sd-classes-list">
                                {liveClasses.filter((cls) => cls.status !== 'ended').map((cls) => (
                                    <div className="sd-class-row" key={cls.id}>
                                        <div className="sd-class-avatar">
                                            {(cls.teacher_name || 'M').charAt(0).toUpperCase()}
                                        </div>
                                        <div className="sd-class-info">
                                            <strong>{cls.title}</strong>
                                            <span>
                                                {cls.scheduled_at
                                                    ? new Date(cls.scheduled_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                                                    : 'Scheduled'}
                                            </span>
                                        </div>
                                        <button
                                            type="button"
                                            className="sd-join-btn"
                                            onClick={() => onOpenClassroom?.()}
                                        >
                                            Join
                                        </button>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="sd-empty-mini">
                                <span>No live sessions scheduled yet.</span>
                                <button type="button" className="sd-link-btn" onClick={() => onOpenClassroom?.()}>
                                    Open Classroom
                                </button>
                            </div>
                        )}
                    </div>
                </aside>
            </div>

            {/* Bottom 4-Card Row */}
            <section className="sd-bottom-grid">
                {/* 1. Your Progress (Ring + Sparkline) */}
                <div className="sd-panel sd-bottom-card">
                    <div className="sd-panel-head">
                        <span className="sd-panel-title">
                            <TrendingUp size={15} className="sd-title-icon" />
                            Your Progress
                        </span>
                        <button type="button" className="sd-link-btn" onClick={() => onSeeAllCourses?.()}>
                            View Details <ArrowRight size={12} />
                        </button>
                    </div>
                    <div className="sd-progress-body">
                        <div className="sd-ring-col">
                            <div className="sd-ring-wrap">
                                <svg width="96" height="96" viewBox="0 0 96 96">
                                    <circle
                                        cx="48"
                                        cy="48"
                                        r={ringRadius}
                                        stroke="rgba(255,255,255,0.1)"
                                        strokeWidth="9"
                                        fill="none"
                                    />
                                    <circle
                                        cx="48"
                                        cy="48"
                                        r={ringRadius}
                                        stroke="url(#sdRingGrad)"
                                        strokeWidth="9"
                                        strokeLinecap="round"
                                        fill="none"
                                        strokeDasharray={ringCircumference}
                                        strokeDashoffset={ringOffset}
                                        transform="rotate(-90 48 48)"
                                    />
                                    <defs>
                                        <linearGradient id="sdRingGrad" x1="0" y1="0" x2="1" y2="1">
                                            <stop offset="0%" stopColor="#38bdf8" />
                                            <stop offset="100%" stopColor="#8b5cf6" />
                                        </linearGradient>
                                    </defs>
                                </svg>
                                <div className="sd-ring-label">{overallProgress}%</div>
                            </div>
                            <span className="sd-ring-caption">Overall Progress</span>
                        </div>

                        <div className="sd-spark-wrap">
                            <span className="sd-spark-pill">{overallProgress}%</span>
                            <svg className="sd-spark-svg" viewBox="0 0 172 64" fill="none">
                                <defs>
                                    <linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stopColor="#6366f1" stopOpacity="0.45" />
                                        <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
                                    </linearGradient>
                                </defs>
                                <path d={areaPath} fill="url(#sparkFill)" />
                                <path d={linePath} stroke="#818cf8" strokeWidth="2.2" strokeLinecap="round" />
                                {sparkPoints.map(([x, y], idx) => (
                                    <circle key={idx} cx={x} cy={y} r="2.6" fill="#c7d2fe" />
                                ))}
                            </svg>
                            <div className="sd-spark-days">
                                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                                    <span key={d}>{d}</span>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>

                {/* 2. Achievements */}
                <div className="sd-panel sd-bottom-card">
                    <div className="sd-panel-head">
                        <span className="sd-panel-title">
                            <Trophy size={15} className="sd-title-icon amber" />
                            Achievements
                        </span>
                        <button type="button" className="sd-link-btn" onClick={() => onOpenBadges?.()}>
                            View All <ArrowRight size={12} />
                        </button>
                    </div>
                    <div className="sd-badges-row">
                        {earnedBadges.length > 0 ? (
                            earnedBadges.map((item, idx) => (
                                <div className="sd-badge-tile" key={item.id || idx}>
                                    <div className={`sd-badge-hex tier-${idx % 3}`}>
                                        <Award size={19} />
                                    </div>
                                    <strong>{item.badge?.name || item.name || 'Badge'}</strong>
                                    <span>{item.badge?.rarity || 'Earned'}</span>
                                </div>
                            ))
                        ) : (
                            <div style={{ width: '100%', padding: '16px 10px', textAlign: 'center', color: '#94a3b8', fontSize: '0.86rem' }}>
                                Complete lessons and quizzes to earn your first badge.
                            </div>
                        )}
                    </div>
                </div>

                {/* 3. Unlock Your Full Potential */}
                <div className="sd-promo-card">
                    <div className="sd-promo-body">
                        <h3>Unlock Your Full Potential</h3>
                        <p>Discover curated courses, interactive quizzes, and verified certificates.</p>
                        <button type="button" className="sd-promo-btn" onClick={() => onEnrollCourse?.()}>
                            <span>Explore Catalog</span>
                            <Compass size={14} />
                        </button>
                    </div>
                    <div className="sd-promo-art" aria-hidden="true">
                        <Crown size={36} className="sd-promo-crown" />
                        <div className="sd-promo-steps">
                            <span />
                            <span />
                            <span />
                        </div>
                    </div>
                </div>

                {/* 4. AI Learning Assistant */}
                <div className="sd-panel sd-ai-card">
                    <div className="sd-ai-head">
                        <div className="sd-ai-bot">
                            <Bot size={17} />
                        </div>
                        <div>
                            <strong>AI Learning Assistant</strong>
                            <span className="sd-ai-status">
                                <span className="sd-online-dot" /> {!hasAiAccess || aiUpgradeLocked ? 'Pro Plan' : 'Online'}
                            </span>
                        </div>
                    </div>

                    {!hasAiAccess || aiUpgradeLocked ? (
                        <>
                            <div className="sd-ai-bubble">
                                AI Tutor is locked on your current plan. Upgrade to Pro or Ultimate for 24/7 Qbit assistance.
                            </div>
                            <button
                                type="button"
                                className="sd-promo-btn"
                                onClick={() => onUpgrade?.()}
                                style={{ width: '100%', justifyContent: 'center' }}
                            >
                                <span>Upgrade to Unlock AI</span>
                                <ArrowRight size={14} />
                            </button>
                        </>
                    ) : (
                        <>
                            <div className="sd-ai-bubble">
                                {aiReply || `Hey ${firstName}! 👋 How can I help you today? Ask me about your courses, topics, or study plan!`}
                            </div>

                            <form className="sd-ai-input-row" onSubmit={handleAskQbit}>
                                <input
                                    type="text"
                                    placeholder="Ask me something..."
                                    value={aiInput}
                                    onChange={(e) => setAiInput(e.target.value)}
                                />
                                <button type="submit" aria-label="Send to Qbit" disabled={aiLoading}>
                                    <Send size={14} />
                                </button>
                            </form>
                        </>
                    )}
                </div>
            </section>
        </div>
    );
}
