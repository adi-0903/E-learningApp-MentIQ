import React, { useState, useEffect, useMemo } from 'react';
import { Clock, ArrowRight, BarChart3, Code2, Sparkles, CheckCircle2 } from 'lucide-react';
import './QuizzesPage.css';
import api from '../api';
import { extractList, extractApiError, hasFeatureAccess, isUpgradeRequiredError, getPlanName } from '../utils/helpers';
import { UpgradeLockCard } from './UpgradeLockCard';

const getQuizTheme = (title = '', index = 0) => {
    const t = title.toLowerCase();
    if (t.includes('python')) return 'python';
    if (t.includes('data') || t.includes('analytic') || t.includes('ml')) return 'data';
    if (t.includes('web') || t.includes('react') || t.includes('html') || t.includes('js')) return 'web';
    return ['python', 'data', 'web'][index % 3];
};

function QuizEmblem({ theme }) {
    if (theme === 'python') {
        return (
            <div className="qz-emblem qz-emblem-python" aria-hidden="true">
                <svg viewBox="0 0 64 64" width="54" height="54" fill="none">
                    <defs>
                        <linearGradient id="pyBlue" x1="8" y1="6" x2="38" y2="38" gradientUnits="userSpaceOnUse">
                            <stop offset="0%" stopColor="#60a5fa" />
                            <stop offset="100%" stopColor="#2563eb" />
                        </linearGradient>
                        <linearGradient id="pyGold" x1="26" y1="26" x2="56" y2="58" gradientUnits="userSpaceOnUse">
                            <stop offset="0%" stopColor="#fde047" />
                            <stop offset="100%" stopColor="#eab308" />
                        </linearGradient>
                    </defs>
                    <path
                        d="M31.8 8C20.4 8 21.1 12.9 21.1 12.9l.02 5.1h10.9v1.5H16.8S9.5 18.7 9.5 30.2s6.4 11.1 6.4 11.1h3.8v-5.3s-.2-6.4 6.3-6.4h10.8s6.1.1 6.1-5.9V13.9S43.8 8 31.8 8zm-6 3.5a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 0 1 0-4.2z"
                        fill="url(#pyBlue)"
                    />
                    <path
                        d="M32.2 56c11.4 0 10.7-4.9 10.7-4.9l-.02-5.1H32v-1.5h15.2s7.3.8 7.3-10.7-6.4-11.1-6.4-11.1h-3.8V28s.2 6.4-6.3 6.4H27.2s-6.1-.1-6.1 5.9v9.8S20.2 56 32.2 56zm6-3.5a2.1 2.1 0 1 1 0-4.2 2.1 2.1 0 0 1 0 4.2z"
                        fill="url(#pyGold)"
                    />
                </svg>
            </div>
        );
    }

    if (theme === 'data') {
        return (
            <div className="qz-emblem qz-emblem-data" aria-hidden="true">
                <BarChart3 size={34} strokeWidth={2.3} />
            </div>
        );
    }

    return (
        <div className="qz-emblem qz-emblem-web" aria-hidden="true">
            <Code2 size={34} strokeWidth={2.4} />
        </div>
    );
}

