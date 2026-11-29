import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
    Crown,
    Zap,
    Sparkles,
    Check,
    X,
    Bot,
    Video,
    Award,
    BarChart3,
    Headphones,
    BookOpen,
    Download,
    ShieldCheck,
    ArrowRight,
    RefreshCw,
} from 'lucide-react';
import './PremiumPage.css';
import { premiumAPI } from '../api';
import { extractApiError } from '../utils/helpers';

const FEATURE_ROWS = [
    { key: 'ai_tutor_access', label: '24/7 AI Tutor Access', icon: Bot },
    { key: 'live_classes_access', label: 'Interactive Live Classes', icon: Video },
    { key: 'certificate_access', label: 'Verified Certificates', icon: Award },
    { key: 'analytics_access', label: 'Progress & Performance Analytics', icon: BarChart3 },
    { key: 'priority_support', label: 'Priority 24/7 Support', icon: Headphones },
];

const formatCurrency = (val, currency = 'INR') => {
    const num = Number(val ?? 0);
    if (num <= 0) return 'Custom';
    const symbol = currency === 'USD' ? '$' : '₹';
    return `${symbol}${num.toLocaleString('en-IN')}`;
};

const formatLimit = (val) => (Number(val) === -1 ? 'Unlimited' : `${val}`);

