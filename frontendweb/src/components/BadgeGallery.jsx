import React, { useState, useEffect } from 'react';
import { ArrowRight, Sparkles, Award } from 'lucide-react';
import api, { badgeAPI } from '../api';
import { extractList, toSafeUrl, hasFeatureAccess, isUpgradeRequiredError } from '../utils/helpers';
import { UpgradeLockCard } from './UpgradeLockCard';
import './BadgeGallery.css';

const formatIssuedDate = (iso) => {
    if (!iso) return 'Recent';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Recent';
    return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
};

function GoldMedalSeal({ variant = 'ml' }) {
    return (
        <div className={`cert-medal cert-medal-${variant}`} aria-hidden="true">
            <svg width="68" height="76" viewBox="0 0 68 76" fill="none">
                <defs>
                    <linearGradient id={`goldRim-${variant}`} x1="10" y1="6" x2="58" y2="54" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stopColor="#fde68a" />
                        <stop offset="50%" stopColor="#f59e0b" />
                        <stop offset="100%" stopColor="#b45309" />
                    </linearGradient>
                    <linearGradient id={`goldFace-${variant}`} x1="16" y1="12" x2="52" y2="48" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stopColor="#fef3c7" />
                        <stop offset="55%" stopColor="#fbbf24" />
                        <stop offset="100%" stopColor="#d97706" />
                    </linearGradient>
                    <linearGradient id={`ribbon-${variant}`} x1="0" y1="42" x2="0" y2="72" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stopColor="#d97706" />
                        <stop offset="100%" stopColor="#78350f" />
                    </linearGradient>
                </defs>
                <path d="M22 44L17 70L27 64L32 70L34 48Z" fill={`url(#ribbon-${variant})`} />
                <path d="M46 44L51 70L41 64L36 70L34 48Z" fill={`url(#ribbon-${variant})`} />
                <circle cx="34" cy="30" r="24" fill={`url(#goldRim-${variant})`} />
                <circle cx="34" cy="30" r="19" fill={`url(#goldFace-${variant})`} stroke="#fef3c7" strokeWidth="1.2" strokeOpacity="0.65" />
                {variant === 'py' ? (
                    <path
                        d="M34 19L37.4 26L45 27.1L39.5 32.5L40.8 40L34 36.4L27.2 40L28.5 32.5L23 27.1L30.6 26L34 19Z"
                        fill="#78350f"
                        fillOpacity="0.82"
                    />
                ) : variant === 'web' ? (
                    <path
                        d="M27.5 25L22.5 30L27.5 35M40.5 25L45.5 30L40.5 35M36 23.5L32 36.5"
                        stroke="#78350f"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                ) : (
                    <path
                        d="M34 20.5C29.5 20.5 26 24 26 28.5C26 32.1 28.4 35.1 31.8 36V39.5H36.2V36C39.6 35.1 42 32.1 42 28.5C42 24 38.5 20.5 34 20.5Z"
                        fill="#78350f"
                        fillOpacity="0.82"
                    />
                )}
            </svg>
        </div>
    );
}

