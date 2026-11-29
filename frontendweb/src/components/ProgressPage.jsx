import React, { useState, useEffect } from 'react';
import { ChevronDown } from 'lucide-react';
import './ProgressPage.css';
import { studentAnalyticsAPI } from '../api';
import { extractApiError, hasFeatureAccess, isUpgradeRequiredError } from '../utils/helpers';
import { UpgradeLockCard } from './UpgradeLockCard';

export function ProgressPage({ userData, onUpgrade }) {
    const hasAccess = hasFeatureAccess(userData, 'analytics_access');
    const [timeframe, setTimeframe] = useState('6m');
    const [analytics, setAnalytics] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState('');
    const [upgradeLocked, setUpgradeLocked] = useState(false);
    const [hoveredIdx, setHoveredIdx] = useState(null);

    useEffect(() => {
        if (!hasAccess) {
            setUpgradeLocked(true);
            setAnalytics(null);
            setIsLoading(false);
            return;
        }
        const loadProgress = async () => {
            setIsLoading(true);
            setErrorMsg('');
            setUpgradeLocked(false);
            try {
                const res = await studentAnalyticsAPI.getProgressAnalytics(timeframe);
                if (res?.data?.success) {
                    setAnalytics(res.data.data);
                }
            } catch (err) {
                console.error('Error loading progress:', err);
                if (isUpgradeRequiredError(err)) {
                    setUpgradeLocked(true);
                } else {
                    setErrorMsg(extractApiError(err, 'Failed to load progress metrics.'));
                }
            } finally {
                setIsLoading(false);
            }
        };
        loadProgress();
    }, [timeframe, hasAccess]);

    const overallProgress = Math.min(100, Math.max(0, Math.round(Number(analytics?.overall_progress ?? 0))));
    const coursesDone = Number(analytics?.courses_done ?? 0);
    const learningHours = Number(analytics?.learning_hours ?? 0);
    const quizAccuracy = Math.min(100, Math.max(0, Math.round(Number(analytics?.quiz_accuracy ?? 0))));
    const chartSeries = Array.isArray(analytics?.series) ? analytics.series : [];

    // Donut geometry
    const ringRadius = 74;
    const ringCircumference = 2 * Math.PI * ringRadius;
    const ringOffset = ringCircumference - (overallProgress / 100) * ringCircumference;

    // Chart geometry (640 x 230 viewBox, Y domain 0..100%)
    const w = 640;
    const h = 230;
    const padL = 44;
    const padR = 24;
    const padT = 18;
    const padB = 34;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;
    const maxY = 100;

    const coords = chartSeries.map((pt, idx) => {
        const val = Math.min(maxY, Math.max(0, Number(pt.value ?? 0)));
        const x = padL + (chartSeries.length > 1 ? (idx / (chartSeries.length - 1)) * innerW : innerW / 2);
        const y = padT + innerH - (val / maxY) * innerH;
        return { ...pt, val, x, y };
    });

    const linePath = coords
        .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
        .join(' ');
    const areaPath = coords.length
        ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + innerH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + innerH).toFixed(1)} Z`
        : '';

    if (!hasAccess || upgradeLocked) {
        return (
            <div className="prg-page fade-in">
                <div className="prg-header">
                    <div>
                        <h1 className="prg-title">Your Progress</h1>
                        <p className="prg-subtitle">Track your learning journey</p>
                    </div>
                </div>

                <UpgradeLockCard
                    title="Progress Analytics Locked on Free Plan"
                    description="Your Free plan includes up to 5 courses only. Detailed analytics, study hours, and quiz accuracy charts unlock with Starter, Pro, or Ultimate."
                    requiredPlan="Starter, Pro, or Ultimate"
                    onUpgrade={onUpgrade}
                />
            </div>
        );
    }

    return (
        <div className="prg-page fade-in">
            {/* Header Row */}
            <div className="prg-header">
                <div>
                    <h1 className="prg-title">Your Progress</h1>
                    <p className="prg-subtitle">Track your learning journey</p>
                </div>

                <div className="prg-select-wrap">
                    <select
                        value={timeframe}
                        onChange={(e) => setTimeframe(e.target.value)}
                        aria-label="Select timeframe"
                    >
                        <option value="6m">Last 6 Months</option>
                        <option value="3m">Last 3 Months</option>
                        <option value="1y">This Year</option>
                    </select>
                    <ChevronDown size={15} className="prg-caret" />
                </div>
            </div>

            {errorMsg && <div className="prg-error">{errorMsg}</div>}

            {/* Main Grid: Left Overall Progress Donut Card | Right Chart + 3 KPI Cards */}
            <div className="prg-main-grid">
                <div className="prg-donut-card">
                    <div className="prg-donut-wrap">
                        <svg width="192" height="192" viewBox="0 0 192 192">
                            <defs>
                                <linearGradient id="prgDonutGrad" x1="15%" y1="0%" x2="85%" y2="100%">
                                    <stop offset="0%" stopColor="#10b981" />
                                    <stop offset="48%" stopColor="#2dd4bf" />
                                    <stop offset="76%" stopColor="#c084fc" />
                                    <stop offset="100%" stopColor="#6366f1" />
                                </linearGradient>
                            </defs>
                            <circle
                                cx="96"
                                cy="96"
                                r={ringRadius}
                                fill="none"
                                stroke="rgba(255, 255, 255, 0.08)"
                                strokeWidth="18"
                            />
                            <circle
                                cx="96"
                                cy="96"
                                r={ringRadius}
                                fill="none"
                                stroke="url(#prgDonutGrad)"
                                strokeWidth="18"
                                strokeLinecap="round"
                                strokeDasharray={ringCircumference}
                                strokeDashoffset={ringOffset}
                                transform="rotate(-90 96 96)"
                                style={{ transition: 'stroke-dashoffset 0.6s ease' }}
                            />
                        </svg>
                        <div className="prg-donut-center">
                            <span>{isLoading ? '—' : `${overallProgress}%`}</span>
                        </div>
                    </div>
                    <div className="prg-donut-caption">
                        <span>Overall</span>
                        <span>Progress</span>
                    </div>
                </div>

                <div className="prg-right-col">
                    {/* Line Chart Card */}
                    <div className="prg-chart-card">
                        <svg viewBox={`0 0 ${w} ${h}`} className="prg-chart-svg" role="img" aria-label="Learning progress trend">
                            <defs>
                                <linearGradient id="prgAreaGrad" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stopColor="rgba(56, 189, 248, 0.28)" />
                                    <stop offset="100%" stopColor="rgba(56, 189, 248, 0)" />
                                </linearGradient>
                                <linearGradient id="prgLineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                                    <stop offset="0%" stopColor="#38bdf8" />
                                    <stop offset="60%" stopColor="#60a5fa" />
                                    <stop offset="100%" stopColor="#a78bfa" />
                                </linearGradient>
                                <filter id="prgGlow" x="-20%" y="-20%" width="140%" height="140%">
                                    <feGaussianBlur stdDeviation="3.5" result="blur" />
                                    <feMerge>
                                        <feMergeNode in="blur" />
                                        <feMergeNode in="SourceGraphic" />
                                    </feMerge>
                                </filter>
                            </defs>

                            {[0, 25, 50, 75, 100].map((tick) => {
                                const ty = padT + innerH - (tick / maxY) * innerH;
                                return (
                                    <g key={tick}>
                                        <line
                                            x1={padL}
                                            y1={ty}
                                            x2={w - padR}
                                            y2={ty}
                                            stroke="rgba(148, 163, 184, 0.14)"
                                            strokeDasharray="3 4"
                                        />
                                        <text
                                            x={padL - 10}
                                            y={ty + 4}
                                            textAnchor="end"
                                            fill="#94a3b8"
                                            fontSize="11"
                                        >
                                            {tick}%
                                        </text>
                                    </g>
                                );
                            })}

                            {areaPath && <path d={areaPath} fill="url(#prgAreaGrad)" />}
                            {linePath && (
                                <path
                                    d={linePath}
                                    fill="none"
                                    stroke="url(#prgLineGrad)"
                                    strokeWidth="2.8"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    filter="url(#prgGlow)"
                                />
                            )}

                            {coords.map((pt, idx) => (
                                <g
                                    key={`${pt.label}-${idx}`}
                                    onMouseEnter={() => setHoveredIdx(idx)}
                                    onMouseLeave={() => setHoveredIdx(null)}
                                    style={{ cursor: 'pointer' }}
                                >
                                    <circle
                                        cx={pt.x}
                                        cy={pt.y}
                                        r={hoveredIdx === idx ? 9 : 6}
                                        fill="rgba(56, 189, 248, 0.25)"
                                    />
                                    <circle
                                        cx={pt.x}
                                        cy={pt.y}
                                        r="4"
                                        fill="#e0f2fe"
                                        stroke="#38bdf8"
                                        strokeWidth="2"
                                    />
                                    {hoveredIdx === idx && (
                                        <g>
                                            <rect
                                                x={pt.x - 24}
                                                y={pt.y - 30}
                                                width="48"
                                                height="20"
                                                rx="6"
                                                fill="#1e293b"
                                                stroke="rgba(129, 140, 248, 0.45)"
                                            />
                                            <text
                                                x={pt.x}
                                                y={pt.y - 16}
                                                textAnchor="middle"
                                                fill="#ffffff"
                                                fontSize="11"
                                                fontWeight="700"
                                            >
                                                {pt.val}%
                                            </text>
                                        </g>
                                    )}
                                    <text
                                        x={pt.x}
                                        y={h - 8}
                                        textAnchor="middle"
                                        fill="#94a3b8"
                                        fontSize="11"
                                    >
                                        {pt.label}
                                    </text>
                                </g>
                            ))}
                        </svg>
                    </div>

                    {/* 3 Bottom Glass Metric Cards */}
                    <div className="prg-stats-row">
                        <div className="prg-stat-card">
                            <div className="prg-stat-val">{coursesDone}</div>
                            <div className="prg-stat-label">Courses Done</div>
                        </div>
                        <div className="prg-stat-card">
                            <div className="prg-stat-val">{learningHours}h</div>
                            <div className="prg-stat-label">Learning Time</div>
                        </div>
                        <div className="prg-stat-card">
                            <div className="prg-stat-val">{quizAccuracy}%</div>
                            <div className="prg-stat-label">Quiz Accuracy</div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
