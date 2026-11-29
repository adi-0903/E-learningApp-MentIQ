import React from 'react';
import { Lock, Crown, ArrowRight, Sparkles, CheckCircle2 } from 'lucide-react';
import './UpgradeLockCard.css';

const DEFAULT_BENEFITS = [
    'Unlimited course enrollments beyond the 5-course Free cap',
    'Full Assignments workspace & graded submissions',
    '24/7 AI Tutor (Qbit), Live Classes, Certificates & Analytics',
];

/**
 * Reusable upgrade lock card displayed when a Free-tier student accesses a gated feature or limit.
 */
export function UpgradeLockCard({
    title = 'Premium Feature Locked',
    description = 'Your Free plan includes up to 5 courses only. Assignments and premium learning tools require a paid MentiQ plan.',
    requiredPlan = 'Starter, Pro, or Ultimate',
    benefits = DEFAULT_BENEFITS,
    ctaLabel = 'Upgrade to Unlock',
    onUpgrade,
    onSecondaryAction,
    secondaryLabel,
    compact = false,
}) {
    return (
        <div className={`upgrade-lock-card ${compact ? 'is-compact' : ''}`} role="region" aria-label={title}>
            <div className="upgrade-lock-glow" aria-hidden="true" />
            <div className="upgrade-lock-header">
                <span className="upgrade-lock-badge">
                    <Lock size={14} />
                    <span>{requiredPlan}</span>
                </span>
                <div className="upgrade-lock-icon-wrap">
                    <Crown size={compact ? 22 : 28} className="upgrade-lock-crown" />
                </div>
            </div>

            <div className="upgrade-lock-body">
                <h2 className="upgrade-lock-title">{title}</h2>
                <p className="upgrade-lock-desc">{description}</p>

                {!compact && Array.isArray(benefits) && benefits.length > 0 && (
                    <ul className="upgrade-lock-benefits">
                        {benefits.map((item) => (
                            <li key={item}>
                                <CheckCircle2 size={15} />
                                <span>{item}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <div className="upgrade-lock-actions">
                <button
                    type="button"
                    className="upgrade-lock-cta"
                    onClick={onUpgrade}
                    disabled={!onUpgrade}
                >
                    <Sparkles size={16} />
                    <span>{ctaLabel}</span>
                    <ArrowRight size={16} />
                </button>

                {onSecondaryAction && secondaryLabel && (
                    <button
                        type="button"
                        className="upgrade-lock-secondary"
                        onClick={onSecondaryAction}
                    >
                        {secondaryLabel}
                    </button>
                )}
            </div>
        </div>
    );
}
