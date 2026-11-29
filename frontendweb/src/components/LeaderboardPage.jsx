import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
    Crown,
    Award,
    Flame,
    Zap,
    TrendingUp,
    BookOpen,
    CheckSquare,
    ArrowRight,
    Trophy,
} from 'lucide-react';
import { badgeAPI } from '../api';
import { extractList, hasFeatureAccess, isUpgradeRequiredError, getPlanName } from '../utils/helpers';
import { UpgradeLockCard } from './UpgradeLockCard';
import './LeaderboardPage.css';

const TIMEFRAMES = [
    { id: 'this_month', label: 'Monthly' },
    { id: 'this_week', label: 'Weekly' },
    { id: 'all_time', label: 'All Time' },
];

const XP_WAYS = [
    { icon: BookOpen, label: 'Complete a Course Lesson', xp: '+50 XP', tone: 'blue' },
    { icon: CheckSquare, label: 'Score 80%+ on a Quiz', xp: '+150 XP', tone: 'purple' },
    { icon: Flame, label: 'Earn Achievement Badges', xp: '+10 pts', tone: 'amber' },
];

const getInitials = (name = 'User') =>
    name
        .split(' ')
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase() || 'U';

const LeaderboardPage = ({ userData, onUpgrade }) => {
    const hasAccess = hasFeatureAccess(userData, 'leaderboard_access');
    const planName = getPlanName(userData);
    const [leaderboard, setLeaderboard] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [upgradeLocked, setUpgradeLocked] = useState(false);
    const [timeframe, setTimeframe] = useState('this_month');

    const fetchLeaderboard = useCallback(async () => {
        if (!hasAccess) {
            setUpgradeLocked(true);
            setLeaderboard([]);
            setLoading(false);
            return;
        }
        try {
            setLoading(true);
            setUpgradeLocked(false);
            const data = await badgeAPI.getLeaderboard('global', timeframe);
            const rows = extractList(data);
            setLeaderboard(rows);
            setError(null);
        } catch (err) {
            console.error('Error fetching leaderboard:', err);
            if (isUpgradeRequiredError(err)) {
                setUpgradeLocked(true);
            } else {
                setError('Failed to load leaderboard.');
            }
            setLeaderboard([]);
        } finally {
            setLoading(false);
        }
    }, [timeframe, hasAccess]);

    useEffect(() => {
        fetchLeaderboard();
    }, [fetchLeaderboard]);

    const entries = useMemo(() => {
        const tones = ['gold', 'teal', 'purple', 'amber', 'blue'];
        return leaderboard.map((row, idx) => {
            const name = row.student_name || row.name || row.user_name || 'Learner';
            const isYou = Boolean(
                (userData?.id && String(row.student_id || row.user_id || row.id) === String(userData.id)) ||
                (userData?.name && name.toLowerCase() === userData.name.toLowerCase())
            );
            return {
                id: row.student_id || row.id || `entry-${idx}`,
                rank: row.rank || idx + 1,
                name,
                score: Number(row.score ?? row.points ?? row.xp ?? 0),
                badges: Number(row.total_badges ?? 0),
                rareBadges: Number(row.rare_badges ?? 0),
                initials: getInitials(name),
                tone: tones[idx % tones.length],
                isYou,
            };
        });
    }, [leaderboard, userData]);

    const topScore = entries[0]?.score || 1;
    const youEntry = entries.find((e) => e.isYou) || null;
    const aboveEntry = youEntry && youEntry.rank > 1 ? entries.find((e) => e.rank === youEntry.rank - 1) : null;
    const xpToNext = aboveEntry ? Math.max(0, aboveEntry.score - youEntry.score) : 0;
    const nextProgressPct = aboveEntry
        ? Math.min(100, Math.round((youEntry.score / Math.max(1, aboveEntry.score)) * 100))
        : 100;

    // Podium order: #2 left, #1 center, #3 right
    const podiumCards = entries.length >= 3 ? [entries[1], entries[0], entries[2]] : entries;

    if (!hasAccess || upgradeLocked) {
        return (
            <div className="lb-shell fade-in">
                <div className="lb-ambient-backdrop" aria-hidden="true" />
                <div className="lb-header-row">
                    <div>
                        <h1 className="lb-title">Leaderboard</h1>
                        <p className="lb-subtitle">Top learners of the community</p>
                    </div>
                </div>

                <UpgradeLockCard
                    title="Leaderboard Requires a Paid Plan"
                    description={`Your current plan (${planName}) includes course access only. Upgrade to MentiQ Starter, Pro, or Ultimate to compete on the global leaderboard.`}
                    requiredPlan="Starter, Pro, or Ultimate"
                    onUpgrade={onUpgrade}
                />
            </div>
        );
    }

    return (
        <div className="lb-shell fade-in">
            {/* Ambient Seamless Trophy Backdrop */}
            <div className="lb-ambient-backdrop" aria-hidden="true" />

            {/* Header Row + Live Rank Summary Pills */}
            <div className="lb-header-row">
                <div>
                    <h1 className="lb-title">Leaderboard</h1>
                    <p className="lb-subtitle">Top learners of the community</p>
                </div>

                {youEntry && (
                    <div className="lb-summary-chips">
                        <div className="lb-chip">
                            <span className="lb-chip-icon purple">
                                <Trophy size={15} />
                            </span>
                            <div>
                                <div className="lb-chip-val">#{youEntry.rank}</div>
                                <div className="lb-chip-lbl">Your Rank</div>
                            </div>
                        </div>
                        <div className="lb-chip">
                            <span className="lb-chip-icon amber">
                                <Zap size={15} />
                            </span>
                            <div>
                                <div className="lb-chip-val">{youEntry.score.toLocaleString()} XP</div>
                                <div className="lb-chip-lbl">Total Points</div>
                            </div>
                        </div>
                        <div className="lb-chip">
                            <span className="lb-chip-icon cyan">
                                <TrendingUp size={15} />
                            </span>
                            <div>
                                <div className="lb-chip-val">
                                    {aboveEntry ? `${xpToNext.toLocaleString()} XP` : 'Top Spot!'}
                                </div>
                                <div className="lb-chip-lbl">
                                    {aboveEntry ? `To Rank #${aboveEntry.rank}` : 'Leader'}
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {error && <div className="lb-error">{error}</div>}

            {/* Workspace Grid */}
            <div className="lb-workspace">
                {/* Left Column: Tabs + Podium + Glass Rankings Table */}
                <div className="lb-left-col">
                    <div className="lb-controls-row">
                        <div className="lb-tabs" role="tablist" aria-label="Leaderboard timeframe">
                            {TIMEFRAMES.map((tf) => (
                                <button
                                    key={tf.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={timeframe === tf.id}
                                    className={`lb-tab ${timeframe === tf.id ? 'active' : ''}`}
                                    onClick={() => setTimeframe(tf.id)}
                                >
                                    {tf.label}
                                </button>
                            ))}
                        </div>
                        <span className="lb-participant-count">{entries.length} Active Learners</span>
                    </div>

                    {/* Top 3 Glass Podium */}
                    {!loading && podiumCards.length >= 3 && (
                        <div className="lb-podium-grid">
                            {podiumCards.map((p) => (
                                <div
                                    key={p.id}
                                    className={`lb-podium-card rank-${p.rank} ${p.isYou ? 'is-you' : ''}`}
                                >
                                    <div className="lb-podium-badge">
                                        {p.rank === 1 ? <Crown size={14} fill="currentColor" /> : `#${p.rank}`}
                                    </div>
                                    <div className={`lb-podium-avatar ${p.tone}`}>{p.initials}</div>
                                    <div className="lb-podium-name">
                                        {p.name}
                                        {p.isYou ? ' (You)' : ''}
                                    </div>
                                    <div className="lb-podium-xp">{p.score.toLocaleString()} XP</div>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Full Rankings Card */}
                    <div className="lb-card">
                        {loading ? (
                            <div className="lb-loading">Loading rankings...</div>
                        ) : entries.length === 0 ? (
                            <div className="lb-loading">
                                No ranked learners for this timeframe yet. Complete quizzes and badges to appear on the leaderboard!
                            </div>
                        ) : (
                            <div className="lb-rows">
                                {entries.map((entry) => {
                                    const barPct = Math.max(8, Math.round((entry.score / topScore) * 100));
                                    return (
                                        <div
                                            key={entry.id}
                                            className={`lb-row ${entry.isYou ? 'highlight' : ''}`}
                                        >
                                            <div className="lb-rank">
                                                {entry.rank === 1 ? (
                                                    <Crown size={18} className="lb-crown-gold" fill="currentColor" />
                                                ) : entry.rank === 3 ? (
                                                    <span className="lb-medal-badge">
                                                        <Award size={14} />
                                                    </span>
                                                ) : (
                                                    <span>{entry.rank}</span>
                                                )}
                                            </div>

                                            <div className={`lb-avatar ${entry.tone}`}>{entry.initials}</div>

                                            <div className="lb-identity">
                                                <div className="lb-name">
                                                    {entry.name}
                                                    {entry.isYou ? ' (You)' : ''}
                                                </div>
                                                <div className="lb-sub-meta">
                                                    <span>{entry.badges} badges</span>
                                                    <span>•</span>
                                                    <span>{entry.rareBadges} rare</span>
                                                </div>
                                            </div>

                                            <div className="lb-bar-col">
                                                <div className="lb-bar-track">
                                                    <div className="lb-bar-fill" style={{ width: `${barPct}%` }} />
                                                </div>
                                            </div>

                                            <div className="lb-score">{entry.score.toLocaleString()} XP</div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>

                {/* Right Column: Champion Spotlight Card + Ways to Earn XP */}
                <aside className="lb-right-col">
                    <div className="lb-spotlight-card">
                        <div className="lb-spotlight-visual">
                            <img
                                src="/Gemini_Generated_Image_j3pc9wj3pc9wj3pc.png"
                                alt="Champion Trophy"
                                className="lb-spotlight-img"
                            />
                        </div>

                        <div className="lb-spotlight-body">
                            <h2 className="lb-callout-gold">Keep Learning</h2>
                            <p className="lb-callout-sub">to Climb Higher!</p>

                            {youEntry && (
                                <div className="lb-next-tier">
                                    <div className="lb-next-tier-head">
                                        <span>{aboveEntry ? `Progress to #${aboveEntry.rank}` : 'Champion Status'}</span>
                                        <span>{nextProgressPct}%</span>
                                    </div>
                                    <div className="lb-next-bar">
                                        <div className="lb-next-fill" style={{ width: `${nextProgressPct}%` }} />
                                    </div>
                                </div>
                            )}

                            <button
                                type="button"
                                className="lb-earn-cta"
                                onClick={fetchLeaderboard}
                            >
                                <span>Refresh Standings</span>
                                <ArrowRight size={14} />
                            </button>
                        </div>
                    </div>

                    <div className="lb-ways-card">
                        <h3>How to Earn XP</h3>
                        <div className="lb-ways-list">
                            {XP_WAYS.map((w) => {
                                const Icon = w.icon;
                                return (
                                    <div key={w.label} className="lb-way-row">
                                        <span className={`lb-way-icon ${w.tone}`}>
                                            <Icon size={15} />
                                        </span>
                                        <span className="lb-way-label">{w.label}</span>
                                        <span className="lb-way-xp">{w.xp}</span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </aside>
            </div>
        </div>
    );
};

export default LeaderboardPage;
