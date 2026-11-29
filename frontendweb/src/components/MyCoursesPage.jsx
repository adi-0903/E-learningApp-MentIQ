import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
    BookOpen,
    Play,
    CheckCircle2,
    Clock,
    Star,
    ArrowRight,
    ChevronDown,
    LayoutGrid,
    List,
    MoreVertical,
    Trophy,
    Heart,
    Plus,
    Edit3,
} from 'lucide-react';
import './MyCoursesPage.css';
import api from '../api';
import { extractList, extractApiError, isUpgradeRequiredError, getPlanName } from '../utils/helpers';
import { UpgradeLockCard } from './UpgradeLockCard';

const getCourseThumbnail = (course) => {
    if (course?.cover_image_url || course?.cover_image || course?.thumbnail) {
        return course.cover_image_url || course.cover_image || course.thumbnail;
    }
    const text = `${course?.title || ''} ${course?.category || ''}`.toLowerCase();
    if (text.includes('machine learning') || text.includes('ai') || text.includes('neural') || text.includes('deep')) {
        return '/course-thumb-ml.jpg';
    }
    if (text.includes('analytics') || text.includes('data') || text.includes('sql') || text.includes('chart')) {
        return '/course-thumb-analytics.jpg';
    }
    if (text.includes('react') || text.includes('next') || text.includes('web') || text.includes('django') || text.includes('js')) {
        return '/course-thumb-web.jpg';
    }
    return '/course-thumb-python.jpg';
};

const parseHours = (durationStr) => {
    if (!durationStr) return 0;
    const match = String(durationStr).match(/(\d+(\.\d+)?)/);
    return match ? parseFloat(match[1]) : 0;
};

