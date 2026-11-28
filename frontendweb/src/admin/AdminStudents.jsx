import React, { useState, useEffect, useCallback } from 'react';
import ReactDOM from 'react-dom';
import { ArrowLeft, Search, Plus, Eye, UserX, X, MessageSquare, Edit } from 'lucide-react';
import api from '../api';
import { extractApiError, extractPaginationMeta, getAvatarFallback } from '../utils/helpers';
import { AdminPersonalMessageModal } from './AdminPersonalMessageModal';
import { PaginationBar } from '../components/PaginationBar';
import './AdminUsers.css';

export function AdminStudents({ onBack, onViewDetail, autoOpenCreate = false }) {
    const [students, setStudents] = useState([]);
    const [count, setCount] = useState(0);
    const [page, setPage] = useState(1);
    const [pageMeta, setPageMeta] = useState({ hasNext: false, hasPrevious: false, totalPages: 1 });
    const [loading, setLoading] = useState(true);
    const [tableError, setTableError] = useState('');
    const [search, setSearch] = useState('');
    const [showModal, setShowModal] = useState(autoOpenCreate);
    const [formData, setFormData] = useState({ name: '', email: '', password: '', phone_number: '', bio: '', grade_level: '' });
    const [isEditing, setIsEditing] = useState(false);
    const [editId, setEditId] = useState(null);
    const [formError, setFormError] = useState('');
    const [formSuccess, setFormSuccess] = useState('');
    const [submitting, setSubmitting] = useState(false);

    // Personal announcement modal state
    const [showMsgModal, setShowMsgModal] = useState(false);
    const [msgTarget, setMsgTarget] = useState(null); // { id, name }

    useEffect(() => {
        if (autoOpenCreate) {
            setIsEditing(false);
            setEditId(null);
            setShowModal(true);
        }
    }, [autoOpenCreate]);

    const fetchStudents = useCallback(async (signal) => {
        try {
            setLoading(true);
            setTableError('');
            const res = await api.get(`admin/students/?search=${encodeURIComponent(search)}&page=${page}`, { signal });
            if (res.data?.success) {
                const data = res.data.data;
                const list = Array.isArray(data) ? data : data.results || [];
                setStudents(list);
                setCount(res.data.count || list.length);
                setPageMeta(extractPaginationMeta(res, list.length));
            }
        } catch (err) {
            if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') return;
            console.error('Failed to load students:', err);
            setTableError(extractApiError(err, 'Failed to load students.'));
        } finally {
            setLoading(false);
        }
    }, [search, page]);

    useEffect(() => {
        const controller = new AbortController();
        const timer = setTimeout(() => {
            fetchStudents(controller.signal);
        }, 250);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [fetchStudents]);

    const handleCreate = async (e) => {
        e.preventDefault();
        setFormError('');
        setFormSuccess('');
        setSubmitting(true);
        try {
            if (isEditing) {
                const res = await api.patch(`admin/students/${editId}/update/`, {
                    name: formData.name,
                    phone_number: formData.phone_number,
                    bio: formData.bio,
                    grade_level: formData.grade_level
                });
                if (res.data?.success) {
                    setFormSuccess('Student profile updated successfully.');
                    fetchStudents();
                    setTimeout(() => {
                        setShowModal(false);
                        setIsEditing(false);
                        setEditId(null);
                        setFormSuccess('');
                    }, 1500);
                }
            } else {
                const res = await api.post('admin/students/create/', formData);
                if (res.data?.success) {
                    setFormSuccess(res.data.message);
                    setFormData({ name: '', email: '', password: '', phone_number: '', bio: '', grade_level: '' });
                    fetchStudents();
                    setTimeout(() => {
                        setShowModal(false);
                        setFormSuccess('');
                    }, 1500);
                }
            }
        } catch (err) {
            setFormError(extractApiError(err, isEditing ? 'Failed to update student.' : 'Failed to create student.'));
        } finally {
            setSubmitting(false);
        }
    };

    const handleDeactivate = async (e, id) => {
        e.stopPropagation();
        setTableError('');
        try {
            await api.post(`admin/students/${id}/deactivate/`);
            fetchStudents();
        } catch (err) {
            console.error('Failed to toggle student status:', err);
            setTableError(extractApiError(err, 'Failed to update student status.'));
        }
    };

    const openEditModal = (e, student) => {
        e.stopPropagation();
        setIsEditing(true);
        setEditId(student.id);
        setFormData({
            name: student.name || '',
            email: student.email || '',
            password: '********', // Not editable
            phone_number: student.phone_number || '',
            bio: student.bio || '',
            grade_level: student.grade_level || ''
        });
        setFormError('');
        setFormSuccess('');
        setShowModal(true);
    };

    const openMsgModal = (e, student) => {
        e.stopPropagation();
        setMsgTarget({ id: student.id, name: student.name, email: student.email });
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
                    <h1>Students</h1>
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
                    <button className="admin-add-btn" onClick={() => { setIsEditing(false); setEditId(null); setFormData({ name: '', email: '', password: '', phone_number: '', bio: '', grade_level: '' }); setFormError(''); setFormSuccess(''); setShowModal(true); }}>
                        <Plus /> Add Student
                    </button>
                </div>
            </div>

            {tableError && (
                <div className="admin-form-error" style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>{tableError}</span>
                    <button type="button" className="admin-view-all-btn" onClick={() => fetchStudents()}>Retry</button>
                </div>
            )}

            {/* Table */}
            <div className="admin-table-wrapper">
                <table className="admin-table">
                    <thead>
                        <tr>
                            <th>Student</th>
                            <th>Student ID</th>
                            <th>Class/Grade</th>
                            <th>Phone</th>
                            <th>Status</th>
                            <th>Enrollments</th>
                            <th>Joined</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            Array.from({ length: 5 }).map((_, i) => (
                                <tr key={i}>
                                    <td colSpan="8"><div className="admin-skeleton" style={{ height: 20, width: '100%' }} /></td>
                                </tr>
                            ))
                        ) : students.length === 0 ? (
                            <tr>
                                <td colSpan="8" style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                                    No students found
                                </td>
                            </tr>
                        ) : (
                            students.map((s) => (
                                <tr key={s.id} onClick={() => onViewDetail(s.id, 'student')}>
                                    <td>
                                        <div className="admin-table-user">
                                            <img
                                                src={s.profile_image_url || s.profile_avatar || getAvatarFallback(s.name, '7c3aed')}
                                                alt={s.name}
                                            />
                                            <div>
                                                <div className="admin-table-user-name">{s.name}</div>
                                                <div className="admin-table-user-email">{s.email}</div>
                                            </div>
                                        </div>
                                    </td>
                                    <td><span className="admin-uid-chip">S-{s.student_id || '—'}</span></td>
                                    <td><span className="admin-uid-chip" style={{ background: 'rgba(5, 150, 105, 0.1)', color: '#059669' }}>{s.grade_level || '—'}</span></td>
                                    <td>{s.phone_number || '—'}</td>
                                    <td>
                                        <span className={`admin-status-badge ${s.is_active ? 'active' : 'inactive'}`}>
                                            <span className="admin-status-dot" />
                                            {s.is_active ? 'Active' : 'Inactive'}
                                        </span>
                                    </td>
                                    <td>{s.enrollments_count}</td>
                                    <td>{new Date(s.created_at).toLocaleDateString()}</td>
                                    <td>
                                        <div className="admin-table-actions">
                                            <button className="admin-table-action-btn" title="Edit Student" onClick={(e) => openEditModal(e, s)}>
                                                <Edit size={18} />
                                            </button>
                                            <button className="admin-table-action-btn" title="View Detail" onClick={(e) => { e.stopPropagation(); onViewDetail(s.id, 'student'); }}>
                                                <Eye />
                                            </button>
                                            <button className="admin-table-action-btn admin-msg-btn" title="Send Personal Message" onClick={(e) => openMsgModal(e, s)}>
                                                <MessageSquare />
                                            </button>
                                            <button className="admin-table-action-btn" title="Toggle Active" onClick={(e) => handleDeactivate(e, s.id)}>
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

            {/* Create Student Modal */}
            {showModal && ReactDOM.createPortal(
                <div className="admin-modal-overlay" onClick={() => setShowModal(false)}>
                    <div className="admin-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="admin-modal-header">
                            <h2>{isEditing ? 'Update Student Profile' : 'Create New Student'}</h2>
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
                                        placeholder="Enter student's full name"
                                        value={formData.name}
                                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                        required
                                    />
                                </div>
                                <div className="admin-form-group">
                                    <label>Email Address *</label>
                                    <input
                                        type="email"
                                        placeholder="student@example.com"
                                        value={formData.email}
                                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                        disabled={isEditing}
                                        required
                                    />
                                </div>
                                {!isEditing && (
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
                                )}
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
                                    <label>Grade Level / Class</label>
                                    <input
                                        type="text"
                                        placeholder="e.g. 10th Class, CS-2024"
                                        value={formData.grade_level}
                                        onChange={(e) => setFormData({ ...formData, grade_level: e.target.value })}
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
                                    {submitting ? (isEditing ? 'Updating...' : 'Creating...') : (isEditing ? 'Update Student Profile' : 'Create Student Account')}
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
                roleLabel="student"
                endpointPrefix="students"
                accentColor="6366f1"
                placeholderSubject="e.g. Regarding Your Attendance"
                onClose={() => setShowMsgModal(false)}
            />
        </div>
    );
}
