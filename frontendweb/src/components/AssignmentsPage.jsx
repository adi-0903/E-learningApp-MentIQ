import React, { useState, useEffect, useMemo } from 'react';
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
} from 'lucide-react';
import './AssignmentsPage.css';
import api from '../api';
import { extractList, extractApiError } from '../utils/helpers';

const STARTER_COURSES = [
    {
        id: 'starter-ml',
        title: 'Machine Learning',
        description: 'Build a model to predict housing prices using regression.',
        category: 'ML',
        progress_percentage: 0,
        dueDays: 2,
        isStarter: true,
    },
    {
        id: 'starter-da',
        title: 'Data Analytics Project',
        description: 'Analyze the global sales dataset and find insights.',
        category: 'Data Science',
        progress_percentage: 0,
        dueDays: 4,
        isStarter: true,
    },
    {
        id: 'starter-py',
        title: 'Python for Data Science',
        description: 'Complete the exercises on NumPy and Pandas.',
        category: 'Python',
        progress_percentage: 0,
        dueDays: 6,
        isStarter: true,
    },
    {
        id: 'starter-ai',
        title: 'Artificial Intelligence',
        description: 'Implement a chatbot using LLM APIs.',
        category: 'AI',
        progress_percentage: 0,
        dueDays: 8,
        isStarter: true,
    },
];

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

export function AssignmentsPage({ onSelectCourse, onBrowseCourses }) {
    const [courses, setCourses] = useState([]);
    const [overallProgress, setOverallProgress] = useState(0);
    const [isLoading, setIsLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState('');
    const [filter, setFilter] = useState('all');

    useEffect(() => {
        const loadAssignments = async () => {
            setIsLoading(true);
            setErrorMsg('');
            try {
                const [coursesRes, dashRes] = await Promise.all([
                    api.get('students/courses/'),
                    api.get('students/dashboard/').catch(() => null),
                ]);
                const enrolled = extractList(coursesRes);
                if (enrolled.length > 0) {
                    setCourses(enrolled);
                } else {
                    const catalogRes = await api.get('courses/').catch(() => null);
                    const catalog = catalogRes ? extractList(catalogRes) : [];
                    setCourses(catalog.length > 0 ? catalog : STARTER_COURSES);
                }
                if (dashRes?.data?.success) {
                    setOverallProgress(
                        Math.min(100, Math.max(0, Math.round(Number(dashRes.data.data?.overall_progress ?? 0))))
                    );
                }
            } catch (err) {
                console.error('Error loading assignments:', err);
                setErrorMsg(extractApiError(err, 'Failed to load assignments.'));
                setCourses(STARTER_COURSES);
            } finally {
                setIsLoading(false);
            }
        };
        loadAssignments();
    }, []);

    const assignments = useMemo(
        () =>
            courses.map((c, idx) => {
                const pct = Math.min(100, Math.max(0, Math.round(Number(c.progress_percentage ?? 0))));
                const isCompleted = pct >= 100;
                const visual = getVisualTheme(c.title, idx);
                const daysLeft = c.dueDays || (idx + 1) * 2;
                const dueDate = new Date();
                dueDate.setDate(dueDate.getDate() + daysLeft);
                const formattedTitle =
                    c.isStarter || /assignment|project|science|intelligence/i.test(c.title)
                        ? (c.title === 'Machine Learning' ? 'Machine Learning Assignment' : c.title)
                        : `${c.title} Assignment`;
                return {
                    id: c.id,
                    isStarter: Boolean(c.isStarter),
                    title: formattedTitle,
                    description: c.description || `Complete the practical exercises and assessment for ${c.title}.`,
                    tag: c.category ? String(c.category).replace(/_/g, ' ') : visual.tag,
                    tone: visual.tone,
                    Icon: visual.Icon,
                    dueLabel: dueDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
                    daysLeftLabel: isCompleted ? 'Submitted' : `${daysLeft} days left`,
                    isCompleted,
                    progress: pct,
                };
            }),
        [courses]
    );

    const completedCount = assignments.filter((a) => a.isCompleted).length;
    const pendingCount = assignments.filter((a) => !a.isCompleted).length;
    const realItems = assignments.filter((a) => !a.isStarter);
    const computedProgress = realItems.length
        ? Math.round(realItems.reduce((sum, a) => sum + a.progress, 0) / realItems.length)
        : overallProgress;

    const visibleAssignments = useMemo(() => {
        if (filter === 'pending') return assignments.filter((a) => !a.isCompleted);
        if (filter === 'completed') return assignments.filter((a) => a.isCompleted);
        return assignments;
    }, [assignments, filter]);

    const handleOpenAssignment = (item) => {
        if (item.isStarter) {
            onBrowseCourses?.();
        } else {
            onSelectCourse?.(item.id);
        }
    };

    const ringRadius = 25;
    const ringCircumference = 2 * Math.PI * ringRadius;
    const ringOffset = ringCircumference - (computedProgress / 100) * ringCircumference;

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
                            {computedProgress > 0 ? `↑ +${Math.min(18, computedProgress)}%` : 'Ready to start'}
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
                                    onClick={() => handleOpenAssignment(item)}
                                >
                                    <div className="asg-row-main">
                                        <div className={`asg-row-icon ${item.tone}`}>
                                            <IconComp size={20} />
                                        </div>
                                        <div className="asg-row-copy">
                                            <h3>{item.title}</h3>
                                            <p>{item.description}</p>
                                            <span className={`asg-tag ${item.tone}`}>{item.tag}</span>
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
                                            handleOpenAssignment(item);
                                        }}
                                    >
                                        <span>{item.isCompleted ? 'Review' : 'Start'}</span>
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
                    <span>View All Assignments</span>
                    <ArrowRight size={15} />
                </button>
            </div>
        </div>
    );
}
