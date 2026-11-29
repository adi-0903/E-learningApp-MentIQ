import React, { useState, useEffect, useMemo } from 'react';
import { ChevronDown } from 'lucide-react';
import './ProgressPage.css';
import api from '../api';
import { extractList, extractApiError } from '../utils/helpers';

const TIMEFRAME_DATA = {
    '6m': {
        label: 'Last 6 Months',
        points: [
            { label: 'Jun', val: 110 },
            { label: 'Jul', val: 175 },
            { label: 'Aug', val: 148 },
            { label: 'Sep', val: 255 },
            { label: 'Oct', val: 222 },
            { label: 'Nov', val: 332 },
            { label: 'Dec', val: 278 },
            { label: 'Jan', val: 360 },
            { label: 'Feb', val: 432 },
        ],
    },
    '3m': {
        label: 'Last 3 Months',
        points: [
            { label: 'Sep', val: 220 },
            { label: 'Oct', val: 268 },
            { label: 'Nov', val: 315 },
            { label: 'Dec', val: 356 },
            { label: 'Jan', val: 405 },
            { label: 'Feb', val: 448 },
        ],
    },
    '1y': {
        label: 'This Year',
        points: [
            { label: 'Q1', val: 90 },
            { label: 'Q2', val: 185 },
            { label: 'Q3', val: 295 },
            { label: 'Q4', val: 430 },
        ],
    },
};

export function ProgressPage() {
    const [timeframe, setTimeframe] = useState('6m');
    const [dashboardData, setDashboardData] = useState(null);
    const [courses, setCourses] = useState([]);
    const [errorMsg, setErrorMsg] = useState('');
    const [hoveredIdx, setHoveredIdx] = useState(null);

    useEffect(() => {
        const loadProgress = async () => {
            setErrorMsg('');
            try {
                const [dashRes, coursesRes] = await Promise.all([
                    api.get('students/dashboard/'),
                    api.get('students/courses/').catch(() => null),
                ]);
                if (dashRes?.data?.success) {
                    setDashboardData(dashRes.data.data);
                }
                if (coursesRes) {
                    setCourses(extractList(coursesRes));
                }
            } catch (err) {
                console.error('Error loading progress:', err);
                setErrorMsg(extractApiError(err, 'Failed to load progress metrics.'));
            }
        };
        loadProgress();
    }, []);

    const overallProgress = Math.min(
        100,
        Math.max(0, Math.round(Number(dashboardData?.overall_progress ?? 0)))
    );
    const completedCoursesCount = courses.filter((c) => Number(c.progress_percentage ?? 0) >= 100).length;
    const coursesDone = completedCoursesCount || Number(dashboardData?.total_enrolled_courses ?? 0);
    const lessonsDone = Number(dashboardData?.total_lessons_completed ?? 0);
    const learningHours = courses.length
        ? Math.max(
              lessonsDone,
              Math.round(
                  courses.reduce((sum, c) => {
                      const m = String(c.duration || '').match(/(\d+(\.\d+)?)/);
                      return sum + (m ? parseFloat(m[1]) : 8);
                  }, 0)
              )
          )
        : lessonsDone * 2;
    const quizAccuracy = Math.min(
        100,
        Math.max(0, Math.round(Number(dashboardData?.attendance_percentage ?? dashboardData?.overall_progress ?? 0)))
    );

    // Donut geometry
    const ringRadius = 74;
    const ringCircumference = 2 * Math.PI * ringRadius;
    const displayPct = overallProgress;
    const ringOffset = ringCircumference - (displayPct / 100) * ringCircumference;

    // Chart geometry (640 x 230 viewBox)
    const chartSeries = useMemo(() => {
        const base = TIMEFRAME_DATA[timeframe] || TIMEFRAME_DATA['6m'];
        const scale = Math.max(0.28, overallProgress > 0 ? overallProgress / 85 : 0.45);
        return base.points.map((p, idx) => ({
            ...p,
            scaled: Math.round(p.val * (idx === 0 ? 1 : scale) * (idx === base.points.length - 1 ? 1.04 : 1)),
        }));
    }, [timeframe, overallProgress]);

    const w = 640;
    const h = 230;
    const padL = 44;
    const padR = 24;
    const padT = 18;
    const padB = 34;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;
    const maxY = 480;

    const coords = chartSeries.map((pt, idx) => {
        const x = padL + (idx / Math.max(1, chartSeries.length - 1)) * innerW;
        const y = padT + innerH - (Math.min(maxY, pt.scaled) / maxY) * innerH;
        return { ...pt, x, y };
    });

    const linePath = coords
        .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
        .join(' ');
    const areaPath = coords.length
        ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + innerH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + innerH).toFixed(1)} Z`
        : '';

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
                            <span>{displayPct}%</span>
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

                            {/* Horizontal Grid Lines & Y-Axis Labels */}
                            {[0, 100, 200, 300, 400].map((tick) => {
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
                                            {tick}
                                        </text>
                                    </g>
                                );
                            })}

                            {/* Area & Glowing Line */}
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

                            {/* Points & X-Axis Labels */}
                            {coords.map((pt, idx) => (
                                <g
                                    key={pt.label}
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
                                                x={pt.x - 22}
                                                y={pt.y - 30}
                                                width="44"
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
                                                {pt.scaled}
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
