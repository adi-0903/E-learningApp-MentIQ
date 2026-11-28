import React, { useState, useEffect, useCallback } from 'react';
import { ArrowLeft, Search, BookOpen, ToggleLeft, ToggleRight } from 'lucide-react';
import api from '../api';
import { PaginationBar } from '../components/PaginationBar';
import { extractApiError, extractList, extractPaginationMeta } from '../utils/helpers';
import './AdminUsers.css';

export function AdminCourses({ onBack }) {
    const [courses, setCourses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState('');
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [pageMeta, setPageMeta] = useState({ count: 0, hasNext: false, hasPrevious: false, totalPages: 1 });

    const fetchCourses = useCallback(async (signal, targetPage = page) => {
        try {
            setLoading(true);
            setErrorMsg('');
            const res = await api.get(`admin/courses/?search=${encodeURIComponent(search)}&page=${targetPage}`, { signal });
            const list = extractList(res);
            setCourses(list);
            setPageMeta(extractPaginationMeta(res, list.length));
        } catch (err) {
            if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') return;
            console.error('Failed to load courses:', err);
            setErrorMsg(extractApiError(err, 'Failed to load courses.'));
        } finally {
            setLoading(false);
        }
    }, [search, page]);

    useEffect(() => {
        const controller = new AbortController();
        const timer = setTimeout(() => {
            fetchCourses(controller.signal, page);
        }, 250);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [fetchCourses, page]);

    const handleTogglePublish = async (e, id) => {
        e.stopPropagation();
        setErrorMsg('');
        try {
            await api.post(`admin/courses/${id}/toggle-publish/`);
            fetchCourses(undefined, page);
        } catch (err) {
            console.error('Failed to toggle publish:', err);
            setErrorMsg(extractApiError(err, 'Failed to update course publish status.'));
        }
    };

    return (
        <div className="admin-users-page">
            <div className="admin-topbar">
                <div className="admin-topbar-left">
                    <button className="admin-back-btn" onClick={onBack}>
                        <ArrowLeft />
                    </button>
                    <h1>All Courses</h1>
                    <span className="admin-count-badge">{pageMeta.count || courses.length} courses</span>
                </div>
                <div className="admin-search-bar">
                    <Search />
                    <input
                        type="text"
                        placeholder="Search courses..."
                        value={search}
                        onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                    />
                </div>
            </div>

            {errorMsg && (
                <div className="admin-form-error" style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>{errorMsg}</span>
                    <button type="button" className="admin-view-all-btn" onClick={() => fetchCourses(undefined, page)}>Retry</button>
                </div>
            )}

            <div className="admin-table-wrapper">
                <table className="admin-table">
                    <thead>
                        <tr>
                            <th>Course</th>
                            <th>Teacher</th>
                            <th>Category</th>
                            <th>Grade</th>
                            <th>Level</th>
                            <th>Students</th>
                            <th>Lessons</th>
                            <th>Quizzes</th>
                            <th>Status</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            Array.from({ length: 5 }).map((_, i) => (
                                <tr key={i}>
                                    <td colSpan="10"><div className="admin-skeleton" style={{ height: 20, width: '100%' }} /></td>
                                </tr>
                            ))
                        ) : courses.length === 0 ? (
                            <tr>
                                <td colSpan="10" style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                                    No courses found
                                </td>
                            </tr>
                        ) : (
                            courses.map((c) => (
                                <tr key={c.id}>
                                    <td>
                                        <div className="admin-table-user">
                                            <div style={{
                                                width: 36, height: 36, borderRadius: 10,
                                                background: 'rgba(245, 158, 11, 0.15)',
                                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                color: '#fbbf24', flexShrink: 0
                                            }}>
                                                <BookOpen size={18} />
                                            </div>
                                            <div>
                                                <div className="admin-table-user-name">{c.title}</div>
                                                <div className="admin-table-user-email">{c.duration || 'No duration'}</div>
                                            </div>
                                        </div>
                                    </td>
                                    <td>
                                        <div className="admin-table-user-name" style={{ fontSize: '0.82rem' }}>{c.teacher_name}</div>
                                        <div className="admin-table-user-email">{c.teacher_email}</div>
                                    </td>
                                    <td style={{ textTransform: 'capitalize' }}>{c.category?.replace('_', ' ') || '—'}</td>
                                    <td><span className="admin-uid-chip" style={{ background: 'rgba(37, 99, 235, 0.1)', color: '#2563eb' }}>{c.grade_level || '—'}</span></td>
                                    <td style={{ textTransform: 'capitalize' }}>{c.level?.replace('_', ' ') || '—'}</td>
                                    <td>{c.student_count}</td>
                                    <td>{c.lesson_count}</td>
                                    <td>{c.quiz_count}</td>
                                    <td>
                                        <span className={`admin-status-badge ${c.is_published ? 'active' : 'inactive'}`}>
                                            <span className="admin-status-dot" />
                                            {c.is_published ? 'Published' : 'Draft'}
                                        </span>
                                    </td>
                                    <td>
                                        <div className="admin-table-actions">
                                            <button
                                                className="admin-table-action-btn"
                                                title={c.is_published ? 'Unpublish' : 'Publish'}
                                                onClick={(e) => handleTogglePublish(e, c.id)}
                                            >
                                                {c.is_published ? <ToggleRight /> : <ToggleLeft />}
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
                <PaginationBar
                    page={page}
                    totalPages={pageMeta.totalPages}
                    hasNext={pageMeta.hasNext}
                    hasPrevious={pageMeta.hasPrevious}
                    totalCount={pageMeta.count}
                    onPageChange={setPage}
                />
            </div>
        </div>
    );
}
