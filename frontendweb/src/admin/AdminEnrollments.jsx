import React, { useState, useEffect, useCallback } from 'react';
import { ArrowLeft, Search } from 'lucide-react';
import api from '../api';
import { PaginationBar } from '../components/PaginationBar';
import { extractApiError, extractList, extractPaginationMeta } from '../utils/helpers';
import './AdminUsers.css';

export function AdminEnrollments({ onBack }) {
    const [enrollments, setEnrollments] = useState([]);
    const [loading, setLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState('');
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [pageMeta, setPageMeta] = useState({ count: 0, hasNext: false, hasPrevious: false, totalPages: 1 });

    const fetchEnrollments = useCallback(async (signal, targetPage = page) => {
        try {
            setLoading(true);
            setErrorMsg('');
            const res = await api.get(`admin/enrollments/?search=${encodeURIComponent(search)}&page=${targetPage}`, { signal });
            const list = extractList(res);
            setEnrollments(list);
            setPageMeta(extractPaginationMeta(res, list.length));
        } catch (err) {
            if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') return;
            console.error('Failed to load enrollments:', err);
            setErrorMsg(extractApiError(err, 'Failed to load enrollments.'));
        } finally {
            setLoading(false);
        }
    }, [search, page]);

    useEffect(() => {
        const controller = new AbortController();
        const timer = setTimeout(() => {
            fetchEnrollments(controller.signal, page);
        }, 250);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [fetchEnrollments, page]);

    return (
        <div className="admin-users-page">
            <div className="admin-topbar">
                <div className="admin-topbar-left">
                    <button className="admin-back-btn" onClick={onBack}>
                        <ArrowLeft />
                    </button>
                    <h1>All Enrollments</h1>
                    <span className="admin-count-badge">{pageMeta.count || enrollments.length} records</span>
                </div>
                <div className="admin-search-bar">
                    <Search />
                    <input
                        type="text"
                        placeholder="Search by student or course..."
                        value={search}
                        onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                    />
                </div>
            </div>

            {errorMsg && (
                <div className="admin-form-error" style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>{errorMsg}</span>
                    <button type="button" className="admin-view-all-btn" onClick={() => fetchEnrollments(undefined, page)}>Retry</button>
                </div>
            )}

            <div className="admin-table-wrapper">
                <table className="admin-table">
                    <thead>
                        <tr>
                            <th>Student</th>
                            <th>Student ID</th>
                            <th>Course</th>
                            <th>Teacher</th>
                            <th>Status</th>
                            <th>Enrolled</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            Array.from({ length: 5 }).map((_, i) => (
                                <tr key={i}>
                                    <td colSpan="6"><div className="admin-skeleton" style={{ height: 20, width: '100%' }} /></td>
                                </tr>
                            ))
                        ) : enrollments.length === 0 ? (
                            <tr>
                                <td colSpan="6" style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                                    No enrollments found
                                </td>
                            </tr>
                        ) : (
                            enrollments.map((e) => (
                                <tr key={e.id}>
                                    <td>
                                        <div className="admin-table-user-name">{e.student_name}</div>
                                        <div className="admin-table-user-email">{e.student_email}</div>
                                    </td>
                                    <td><span className="admin-uid-chip">S-{e.student_id_num || '—'}</span></td>
                                    <td style={{ fontWeight: 600, color: 'white' }}>{e.course_title}</td>
                                    <td>{e.teacher_name}</td>
                                    <td>
                                        <span className={`admin-status-badge ${e.is_active ? 'active' : 'inactive'}`}>
                                            <span className="admin-status-dot" />
                                            {e.is_active ? 'Active' : 'Dropped'}
                                        </span>
                                    </td>
                                    <td>{new Date(e.enrolled_at).toLocaleDateString()}</td>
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
