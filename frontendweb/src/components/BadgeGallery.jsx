import React, { useState, useEffect } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import { badgeAPI } from '../api';
import { extractList, toSafeUrl } from '../utils/helpers';
import './BadgeGallery.css';

const STARTER_CERTIFICATES = [
    {
        id: 'cert-ml',
        title: 'Machine Learning Fundamentals',
        issuedLabel: 'Nov 2026',
        variant: 'ml',
        isStarter: true,
    },
    {
        id: 'cert-py',
        title: 'Python for Data Science',
        issuedLabel: 'Oct 2026',
        variant: 'py',
        isStarter: true,
    },
    {
        id: 'cert-web',
        title: 'Web Development',
        issuedLabel: 'Sep 2026',
        variant: 'web',
        isStarter: true,
    },
];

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
                {/* Ribbon Tails */}
                <path d="M22 44L17 70L27 64L32 70L34 48Z" fill={`url(#ribbon-${variant})`} />
                <path d="M46 44L51 70L41 64L36 70L34 48Z" fill={`url(#ribbon-${variant})`} />
                {/* Scalloped Medal Rim */}
                <circle cx="34" cy="30" r="24" fill={`url(#goldRim-${variant})`} />
                <circle cx="34" cy="30" r="19" fill={`url(#goldFace-${variant})`} stroke="#fef3c7" strokeWidth="1.2" strokeOpacity="0.65" />
                {/* Inner Emblem */}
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

const BadgeGallery = ({ onNavigate }) => {
    const [certificates, setCertificates] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const fetchCertificates = async () => {
        try {
            setLoading(true);
            const earnedRes = await badgeAPI.getMyBadges();
            const earnedRaw = extractList(earnedRes);
            if (earnedRaw.length > 0) {
                const mapped = earnedRaw.map((item, idx) => {
                    const title = item.badge?.name || item.course_title || item.title || 'Course Achievement';
                    const t = title.toLowerCase();
                    const variant = t.includes('python') ? 'py' : t.includes('web') ? 'web' : ['ml', 'py', 'web'][idx % 3];
                    return {
                        id: item.id || `earned-${idx}`,
                        title,
                        issuedLabel: formatIssuedDate(item.awarded_at || item.created_at),
                        certificateUrl: toSafeUrl(item.certificate_url),
                        variant,
                        isStarter: false,
                    };
                });
                setCertificates(mapped);
            } else {
                setCertificates(STARTER_CERTIFICATES);
            }
            setError(null);
        } catch (err) {
            console.error('Error fetching certificates:', err);
            setError('Failed to load certificates.');
            setCertificates(STARTER_CERTIFICATES);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchCertificates();
    }, []);

    const handleDownload = (cert) => {
        if (cert.certificateUrl) {
            window.open(cert.certificateUrl, '_blank', 'noopener,noreferrer');
            return;
        }
        if (cert.isStarter) {
            onNavigate?.('course_catalog');
            return;
        }
        onNavigate?.('courses');
    };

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
                                    <span>Download</span>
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
