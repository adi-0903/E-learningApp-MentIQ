import React, { useState } from 'react';
import {
    Home,
    BookOpen,
    Video,
    Bot,
    FileText,
    CheckSquare,
    ArrowDownCircle,
    ShieldCheck,
    Users,
    Trophy,
    Settings,
    Crown,
    ChevronLeft,
    ChevronRight,
    ArrowRight,
    Lock,
} from 'lucide-react';
import './Sidebar.css';
import { getPlanName, getPlanTier, hasFeatureAccess } from '../utils/helpers';

export function Sidebar({
    onOpenContact,
    onGoHome,
    onOpenCourses,
    onOpenAssignments,
    onOpenQuizzes,
    onOpenProgress,
    onOpenCommunity,
    onOpenClassroom,
    onOpenDoubts,
    currentPage,
    userRole,
    userData,
    onOpenBadges,
    onOpenLeaderboard,
    onOpenParents,
    onOpenCatalog,
    onOpenPremium,
    onOpenProfile,
    onOpenNotifications,
}) {
    const isTeacher = userRole === 'teacher';
    const isStudent = userRole === 'student';
    const [isCollapsed, setIsCollapsed] = useState(false);
    const [showTooltip, setShowTooltip] = useState(null);
    const [activeKey, setActiveKey] = useState(null);

    const toggleCollapse = () => setIsCollapsed(!isCollapsed);

    const studentNavItems = [
        { key: 'dashboard', page: 'dashboard', icon: <Home size={18} />, label: 'Dashboard', onClick: onGoHome },
        { key: 'courses', page: 'courses', icon: <BookOpen size={18} />, label: 'My Courses', onClick: onOpenCourses },
        { key: 'classroom', page: 'classroom', feature: 'live_classes_access', icon: <Video size={18} />, label: 'Live Classes', onClick: onOpenClassroom },
        { key: 'doubts', page: 'doubts', feature: 'ai_tutor_access', icon: <Bot size={18} />, label: 'AI Tutor', onClick: onOpenDoubts },
        { key: 'assignments', page: 'assignments', feature: 'assignments_access', icon: <FileText size={18} />, label: 'Assignments', onClick: onOpenAssignments || onOpenCourses },
        { key: 'quizzes', page: 'quizzes', feature: 'quizzes_access', icon: <CheckSquare size={18} />, label: 'Quizzes', onClick: onOpenQuizzes || onOpenCourses },
        { key: 'progress', page: 'progress', feature: 'analytics_access', icon: <ArrowDownCircle size={18} />, label: 'Progress', onClick: onOpenProgress || onOpenBadges },
        { key: 'certificates', page: 'badges', feature: 'certificate_access', icon: <ShieldCheck size={18} />, label: 'Certificates', onClick: onOpenBadges },
        { key: 'community', page: 'community', feature: 'community_access', icon: <Users size={18} />, label: 'Community', onClick: onOpenCommunity || onOpenNotifications || onOpenContact },
        { key: 'leaderboard', page: 'leaderboard', feature: 'leaderboard_access', icon: <Trophy size={18} />, label: 'Leaderboard', onClick: onOpenLeaderboard },
        { key: 'settings', page: 'profile', icon: <Settings size={18} />, label: 'Settings', onClick: onOpenProfile || onOpenContact },
    ];

    const navItems = isStudent ? studentNavItems : [
        { key: 'dashboard', page: 'dashboard', icon: <Home size={18} />, label: 'Dashboard', onClick: onGoHome },
        ...(userRole === 'parent' ? [] : [
            { key: 'courses', page: 'courses', icon: <BookOpen size={18} />, label: 'My Courses', onClick: onOpenCourses },
            { key: 'classroom', page: 'classroom', icon: <Video size={18} />, label: 'Live Classes', onClick: onOpenClassroom },
            { key: 'doubts', page: 'doubts', icon: <Bot size={18} />, label: 'AI Tutor', onClick: onOpenDoubts },
        ]),
        ...(isTeacher ? [{ key: 'parents', page: 'parents', icon: <Users size={18} />, label: 'Parents', onClick: onOpenParents }] : []),
    ];

    const isItemActive = (item) => {
        if (activeKey && item.key === activeKey && item.page === currentPage) {
            return true;
        }
        return item.key === currentPage;
    };

    return (
        <div className={`sidebar ${isCollapsed ? 'collapsed' : ''}`}>
            {/* Header with MentiQ Logo */}
            <div className="sidebar-header">
                <div className="logo-container">
                    {!isCollapsed ? (
                        <div className="logo-copy">
                            <span className="logo-text">
                                Menti<span className="logo-q">Q</span>
                            </span>
                            <span className="logo-subtext">Learn • Practice • Grow</span>
                        </div>
                    ) : (
                        <span className="logo-text">
                            M<span className="logo-q">Q</span>
                        </span>
                    )}
                </div>
                <button className="collapse-toggle" onClick={toggleCollapse} title={isCollapsed ? 'Expand' : 'Collapse'}>
                    {isCollapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
                </button>
            </div>

            {/* Navigation Links */}
            <div className="nav-links">
                {navItems.map((item, index) => {
                    if (item.divider) {
                        return <div key={`divider-${index}`} className="nav-divider" />;
                    }
                    const isLocked = Boolean(item.feature && isStudent && !hasFeatureAccess(userData, item.feature));
                    return (
                        <div
                            key={item.key}
                            className={`nav-item ${isItemActive(item) ? 'active' : ''} ${item.premium ? 'premium' : ''} ${isLocked ? 'locked' : ''}`}
                            onClick={() => {
                                setActiveKey(item.key);
                                item.onClick?.();
                            }}
                            onMouseEnter={() => isCollapsed && setShowTooltip(item.key)}
                            onMouseLeave={() => setShowTooltip(null)}
                            title={!isCollapsed ? (isLocked ? `${item.label} (Upgrade required)` : item.label) : ''}
                        >
                            <div className="nav-icon">{item.icon}</div>
                            {!isCollapsed && <span className="nav-label">{item.label}</span>}
                            {!isCollapsed && isLocked && (
                                <span className="nav-lock-pill" title="Upgrade plan to unlock">
                                    <Lock size={12} />
                                </span>
                            )}
                            {isCollapsed && showTooltip === item.key && (
                                <div className="tooltip">{item.label}</div>
                            )}
                        </div>
                    );
                })}
            </div>

            {/* Dynamic Plan Promo Box */}
            {!isCollapsed && isStudent && (() => {
                const tier = getPlanTier(userData);
                const planName = getPlanName(userData);
                const isUltimate = tier === 'ultimate';
                const isPro = tier === 'pro';
                const isStarter = tier === 'starter';
                return (
                    <div className="sidebar-promo-box">
                        <div className="sidebar-promo-crown">
                            <Crown size={18} />
                        </div>
                        <h4>
                            {isUltimate ? (
                                <span className="promo-gold">Ultimate Active</span>
                            ) : isPro ? (
                                <>Go <span className="promo-gold">Ultimate</span></>
                            ) : isStarter ? (
                                <>Upgrade to <span className="promo-gold">Pro Plan</span></>
                            ) : (
                                <>Upgrade to <span className="promo-gold">Pro Plan</span></>
                            )}
                        </h4>
                        <p>
                            {isUltimate
                                ? 'All features & 24/7 Priority Support active'
                                : isPro
                                  ? `${planName} active • Upgrade for Priority Support`
                                  : isStarter
                                    ? `${planName} active • Unlock AI Tutor & Live Classes`
                                    : 'Free Plan • Upgrade to unlock assignments & features!'}
                        </p>
                        <button
                            type="button"
                            className="sidebar-promo-cta"
                            onClick={() => (onOpenPremium ? onOpenPremium() : (onOpenCatalog ? onOpenCatalog() : onOpenCourses?.()))}
                        >
                            <span>{isUltimate ? 'Manage Plan' : isPro ? 'Go Ultimate' : 'Go Premium'}</span>
                            <ArrowRight size={14} />
                        </button>
                    </div>
                );
            })()}
        </div>
    );
}