export function QuizzesPage({ onTakeQuiz, onBrowseCourses, userData, onUpgrade }) {
    const hasAccess = hasFeatureAccess(userData, 'quizzes_access');
    const planName = getPlanName(userData);
    const [quizzes, setQuizzes] = useState([]);
    const [activeTab, setActiveTab] = useState('available');
    const [isLoading, setIsLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState('');
    const [upgradeLocked, setUpgradeLocked] = useState(false);

    useEffect(() => {
        if (!hasAccess) {
            setUpgradeLocked(true);
            setQuizzes([]);
            setIsLoading(false);
            return;
        }
        const loadQuizzes = async () => {
            setIsLoading(true);
            setErrorMsg('');
            setUpgradeLocked(false);
            try {
                const res = await api.get('quizzes/');
                setQuizzes(extractList(res));
            } catch (err) {
                console.error('Error loading quizzes:', err);
                if (isUpgradeRequiredError(err)) {
                    setUpgradeLocked(true);
                } else {
                    setErrorMsg(extractApiError(err, 'Failed to load quizzes.'));
                }
                setQuizzes([]);
            } finally {
                setIsLoading(false);
            }
        };
        loadQuizzes();
    }, [hasAccess]);

    const normalizedQuizzes = useMemo(
        () =>
            quizzes.map((q, idx) => {
                const questionCount = Number(q.question_count ?? q.questions?.length ?? 0);
                const totalMarks = Number(q.total_marks ?? questionCount);
                const duration = Number(q.duration ?? 0);
                const completed = Boolean(q.is_completed || q.completed || q.user_attempt || (q.attempts_count ?? 0) > 0);
                return {
                    ...q,
                    questionCount,
                    totalMarks,
                    duration,
                    completed,
                    bestScore: q.best_score,
                    theme: q.theme || getQuizTheme(q.title, idx),
                };
            }),
        [quizzes]
    );

    const visibleQuizzes = useMemo(() => {
        if (activeTab === 'completed') {
            return normalizedQuizzes.filter((q) => q.completed);
        }
        return normalizedQuizzes.filter((q) => !q.completed);
    }, [normalizedQuizzes, activeTab]);

    const handleStart = (quiz) => {
        onTakeQuiz?.(quiz.id);
    };

    if (!hasAccess || upgradeLocked) {
        return (
            <div className="qz-page fade-in">
                <div className="qz-header">
                    <h1 className="qz-title">Quizzes</h1>
                    <p className="qz-subtitle">Test your knowledge with interactive quizzes</p>
                </div>

                <UpgradeLockCard
                    title="Quizzes Require a Paid Plan"
                    description={`Your current plan (${planName}) includes course access only. Upgrade to MentiQ Starter, Pro, or Ultimate to take interactive quizzes and track scores.`}
                    requiredPlan="Starter, Pro, or Ultimate"
                    onUpgrade={onUpgrade}
                    onSecondaryAction={onBrowseCourses}
                    secondaryLabel={onBrowseCourses ? 'Browse Courses' : undefined}
                />
            </div>
        );
    }

    return (
        <div className="qz-page fade-in">
            <div className="qz-header">
                <h1 className="qz-title">Quizzes</h1>
                <p className="qz-subtitle">Test your knowledge with interactive quizzes</p>
            </div>

            <div className="qz-tabs" role="tablist" aria-label="Quiz status filter">
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'available'}
                    className={`qz-tab ${activeTab === 'available' ? 'active' : ''}`}
                    onClick={() => setActiveTab('available')}
                >
                    Available
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'completed'}
                    className={`qz-tab ${activeTab === 'completed' ? 'active' : ''}`}
                    onClick={() => setActiveTab('completed')}
                >
                    Completed
                </button>
            </div>

            {errorMsg && <div className="qz-error">{errorMsg}</div>}

            {isLoading ? (
                <div className="qz-empty">
                    <Sparkles size={26} />
                    <p>Loading quizzes...</p>
                </div>
            ) : normalizedQuizzes.length === 0 ? (
                <div className="qz-empty">
                    <Sparkles size={32} />
                    <h3>No quizzes available yet</h3>
                    <p>Enroll in courses with interactive quizzes to test your knowledge here.</p>
                    <button
                        type="button"
                        className="qz-start-btn"
                        onClick={() => onBrowseCourses?.()}
                    >
                        <span>Explore Courses</span>
                        <ArrowRight size={15} />
                    </button>
                </div>
            ) : visibleQuizzes.length === 0 ? (
                <div className="qz-empty">
                    <CheckCircle2 size={32} />
                    <h3>
                        {activeTab === 'completed'
                            ? 'No completed quizzes yet'
                            : 'All quizzes completed!'}
                    </h3>
                    <p>
                        {activeTab === 'completed'
                            ? 'Start an available quiz to see your completed attempts here.'
                            : 'Great job! Check your Completed tab or explore new courses.'}
                    </p>
                    <button
                        type="button"
                        className="qz-start-btn"
                        onClick={() => setActiveTab(activeTab === 'completed' ? 'available' : 'completed')}
                    >
                        <span>{activeTab === 'completed' ? 'View Available' : 'View Completed'}</span>
                        <ArrowRight size={15} />
                    </button>
                </div>
            ) : (
                <div className="qz-grid">
                    {visibleQuizzes.map((quiz) => (
                        <div
                            key={quiz.id}
                            className="qz-card"
                            onClick={() => handleStart(quiz)}
                        >
                            <QuizEmblem theme={quiz.theme} />

                            <h2 className="qz-card-title">{quiz.title}</h2>
                            <div className="qz-card-meta">
                                {quiz.questionCount} Questions • {quiz.totalMarks} Marks
                            </div>
                            <div className="qz-card-time">
                                <Clock size={14} />
                                <span>{quiz.duration} min</span>
                            </div>

                            <button
                                type="button"
                                className="qz-start-btn"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handleStart(quiz);
                                }}
                            >
                                <span>{quiz.completed ? 'Retake' : 'Start'}</span>
                                <ArrowRight size={15} />
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