export function MyCoursesPage({ onSelectCourse, userRole, onBrowseCourses, onOpenRewards, userData, onUpgrade }) {
    const isTeacher = userRole === 'teacher';
    const maxFreeCourses = !isTeacher && userData?.entitlements ? Number(userData.entitlements.max_courses ?? -1) : -1;
    const isCappedPlan = maxFreeCourses > 0;
    const planName = getPlanName(userData);
    const [courses, setCourses] = useState([]);
    const [limitLocked, setLimitLocked] = useState(false);
    const [wishlistIds, setWishlistIds] = useState(() => {
        try {
            const raw = localStorage.getItem('mentiq_wishlist');
            return raw ? JSON.parse(raw) : [];
        } catch {
            return [];
        }
    });
    const [catalogCourses, setCatalogCourses] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState('');
    const [modalError, setModalError] = useState('');

    // Filter, Sort & View Controls
    const [activeTab, setActiveTab] = useState('all');
    const [sortBy, setSortBy] = useState('recent');
    const [viewMode, setViewMode] = useState('grid');
    const [openMenuId, setOpenMenuId] = useState(null);

    // Create/Edit Course Modal State (Teachers)
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [isCreating, setIsCreating] = useState(false);
    const [selectedCourseId, setSelectedCourseId] = useState(null);
    const [formData, setFormData] = useState({
        title: '',
        description: '',
        category: 'technology',
        level: 'beginner',
        price: '0',
        is_free: true,
        duration: '10 hours',
        is_published: true,
        grade_level: '',
    });

    const fetchCourses = useCallback(async () => {
        setIsLoading(true);
        setErrorMsg('');
        try {
            const endpoint = isTeacher ? 'teachers/courses/' : 'students/courses/';
            const res = await api.get(endpoint);
            setCourses(extractList(res));

            if (!isTeacher) {
                try {
                    const catRes = await api.get('courses/');
                    setCatalogCourses(extractList(catRes));
                } catch {
                    setCatalogCourses([]);
                }
            }
        } catch (err) {
            console.error('Error fetching courses:', err);
            setErrorMsg(extractApiError(err, 'Failed to load courses.'));
        } finally {
            setIsLoading(false);
        }
    }, [isTeacher]);

    useEffect(() => {
        fetchCourses();
    }, [fetchCourses]);

    const handleCreateCourse = async (e) => {
        e.preventDefault();
        setIsCreating(true);
        setModalError('');
        try {
            const res = await api.post('courses/', formData);
            if (res.data && res.data.success) {
                setIsCreateModalOpen(false);
                resetForm();
                fetchCourses();
            }
        } catch (err) {
            console.error('Error creating course:', err);
            setModalError(extractApiError(err, 'Failed to create course. Please try again.'));
        } finally {
            setIsCreating(false);
        }
    };

    const handleUpdateCourse = async (e) => {
        e.preventDefault();
        setIsCreating(true);
        setModalError('');
        try {
            const res = await api.put(`courses/${selectedCourseId}/`, formData);
            if (res.data && res.data.success) {
                setIsEditModalOpen(false);
                resetForm();
                fetchCourses();
            }
        } catch (err) {
            console.error('Error updating course:', err);
            setModalError(extractApiError(err, 'Failed to update course.'));
        } finally {
            setIsCreating(false);
        }
    };

    const resetForm = () => {
        setFormData({
            title: '',
            description: '',
            category: 'technology',
            level: 'beginner',
            price: '0',
            is_free: true,
            duration: '10 hours',
            is_published: true,
            grade_level: '',
        });
        setSelectedCourseId(null);
        setModalError('');
    };

    const openEditModal = (course) => {
        setFormData({
            title: course.title,
            description: course.description,
            category: course.category,
            level: course.level,
            price: course.price,
            is_free: course.is_free,
            duration: course.duration,
            is_published: course.is_published,
            grade_level: course.grade_level || '',
        });
        setSelectedCourseId(course.id);
        setIsEditModalOpen(true);
    };

    const handleEnrollFromWishlist = async (courseId) => {
        try {
            await api.post('enrollments/enroll/', { course_id: courseId });
            const nextWishlist = wishlistIds.filter((id) => id !== courseId);
            setWishlistIds(nextWishlist);
            localStorage.setItem('mentiq_wishlist', JSON.stringify(nextWishlist));
            fetchCourses();
        } catch (err) {
            if (isUpgradeRequiredError(err)) {
                setLimitLocked(true);
            } else {
                onBrowseCourses?.();
            }
        }
    };

    const normalizedCourses = useMemo(
        () =>
            courses.map((c) => {
                const progress = Math.min(100, Math.max(0, Math.round(Number(c.progress_percentage ?? 0))));
                return {
                    ...c,
                    progressValue: progress,
                    isCompleted: progress >= 100,
                    isWishlist: false,
                    lessonsCount: c.total_lessons ?? c.lessons_count ?? 0,
                    durationLabel: c.duration || 'Self-paced',
                };
            }),
        [courses]
    );

    const wishlistCourses = useMemo(() => {
        const enrolledSet = new Set(normalizedCourses.map((c) => c.id));
        return catalogCourses
            .filter((c) => wishlistIds.includes(c.id) && !enrolledSet.has(c.id))
            .map((c) => ({
                ...c,
                progressValue: 0,
                isCompleted: false,
                isWishlist: true,
                lessonsCount: c.total_lessons ?? c.lessons_count ?? 0,
                durationLabel: c.duration || 'Self-paced',
            }));
    }, [catalogCourses, wishlistIds, normalizedCourses]);

    const inProgressCount = normalizedCourses.filter((c) => !c.isCompleted).length;
    const completedCount = normalizedCourses.filter((c) => c.isCompleted).length;
    const totalHours = Math.round(normalizedCourses.reduce((sum, c) => sum + parseHours(c.duration), 0));
    const ratedCourses = normalizedCourses.filter((c) => typeof c.rating === 'number' && !Number.isNaN(c.rating));
    const avgRating = ratedCourses.length
        ? (ratedCourses.reduce((sum, c) => sum + c.rating, 0) / ratedCourses.length).toFixed(1)
        : '—';

    const visibleCourses = useMemo(() => {
        let list;
        if (activeTab === 'in_progress') {
            list = normalizedCourses.filter((c) => !c.isCompleted);
        } else if (activeTab === 'completed') {
            list = normalizedCourses.filter((c) => c.isCompleted);
        } else if (activeTab === 'wishlist') {
            list = wishlistCourses;
        } else {
            list = [...normalizedCourses, ...wishlistCourses];
        }

        const sorted = [...list];
        if (sortBy === 'progress') {
            sorted.sort((a, b) => b.progressValue - a.progressValue);
        } else if (sortBy === 'title') {
            sorted.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
        }
        return sorted;
    }, [activeTab, sortBy, normalizedCourses, wishlistCourses]);

    return (
        <div className="mc-page slide-up">
            {/* Header Row */}
            <div className="mc-header-row">
                <div className="mc-header-left">
                    <div className="mc-header-icon">
                        <BookOpen size={24} />
                    </div>
                    <div>
                        <h1 className="mc-title">{isTeacher ? 'My Assigned Courses' : 'My Courses'}</h1>
                        <p className="mc-subtitle">
                            {isTeacher
                                ? 'Manage your curriculum and track student progress across your active courses.'
                                : 'Continue learning, track your progress and achieve your goals.'}
                        </p>
                    </div>
                </div>

                {isTeacher ? (
                    <button type="button" className="mc-browse-btn" onClick={() => setIsCreateModalOpen(true)}>
                        <Plus size={16} />
                        <span>New Course</span>
                    </button>
                ) : (
                    <button type="button" className="mc-browse-btn" onClick={onBrowseCourses}>
                        <span>Browse More Courses</span>
                        <ArrowRight size={16} />
                    </button>
                )}
            </div>

            {errorMsg && (
                <div className="mc-error-banner">{errorMsg}</div>
            )}

            {((isCappedPlan && normalizedCourses.length >= maxFreeCourses) || limitLocked) && (
                <UpgradeLockCard
                    compact
                    title={`${planName} Course Limit Reached (${normalizedCourses.length} / ${maxFreeCourses > 0 ? maxFreeCourses : 5} Courses)`}
                    description={`Your ${planName} allows up to ${maxFreeCourses > 0 ? maxFreeCourses : 5} courses. Upgrade to MentiQ Pro or Ultimate for unlimited courses.`}
                    requiredPlan="Pro or Ultimate"
                    ctaLabel="Upgrade Plan"
                    onUpgrade={onUpgrade}
                />
            )}

            {/* KPI + Keep Going Promo Row */}
            <div className="mc-stats-row">
                <div className="mc-stat-card">
                    <div className="mc-stat-icon purple">
                        <Play size={18} fill="currentColor" />
                    </div>
                    <div>
                        <div className="mc-stat-val">
                            {isCappedPlan ? `${normalizedCourses.length} / ${maxFreeCourses}` : normalizedCourses.length}
                        </div>
                        <div className="mc-stat-label">{isCappedPlan ? `${planName} Limit` : 'Enrolled Courses'}</div>
                    </div>
                </div>

                <div className="mc-stat-card">
                    <div className="mc-stat-icon green">
                        <CheckCircle2 size={19} />
                    </div>
                    <div>
                        <div className="mc-stat-val">{completedCount}</div>
                        <div className="mc-stat-label">Completed</div>
                    </div>
                </div>

                <div className="mc-stat-card">
                    <div className="mc-stat-icon blue">
                        <Clock size={18} />
                    </div>
                    <div>
                        <div className="mc-stat-val">{totalHours}h</div>
                        <div className="mc-stat-label">Learning Time</div>
                    </div>
                </div>

                <div className="mc-stat-card">
                    <div className="mc-stat-icon gold">
                        <Star size={18} fill="currentColor" />
                    </div>
                    <div>
                        <div className="mc-stat-val">{avgRating}</div>
                        <div className="mc-stat-label">Avg Rating</div>
                    </div>
                </div>

                <div
                    className="mc-keep-going-card"
                    style={{ backgroundImage: 'url("/courses-keep-going.jpg")' }}
                >
                    <div className="mc-keep-going-overlay" />
                    <div className="mc-keep-going-content">
                        <h3>Keep Going!</h3>
                        <p>You&apos;re doing great. Complete more courses to earn rewards.</p>
                        <button
                            type="button"
                            className="mc-rewards-btn"
                            onClick={() => (onOpenRewards ? onOpenRewards() : onBrowseCourses?.())}
                        >
                            <span>View Rewards</span>
                            <ArrowRight size={13} />
                        </button>
                    </div>
                </div>
            </div>

            {/* Tabs + Sort & View Controls */}
            <div className="mc-controls-bar">
                <div className="mc-tabs">
                    <button
                        type="button"
                        className={`mc-tab ${activeTab === 'all' ? 'active' : ''}`}
                        onClick={() => setActiveTab('all')}
                    >
                        <span>All Courses</span>
                        <span className="mc-tab-count">{normalizedCourses.length + wishlistCourses.length}</span>
                    </button>
                    <button
                        type="button"
                        className={`mc-tab ${activeTab === 'in_progress' ? 'active' : ''}`}
                        onClick={() => setActiveTab('in_progress')}
                    >
                        <span>In Progress</span>
                        <span className="mc-tab-count">{inProgressCount}</span>
                    </button>
                    <button
                        type="button"
                        className={`mc-tab ${activeTab === 'completed' ? 'active' : ''}`}
                        onClick={() => setActiveTab('completed')}
                    >
                        <span>Completed</span>
                        <span className="mc-tab-count">{completedCount}</span>
                    </button>
                    {!isTeacher && (
                        <button
                            type="button"
                            className={`mc-tab ${activeTab === 'wishlist' ? 'active' : ''}`}
                            onClick={() => setActiveTab('wishlist')}
                        >
                            <span>Wishlist</span>
                            <span className="mc-tab-count">{wishlistCourses.length}</span>
                        </button>
                    )}
                </div>

                <div className="mc-right-controls">
                    <div className="mc-sort-wrap">
                        <span className="mc-sort-label">Sort by:</span>
                        <div className="mc-select-shell">
                            <select
                                value={sortBy}
                                onChange={(e) => setSortBy(e.target.value)}
                                aria-label="Sort courses"
                            >
                                <option value="recent">Most Recent</option>
                                <option value="progress">Highest Progress</option>
                                <option value="title">Title (A–Z)</option>
                            </select>
                            <ChevronDown size={14} className="mc-select-caret" />
                        </div>
                    </div>

                    <div className="mc-view-toggle">
                        <button
                            type="button"
                            className={`mc-view-btn ${viewMode === 'grid' ? 'active' : ''}`}
                            onClick={() => setViewMode('grid')}
                            aria-label="Grid view"
                        >
                            <LayoutGrid size={15} />
                        </button>
                        <button
                            type="button"
                            className={`mc-view-btn ${viewMode === 'list' ? 'active' : ''}`}
                            onClick={() => setViewMode('list')}
                            aria-label="List view"
                        >
                            <List size={15} />
                        </button>
                    </div>
                </div>
            </div>

            {/* Courses Grid / List */}
            {isLoading ? (
                <div className="course-loading">
                    <div className="loader-ring"></div>
                    <p style={{ color: '#94a3b8' }}>Loading your courses...</p>
                </div>
            ) : (
                <div className={`mc-grid ${viewMode === 'list' ? 'list-mode' : ''}`}>
                    {visibleCourses.map((course) => (
                        <div
                            key={`${course.isWishlist ? 'wl-' : ''}${course.id}`}
                            className="mc-course-card"
                            onClick={() => !course.isWishlist && onSelectCourse(course.id)}
                        >
                            <div className="mc-thumb-wrap">
                                <img src={getCourseThumbnail(course)} alt={course.title} />
                                <div className="mc-thumb-scrim" />

                                <span
                                    className={`mc-status-pill ${course.isWishlist
                                            ? 'wishlist'
                                            : course.isCompleted
                                                ? 'completed'
                                                : 'in-progress'
                                        }`}
                                >
                                    {course.isCompleted && <CheckCircle2 size={12} />}
                                    {course.isWishlist && <Heart size={12} fill="currentColor" />}
                                    <span>
                                        {course.isWishlist
                                            ? 'Wishlist'
                                            : course.isCompleted
                                                ? 'Completed'
                                                : 'In Progress'}
                                    </span>
                                </span>

                                <button
                                    type="button"
                                    className="mc-more-btn"
                                    aria-label="Course options"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setOpenMenuId(openMenuId === course.id ? null : course.id);
                                    }}
                                >
                                    <MoreVertical size={15} />
                                </button>

                                {openMenuId === course.id && (
                                    <div className="mc-card-menu" onClick={(e) => e.stopPropagation()}>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setOpenMenuId(null);
                                                onSelectCourse(course.id);
                                            }}
                                        >
                                            {isTeacher ? 'Manage Curriculum' : 'Open Course'}
                                        </button>
                                        {isTeacher && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setOpenMenuId(null);
                                                    openEditModal(course);
                                                }}
                                            >
                                                Edit Course
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>

                            <div className="mc-card-body">
                                <h3 className="mc-card-title">{course.title}</h3>
                                <p className="mc-card-desc">
                                    {course.description || course.teacher_name || 'Guided interactive curriculum'}
                                </p>

                                {!course.isWishlist ? (
                                    <div className="mc-progress-row">
                                        <div className="mc-progress-track">
                                            <div
                                                className={`mc-progress-fill ${course.isCompleted ? 'done' : ''}`}
                                                style={{ width: `${course.progressValue}%` }}
                                            />
                                        </div>
                                        <span className="mc-progress-pct">{course.progressValue}%</span>
                                    </div>
                                ) : (
                                    <div className="mc-progress-spacer" />
                                )}

                                <div className="mc-card-footer">
                                    <div className="mc-meta">
                                        <BookOpen size={13} />
                                        <span>
                                            {course.lessonsCount} Lessons • {course.durationLabel}
                                        </span>
                                    </div>

                                    {isTeacher ? (
                                        <div className="mc-teacher-actions">
                                            <button
                                                type="button"
                                                className="mc-edit-mini"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    openEditModal(course);
                                                }}
                                                title="Edit course"
                                            >
                                                <Edit3 size={14} />
                                            </button>
                                            <button
                                                type="button"
                                                className="mc-play-circle"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    onSelectCourse(course.id);
                                                }}
                                                title="Open curriculum"
                                            >
                                                <Play size={13} fill="currentColor" />
                                            </button>
                                        </div>
                                    ) : course.isWishlist ? (
                                        <button
                                            type="button"
                                            className="mc-add-course-btn"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                handleEnrollFromWishlist(course.id);
                                            }}
                                        >
                                            Add to My Courses
                                        </button>
                                    ) : course.isCompleted ? (
                                        <button
                                            type="button"
                                            className="mc-cert-btn"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                if (onOpenRewards) onOpenRewards();
                                                else onSelectCourse(course.id);
                                            }}
                                        >
                                            <Trophy size={13} />
                                            <span>View Certificate</span>
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            className="mc-play-circle"
                                            aria-label={`Continue ${course.title}`}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onSelectCourse(course.id);
                                            }}
                                        >
                                            <Play size={13} fill="currentColor" />
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                    ))}

                    {/* Empty state helper when no courses match */}
                    {visibleCourses.length === 0 && (
                        <div className="mc-empty-inline">
                            <h3>
                                {isTeacher
                                    ? 'No assigned courses yet'
                                    : activeTab === 'all'
                                        ? 'No enrolled courses yet'
                                        : 'No courses in this filter'}
                            </h3>
                            <p>
                                {isTeacher
                                    ? 'Create your first course to start building your curriculum.'
                                    : 'Explore the course catalog to enroll in courses and track your lessons here.'}
                            </p>
                        </div>
                    )}

                    {/* Explore More Courses Card (matches reference bottom-right slot) */}
                    {!isTeacher && (
                        <div
                            className="mc-explore-card"
                            style={{ backgroundImage: 'url("/courses-explore-more.jpg")' }}
                        >
                            <div className="mc-explore-overlay" />
                            <div className="mc-explore-content">
                                <h3>Explore More Courses</h3>
                                <p>Discover new skills and boost your career.</p>
                                <button type="button" className="mc-explore-btn" onClick={onBrowseCourses}>
                                    <span>Browse Catalog</span>
                                    <ArrowRight size={14} />
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* Create/Edit Course Modal */}
            {(isCreateModalOpen || isEditModalOpen) && (
                <div className="modal-overlay fade-in">
                    <div className="modal-content-premium course-creation-modal">
                        <div className="modal-header">
                            <h2 className="modal-title">{isEditModalOpen ? 'Edit Course' : 'Create New Course'}</h2>
                            <button
                                className="modal-close"
                                onClick={() => {
                                    setIsCreateModalOpen(false);
                                    setIsEditModalOpen(false);
                                    resetForm();
                                }}
                            >
                                &times;
                            </button>
                        </div>

                        <form onSubmit={isEditModalOpen ? handleUpdateCourse : handleCreateCourse} className="modal-form">
                            {modalError && (
                                <div className="mc-modal-error">{modalError}</div>
                            )}
                            <div className="premium-input-group">
                                <label className="input-label">Course Title</label>
                                <input
                                    type="text"
                                    className="premium-input"
                                    placeholder="e.g. Master React & Next.js"
                                    required
                                    value={formData.title}
                                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                                />
                            </div>

                            <div className="premium-input-grid">
                                <div className="premium-input-group">
                                    <label className="input-label">Category</label>
                                    <select
                                        className="premium-input"
                                        value={formData.category}
                                        onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                                    >
                                        <option value="technology">Technology</option>
                                        <option value="computer_science">Computer Science</option>
                                        <option value="business">Business</option>
                                        <option value="mathematics">Mathematics</option>
                                        <option value="science">Science</option>
                                        <option value="art">Art</option>
                                        <option value="other">Other</option>
                                    </select>
                                </div>
                                <div className="premium-input-group">
                                    <label className="input-label">Difficulty Level</label>
                                    <select
                                        className="premium-input"
                                        value={formData.level}
                                        onChange={(e) => setFormData({ ...formData, level: e.target.value })}
                                    >
                                        <option value="beginner">Beginner</option>
                                        <option value="intermediate">Intermediate</option>
                                        <option value="advanced">Advanced</option>
                                        <option value="all_levels">All Levels</option>
                                    </select>
                                </div>
                            </div>

                            <div className="premium-input-group">
                                <label className="input-label">Course Description</label>
                                <textarea
                                    className="premium-input"
                                    placeholder="What will students learn in this course?"
                                    rows="4"
                                    required
                                    value={formData.description}
                                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                                ></textarea>
                            </div>

                            <div className="premium-input-grid">
                                <div className="premium-input-group">
                                    <label className="input-label">Course Duration</label>
                                    <input
                                        type="text"
                                        className="premium-input"
                                        placeholder="e.g. 12 hours"
                                        value={formData.duration}
                                        onChange={(e) => setFormData({ ...formData, duration: e.target.value })}
                                    />
                                </div>
                                <div className="premium-input-group">
                                    <label className="input-label">Target Grade Level (Optional)</label>
                                    <input
                                        type="text"
                                        className="premium-input"
                                        placeholder="e.g. Grade 10, College"
                                        value={formData.grade_level}
                                        onChange={(e) => setFormData({ ...formData, grade_level: e.target.value })}
                                    />
                                </div>
                            </div>

                            <div className="modal-actions">
                                <button
                                    type="button"
                                    className="btn-cancel"
                                    onClick={() => {
                                        setIsCreateModalOpen(false);
                                        setIsEditModalOpen(false);
                                        resetForm();
                                    }}
                                >
                                    Cancel
                                </button>
                                <button type="submit" className="btn-submit" disabled={isCreating}>
                                    {isCreating ? 'Saving...' : isEditModalOpen ? 'Update Course' : 'Create Course'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
