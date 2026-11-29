import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
    BookOpen,
    Compass,
    Search,
    Clock,
    Layers,
    CheckCircle2,
    Heart,
    ArrowLeft,
    ArrowRight,
    LayoutGrid,
    List,
    Sparkles,
    GraduationCap,
    X,
} from 'lucide-react';
import './CourseCatalogPage.css';
import api from '../api';
import { SuccessModal } from './SuccessModal';
import { UpgradeLockCard } from './UpgradeLockCard';
import { extractList, extractApiError, isUpgradeRequiredError, getPlanName } from '../utils/helpers';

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

const formatLabel = (val = '') =>
    String(val)
        .replace(/_/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());

export function CourseCatalogPage({ onBack, onEnrollSuccess, userData, onUpgrade }) {
    const isStudent = !userData?.role || userData.role.toLowerCase() === 'student';
    const maxFreeCourses = isStudent && userData?.entitlements ? Number(userData.entitlements.max_courses ?? -1) : -1;
    const isCappedPlan = maxFreeCourses > 0;
    const planName = getPlanName(userData);
    const [courses, setCourses] = useState([]);
    const [enrolledIds, setEnrolledIds] = useState(new Set());
    const [wishlistIds, setWishlistIds] = useState(() => {
        try {
            const raw = localStorage.getItem('mentiq_wishlist');
            return raw ? JSON.parse(raw) : [];
        } catch {
            return [];
        }
    });
    const [isLoading, setIsLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState('');
    const [limitLocked, setLimitLocked] = useState(false);
    const [enrollingId, setEnrollingId] = useState(null);
    const [successModal, setSuccessModal] = useState({ isOpen: false, courseTitle: '', courseId: null });

    // Search, Filter & View state
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedCategory, setSelectedCategory] = useState('all');
    const [selectedLevel, setSelectedLevel] = useState('all');
    const [priceFilter, setPriceFilter] = useState('all'); // 'all' | 'free'
    const [sortBy, setSortBy] = useState('featured');
    const [viewMode, setViewMode] = useState('grid');

    const fetchCatalogData = useCallback(async () => {
        setIsLoading(true);
        setErrorMsg('');
        try {
            const [catalogRes, enrolledRes] = await Promise.all([
                api.get('courses/'),
                api.get('students/courses/').catch(() => null),
            ]);
            let fetchedCourses = extractList(catalogRes);
            if (userData?.role === 'student' && userData?.grade_level) {
                fetchedCourses = fetchedCourses.filter(
                    (c) => !c.grade_level || c.grade_level === userData.grade_level
                );
            }
            setCourses(fetchedCourses);

            if (enrolledRes) {
                const enrolledList = extractList(enrolledRes);
                setEnrolledIds(new Set(enrolledList.map((c) => c.id)));
            }
        } catch (err) {
            console.error('Error fetching course catalog:', err);
            setErrorMsg(extractApiError(err, 'Failed to load course catalog. Please try again.'));
        } finally {
            setIsLoading(false);
        }
    }, [userData?.grade_level, userData?.role]);

    useEffect(() => {
        fetchCatalogData();
    }, [fetchCatalogData]);

    const toggleWishlist = (e, courseId) => {
        e.stopPropagation();
        setWishlistIds((prev) => {
            const next = prev.includes(courseId) ? prev.filter((id) => id !== courseId) : [...prev, courseId];
            try {
                localStorage.setItem('mentiq_wishlist', JSON.stringify(next));
            } catch {
                // ignore storage errors
            }
            return next;
        });
    };

    const courseLimitReached = isCappedPlan && enrolledIds.size >= maxFreeCourses;

    const handleEnroll = async (course) => {
        if (enrolledIds.has(course.id)) {
            onEnrollSuccess?.(course.id);
            return;
        }
        if (courseLimitReached) {
            setLimitLocked(true);
            return;
        }
        setEnrollingId(course.id);
        setErrorMsg('');
        setLimitLocked(false);
        try {
            const res = await api.post('enrollments/enroll/', { course_id: course.id });
            if (res.data && res.data.success) {
                setEnrolledIds((prev) => new Set([...prev, course.id]));
                setSuccessModal({ isOpen: true, courseTitle: course.title, courseId: course.id });
            }
        } catch (err) {
            console.error('Enrollment error:', err);
            if (isUpgradeRequiredError(err)) {
                setLimitLocked(true);
            } else {
                setErrorMsg(extractApiError(err, 'Failed to enroll. Please try again.'));
            }
        } finally {
            setEnrollingId(null);
        }
    };

    const categories = useMemo(() => {
        const set = new Set();
        courses.forEach((c) => {
            if (c.category) set.add(c.category);
        });
        return ['all', ...Array.from(set)];
    }, [courses]);

    const freeCount = useMemo(
        () => courses.filter((c) => c.is_free || Number(c.price ?? 0) === 0).length,
        [courses]
    );

    const visibleCourses = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        const filtered = courses.filter((c) => {
            if (selectedCategory !== 'all' && c.category !== selectedCategory) return false;
            if (selectedLevel !== 'all' && c.level !== selectedLevel) return false;
            if (priceFilter === 'free' && !(c.is_free || Number(c.price ?? 0) === 0)) return false;
            if (q) {
                const hay = `${c.title || ''} ${c.description || ''} ${c.teacher_name || ''} ${c.category || ''}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });

        const sorted = [...filtered];
        if (sortBy === 'lessons') {
            sorted.sort((a, b) => Number(b.lesson_count ?? 0) - Number(a.lesson_count ?? 0));
        } else if (sortBy === 'title') {
            sorted.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
        } else if (sortBy === 'free') {
            sorted.sort((a, b) => Number(a.price ?? 0) - Number(b.price ?? 0));
        }
        return sorted;
    }, [courses, searchQuery, selectedCategory, selectedLevel, priceFilter, sortBy]);

    const resetFilters = () => {
        setSearchQuery('');
        setSelectedCategory('all');
        setSelectedLevel('all');
        setPriceFilter('all');
        setSortBy('featured');
    };

    return (
        <div className="cc-page slide-up">
            {/* Header Row (Matches MyCoursesPage) */}
            <header className="cc-header-row">
                <div className="cc-header-left">
                    <div className="cc-header-icon">
                        <Compass size={22} />
                    </div>
                    <div>
                        <h1 className="cc-title">Course Catalog</h1>
                        <p className="cc-subtitle">
                            Explore curated courses, interactive lessons, and career-ready tracks.
                        </p>
                    </div>
                </div>

                <button type="button" className="cc-back-btn" onClick={onBack}>
                    <ArrowLeft size={15} />
                    <span>Back to Dashboard</span>
                </button>
            </header>

            {errorMsg && (
                <div className="cc-error-banner" role="alert">
                    <span>{errorMsg}</span>
                    <button type="button" onClick={() => setErrorMsg('')} aria-label="Dismiss error">
                        <X size={15} />
                    </button>
                </div>
            )}

            {(courseLimitReached || limitLocked) && (
                <UpgradeLockCard
                    compact
                    title={`${planName} Course Limit Reached (${enrolledIds.size} / ${maxFreeCourses > 0 ? maxFreeCourses : 5} Courses)`}
                    description={`Your ${planName} allows up to ${maxFreeCourses > 0 ? maxFreeCourses : 5} courses. Upgrade to MentiQ Pro or Ultimate to unlock unlimited courses.`}
                    requiredPlan="Pro or Ultimate"
                    ctaLabel="Upgrade Plan"
                    onUpgrade={onUpgrade}
                />
            )}

            {/* KPI + Explore Promo Banner Row */}
            <section className="cc-stats-row">
                <div className="cc-stat-card">
                    <div className="cc-stat-icon purple">
                        <BookOpen size={18} />
                    </div>
                    <div>
                        <div className="cc-stat-val">{courses.length}</div>
                        <div className="cc-stat-label">Total Courses</div>
                    </div>
                </div>

                <div className="cc-stat-card">
                    <div className="cc-stat-icon green">
                        <CheckCircle2 size={18} />
                    </div>
                    <div>
                        <div className="cc-stat-val">
                            {isCappedPlan ? `${enrolledIds.size} / ${maxFreeCourses}` : enrolledIds.size}
                        </div>
                        <div className="cc-stat-label">{isCappedPlan ? `${planName} Limit` : 'Enrolled'}</div>
                    </div>
                </div>

                <div className="cc-stat-card">
                    <div className="cc-stat-icon blue">
                        <Sparkles size={18} />
                    </div>
                    <div>
                        <div className="cc-stat-val">{freeCount}</div>
                        <div className="cc-stat-label">Free Courses</div>
                    </div>
                </div>

                <div className="cc-stat-card">
                    <div className="cc-stat-icon pink">
                        <Heart size={18} />
                    </div>
                    <div>
                        <div className="cc-stat-val">{wishlistIds.length}</div>
                        <div className="cc-stat-label">Saved Wishlist</div>
                    </div>
                </div>

                <div
                    className="cc-promo-card"
                    style={{ backgroundImage: 'url("/courses-explore-more.jpg")' }}
                >
                    <div className="cc-promo-overlay" />
                    <div className="cc-promo-content">
                        <h3>Start Learning Today</h3>
                        <p>Enroll in free or guided courses with quizzes & certificates.</p>
                        <button
                            type="button"
                            className="cc-promo-btn"
                            onClick={() => setPriceFilter((p) => (p === 'free' ? 'all' : 'free'))}
                        >
                            <span>{priceFilter === 'free' ? 'Show All Courses' : 'Browse Free Courses'}</span>
                            <ArrowRight size={13} />
                        </button>
                    </div>
                </div>
            </section>

            {/* Search & Filter Controls Bar */}
            <section className="cc-controls-bar" aria-label="Course filters">
                <div className="cc-search-box">
                    <Search size={16} className="cc-search-icon" />
                    <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search by course title, topic, or instructor..."
                        aria-label="Search courses"
                    />
                </div>

                <div className="cc-filter-right">
                    <select
                        value={selectedLevel}
                        onChange={(e) => setSelectedLevel(e.target.value)}
                        aria-label="Filter by difficulty level"
                    >
                        <option value="all">All Levels</option>
                        <option value="beginner">Beginner</option>
                        <option value="intermediate">Intermediate</option>
                        <option value="advanced">Advanced</option>
                        <option value="all_levels">All Levels Track</option>
                    </select>

                    <select
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value)}
                        aria-label="Sort courses"
                    >
                        <option value="featured">Sort: Featured</option>
                        <option value="lessons">Sort: Most Lessons</option>
                        <option value="title">Sort: Title A–Z</option>
                        <option value="free">Sort: Price Low–High</option>
                    </select>

                    <div className="cc-view-toggle" role="group" aria-label="View layout">
                        <button
                            type="button"
                            className={viewMode === 'grid' ? 'active' : ''}
                            onClick={() => setViewMode('grid')}
                            aria-label="Grid view"
                        >
                            <LayoutGrid size={16} />
                        </button>
                        <button
                            type="button"
                            className={viewMode === 'list' ? 'active' : ''}
                            onClick={() => setViewMode('list')}
                            aria-label="List view"
                        >
                            <List size={16} />
                        </button>
                    </div>
                </div>
            </section>

            {/* Category Pills */}
            {categories.length > 1 && (
                <div className="cc-category-pills" role="tablist" aria-label="Course categories">
                    {categories.map((cat) => (
                        <button
                            key={cat}
                            type="button"
                            role="tab"
                            aria-selected={selectedCategory === cat}
                            className={`cc-cat-pill ${selectedCategory === cat ? 'active' : ''}`}
                            onClick={() => setSelectedCategory(cat)}
                        >
                            {cat === 'all' ? `All (${courses.length})` : formatLabel(cat)}
                        </button>
                    ))}
                </div>
            )}

            {/* Catalog Courses Grid / List */}
            {isLoading ? (
                <div className="cc-empty-state">
                    <div className="loader-ring" />
                    <p>Loading course catalog...</p>
                </div>
            ) : visibleCourses.length === 0 ? (
                <div className="cc-empty-state">
                    <BookOpen size={34} />
                    <h3>No courses match your filters</h3>
                    <p>Try adjusting your search keywords or clearing active filters.</p>
                    <button type="button" className="cc-cta-btn" onClick={resetFilters}>
                        <span>Reset Filters</span>
                    </button>
                </div>
            ) : (
                <div className={`cc-courses-grid ${viewMode === 'list' ? 'list' : ''}`}>
                    {visibleCourses.map((course) => {
                        const isEnrolled = enrolledIds.has(course.id);
                        const isWishlisted = wishlistIds.includes(course.id);
                        const isFree = course.is_free || Number(course.price ?? 0) === 0;
                        const isBusy = enrollingId === course.id;

                        return (
                            <article
                                key={course.id}
                                className="cc-course-card"
                                onClick={() => !isBusy && handleEnroll(course)}
                            >
                                <div className="cc-thumb-wrap">
                                    <img
                                        src={getCourseThumbnail(course)}
                                        alt={course.title}
                                        className="cc-thumb-img"
                                    />
                                    <div className="cc-thumb-scrim" />

                                    <div className="cc-thumb-badges">
                                        {course.category && (
                                            <span className="cc-cat-badge">{formatLabel(course.category)}</span>
                                        )}
                                        <span className={`cc-price-badge ${isFree ? 'free' : ''}`}>
                                            {isFree ? 'Free' : `$${Number(course.price).toFixed(0)}`}
                                        </span>
                                    </div>

                                    <button
                                        type="button"
                                        className={`cc-wish-btn ${isWishlisted ? 'active' : ''}`}
                                        onClick={(e) => toggleWishlist(e, course.id)}
                                        aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
                                    >
                                        <Heart size={15} fill={isWishlisted ? 'currentColor' : 'none'} />
                                    </button>
                                </div>

                                <div className="cc-card-body">
                                    <div className="cc-card-top">
                                        <h2 className="cc-card-title">{course.title}</h2>
                                        <p className="cc-card-desc">
                                            {course.description || 'Structured lessons, interactive assessments, and guided practice.'}
                                        </p>
                                    </div>

                                    <div className="cc-instructor-row">
                                        <div className="cc-instructor-avatar">
                                            {(course.teacher_name || 'I')[0].toUpperCase()}
                                        </div>
                                        <span>{course.teacher_name || 'MentiQ Instructor'}</span>
                                        {course.grade_level && (
                                            <span className="cc-grade-chip">
                                                <GraduationCap size={12} />
                                                {course.grade_level}
                                            </span>
                                        )}
                                    </div>

                                    <div className="cc-meta-row">
                                        <span>
                                            <Layers size={13} />
                                            {course.lesson_count ?? 0} Lessons
                                        </span>
                                        <span>
                                            <Clock size={13} />
                                            {course.duration || 'Self-paced'}
                                        </span>
                                        {course.level && (
                                            <span className="cc-level-tag">{formatLabel(course.level)}</span>
                                        )}
                                    </div>

                                    <button
                                        type="button"
                                        className={`cc-cta-btn ${isEnrolled ? 'enrolled' : ''}`}
                                        disabled={isBusy}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            if (!isEnrolled && courseLimitReached && onUpgrade) {
                                                onUpgrade();
                                            } else {
                                                handleEnroll(course);
                                            }
                                        }}
                                    >
                                        {isEnrolled ? (
                                            <>
                                                <CheckCircle2 size={15} />
                                                <span>Continue Course</span>
                                            </>
                                        ) : courseLimitReached ? (
                                            <>
                                                <span>Upgrade to Enroll</span>
                                                <ArrowRight size={15} />
                                            </>
                                        ) : (
                                            <>
                                                <span>{isBusy ? 'Enrolling...' : 'Enroll Now'}</span>
                                                <ArrowRight size={15} />
                                            </>
                                        )}
                                    </button>
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}

            <SuccessModal
                isOpen={successModal.isOpen}
                onClose={() => {
                    const enrolledCourseId = successModal.courseId;
                    setSuccessModal({ isOpen: false, courseTitle: '', courseId: null });
                    if (enrolledCourseId) onEnrollSuccess?.(enrolledCourseId);
                }}
                title="Enrolled Successfully!"
                message={`You are now enrolled in "${successModal.courseTitle}". Ready to start learning?`}
                buttonText="Open Course"
            />
        </div>
    );
}
