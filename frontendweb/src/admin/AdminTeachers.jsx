import React, { useState, useEffect, useCallback } from 'react';
import ReactDOM from 'react-dom';
import { ArrowLeft, Search, Plus, Eye, UserX, X, MessageSquare } from 'lucide-react';
import api from '../api';
import { extractApiError, extractPaginationMeta, getAvatarFallback } from '../utils/helpers';
import { AdminPersonalMessageModal } from './AdminPersonalMessageModal';
import { PaginationBar } from '../components/PaginationBar';
import './AdminUsers.css';

export function AdminTeachers({ onBack, onViewDetail, autoOpenCreate = false }) {
    const [teachers, setTeachers] = useState([]);
    const [count, setCount] = useState(0);
    const [page, setPage] = useState(1);
    const [pageMeta, setPageMeta] = useState({ hasNext: false, hasPrevious: false, totalPages: 1 });
    const [loading, setLoading] = useState(true);
    const [tableError, setTableError] = useState('');
    const [search, setSearch] = useState('');
    const [showModal, setShowModal] = useState(autoOpenCreate);
    const [formData, setFormData] = useState({ name: '', email: '', password: '', phone_number: '', bio: '' });
    const [formError, setFormError] = useState('');
    const [formSuccess, setFormSuccess] = useState('');
    const [submitting, setSubmitting] = useState(false);

    // Personal announcement modal state
    const [showMsgModal, setShowMsgModal] = useState(false);
    const [msgTarget, setMsgTarget] = useState(null);

    useEffect(() => {
        if (autoOpenCreate) setShowModal(true);
    }, [autoOpenCreate]);

    const fetchTeachers = useCallback(async (signal) => {
        try {
            setLoading(true);
            setTableError('');
            const res = await api.get(`admin/teachers/?search=${encodeURIComponent(search)}&page=${page}`, { signal });
            if (res.data?.success) {
                const data = res.data.data;
                const list = Array.isArray(data) ? data : data.results || [];
                setTeachers(list);
                setCount(res.data.count || list.length);
                setPageMeta(extractPaginationMeta(res, list.length));
            }
        } catch (err) {
            if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') return;
            console.error('Failed to load teachers:', err);
            setTableError(extractApiError(err, 'Failed to load teachers.'));
        } finally {
            setLoading(false);
        }
    }, [search, page]);

    useEffect(() => {
        const controller = new AbortController();
        const timer = setTimeout(() => {
            fetchTeachers(controller.signal);
        }, 250);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [fetchTeachers]);

    const handleCreate = async (e) => {
        e.preventDefault();
        setFormError('');
        setFormSuccess('');
        setSubmitting(true);
        try {
            const res = await api.post('admin/teachers/create/', formData);
            if (res.data?.success) {
                setFormSuccess(res.data.message);
                setFormData({ name: '', email: '', password: '', phone_number: '', bio: '' });
                fetchTeachers();
                setTimeout(() => {
                    setShowModal(false);
                    setFormSuccess('');
                }, 1500);
            }
        } catch (err) {
            setFormError(extractApiError(err, 'Failed to create teacher.'));
        } finally {
            setSubmitting(false);
        }
    };

    const handleDeactivate = async (e, id) => {
        e.stopPropagation();
        setTableError('');
        try {
            await api.post(`admin/teachers/${id}/deactivate/`);
            fetchTeachers();
        } catch (err) {
            console.error('Failed to toggle teacher status:', err);
            setTableError(extractApiError(err, 'Failed to update teacher status.'));
        }
    };

    const openMsgModal = (e, teacher) => {
        e.stopPropagation();
        setMsgTarget({ id: teacher.id, name: teacher.name, email: teacher.email });
        setShowMsgModal(true);
    };

    return (
        <div className="admin-users-page">
            {/* Top Bar */}
            <div className="admin-topbar">
                <div className="admin-topbar-left">
                    <button className="admin-back-btn" onClick={onBack}>
                        <ArrowLeft />
                    </button>
                    <h1>Teachers</h1>
                    <span className="admin-count-badge">{count} total</span>
                </div>
                <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                    <div className="admin-search-bar">
                        <Search />
                        <input
                            type="text"
                            placeholder="Search by name, email, ID..."
                            value={search}
                            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                        />
                    </div>
                    <button className="admin-add-btn" onClick={() => setShowModal(true)}>
                        <Plus /> Add Teacher
                    </button>
                </div>
            </div>

            {tableError && (
                <div className="admin-form-error" style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>{tableError}</span>
                    <button type="button" className="admin-view-all-btn" onClick={() => fetchTeachers()}>Retry</button>
                </div>
            )}

            {/* Table */}
            <div className="admin-table-wrapper">
                <table className="admin-table">
                    <thead>
                        <tr>
                            <th>Teacher</th>
                            <th>Teacher ID</th>
                            <th>Phone</th>
                            <th>Status</th>
                            <th>Courses</th>
                            <th>Joined</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            Array.from({ length: 5 }).map((_, i) => (
                                <tr key={i}>
                                    <td colSpan="7"><div className="admin-skeleton" style={{ height: 20, width: '100%' }} /></td>
                                </tr>
                            ))
                        ) : teachers.length === 0 ? (
                            <tr>
                                <td colSpan="7" style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                                    No teachers found
                                </td>
                            </tr>
                        ) : (
                            teachers.map((t) => (
                                <tr key={t.id} onClick={() => onViewDetail(t.id, 'teacher')}>
                                    <td>
                                        <div className="admin-table-user">
                                            <img
                                                src={t.profile_image_url || t.profile_avatar || getAvatarFallback(t.name, '0891b2')}
                                                alt={t.name}
                                            />
                                            <div>
                                                <div className="admin-table-user-name">{t.name}</div>
                                                <div className="admin-table-user-email">{t.email}</div>
                                            </div>
                                        </div>
                                    </td>
                                    <td><span className="admin-uid-chip">T-{t.teacher_id || '—'}</span></td>
                                    <td>{t.phone_number || '—'}</td>
                                    <td>
                                        <span className={`admin-status-badge ${t.is_active ? 'active' : 'inactive'}`}>
                                            <span className="admin-status-dot" />
                                            {t.is_active ? 'Active' : 'Inactive'}
                                        </span>
                                    </td>
                                    <td>{t.courses_count}</td>
                                    <td>{new Date(t.created_at).toLocaleDateString()}</td>
                                    <td>
                                        <div className="admin-table-actions">
                                            <button className="admin-table-action-btn" title="View Detail" onClick={(e) => { e.stopPropagation(); onViewDetail(t.id, 'teacher'); }}>
                                                <Eye />
                                            </button>
                                            <button className="admin-table-action-btn admin-msg-btn" title="Send Personal Message" onClick={(e) => openMsgModal(e, t)}>
                                                <MessageSquare />
                                            </button>
                                            <button className="admin-table-action-btn" title="Toggle Active" onClick={(e) => handleDeactivate(e, t.id)}>
                                                <UserX />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            <PaginationBar
                page={page}
                totalPages={pageMeta.totalPages}
                hasNext={pageMeta.hasNext}
                hasPrevious={pageMeta.hasPrevious}
                totalCount={count}
                onPageChange={setPage}
            />

            {/* Create Teacher Modal */}
            {showModal && ReactDOM.createPortal(
                <div className="admin-modal-overlay" onClick={() => setShowModal(false)}>
                    <div className="admin-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="admin-modal-header">
                            <h2>Create New Teacher</h2>
                            <button className="admin-modal-close" onClick={() => setShowModal(false)}>
                                <X />
                            </button>
                        </div>
                        <div className="admin-modal-body">
                            <form onSubmit={handleCreate}>
                                <div className="admin-form-group">
                                    <label>Full Name *</label>
                                    <input
                                        type="text"
                                        placeholder="Enter teacher's full name"
                                        value={formData.name}
                                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                        required
                                    />
                                </div>
                                <div className="admin-form-group">
                                    <label>Email Address *</label>
                                    <input
                                        type="email"
                                        placeholder="teacher@example.com"
                                        value={formData.email}
                                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                        required
                                    />
                                </div>
                                <div className="admin-form-group">
                                    <label>Password *</label>
                                    <input
                                        type="password"
                                        placeholder="Min 8 characters"
                                        value={formData.password}
                                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                                        required
                                        minLength={8}
                                    />
                                </div>
                                <div className="admin-form-group">
                                    <label>Phone Number</label>
                                    <input
                                        type="text"
                                        placeholder="+91 XXXXX XXXXX"
                                        value={formData.phone_number}
                                        onChange={(e) => setFormData({ ...formData, phone_number: e.target.value })}
                                    />
                                </div>
                                <div className="admin-form-group">
                                    <label>Bio</label>
                                    <textarea
                                        placeholder="Short biography (optional)"
                                        rows={3}
                                        value={formData.bio}
                                        onChange={(e) => setFormData({ ...formData, bio: e.target.value })}
                                    />
                                </div>
                                {formError && <div className="admin-form-error">{formError}</div>}
                                {formSuccess && <div className="admin-form-success">{formSuccess}</div>}
                                <button className="admin-form-submit" type="submit" disabled={submitting}>
                                    {submitting ? 'Creating...' : 'Create Teacher Account'}
                                </button>
                            </form>
                        </div>
                    </div>
                </div>,
                document.body
            )}

            <AdminPersonalMessageModal
                isOpen={showMsgModal}
                target={msgTarget}
                roleLabel="teacher"
                endpointPrefix="teachers"
                accentColor="0891b2"
                placeholderSubject="e.g. Regarding Course Schedule"
                onClose={() => setShowMsgModal(false)}
            />
        </div>
    );
}