const BadgeGallery = ({ onNavigate, userData, onUpgrade }) => {
    const hasAccess = hasFeatureAccess(userData, 'certificate_access');
    const [certificates, setCertificates] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [upgradeLocked, setUpgradeLocked] = useState(false);

    const fetchCertificates = async () => {
        if (!hasAccess) {
            setUpgradeLocked(true);
            setCertificates([]);
            setLoading(false);
            return;
        }
        try {
            setLoading(true);
            setUpgradeLocked(false);
            const [earnedRes, coursesRes] = await Promise.all([
                badgeAPI.getMyBadges(),
                api.get('students/courses/').catch(() => null),
            ]);
            const earnedRaw = extractList(earnedRes);
            const completedCourses = (coursesRes ? extractList(coursesRes) : []).filter(
                (c) => Number(c.progress_percentage ?? 0) >= 100
            );

            const badgeCerts = earnedRaw.map((item, idx) => {
                const title = item.badge?.name || item.course_title || item.title || 'Course Achievement';
                const t = title.toLowerCase();
                const variant = t.includes('python') ? 'py' : t.includes('web') ? 'web' : ['ml', 'py', 'web'][idx % 3];
                return {
                    id: item.id || `earned-${idx}`,
                    title,
                    issuedLabel: formatIssuedDate(item.awarded_at || item.created_at),
                    certificateUrl: toSafeUrl(item.certificate_url),
                    variant,
                };
            });

            const courseCerts = completedCourses.map((c, idx) => {
                const title = c.title || 'Completed Course';
                const t = title.toLowerCase();
                const variant = t.includes('python') ? 'py' : t.includes('web') ? 'web' : ['ml', 'py', 'web'][idx % 3];
                return {
                    id: `course-cert-${c.id}`,
                    courseId: c.id,
                    title: `${title} Certificate`,
                    issuedLabel: formatIssuedDate(c.updated_at || c.enrolled_at),
                    certificateUrl: null,
                    variant,
                };
            });

            setCertificates([...badgeCerts, ...courseCerts]);
            setError(null);
        } catch (err) {
            console.error('Error fetching certificates:', err);
            if (isUpgradeRequiredError(err)) {
                setUpgradeLocked(true);
            } else {
                setError('Failed to load certificates.');
            }
            setCertificates([]);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchCertificates();
    }, [hasAccess]);

    const handleDownload = (cert) => {
        if (cert.certificateUrl) {
            window.open(cert.certificateUrl, '_blank', 'noopener,noreferrer');
            return;
        }
        onNavigate?.('courses');
    };

    if (!hasAccess || upgradeLocked) {
        return (
            <div className="cert-page fade-in">
                <div className="cert-header">
                    <h1 className="cert-title">Certificates</h1>
                    <p className="cert-subtitle">Your achievements and certificates</p>
                </div>

                <UpgradeLockCard
                    title="Certificates & Badges Locked on Free Plan"
                    description="Your Free plan includes up to 5 courses only. Verified course certificates and achievement medals unlock with Starter, Pro, or Ultimate."
                    requiredPlan="Starter, Pro, or Ultimate"
                    onUpgrade={() => (onUpgrade ? onUpgrade() : onNavigate?.('premium'))}
                    secondaryLabel="Explore Courses"
                    onSecondaryAction={() => onNavigate?.('course_catalog')}
                />
            </div>
        );
    }

    return (
        <div className="cert-page fade-in">
            <div className="cert-header">
                <h1 className="cert-title">Certificates</h1>
                <p className="cert-subtitle">Your achievements and certificates</p>
            </div>

            {error && <div className="cert-error">{error}</div>}

            {loading ? (
                <div className="cert-loading">
                    <Sparkles size={24} />
                    <p>Loading your certificates...</p>
                </div>
            ) : certificates.length === 0 ? (
                <div className="cert-loading" style={{ flexDirection: 'column', gap: '12px', padding: '48px 24px' }}>
                    <Award size={36} style={{ color: '#fbbf24' }} />
                    <h2 style={{ margin: 0, fontSize: '1.15rem', color: '#f8fafc' }}>No certificates earned yet</h2>
                    <p style={{ margin: 0, color: '#94a3b8', maxWidth: '420px', textAlign: 'center' }}>
                        Complete courses, pass quizzes, and unlock achievement badges to earn verifiable certificates.
                    </p>
                    <button
                        type="button"
                        className="cert-download-btn"
                        onClick={() => onNavigate?.('course_catalog')}
                    >
                        <span>Explore Courses</span>
                        <ArrowRight size={15} />
                    </button>
                </div>
            ) : (
                <div className="cert-grid">
                    {certificates.map((cert) => (
                        <div key={cert.id} className="cert-outer-card">
                            <div className="cert-medal-stage">
                                <GoldMedalSeal variant={cert.variant} />
                            </div>

                            <div className="cert-inner-card">
                                <h2 className="cert-card-title">{cert.title}</h2>
                                <div className="cert-issued">Issued: {cert.issuedLabel}</div>

                                <button
                                    type="button"
                                    className="cert-download-btn"
                                    onClick={() => handleDownload(cert)}
                                >
                                    <span>{cert.certificateUrl ? 'Download' : 'View Course'}</span>
                                    <ArrowRight size={15} />
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export default BadgeGallery;