export function PremiumPage({ onBrowseCourses, onSubscriptionUpdated }) {
    const [plans, setPlans] = useState([]);
    const [activePlanId, setActivePlanId] = useState(null);
    const [activeSub, setActiveSub] = useState(null);
    const [billingCycle, setBillingCycle] = useState('annual');
    const [loading, setLoading] = useState(true);
    const [subscribingId, setSubscribingId] = useState(null);
    const [banner, setBanner] = useState({ type: '', text: '' });

    const fetchPlans = useCallback(async () => {
        setLoading(true);
        setBanner({ type: '', text: '' });
        try {
            const res = await premiumAPI.getPlans();
            const payload = res.data || {};
            setPlans(Array.isArray(payload.data) ? payload.data : []);
            setActivePlanId(payload.active_plan_id || null);
            setActiveSub(payload.active_subscription || null);
            if (payload.entitlements && onSubscriptionUpdated) {
                onSubscriptionUpdated(payload.active_subscription || null, payload.entitlements);
            }
        } catch (err) {
            setBanner({
                type: 'error',
                text: extractApiError(err, 'Unable to load premium plans right now.'),
            });
        } finally {
            setLoading(false);
        }
    }, [onSubscriptionUpdated]);

    useEffect(() => {
        fetchPlans();
    }, [fetchPlans]);

    const sortedPlans = useMemo(() => {
        const order = { starter: 0, pro: 1, ultimate: 2 };
        return [...plans].sort((a, b) => (order[a.tier] ?? 9) - (order[b.tier] ?? 9));
    }, [plans]);

    const handleSubscribe = async (plan) => {
        setSubscribingId(plan.id);
        setBanner({ type: '', text: '' });
        try {
            const res = await premiumAPI.subscribe(plan.id, billingCycle);
            const data = res.data || {};
            if (data.success) {
                setActivePlanId(data.active_plan_id || plan.id);
                setActiveSub(data.active_subscription || null);
                onSubscriptionUpdated?.(data.active_subscription || null, data.entitlements || null);
                setBanner({
                    type: 'success',
                    text: data.message || `Activated ${plan.name}! Enjoy full access to your benefits.`,
                });
            }
        } catch (err) {
            setBanner({
                type: 'error',
                text: extractApiError(err, 'Could not complete plan activation.'),
            });
        } finally {
            setSubscribingId(null);
        }
    };

    const getTierIcon = (tier) => {
        if (tier === 'ultimate') return <Crown size={20} />;
        if (tier === 'starter') return <Sparkles size={20} />;
        return <Zap size={20} />;
    };

    return (
        <div className="prm-page fade-in">
            {/* Hero Header */}
            <section className="prm-hero">
                <div className="prm-hero-badge">
                    <Crown size={14} />
                    <span>MentiQ Premium</span>
                </div>
                <h1 className="prm-title">
                    Unlock Your Full <span className="prm-title-accent">Learning Potential</span>
                </h1>
                <p className="prm-subtitle">
                    Get unlimited access to expert-led courses, 24/7 AI tutoring, live interactive sessions, and verified certificates.
                </p>

                {/* Active Subscription Pill or Free Baseline */}
                {activeSub ? (
                    <div className="prm-active-banner" role="status">
                        <ShieldCheck size={17} />
                        <span>
                            Active Plan: <strong>{activeSub.plan_name}</strong> ({activeSub.billing_cycle})
                            {activeSub.end_date
                                ? ` • Valid until ${new Date(activeSub.end_date).toLocaleDateString('en-US', {
                                      month: 'short',
                                      day: 'numeric',
                                      year: 'numeric',
                                  })}`
                                : ''}
                        </span>
                    </div>
                ) : !loading ? (
                    <div className="prm-active-banner prm-free-banner" role="status">
                        <BookOpen size={17} />
                        <span>
                            Current Plan: <strong>Free Tier</strong> — Up to <strong>5 courses</strong> only • Assignments &amp; premium features are locked
                        </span>
                    </div>
                ) : null}

                {/* Billing Cycle Switch */}
                <div className="prm-cycle-switch" role="group" aria-label="Billing cycle">
                    <button
                        type="button"
                        className={`prm-cycle-btn ${billingCycle === 'quarterly' ? 'active' : ''}`}
                        onClick={() => setBillingCycle('quarterly')}
                    >
                        Quarterly Billing
                    </button>
                    <button
                        type="button"
                        className={`prm-cycle-btn ${billingCycle === 'annual' ? 'active' : ''}`}
                        onClick={() => setBillingCycle('annual')}
                    >
                        <span>Annual Billing</span>
                        <span className="prm-save-chip">Save 20%+</span>
                    </button>
                </div>
            </section>

            {banner.text && (
                <div className={`prm-alert ${banner.type}`} role="alert">
                    {banner.type === 'success' ? <Check size={16} /> : <X size={16} />}
                    <span>{banner.text}</span>
                </div>
            )}

            {loading ? (
                <div className="prm-loading-card">
                    <RefreshCw size={24} className="prm-spin" />
                    <span>Loading MentiQ Premium plans...</span>
                </div>
            ) : sortedPlans.length === 0 ? (
                <div className="prm-loading-card">
                    <Crown size={28} />
                    <span>No subscription plans are currently published.</span>
                    <button type="button" className="prm-secondary-btn" onClick={fetchPlans}>
                        Retry
                    </button>
                </div>
            ) : (
                <>
                    {/* Pricing Tier Cards */}
                    <section className="prm-cards-grid" aria-label="Subscription plans">
                        {sortedPlans.map((plan) => {
                            const isCurrent =
                                String(activePlanId) === String(plan.id) &&
                                (!activeSub || activeSub.billing_cycle === billingCycle);
                            const isSubscribing = subscribingId === plan.id;
                            const isPopular = Boolean(plan.is_popular || plan.tier === 'pro');
                            const price = billingCycle === 'annual' ? plan.annual_price : plan.quarterly_price;
                            const qtrEquivalent = Number(plan.quarterly_price ?? 0) * 4;
                            const annualSavings =
                                billingCycle === 'annual' && Number(plan.annual_price ?? 0) > 0 && qtrEquivalent > Number(plan.annual_price)
                                    ? qtrEquivalent - Number(plan.annual_price)
                                    : 0;
                            const monthlyRate =
                                Number(price ?? 0) > 0
                                    ? Math.round(Number(price) / (billingCycle === 'annual' ? 12 : 3))
                                    : 0;

                            return (
                                <article
                                    key={plan.id}
                                    className={`prm-plan-card tier-${plan.tier} ${isPopular ? 'featured' : ''} ${
                                        isCurrent ? 'current' : ''
                                    }`}
                                >
                                    {(plan.badge_text || isCurrent) && (
                                        <div className={`prm-plan-badge ${isCurrent ? 'active' : ''}`}>
                                            {isCurrent ? 'Active Plan' : plan.badge_text}
                                        </div>
                                    )}

                                    <div className="prm-plan-head">
                                        <div className={`prm-plan-icon tier-${plan.tier}`}>
                                            {getTierIcon(plan.tier)}
                                        </div>
                                        <div>
                                            <h2 className="prm-plan-name">{plan.name}</h2>
                                            <p className="prm-plan-desc">{plan.description}</p>
                                        </div>
                                    </div>

                                    <div className="prm-price-block">
                                        <div className="prm-price-row">
                                            <span className="prm-price-val">
                                                {formatCurrency(price, plan.currency)}
                                            </span>
                                            {Number(price ?? 0) > 0 && (
                                                <span className="prm-price-cycle">
                                                    / {billingCycle === 'annual' ? 'year' : 'quarter'}
                                                </span>
                                            )}
                                        </div>
                                        {monthlyRate > 0 ? (
                                            <div className="prm-price-sub">
                                                Just {formatCurrency(monthlyRate, plan.currency)}/month
                                                {annualSavings > 0 ? ` • Save ${formatCurrency(annualSavings, plan.currency)}/yr` : ''}
                                            </div>
                                        ) : (
                                            <div className="prm-price-sub">Tailored institutional onboarding</div>
                                        )}
                                    </div>

                                    <div className="prm-limits-row">
                                        <div className="prm-limit-pill">
                                            <BookOpen size={14} />
                                            <span>{formatLimit(plan.max_courses)} Courses</span>
                                        </div>
                                        <div className="prm-limit-pill">
                                            <Download size={14} />
                                            <span>{formatLimit(plan.max_downloads)} Downloads</span>
                                        </div>
                                    </div>

                                    <ul className="prm-feature-list">
                                        {FEATURE_ROWS.map((feat) => {
                                            const enabled = Boolean(plan[feat.key]);
                                            return (
                                                <li key={feat.key} className={enabled ? 'enabled' : 'disabled'}>
                                                    <span className="prm-feat-mark">
                                                        {enabled ? <Check size={14} /> : <X size={14} />}
                                                    </span>
                                                    <span>{feat.label}</span>
                                                </li>
                                            );
                                        })}
                                        {(plan.custom_features || []).map((cf, i) => (
                                            <li key={`cf-${i}`} className="enabled">
                                                <span className="prm-feat-mark">
                                                    <Check size={14} />
                                                </span>
                                                <span>{cf}</span>
                                            </li>
                                        ))}
                                    </ul>

                                    <button
                                        type="button"
                                        className={`prm-cta-btn ${isPopular ? 'primary' : ''} ${isCurrent ? 'current' : ''}`}
                                        disabled={isCurrent || isSubscribing}
                                        onClick={() => handleSubscribe(plan)}
                                    >
                                        <span>
                                            {isSubscribing
                                                ? 'Activating...'
                                                : isCurrent
                                                  ? 'Current Plan'
                                                  : activePlanId
                                                    ? `Switch to ${plan.name.replace('MentiQ ', '')}`
                                                    : `Choose ${plan.name.replace('MentiQ ', '')}`}
                                        </span>
                                        {!isCurrent && <ArrowRight size={15} />}
                                    </button>
                                </article>
                            );
                        })}
                    </section>

                    {/* Comparison Matrix */}
                    <section className="prm-compare-card" aria-label="Plan comparison">
                        <div className="prm-compare-head">
                            <h2>Compare Plan Benefits</h2>
                            <p>Every feature included across MentiQ plans at a glance</p>
                        </div>

                        <div className="prm-compare-table-wrap">
                            <table className="prm-compare-table">
                                <thead>
                                    <tr>
                                        <th>Feature</th>
                                        <th>Free</th>
                                        {sortedPlans.map((p) => (
                                            <th key={p.id}>{p.name}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td>Course Enrollments</td>
                                        <td>5</td>
                                        {sortedPlans.map((p) => (
                                            <td key={p.id}>{formatLimit(p.max_courses)}</td>
                                        ))}
                                    </tr>
                                    <tr>
                                        <td>Assignments Workspace</td>
                                        <td>
                                            <span className="prm-tbl-no" aria-label="Not included">
                                                —
                                            </span>
                                        </td>
                                        {sortedPlans.map((p) => (
                                            <td key={p.id}>
                                                <span className="prm-tbl-yes" aria-label="Included">
                                                    <Check size={15} />
                                                </span>
                                            </td>
                                        ))}
                                    </tr>
                                    <tr>
                                        <td>Offline Lesson Downloads</td>
                                        <td>0</td>
                                        {sortedPlans.map((p) => (
                                            <td key={p.id}>{formatLimit(p.max_downloads)}</td>
                                        ))}
                                    </tr>
                                    {FEATURE_ROWS.map((feat) => (
                                        <tr key={feat.key}>
                                            <td>{feat.label}</td>
                                            <td>
                                                <span className="prm-tbl-no" aria-label="Not included">
                                                    —
                                                </span>
                                            </td>
                                            {sortedPlans.map((p) => (
                                                <td key={p.id}>
                                                    {p[feat.key] ? (
                                                        <span className="prm-tbl-yes" aria-label="Included">
                                                            <Check size={15} />
                                                        </span>
                                                    ) : (
                                                        <span className="prm-tbl-no" aria-label="Not included">
                                                            —
                                                        </span>
                                                    )}
                                                </td>
                                            ))}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>
                </>
            )}

            {/* Bottom Assurance Strip */}
            <section className="prm-trust-strip">
                <div className="prm-trust-item">
                    <Zap size={18} />
                    <div>
                        <h4>Instant Unlock</h4>
                        <p>Pro tools, AI Mentor, and courses activate immediately after upgrading.</p>
                    </div>
                </div>
                <div className="prm-trust-item">
                    <Award size={18} />
                    <div>
                        <h4>Verified Certificates</h4>
                        <p>Shareable completion certificates as you finish courses and quizzes.</p>
                    </div>
                </div>
                <div className="prm-trust-item">
                    <BookOpen size={18} />
                    <div>
                        <h4>Browse Course Catalog</h4>
                        <p>Explore all published tracks before or after choosing a plan.</p>
                    </div>
                    <button type="button" className="prm-secondary-btn" onClick={() => onBrowseCourses?.()}>
                        Explore Courses
                    </button>
                </div>
            </section>
        </div>
    );
}

export default PremiumPage;
