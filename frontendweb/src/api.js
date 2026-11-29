import axios from 'axios';

const RAW_API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v1/';
export const API_URL = RAW_API_URL.endsWith('/') ? RAW_API_URL : `${RAW_API_URL}/`;

const api = axios.create({
    baseURL: API_URL,
    timeout: 15000,
    headers: {
        'Content-Type': 'application/json',
    },
});

const GET_CACHE_TTL_MS = 12000;
const getResponseCache = new Map();
const inFlightGets = new Map();

export function clearApiCache() {
    getResponseCache.clear();
    inFlightGets.clear();
}

// Attach the API auth token automatically and clear cached reads on mutations
api.interceptors.request.use(
    (config) => {
        const token = localStorage.getItem('accessToken');
        if (token) {
            config.headers['Authorization'] = `Bearer ${token}`; // Connect login credentials/auth key
        }
        const method = (config.method || 'get').toLowerCase();
        if (method !== 'get') {
            clearApiCache();
        }
        return config;
    },
    (error) => {
        return Promise.reject(error);
    }
);

// Refresh expired tokens seamlessly using a single-flight lock to prevent rotation races
let refreshPromise = null;

function expireSession() {
    clearApiCache();
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    window.dispatchEvent(new CustomEvent('auth:session_expired'));
}

api.interceptors.response.use(
    (response) => response,
    async (error) => {
        const originalRequest = error.config;
        if (
            error.response &&
            error.response.status === 401 &&
            originalRequest &&
            !originalRequest._retry &&
            !originalRequest.url?.includes('auth/token/refresh/') &&
            !originalRequest.url?.includes('auth/login/')
        ) {
            originalRequest._retry = true;
            const refreshToken = localStorage.getItem('refreshToken');
            if (!refreshToken) {
                expireSession();
                return Promise.reject(error);
            }

            try {
                if (!refreshPromise) {
                    refreshPromise = axios
                        .post(`${API_URL}auth/token/refresh/`, { refresh: refreshToken })
                        .then((res) => {
                            const newAccess = res.data?.access || res.data?.data?.access;
                            const newRefresh = res.data?.refresh || res.data?.data?.refresh;
                            if (!newAccess) {
                                throw new Error('No access token returned on refresh');
                            }
                            localStorage.setItem('accessToken', newAccess);
                            if (newRefresh) {
                                localStorage.setItem('refreshToken', newRefresh);
                            }
                            return newAccess;
                        })
                        .finally(() => {
                            refreshPromise = null;
                        });
                }

                const newAccess = await refreshPromise;
                originalRequest.headers['Authorization'] = `Bearer ${newAccess}`;
                return api(originalRequest);
            } catch (refreshError) {
                expireSession();
                return Promise.reject(refreshError);
            }
        }
        return Promise.reject(error);
    }
);

if (typeof api.get === 'function') {
    const rawGet = api.get.bind(api);
    api.get = (url, config = {}) => {
        if (config?.skipCache || config?.params || config?.responseType) {
            return rawGet(url, config);
        }
        const tokenKey = localStorage.getItem('accessToken') || 'anon';
        const cacheKey = `${tokenKey}:${url}`;
        const cached = getResponseCache.get(cacheKey);
        if (cached && Date.now() - cached.ts < GET_CACHE_TTL_MS) {
            return Promise.resolve(cached.res);
        }
        if (inFlightGets.has(cacheKey)) {
            return inFlightGets.get(cacheKey);
        }
        const reqPromise = rawGet(url, config)
            .then((res) => {
                getResponseCache.set(cacheKey, { res, ts: Date.now() });
                return res;
            })
            .finally(() => {
                inFlightGets.delete(cacheKey);
            });
        inFlightGets.set(cacheKey, reqPromise);
        return reqPromise;
    };
}

export default api;

// Badge System API endpoints
export const badgeAPI = {
    // Get all available badges
    getAvailableBadges: async () => {
        const response = await api.get('progress/badges/');
        return response.data;
    },

    // Get user's earned badges
    getMyBadges: async () => {
        const response = await api.get('progress/my-badges/');
        return response.data;
    },

    // Get leaderboard
    getLeaderboard: async (scope = 'global', timeframe = 'all_time') => {
        const response = await api.get(`progress/leaderboard/?scope=${scope}&timeframe=${timeframe}`);
        return response.data;
    },

    // Award badge to student
    awardBadge: async (criteriaType, contextData = {}) => {
        const response = await api.post('progress/badges/earn/', {
            criteria_type: criteriaType,
            context_data: contextData
        });
        return response.data;
    },
};

// Parent Dashboard API
export const parentAPI = {
    getProfile: async () => {
        const response = await api.get('parents/profile/');
        return response.data;
    },
    updateProfile: async (data) => {
        const response = await api.patch('parents/profile/', data);
        return response.data;
    },
    getChildren: async () => {
        const response = await api.get('parents/children/');
        return response.data;
    },
    getChildReports: async (studentId) => {
        const response = await api.get(`parents/children/${studentId}/reports/`);
        return response.data;
    },
    requestLink: async (studentId) => {
        const response = await api.post('parents/link/', { student_id: studentId });
        return response.data;
    },
    getLinkRequests: async () => {
        const response = await api.get('parents/link/status/');
        return response.data;
    },
    getChildCourses: async (studentId) => {
        const response = await api.get(`parents/children/${studentId}/courses/`);
        return response.data;
    },
    getChildGraph: async (studentId) => {
        const response = await api.get(`parents/children/${studentId}/graph/`);
        return response.data;
    }
};

// Cognitive AI Companion API
export const cognitiveAPI = {
    /** Send batched interaction events for emotion/engagement detection */
    trackInteractions: async (data) => {
        const response = await api.post('ai/interactions/', data);
        return response.data;
    },

    /** Get current cognitive/emotional state for the authenticated student */
    getCognitiveState: async () => {
        const response = await api.get('ai/cognitive-state/');
        return response.data;
    },

    /** Get cognitive state trend history */
    getCognitiveHistory: async (days = 20) => {
        const response = await api.get(`ai/cognitive-state/history/?days=${days}`);
        return response.data;
    },
};

// Community & Study Groups API
export const communityAPI = {
    getPosts: (tab = 'discussions') => api.get(`community/posts/?tab=${tab}`),
    createPost: (payload) => api.post('community/posts/', payload),
    toggleLike: (postId) => api.post(`community/posts/${postId}/like/`),
    addReply: (postId, content) => api.post(`community/posts/${postId}/reply/`, { content }),
    getGroups: () => api.get('community/groups/'),
    createGroup: (payload) => api.post('community/groups/', payload),
    toggleJoinGroup: (groupId) => api.post(`community/groups/${groupId}/join/`),
};

// Assignments API
export const assignmentAPI = {
    list: () => api.get('assignments/'),
    create: (payload) => api.post('assignments/', payload),
    submit: (assignmentId, payload) => api.post(`assignments/${assignmentId}/submit/`, payload),
};

// Student Analytics API
export const studentAnalyticsAPI = {
    getProgressAnalytics: (timeframe = '6m') =>
        api.get(`students/progress-analytics/?timeframe=${timeframe}`),
    getDashboard: () => api.get('students/dashboard/'),
    getCourses: () => api.get('students/courses/'),
};

// Student Premium Plans API
export const premiumAPI = {
    getPlans: () => api.get('payments/plans/'),
    subscribe: (planId, billingCycle = 'annual') =>
        api.post(`payments/plans/${planId}/subscribe/`, { billing_cycle: billingCycle }),
};

