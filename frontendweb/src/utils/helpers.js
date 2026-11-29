/**
 * Shared utility helpers for MentiQ Web Portal.
 */

/**
 * Extract an array from standard DRF/MentiQ API responses.
 */
export function extractList(res) {
    const payload = res?.data !== undefined ? res.data : res;
    if (!payload) return [];
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload.data)) return payload.data;
    if (Array.isArray(payload.data?.results)) return payload.data.results;
    if (Array.isArray(payload.results)) return payload.results;
    return [];
}

/**
 * Extract pagination metadata across StandardPagination and DRF PageNumberPagination.
 */
export function extractPaginationMeta(res, fallbackLength = 0) {
    const body = res?.data !== undefined ? res.data : res;
    if (!body || typeof body !== 'object') {
        return { count: fallbackLength, hasNext: false, hasPrevious: false, totalPages: 1 };
    }
    if (body.pagination) {
        return {
            count: body.pagination.count ?? fallbackLength,
            hasNext: Boolean(body.pagination.has_next),
            hasPrevious: Boolean(body.pagination.has_previous),
            totalPages: body.pagination.total_pages || 1,
        };
    }
    const inner = body.data && !Array.isArray(body.data) && typeof body.data === 'object' ? body.data : body;
    const count = body.count ?? inner.count ?? fallbackLength;
    return {
        count,
        hasNext: Boolean(inner.next),
        hasPrevious: Boolean(inner.previous),
        totalPages: Math.max(1, Math.ceil((count || 0) / 20)),
    };
}

/**
 * Extract a human-readable error message from an Axios error.
 */
export function extractApiError(err, fallback = 'Something went wrong. Please try again.') {
    const data = err?.response?.data;
    if (!data) return err?.message || fallback;
    if (typeof data === 'string') return data;
    if (data.error) {
        if (typeof data.error === 'string') return data.error;
        const details = data.error.details;
        if (details && typeof details === 'object' && Object.keys(details).length > 0) {
            return Object.values(details).flat().join(' ');
        }
        if (data.error.message) return data.error.message;
    }
    if (data.detail) return data.detail;
    if (data.message) return data.message;
    if (Array.isArray(data.non_field_errors) && data.non_field_errors.length > 0) {
        return data.non_field_errors[0];
    }
    const values = Object.values(data).flat().filter((v) => typeof v === 'string');
    return values.length > 0 ? values.join(' ') : fallback;
}

/**
 * Validate that a URL uses http:, https:, or a safe relative path (blocks javascript:/data:).
 */
export function isSafeHttpUrl(url) {
    if (!url || typeof url !== 'string') return false;
    const trimmed = url.trim();
    if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
    try {
        const parsed = new URL(trimmed);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
        return false;
    }
}

/**
 * Resolve safe absolute/relative URL or null if unsafe.
 */
export function toSafeUrl(url, baseOrigin = '') {
    if (!url || typeof url !== 'string') return null;
    const trimmed = url.trim();
    if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
        const combined = baseOrigin ? `${baseOrigin.replace(/\/$/, '')}${trimmed}` : trimmed;
        return isSafeHttpUrl(combined) ? combined : null;
    }
    return isSafeHttpUrl(trimmed) ? trimmed : null;
}

/**
 * Default local portrait based on common name endings.
 */
export function getDefaultPortrait(name, fallbackLabel = 'Student') {
    const firstName = name ? String(name).trim().split(/\s+/)[0] : fallbackLabel;
    const lowerName = firstName.toLowerCase();
    const isFemale =
        lowerName.endsWith('a') ||
        lowerName.endsWith('i') ||
        lowerName.endsWith('e') ||
        lowerName.endsWith('y');
    return isFemale ? '/premium_student_portrait_female.png' : '/premium_student_portrait.png';
}

/**
 * Build a properly encoded fallback avatar URL.
 */
export function getAvatarFallback(name, background = '6366f1', size = 128) {
    const label = encodeURIComponent(name || 'User');
    return `https://ui-avatars.com/api/?name=${label}&background=${background}&color=fff&bold=true&size=${size}`;
}

/**
 * Scope read-announcement tracking per logged-in user in localStorage.
 */
export function getReadAnnouncementsKey(userData) {
    const identity = userData?.id || userData?.email;
    return identity ? `read_announcements_${identity}` : 'read_announcements';
}

/**
 * Slice an unpaginated array cleanly for PaginationBar usage.
 */
export function paginateClientList(items = [], page = 1, pageSize = 20) {
    const safeList = Array.isArray(items) ? items : [];
    const totalCount = safeList.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const currentPage = Math.min(Math.max(1, page), totalPages);
    const start = (currentPage - 1) * pageSize;
    return {
        items: safeList.slice(start, start + pageSize),
        page: currentPage,
        totalPages,
        totalCount,
        hasNext: currentPage < totalPages,
        hasPrevious: currentPage > 1,
    };
}

/**
 * Check whether the current user has access to a plan-gated feature.
 */
export function hasFeatureAccess(userData, featureKey) {
    if (userData?.role && userData.role.toLowerCase() !== 'student') return true;
    if (!userData?.entitlements) return true;
    return Boolean(userData.entitlements[featureKey]);
}

/**
 * True when the logged-in user is on the Free student plan (5 courses, no paid features).
 */
export function isFreeStudentPlan(userData) {
    if (userData?.role && userData.role.toLowerCase() !== 'student') return false;
    return Boolean(userData?.entitlements?.is_free_tier);
}

/**
 * Return human-readable active plan name (e.g. 'Free Plan', 'MentiQ Starter', 'MentiQ Pro', 'MentiQ Ultimate').
 */
export function getPlanName(userData) {
    return userData?.entitlements?.plan_name || 'Free Plan';
}

/**
 * Return normalized plan tier ('free' | 'starter' | 'pro' | 'ultimate').
 */
export function getPlanTier(userData) {
    return userData?.entitlements?.tier || 'free';
}

/**
 * Detect whether an Axios 403 error indicates a Free-tier plan limit or locked feature.
 */
export function isUpgradeRequiredError(err) {
    const data = err?.response?.data;
    return err?.response?.status === 403 && Boolean(
        data?.upgrade_required ||
        data?.code === 'premium_required' ||
        data?.code === 'course_limit_reached'
    );
}

