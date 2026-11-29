import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
    FileText,
    CheckCircle2,
    Clock,
    ClipboardCheck,
    Calendar,
    ArrowRight,
    ChevronDown,
    LayoutGrid,
    Code2,
    BarChart3,
    FlaskConical,
    BrainCircuit,
    X,
} from 'lucide-react';
import './AssignmentsPage.css';
import { assignmentAPI, studentAnalyticsAPI } from '../api';
import { extractList, extractApiError, hasFeatureAccess, isUpgradeRequiredError } from '../utils/helpers';
import { UpgradeLockCard } from './UpgradeLockCard';

const getVisualTheme = (title = '', index = 0) => {
    const t = title.toLowerCase();
    if (t.includes('machine') || t.includes('ml')) {
        return { tone: 'indigo', Icon: Code2, tag: 'ML' };
    }
    if (t.includes('analytic') || t.includes('data')) {
        return { tone: 'blue', Icon: BarChart3, tag: 'Data Science' };
    }
    if (t.includes('python')) {
        return { tone: 'green', Icon: FlaskConical, tag: 'Python' };
    }
    if (t.includes('ai') || t.includes('artificial') || t.includes('neural')) {
        return { tone: 'purple', Icon: BrainCircuit, tag: 'AI' };
    }
    const themes = [
        { tone: 'indigo', Icon: Code2, tag: 'Module' },
        { tone: 'blue', Icon: BarChart3, tag: 'Project' },
        { tone: 'green', Icon: FlaskConical, tag: 'Lab' },
        { tone: 'purple', Icon: BrainCircuit, tag: 'Practice' },
    ];
    return themes[index % themes.length];
};

