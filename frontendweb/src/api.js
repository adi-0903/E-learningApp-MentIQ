import axios from 'axios';

const RAW_API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v1/';
export const API_URL = RAW_API_URL.endsWith('/') ? RAW_API_URL : `${RAW_API_URL}/`;

const api = axios.create({
    baseURL: API_URL,
    headers: {
        'Content-Type': 'application/json',
    },
});

// Attach the API auth token automatically to all outgoing requests
api.interceptors.request.use(
    (config) => {
        const token = localStorage.getItem('accessToken');
        if (token) {
            config.headers['Authorization'] = `Bearer ${token}`; // Connect login credentials/auth key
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

