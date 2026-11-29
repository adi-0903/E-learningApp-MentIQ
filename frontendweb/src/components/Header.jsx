import React, { useState, useEffect, useRef, useCallback } from 'react';
import './Header.css';
import api from '../api';
import { extractList, getDefaultPortrait, getReadAnnouncementsKey } from '../utils/helpers';

export function Header({ onGetStarted, userData, isLoggedIn, onOpenProfile, onOpenNotifications, onNavigate, currentPage, userRole }) {
    const isTeacher = userRole === 'teacher';
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const [announcements, setAnnouncements] = useState([]);
    const [unreadCount, setUnreadCount] = useState(0);
    const [searchQuery, setSearchQuery] = useState('');
    const [searchFocused, setSearchFocused] = useState(false);
    const dropdownRef = useRef(null);
    const searchRef = useRef(null);
    const readStorageKey = getReadAnnouncementsKey(userData);

    // Dynamic Title logic
    const isAdmin = userRole === 'admin';
    const getPageTitle = () => {
        switch (currentPage) {
            case 'courses': return isTeacher ? 'Assigned Courses' : 'Enrolled Courses';
            case 'profile': return 'My Profile';
            case 'notifications': return 'Announcements';
            case 'contact': return 'Contact Support';
            case 'classroom': return isTeacher ? 'Live Sessions' : 'Virtual Classroom';
            case 'doubts': return isTeacher ? 'Student Doubts' : 'Mentorship';
            case 'course_catalog': return '';
            case 'course_detail': return '';
            case 'dashboard':
            default: return isAdmin ? 'Admin Portal' : isTeacher ? 'Teacher Portal' : (userRole === 'parent' ? 'Parental Hub' : 'Student Workspace');
        }
    };

    const calculateUnread = useCallback((items) => {
        let readIds = [];
        try {
            readIds = JSON.parse(localStorage.getItem(readStorageKey)) || [];
        } catch (_e) {
            readIds = [];
        }
        const unreadItems = items.filter(a => !readIds.includes(a.id));
        setUnreadCount(unreadItems.length);
    }, [readStorageKey]);

    const fetchAnnouncements = useCallback(async () => {
        try {
            const res = await api.get('announcements/');
            const items = extractList(res);
            setAnnouncements(items);
            calculateUnread(items);
        } catch (error) {
            console.error("Failed to fetch announcements:", error);
        }
    }, [calculateUnread]);

    useEffect(() => {
        if (isLoggedIn) {
            fetchAnnouncements();
        }

        const handleStorageChange = () => {
            fetchAnnouncements();
        };

        window.addEventListener('announcementsRead', handleStorageChange);
        return () => window.removeEventListener('announcementsRead', handleStorageChange);
    }, [isLoggedIn, fetchAnnouncements]);

    useEffect(() => {
        // Close dropdown when clicking outside & support Ctrl+K shortcut for search
        function handleClickOutside(event) {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
                setIsDropdownOpen(false);
            }
            if (searchRef.current && !searchRef.current.contains(event.target)) {
                setSearchFocused(false);
            }
        }
        function handleKeyDown(event) {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
                const input = searchRef.current?.querySelector('input');
                if (input) {
                    event.preventDefault();
                    input.focus();
                }
            }
        }
        document.addEventListener("mousedown", handleClickOutside);
        document.addEventListener("keydown", handleKeyDown);
        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
            document.removeEventListener("keydown", handleKeyDown);
        };
    }, []);

    const quickNavItems = [
        ...(isAdmin ? [
            { label: 'Manage Teachers', page: 'admin_teachers' },
            { label: 'Manage Students', page: 'admin_students' },
            { label: 'Manage Parents', page: 'admin_parents' },
            { label: 'All Courses', page: 'admin_courses' },
            { label: 'Enrollments', page: 'admin_enrollments' },
            { label: 'Attendance Monitor', page: 'admin_attendance' },
            { label: 'System Announcements', page: 'admin_announcements' },
            { label: 'Premium & Subscriptions', page: 'admin_premium' },
        ] : []),
        ...(userRole !== 'parent' && !isAdmin ? [
            { label: isTeacher ? 'My Assigned Courses' : 'My Enrolled Courses', page: 'courses' },
            { label: 'Virtual Classroom', page: 'classroom' },
            { label: isTeacher ? 'Student Doubts' : 'Doubts & Mentorship', page: 'doubts' },
        ] : []),
        ...(userRole === 'student' ? [
            { label: 'Assignments', page: 'assignments' },
            { label: 'Course Catalog (Enroll)', page: 'course_catalog' },
            { label: 'My Badges', page: 'badges' },
            { label: 'Leaderboard', page: 'leaderboard' },
        ] : []),
        ...(isTeacher ? [{ label: 'Parent Contacts', page: 'parents' }] : []),
        ...(!isAdmin ? [{ label: 'Announcements', page: 'notifications' }] : []),
        { label: 'My Profile & Settings', page: 'profile' },
        ...(!isAdmin ? [{ label: 'Contact Support', page: 'contact' }] : []),
    ];

    const filteredQuickNav = searchQuery.trim()
        ? quickNavItems.filter(item => item.label.toLowerCase().includes(searchQuery.trim().toLowerCase()))
        : [];

    const toggleDropdown = () => {
        setIsDropdownOpen(!isDropdownOpen);
        // We no longer set unread to 0 here; we let the NotificationsPage handle marking read explicitly
    };

    const showSearchBar = !currentPage || currentPage === 'dashboard' || userRole === 'student';
    const searchPlaceholder =
        currentPage === 'assignments'
            ? 'Search assignments...'
            : currentPage === 'quizzes'
                ? 'Search quizzes...'
                : currentPage === 'progress'
                    ? 'Search progress or milestones...'
                    : currentPage === 'badges'
                        ? 'Search certificates...'
                        : currentPage === 'community'
                            ? 'Search discussions or study groups...'
                            : currentPage === 'classroom'
                    ? 'Search live classes, topics, or instructors... (Ctrl + K)'
                    : 'Search courses, topics, or quick jump... (Ctrl + K)';

    return (
        <header className="header slide-up" style={{ animationDelay: '0.1s' }}>
            {showSearchBar ? (
                <div className="search-bar header-search-wide" ref={searchRef} style={{ position: 'relative' }}>
                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
                    <input
                        type="text"
                        placeholder={searchPlaceholder}
                        value={searchQuery}
                        onFocus={() => setSearchFocused(true)}
                        onChange={(e) => { setSearchQuery(e.target.value); setSearchFocused(true); }}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && filteredQuickNav.length > 0 && onNavigate) {
                                onNavigate(filteredQuickNav[0].page);
                                setSearchQuery('');
                                setSearchFocused(false);
                            }
                        }}
                    />
                    {searchFocused && searchQuery.trim() && (
                        <div className="notifications-dropdown slide-up-fast" style={{ width: '320px', top: '48px', left: 0, right: 'auto' }}>
                            <div className="notifications-list">
                                {filteredQuickNav.length === 0 ? (
                                    <div className="no-notifications" style={{ padding: '14px' }}>No matching section</div>
                                ) : (
                                    filteredQuickNav.map((item) => (
                                        <div
                                            key={item.page}
                                            className="notification-item"
                                            style={{ padding: '10px 16px' }}
                                            onClick={() => {
                                                if (onNavigate) onNavigate(item.page);
                                                setSearchQuery('');
                                                setSearchFocused(false);
                                            }}
                                        >
                                            <div className="notif-content">
                                                <h4 style={{ fontSize: '0.88rem' }}>{item.label}</h4>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    )}
                </div>
            ) : (
                <h1>{getPageTitle()}</h1>
            )}
            <div className="header-right">

                {isLoggedIn && !isAdmin && (
                    <div className="notification-wrapper" ref={dropdownRef}>
                        <div className="notification-bell" onClick={toggleDropdown}>
                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"></path></svg>
                            {unreadCount > 0 && <div className="badge">{unreadCount > 9 ? '9+' : unreadCount}</div>}
                        </div>

                        {isDropdownOpen && (
                            <div className="notifications-dropdown slide-up-fast">
                                <h3>Notifications</h3>
                                <div className="notifications-list">
                                    {announcements.length === 0 ? (
                                        <div className="no-notifications">You're all caught up!</div>
                                    ) : (
                                    announcements.slice(0, 4).map((ann, idx) => (
                                        <div
                                            key={ann.id || idx}
                                            className="notification-item"
                                            onClick={() => {
                                                setIsDropdownOpen(false);
                                                if (onOpenNotifications) onOpenNotifications();
                                            }}
                                        >
                                                <div className="notif-icon-wrapper">
                                                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><path d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z"></path></svg>
                                                </div>
                                                <div className="notif-content">
                                                    <h4>{ann.title}</h4>
                                                    <p>{ann.content}</p>
                                                    <span className="notif-time">{new Date(ann.created_at).toLocaleDateString()}</span>
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                                {announcements.length > 0 && (
                                    <div className="notif-footer" onClick={() => {
                                        setIsDropdownOpen(false);
                                        if (onOpenNotifications) onOpenNotifications();
                                    }}>
                                        View All Announcements
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}

                {!isLoggedIn ? (
                    <button className="get-started-btn" onClick={onGetStarted}>
                        Get Started
                        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" style={{ width: '16px', height: '16px' }} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 5l7 7m0 0l-7 7m7-7H3"></path></svg>
                    </button>
                ) : (
                    <div className="header-profile-section container-clickable" onClick={onOpenProfile} style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
                        <img
                            src={userData?.profile_avatar || userData?.profile_image_url || userData?.profile_image || getDefaultPortrait(userData?.name)}
                            alt="Profile"
                            onError={(e) => { e.currentTarget.src = getDefaultPortrait(userData?.name); }}
                            style={{ width: '38px', height: '38px', borderRadius: '50%', objectFit: 'cover', border: '2px solid rgba(129, 140, 248, 0.35)', backgroundColor: '#4f46e5' }}
                        />
                        <div style={{ textAlign: 'left' }}>
                            <div style={{ fontSize: '0.88rem', fontWeight: '600', color: 'white', lineHeight: 1.2 }}>
                                {userData?.name || 'User'}
                            </div>
                            <div style={{ fontSize: '0.73rem', color: '#94a3b8', textTransform: 'capitalize' }}>
                                {userData?.role || 'Student'} ⌄
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </header>
    );
}