const formatDueInfo = (iso, isCompleted) => {
    if (isCompleted) {
        return { dueLabel: iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Completed', daysLeftLabel: 'Submitted' };
    }
    if (!iso) {
        return { dueLabel: 'No due date', daysLeftLabel: 'Self-paced' };
    }
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) {
        return { dueLabel: 'No due date', daysLeftLabel: 'Self-paced' };
    }
    const diffDays = Math.ceil((d.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    const daysLeftLabel = diffDays < 0 ? `${Math.abs(diffDays)}d overdue` : diffDays === 0 ? 'Due today' : `${diffDays} days left`;
    return {
        dueLabel: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
        daysLeftLabel,
    };
};

export function AssignmentsPage({ onSelectCourse, onBrowseCourses, userData, onUpgrade }) {
    const hasAccess = hasFeatureAccess(userData, 'assignments_access');
    const [rawAssignments, setRawAssignments] = useState([]);
    const [overallProgress, setOverallProgress] = useState(0);
    const [isLoading, setIsLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState('');
    const [upgradeLocked, setUpgradeLocked] = useState(false);
    const [filter, setFilter] = useState('all');

    const [activeAssignment, setActiveAssignment] = useState(null);
    const [submissionText, setSubmissionText] = useState('');
    const [submissionUrl, setSubmissionUrl] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const loadAssignments = useCallback(async () => {
        if (!hasAccess) {
            setUpgradeLocked(true);
            setRawAssignments([]);
            setIsLoading(false);
            return;
        }
        setIsLoading(true);
        setErrorMsg('');
        setUpgradeLocked(false);
        try {
            const [asgRes, dashRes] = await Promise.all([
                assignmentAPI.list(),
                studentAnalyticsAPI.getDashboard().catch(() => null),
            ]);
            setRawAssignments(extractList(asgRes));
            if (dashRes?.data?.success) {
                setOverallProgress(
                    Math.min(100, Math.max(0, Math.round(Number(dashRes.data.data?.overall_progress ?? 0))))
                );
            }
        } catch (err) {
            console.error('Error loading assignments:', err);
            if (isUpgradeRequiredError(err)) {
                setUpgradeLocked(true);
            } else {
                setErrorMsg(extractApiError(err, 'Failed to load assignments.'));
            }
            setRawAssignments([]);
        } finally {
            setIsLoading(false);
        }
    }, [hasAccess]);

    useEffect(() => {
        loadAssignments();
    }, [loadAssignments]);

    const assignments = useMemo(
        () =>
            rawAssignments.map((item, idx) => {
                const isCompleted = Boolean(item.is_submitted || item.status === 'submitted' || item.status === 'graded');
                const visual = getVisualTheme(`${item.course_title || ''} ${item.title || ''}`, idx);
                const { dueLabel, daysLeftLabel } = formatDueInfo(item.due_date, isCompleted);
                return {
                    id: item.id,
                    courseId: item.course,
                    courseTitle: item.course_title || 'Course',
                    title: item.title,
                    description: item.description || `Complete the assignment requirements for ${item.course_title || 'this course'}.`,
                    tag: item.course_category ? String(item.course_category).replace(/_/g, ' ') : visual.tag,
                    tone: visual.tone,
                    Icon: visual.Icon,
                    dueLabel,
                    daysLeftLabel,
                    isCompleted,
                    maxPoints: item.max_points ?? 100,
                    submission: item.submission || null,
                };
            }),
        [rawAssignments]
    );

    const completedCount = assignments.filter((a) => a.isCompleted).length;
    const pendingCount = assignments.filter((a) => !a.isCompleted).length;
    const computedProgress = assignments.length
        ? Math.round((completedCount / assignments.length) * 100)
        : overallProgress;

    const visibleAssignments = useMemo(() => {
        if (filter === 'pending') return assignments.filter((a) => !a.isCompleted);
        if (filter === 'completed') return assignments.filter((a) => a.isCompleted);
        return assignments;
    }, [assignments, filter]);

    const openSubmissionModal = (item) => {
        setActiveAssignment(item);
        setSubmissionText(item.submission?.content || '');
        setSubmissionUrl(item.submission?.submission_url || '');
    };

    const handleSubmitAssignment = async (e) => {
        e.preventDefault();
        if (!activeAssignment || isSubmitting) return;
        setIsSubmitting(true);
        setErrorMsg('');
        try {
            const res = await assignmentAPI.submit(activeAssignment.id, {
                content: submissionText,
                submission_url: submissionUrl,
            });
            const updated = res.data?.data;
            if (updated) {
                setRawAssignments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
            }
            setActiveAssignment(null);
        } catch (err) {
            setErrorMsg(extractApiError(err, 'Failed to submit assignment.'));
        } finally {
            setIsSubmitting(false);
        }
    };

    const ringRadius = 25;
    const ringCircumference = 2 * Math.PI * ringRadius;
    const ringOffset = ringCircumference - (computedProgress / 100) * ringCircumference;

    if (!hasAccess || upgradeLocked) {
        return (
            <div className="asg-page fade-in">
                <div className="asg-header-row">
                    <div>
                        <h1 className="asg-title">Assignments</h1>
                        <p className="asg-subtitle">Complete your assignments and track progress</p>
                    </div>
                </div>

                <UpgradeLockCard
                    title="Assignments Require a Paid Plan"
                    description="Your Free plan includes up to 5 courses only. Assignments, graded submissions, and mentor feedback unlock with Starter, Pro, or Ultimate."
                    requiredPlan="Starter, Pro, or Ultimate"
                    onUpgrade={onUpgrade}
                    onSecondaryAction={onBrowseCourses}
                    secondaryLabel={onBrowseCourses ? 'Browse Free Courses' : undefined}
                />
            </div>
        );
    }

    return (
        <div className="asg-page fade-in">
            {/* Header Row */}
            <div className="asg-header-row">
                <div>
                    <h1 className="asg-title">Assignments</h1>
                    <p className="asg-subtitle">Complete your assignments and track progress</p>
                </div>

                <div className="asg-dropdown-wrap">
                    <LayoutGrid size={15} className="asg-dd-icon" />
                    <select
                        value={filter}
                        onChange={(e) => setFilter(e.target.value)}
                        aria-label="Filter assignments"
                    >
                        <option value="all">All Assignments</option>
                        <option value="pending">Pending Only</option>
                        <option value="completed">Completed Only</option>
                    </select>
                    <ChevronDown size={14} className="asg-dd-caret" />
                </div>
            </div>

            {errorMsg && <div className="asg-error">{errorMsg}</div>}

            {/* 4 KPI Cards */}
            <div className="asg-kpi-grid">
                <div className="asg-kpi-card">
                    <div className="asg-kpi-icon purple">
                        <FileText size={21} />
                    </div>
                    <div>
                        <div className="asg-kpi-val">{assignments.length}</div>
                        <div className="asg-kpi-label">Total Assignments</div>
                    </div>
                </div>

                <div className="asg-kpi-card">
                    <div className="asg-kpi-icon green">
                        <CheckCircle2 size={22} />
                    </div>
                    <div>
                        <div className="asg-kpi-val">{completedCount}</div>
                        <div className="asg-kpi-label">Completed</div>
                    </div>
                </div>

                <div className="asg-kpi-card">
                    <div className="asg-kpi-icon amber">
                        <Clock size={21} />
                    </div>
                    <div>
                        <div className="asg-kpi-val">{pendingCount}</div>
                        <div className="asg-kpi-label">Pending</div>
                    </div>
                </div>

                <div className="asg-kpi-card">
                    <div className="asg-svg-ring-wrap">
                        <svg width="62" height="62" viewBox="0 0 62 62">
                            <defs>
                                <linearGradient id="asgRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                                    <stop offset="0%" stopColor="#38bdf8" />
                                    <stop offset="100%" stopColor="#8b5cf6" />
                                </linearGradient>
                            </defs>
                            <circle
                                cx="31"
                                cy="31"
                                r={ringRadius}
                                fill="none"
                                stroke="rgba(255,255,255,0.09)"
                                strokeWidth="6"
                            />
                            <circle
                                cx="31"
                                cy="31"
                                r={ringRadius}
                                fill="none"
                                stroke="url(#asgRingGrad)"
                                strokeWidth="6"
                                strokeLinecap="round"
                                strokeDasharray={ringCircumference}
                                strokeDashoffset={ringOffset}
                                transform="rotate(-90 31 31)"
                            />
                        </svg>
                        <span className="asg-svg-ring-val">{computedProgress}%</span>
                    </div>
                    <div>
                        <div className="asg-kpi-progress-title">Overall Progress</div>
                        <div className="asg-kpi-trend">
                            {assignments.length > 0
                                ? `${completedCount} of ${assignments.length} submitted`
                                : 'No active assignments'}
                        </div>
                    </div>
                </div>
            </div>

            {/* Your Assignments List Card */}
            <div className="asg-list-card">
                <div className="asg-list-head">
                    <div className="asg-list-title">
                        <span className="asg-list-badge">
                            <ClipboardCheck size={16} />
                        </span>
                        <h2>Your Assignments</h2>
                    </div>

                    <div className="asg-tabs">
                        <button
                            type="button"
                            className={`asg-tab ${filter === 'all' ? 'active' : ''}`}
                            onClick={() => setFilter('all')}
                        >
                            All ({assignments.length})
                        </button>
                        <button
                            type="button"
                            className={`asg-tab ${filter === 'pending' ? 'active' : ''}`}
                            onClick={() => setFilter('pending')}
                        >
                            Pending ({pendingCount})
                        </button>
                        <button
                            type="button"
                            className={`asg-tab ${filter === 'completed' ? 'active' : ''}`}
                            onClick={() => setFilter('completed')}
                        >
                            Completed ({completedCount})
                        </button>
                    </div>
                </div>

                {isLoading ? (
                    <div className="asg-empty">Loading your assignments...</div>
                ) : assignments.length === 0 ? (
                    <div className="asg-empty">
                        <p>No assignments have been assigned for your enrolled courses yet.</p>
                        <button type="button" className="asg-start-btn" onClick={() => onBrowseCourses?.()}>
                            <span>Explore Courses</span>
                            <ArrowRight size={14} />
                        </button>
                    </div>
                ) : visibleAssignments.length === 0 ? (
                    <div className="asg-empty">
                        <p>No assignments match this filter.</p>
                        <button type="button" className="asg-start-btn" onClick={() => setFilter('all')}>
                            <span>Show All Assignments</span>
                            <ArrowRight size={14} />
                        </button>
                    </div>
                ) : (
                    <div className="asg-rows">
                        {visibleAssignments.map((item) => {
                            const IconComp = item.Icon;
                            return (
                                <div
                                    key={item.id}
                                    className="asg-row"
                                    onClick={() => openSubmissionModal(item)}
                                >
                                    <div className="asg-row-main">
                                        <div className={`asg-row-icon ${item.tone}`}>
                                            <IconComp size={20} />
                                        </div>
                                        <div className="asg-row-copy">
                                            <h3>{item.title}</h3>
                                            <p>{item.description}</p>
                                            <span className={`asg-tag ${item.tone}`}>{item.courseTitle}</span>
                                        </div>
                                    </div>

                                    <div className="asg-row-due">
                                        <div className="asg-due-date">
                                            <Calendar size={13} />
                                            <span>Due: {item.dueLabel}</span>
                                        </div>
                                        <div className={`asg-days-left ${item.isCompleted ? 'done' : ''}`}>
                                            {item.daysLeftLabel}
                                        </div>
                                    </div>

                                    <div className="asg-row-status">
                                        <span className={`asg-status-pill ${item.isCompleted ? 'completed' : 'pending'}`}>
                                            {item.isCompleted ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                                            <span>{item.isCompleted ? 'Completed' : 'Pending'}</span>
                                        </span>
                                    </div>

                                    <button
                                        type="button"
                                        className="asg-start-btn"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            openSubmissionModal(item);
                                        }}
                                    >
                                        <span>{item.isCompleted ? 'Review' : 'Submit'}</span>
                                        <ArrowRight size={14} />
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Stay on Track Bottom Banner */}
            <div
                className="asg-promo-banner"
                style={{ backgroundImage: 'url("/Neon Graduation Checklist Banner.png")' }}
            >
                <div className="asg-promo-scrim" />
                <div className="asg-promo-spacer" />
                <div className="asg-promo-copy">
                    <h3>Stay on Track!</h3>
                    <p>Complete your assignments to earn more certificates and boost your learning journey.</p>
                </div>
                <button
                    type="button"
                    className="asg-promo-btn"
                    onClick={() => (filter === 'all' ? onBrowseCourses?.() : setFilter('all'))}
                >
                    <span>{filter === 'all' ? 'Browse Courses' : 'View All Assignments'}</span>
                    <ArrowRight size={15} />
                </button>
            </div>

            {/* Inline Assignment Submission Modal */}
            {activeAssignment && (
                <div
                    role="dialog"
                    aria-modal="true"
                    style={{
                        position: 'fixed',
                        inset: 0,
                        background: 'rgba(6, 10, 26, 0.78)',
                        backdropFilter: 'blur(8px)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '20px',
                        zIndex: 60,
                    }}
                >
                    <div
                        style={{
                            width: '100%',
                            maxWidth: '500px',
                            background: 'linear-gradient(180deg, rgba(22, 26, 56, 0.98), rgba(14, 18, 42, 0.98))',
                            border: '1px solid rgba(129, 140, 248, 0.28)',
                            borderRadius: '18px',
                            padding: '22px',
                            color: '#f8fafc',
                        }}
                    >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '12px' }}>
                            <div>
                                <div style={{ fontSize: '0.78rem', color: '#a5b4fc', marginBottom: '4px' }}>
                                    {activeAssignment.courseTitle} • Max {activeAssignment.maxPoints} pts
                                </div>
                                <h3 style={{ margin: 0, fontSize: '1.15rem' }}>{activeAssignment.title}</h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setActiveAssignment(null)}
                                aria-label="Close modal"
                                style={{
                                    background: 'rgba(255,255,255,0.08)',
                                    border: 'none',
                                    color: '#cbd5e1',
                                    borderRadius: '8px',
                                    padding: '6px',
                                    cursor: 'pointer',
                                }}
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <p style={{ margin: '0 0 16px', fontSize: '0.9rem', color: '#cbd5e1' }}>
                            {activeAssignment.description}
                        </p>

                        <form onSubmit={handleSubmitAssignment} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                            <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.85rem', color: '#cbd5e1' }}>
                                Written Response / Notes
                                <textarea
                                    rows="4"
                                    placeholder="Describe your solution or paste notes..."
                                    value={submissionText}
                                    onChange={(e) => setSubmissionText(e.target.value)}
                                    style={{
                                        borderRadius: '10px',
                                        border: '1px solid rgba(148,163,184,0.25)',
                                        background: 'rgba(10, 14, 34, 0.72)',
                                        color: '#f8fafc',
                                        padding: '10px 12px',
                                        font: 'inherit',
                                    }}
                                />
                            </label>
                            <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.85rem', color: '#cbd5e1' }}>
                                Submission Link (Optional)
                                <input
                                    type="url"
                                    placeholder="https://github.com/..."
                                    value={submissionUrl}
                                    onChange={(e) => setSubmissionUrl(e.target.value)}
                                    style={{
                                        borderRadius: '10px',
                                        border: '1px solid rgba(148,163,184,0.25)',
                                        background: 'rgba(10, 14, 34, 0.72)',
                                        color: '#f8fafc',
                                        padding: '9px 12px',
                                        font: 'inherit',
                                    }}
                                />
                            </label>

                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px', gap: '10px' }}>
                                {activeAssignment.courseId ? (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const cid = activeAssignment.courseId;
                                            setActiveAssignment(null);
                                            onSelectCourse?.(cid);
                                        }}
                                        style={{
                                            background: 'none',
                                            border: 'none',
                                            color: '#93c5fd',
                                            cursor: 'pointer',
                                            fontSize: '0.85rem',
                                            padding: 0,
                                        }}
                                    >
                                        Open Course Material →
                                    </button>
                                ) : <span />}

                                <div style={{ display: 'flex', gap: '8px' }}>
                                    <button
                                        type="button"
                                        onClick={() => setActiveAssignment(null)}
                                        style={{
                                            padding: '9px 14px',
                                            borderRadius: '10px',
                                            border: '1px solid rgba(148,163,184,0.28)',
                                            background: 'transparent',
                                            color: '#e2e8f0',
                                            cursor: 'pointer',
                                        }}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        className="asg-start-btn"
                                        disabled={isSubmitting || (!submissionText.trim() && !submissionUrl.trim())}
                                    >
                                        <span>{isSubmitting ? 'Submitting...' : activeAssignment.isCompleted ? 'Update Submission' : 'Submit Work'}</span>
                                        <ArrowRight size={14} />
                                    </button>
                                </div>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
