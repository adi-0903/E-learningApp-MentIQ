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
    GraduationCap,
    ClipboardCheck,
    Megaphone,
} from 'lucide-react';
import './Sidebar.css';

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
    onOpenAdminTeachers,
    onOpenAdminStudents,
    onOpenAdminCourses,
    onOpenAdminAnnouncements,
    onOpenAdminPremium,
    onOpenAdminAttendance,
    onOpenAdminParents,
    onOpenBadges,
    onOpenLeaderboard,
    onOpenParents,
    onOpenCatalog,
    onOpenProfile,
    onOpenNotifications,
}) {
    const isTeacher = userRole === 'teacher';
    const isAdmin = userRole === 'admin';
    const isStudent = userRole === 'student';
    const [isCollapsed, setIsCollapsed] = useState(false);
    const [showTooltip, setShowTooltip] = useState(null);
    const [activeKey, setActiveKey] = useState(null);

    const toggleCollapse = () => setIsCollapsed(!isCollapsed);

    const studentNavItems = [
        { key: 'dashboard', page: 'dashboard', icon: <Home size={18} />, label: 'Dashboard', onClick: onGoHome },
        { key: 'courses', page: 'courses', icon: <BookOpen size={18} />, label: 'My Courses', onClick: onOpenCourses },
        { key: 'classroom', page: 'classroom', icon: <Video size={18} />, label: 'Live Classes', onClick: onOpenClassroom },
        { key: 'doubts', page: 'doubts', icon: <Bot size={18} />, label: 'AI Tutor', onClick: onOpenDoubts },
        { key: 'assignments', page: 'assignments', icon: <FileText size={18} />, label: 'Assignments', onClick: onOpenAssignments || onOpenCourses },
        { key: 'quizzes', page: 'quizzes', icon: <CheckSquare size={18} />, label: 'Quizzes', onClick: onOpenQuizzes || onOpenCourses },
        { key: 'progress', page: 'progress', icon: <ArrowDownCircle size={18} />, label: 'Progress', onClick: onOpenProgress || onOpenBadges },
        { key: 'certificates', page: 'badges', icon: <ShieldCheck size={18} />, label: 'Certificates', onClick: onOpenBadges },
        { key: 'community', page: 'community', icon: <Users size={18} />, label: 'Community', onClick: onOpenCommunity || onOpenNotifications || onOpenContact },
        { key: 'leaderboard', page: 'leaderboard', icon: <Trophy size={18} />, label: 'Leaderboard', onClick: onOpenLeaderboard },
        { key: 'settings', page: 'profile', icon: <Settings size={18} />, label: 'Settings', onClick: onOpenProfile || onOpenContact },
    ];

    const navItems = isAdmin ? [
        { key: 'dashboard', page: 'dashboard', icon: <Home size={18} />, label: 'Dashboard', onClick: onGoHome },
        { divider: true },
        { key: 'admin_teachers', page: 'admin_teachers', icon: <Users size={18} />, label: 'Teachers', onClick: onOpenAdminTeachers },
        { key: 'admin_students', page: 'admin_students', icon: <GraduationCap size={18} />, label: 'Students', onClick: onOpenAdminStudents },
        { key: 'admin_parents', page: 'admin_parents', icon: <Users size={18} />, label: 'Parents', onClick: onOpenAdminParents },
        { divider: true },
        { key: 'admin_courses', page: 'admin_courses', icon: <BookOpen size={18} />, label: 'Courses', onClick: onOpenAdminCourses },
        { key: 'admin_attendance', page: 'admin_attendance', icon: <ClipboardCheck size={18} />, label: 'Attendance', onClick: onOpenAdminAttendance },
        { key: 'admin_announcements', page: 'admin_announcements', icon: <Megaphone size={18} />, label: 'Alerts', onClick: onOpenAdminAnnouncements },
        { divider: true },
        { key: 'admin_premium', page: 'admin_premium', icon: <Crown size={18} />, label: 'Premium', onClick: onOpenAdminPremium, premium: true },
    ] : isStudent ? studentNavItems : [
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
                    return (
                        <div
                            key={item.key}
                            className={`nav-item ${isItemActive(item) ? 'active' : ''} ${item.premium ? 'premium' : ''}`}
                            onClick={() => {
                                setActiveKey(item.key);
                                item.onClick?.();
                            }}
                            onMouseEnter={() => isCollapsed && setShowTooltip(item.key)}
                            onMouseLeave={() => setShowTooltip(null)}
                            title={!isCollapsed ? item.label : ''}
                        >
                            <div className="nav-icon">{item.icon}</div>
                            {!isCollapsed && <span className="nav-label">{item.label}</span>}
                            {isCollapsed && showTooltip === item.key && (
                                <div className="tooltip">{item.label}</div>
                            )}
                        </div>
                    );
                })}
            </div>

            {/* Upgrade to Pro Plan Promo Card (matches reference image) */}
            {!isCollapsed && isStudent && (
                <div className="sidebar-promo-box">
                    <div className="sidebar-promo-crown">
                        <Crown size={18} />
                    </div>
                    <h4>
                        Upgrade to <span className="promo-gold">Pro Plan</span>
                    </h4>
                    <p>Unlock more features and get ahead!</p>
                    <button
                        type="button"
                        className="sidebar-promo-cta"
                        onClick={() => (onOpenCatalog ? onOpenCatalog() : onOpenCourses?.())}
                    >
                        <span>Go Premium</span>
                        <ArrowRight size={14} />
                    </button>
                </div>
            )}
        </div>
    );
}
