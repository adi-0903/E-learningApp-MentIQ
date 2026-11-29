import React, { useState, useEffect, useRef } from 'react';
import {
    User,
    Bell,
    Sun,
    ShieldCheck,
    CreditCard,
    Upload,
    LogOut,
    X,
    Check,
    KeyRound,
} from 'lucide-react';
import './ProfilePage.css';
import api from '../api';
import { extractApiError, extractList, getDefaultPortrait } from '../utils/helpers';

const AVATARS = [
    'https://api.dicebear.com/7.x/notionists-neutral/png?seed=Mentor1',
    'https://api.dicebear.com/7.x/notionists-neutral/png?seed=Mentor2',
    'https://api.dicebear.com/7.x/notionists-neutral/png?seed=Mentor3',
    'https://api.dicebear.com/7.x/notionists-neutral/png?seed=Mentor4',
    'https://api.dicebear.com/7.x/notionists-neutral/png?seed=Mentor5',
    'https://api.dicebear.com/7.x/notionists-neutral/png?seed=Mentor6',
    'https://api.dicebear.com/7.x/notionists-neutral/png?seed=Mentor7',
    'https://api.dicebear.com/7.x/notionists-neutral/png?seed=Mentor8',
    'https://api.dicebear.com/7.x/notionists-neutral/png?seed=Mentor9',
    'https://api.dicebear.com/7.x/notionists-neutral/png?seed=Mentor10',
    'https://api.dicebear.com/7.x/notionists-neutral/png?seed=Mentor11',
    'https://api.dicebear.com/7.x/notionists-neutral/png?seed=Mentor12',
];

const SETTINGS_TABS = [
    { id: 'account', label: 'Account', icon: User },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'appearance', label: 'Appearance', icon: Sun },
    { id: 'security', label: 'Privacy & Security', icon: ShieldCheck },
    { id: 'billing', label: 'Billing', icon: CreditCard },
];

export function ProfilePage({ userData, onLogout, onUpdateProfile }) {
    const [activeTab, setActiveTab] = useState('account');
    const [name, setName] = useState(userData?.name || '');
    const [phone, setPhone] = useState(userData?.phone_number || '');
    const [bio, setBio] = useState(userData?.bio || '');
    const [profileAvatar, setProfileAvatar] = useState(
        userData?.profile_image_url || userData?.profile_avatar || ''
    );
    const [loading, setLoading] = useState(false);
    const [uploadingImage, setUploadingImage] = useState(false);
    const [avatarModalVisible, setAvatarModalVisible] = useState(false);
    const [saveMsg, setSaveMsg] = useState({ type: '', text: '' });
    const fileInputRef = useRef(null);

    // Notifications state (backend /notifications/settings/)
    const [notificationSettings, setNotificationSettings] = useState({
        email_notifications: true,
        announcements: true,
        quizzes: true,
    });
    const [notificationsLoading, setNotificationsLoading] = useState(false);
    const [notificationSaving, setNotificationSaving] = useState(false);

    // Appearance state (persisted in localStorage)
    const [appearance, setAppearance] = useState(() => {
        try {
            const raw = localStorage.getItem('mentiq_appearance');
            return raw ? JSON.parse(raw) : { density: 'comfortable', ambientGlow: true, reduceMotion: false };
        } catch {
            return { density: 'comfortable', ambientGlow: true, reduceMotion: false };
        }
    });

    // Security (change password) state
    const [passwordData, setPasswordData] = useState({
        old_password: '',
        new_password: '',
        confirm_password: '',
    });
    const [passwordLoading, setPasswordLoading] = useState(false);
    const [passwordError, setPasswordError] = useState('');
    const [passwordSuccess, setPasswordSuccess] = useState('');

    // Billing / payment history state
    const [payments, setPayments] = useState([]);
    const [billingLoading, setBillingLoading] = useState(false);

    useEffect(() => {
        if (userData) {
            setName(userData.name || '');
            setPhone(userData.phone_number || '');
            setBio(userData.bio || '');
            setProfileAvatar(userData.profile_image_url || userData.profile_avatar || '');
        }
    }, [userData]);

    useEffect(() => {
        if (activeTab === 'notifications') {
            setNotificationsLoading(true);
            api.get('notifications/settings/')
                .then((res) => {
                    const data = res.data?.data || res.data;
                    if (data && typeof data === 'object') {
                        setNotificationSettings((prev) => ({
                            email_notifications: data.email_notifications ?? prev.email_notifications,
                            announcements: data.announcements ?? prev.announcements,
                            quizzes: data.quizzes ?? prev.quizzes,
                        }));
                    }
                })
                .catch((err) => console.error('Failed to load notification settings:', err))
                .finally(() => setNotificationsLoading(false));
        } else if (activeTab === 'billing') {
            setBillingLoading(true);
            api.get('payments/history/')
                .then((res) => setPayments(extractList(res)))
                .catch((err) => {
                    console.error('Failed to load billing history:', err);
                    setPayments([]);
                })
                .finally(() => setBillingLoading(false));
        }
        setSaveMsg({ type: '', text: '' });
    }, [activeTab]);

    const roleLabel =
        userData?.role === 'parent' ? 'Parent' : userData?.role === 'teacher' ? 'Instructor' : 'Student';
    const currentAvatar =
        profileAvatar || getDefaultPortrait(userData?.name || name || 'Learner', roleLabel);

    const handlePhotoUpload = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setUploadingImage(true);
        setSaveMsg({ type: '', text: '' });
        try {
            const formData = new FormData();
            formData.append('profile_image', file);
            const res = await api.patch('auth/profile/', formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });
            if (res.data?.success) {
                const updated = res.data.data;
                setProfileAvatar(updated?.profile_image_url || updated?.profile_avatar || '');
                onUpdateProfile?.(updated);
                setAvatarModalVisible(false);
                setSaveMsg({ type: 'success', text: 'Profile photo updated successfully.' });
            }
        } catch (err) {
            setSaveMsg({ type: 'error', text: extractApiError(err, 'Failed to upload profile photo.') });
        } finally {
            setUploadingImage(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const handleAvatarSelect = async (avatarUrl) => {
        setUploadingImage(true);
        setSaveMsg({ type: '', text: '' });
        try {
            const res = await api.patch('auth/profile/', { profile_avatar: avatarUrl });
            if (res.data?.success) {
                setProfileAvatar(avatarUrl);
                onUpdateProfile?.(res.data.data);
                setAvatarModalVisible(false);
                setSaveMsg({ type: 'success', text: 'Profile photo updated successfully.' });
            }
        } catch (err) {
            setSaveMsg({ type: 'error', text: extractApiError(err, 'Failed to update avatar.') });
        } finally {
            setUploadingImage(false);
        }
    };

    const handleSaveAccount = async (e) => {
        e.preventDefault();
        setLoading(true);
        setSaveMsg({ type: '', text: '' });
        try {
            const payload = { name: name.trim(), bio, phone_number: phone };
            const res = await api.patch('auth/profile/', payload);
            if (res.data?.success) {
                onUpdateProfile?.(res.data.data);
                setSaveMsg({ type: 'success', text: 'Account settings saved successfully.' });
            }
        } catch (err) {
            setSaveMsg({ type: 'error', text: extractApiError(err, 'Failed to save changes.') });
        } finally {
            setLoading(false);
        }
    };

    const handleSaveNotifications = async () => {
        setNotificationSaving(true);
        setSaveMsg({ type: '', text: '' });
        try {
            await api.put('notifications/settings/', notificationSettings);
            setSaveMsg({ type: 'success', text: 'Notification preferences saved.' });
        } catch (err) {
            setSaveMsg({ type: 'error', text: extractApiError(err, 'Failed to save notification preferences.') });
        } finally {
            setNotificationSaving(false);
        }
    };

    const updateAppearance = (patch) => {
        const next = { ...appearance, ...patch };
        setAppearance(next);
        try {
            localStorage.setItem('mentiq_appearance', JSON.stringify(next));
            if (typeof document !== 'undefined') {
                document.documentElement.dataset.reduceMotion = next.reduceMotion ? 'true' : 'false';
                document.documentElement.dataset.density = next.density;
            }
        } catch {
            // ignore storage errors
        }
        setSaveMsg({ type: 'success', text: 'Appearance preference updated.' });
    };

    const handlePasswordChange = async (e) => {
        e.preventDefault();
        setPasswordError('');
        setPasswordSuccess('');
        if (passwordData.new_password !== passwordData.confirm_password) {
            setPasswordError('New passwords do not match.');
            return;
        }
        if (passwordData.new_password.length < 8) {
            setPasswordError('Password must be at least 8 characters.');
            return;
        }
        setPasswordLoading(true);
        try {
            const res = await api.post('auth/change-password/', {
                old_password: passwordData.old_password,
                new_password: passwordData.new_password,
                new_password_confirm: passwordData.confirm_password,
            });
            if (res.data?.success) {
                setPasswordSuccess('Password updated successfully.');
                setPasswordData({ old_password: '', new_password: '', confirm_password: '' });
            }
        } catch (err) {
            setPasswordError(extractApiError(err, 'Failed to change password. Check your current password.'));
        } finally {
            setPasswordLoading(false);
        }
    };

    return (
        <div className="st-page fade-in">
            {/* Page Header */}
            <header className="st-header">
                <h1 className="st-title">Settings</h1>
                <p className="st-subtitle">Manage your account and preferences</p>
            </header>

            <div className="st-layout">
                {/* Left Vertical Sub-Nav Card */}
                <aside className="st-nav-card" aria-label="Settings sections">
                    <nav className="st-nav-list" role="tablist" aria-orientation="vertical">
                        {SETTINGS_TABS.map((tab) => {
                            const IconComp = tab.icon;
                            const isActive = activeTab === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={isActive}
                                    className={`st-nav-item ${isActive ? 'active' : ''}`}
                                    onClick={() => setActiveTab(tab.id)}
                                >
                                    <span className="st-nav-icon">
                                        <IconComp size={16} />
                                    </span>
                                    <span>{tab.label}</span>
                                </button>
                            );
                        })}
                    </nav>
                </aside>

                {/* Right Main Content Panel */}
                <section className="st-content-card" role="tabpanel">
                    {saveMsg.text && (
                        <div className={`st-banner ${saveMsg.type}`} role="status">
                            {saveMsg.text}
                        </div>
                    )}

                    {/* TAB 1: ACCOUNT */}
                    {activeTab === 'account' && (
                        <form onSubmit={handleSaveAccount} className="st-account-panel">
                            <h2 className="st-section-title">Account Settings</h2>

                            {/* Profile Summary Box */}
                            <div className="st-profile-box">
                                <div className="st-profile-identity">
                                    <button
                                        type="button"
                                        className="st-avatar-btn"
                                        onClick={() => setAvatarModalVisible(true)}
                                        title="Choose avatar or upload photo"
                                    >
                                        <img
                                            src={currentAvatar}
                                            alt={userData?.name || 'Profile'}
                                            className={`st-avatar-img ${uploadingImage ? 'loading' : ''}`}
                                        />
                                    </button>

                                    <div className="st-user-meta">
                                        <div className="st-user-name">{userData?.name || name || 'Learner'}</div>
                                        <div className="st-user-email">{userData?.email || ''}</div>
                                    </div>
                                </div>

                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept="image/*"
                                    style={{ display: 'none' }}
                                    onChange={handlePhotoUpload}
                                />
                                <button
                                    type="button"
                                    className="st-primary-btn"
                                    onClick={() => setAvatarModalVisible(true)}
                                    disabled={uploadingImage}
                                >
                                    {uploadingImage ? 'Updating...' : 'Change Photo'}
                                </button>
                            </div>

                            {/* Side-by-Side Fields */}
                            <div className="st-fields-grid">
                                <div className="st-field">
                                    <label htmlFor="st-full-name">Full Name</label>
                                    <input
                                        id="st-full-name"
                                        type="text"
                                        required
                                        value={name}
                                        onChange={(e) => setName(e.target.value)}
                                        placeholder="Enter your full name"
                                    />
                                </div>

                                <div className="st-field">
                                    <label htmlFor="st-email-address">Email Address</label>
                                    <input
                                        id="st-email-address"
                                        type="email"
                                        value={userData?.email || ''}
                                        readOnly
                                        title="Email address is your primary login identity"
                                    />
                                </div>
                            </div>

                            <div className="st-actions-end">
                                <button type="submit" className="st-primary-btn" disabled={loading}>
                                    {loading ? 'Saving...' : 'Save Changes'}
                                </button>
                            </div>
                        </form>
                    )}

                    {/* TAB 2: NOTIFICATIONS */}
                    {activeTab === 'notifications' && (
                        <div className="st-tab-panel">
                            <h2 className="st-section-title">Notification Preferences</h2>
                            {notificationsLoading ? (
                                <p className="st-muted">Loading notification settings...</p>
                            ) : (
                                <div className="st-toggle-list">
                                    <div className="st-toggle-row">
                                        <div>
                                            <h3>Email Notifications</h3>
                                            <p>Receive learning updates and alerts in your inbox.</p>
                                        </div>
                                        <label className="custom-switch">
                                            <input
                                                type="checkbox"
                                                checked={notificationSettings.email_notifications}
                                                onChange={(e) =>
                                                    setNotificationSettings({
                                                        ...notificationSettings,
                                                        email_notifications: e.target.checked,
                                                    })
                                                }
                                            />
                                            <span className="slider round" />
                                        </label>
                                    </div>

                                    <div className="st-toggle-row">
                                        <div>
                                            <h3>Platform Announcements</h3>
                                            <p>Stay updated with important course & teacher bulletins.</p>
                                        </div>
                                        <label className="custom-switch">
                                            <input
                                                type="checkbox"
                                                checked={notificationSettings.announcements}
                                                onChange={(e) =>
                                                    setNotificationSettings({
                                                        ...notificationSettings,
                                                        announcements: e.target.checked,
                                                    })
                                                }
                                            />
                                            <span className="slider round" />
                                        </label>
                                    </div>

                                    <div className="st-toggle-row">
                                        <div>
                                            <h3>Quiz Reminders</h3>
                                            <p>Get notified when new quizzes or results are ready.</p>
                                        </div>
                                        <label className="custom-switch">
                                            <input
                                                type="checkbox"
                                                checked={notificationSettings.quizzes}
                                                onChange={(e) =>
                                                    setNotificationSettings({
                                                        ...notificationSettings,
                                                        quizzes: e.target.checked,
                                                    })
                                                }
                                            />
                                            <span className="slider round" />
                                        </label>
                                    </div>

                                    <div className="st-actions-end">
                                        <button
                                            type="button"
                                            className="st-primary-btn"
                                            onClick={handleSaveNotifications}
                                            disabled={notificationSaving}
                                        >
                                            {notificationSaving ? 'Saving...' : 'Save Changes'}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {/* TAB 3: APPEARANCE */}
                    {activeTab === 'appearance' && (
                        <div className="st-tab-panel">
                            <h2 className="st-section-title">Appearance</h2>
                            <div className="st-toggle-list">
                                <div className="st-toggle-row">
                                    <div>
                                        <h3>Interface Density</h3>
                                        <p>Adjust spacing across cards and dashboards.</p>
                                    </div>
                                    <div className="st-seg-group">
                                        <button
                                            type="button"
                                            className={`st-seg-btn ${appearance.density === 'comfortable' ? 'active' : ''}`}
                                            onClick={() => updateAppearance({ density: 'comfortable' })}
                                        >
                                            Comfortable
                                        </button>
                                        <button
                                            type="button"
                                            className={`st-seg-btn ${appearance.density === 'compact' ? 'active' : ''}`}
                                            onClick={() => updateAppearance({ density: 'compact' })}
                                        >
                                            Compact
                                        </button>
                                    </div>
                                </div>

                                <div className="st-toggle-row">
                                    <div>
                                        <h3>Ambient Glass Glow</h3>
                                        <p>Enable subtle indigo backdrop glow accents.</p>
                                    </div>
                                    <label className="custom-switch">
                                        <input
                                            type="checkbox"
                                            checked={appearance.ambientGlow}
                                            onChange={(e) => updateAppearance({ ambientGlow: e.target.checked })}
                                        />
                                        <span className="slider round" />
                                    </label>
                                </div>

                                <div className="st-toggle-row">
                                    <div>
                                        <h3>Reduced Motion</h3>
                                        <p>Minimize page transitions and hover animations.</p>
                                    </div>
                                    <label className="custom-switch">
                                        <input
                                            type="checkbox"
                                            checked={appearance.reduceMotion}
                                            onChange={(e) => updateAppearance({ reduceMotion: e.target.checked })}
                                        />
                                        <span className="slider round" />
                                    </label>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* TAB 4: PRIVACY & SECURITY */}
                    {activeTab === 'security' && (
                        <div className="st-tab-panel">
                            <h2 className="st-section-title">Privacy & Security</h2>

                            <div className="st-security-meta">
                                <div className="st-meta-pill">
                                    <span>Role:</span>
                                    <strong>{roleLabel}</strong>
                                </div>
                                {userData?.student_id && (
                                    <div className="st-meta-pill">
                                        <span>Student ID:</span>
                                        <strong>{userData.student_id}</strong>
                                    </div>
                                )}
                                {userData?.teacher_id && (
                                    <div className="st-meta-pill">
                                        <span>Teacher ID:</span>
                                        <strong>{userData.teacher_id}</strong>
                                    </div>
                                )}
                            </div>

                            {passwordError && <div className="st-banner error">{passwordError}</div>}
                            {passwordSuccess && <div className="st-banner success">{passwordSuccess}</div>}

                            <form onSubmit={handlePasswordChange} className="st-password-form">
                                <div className="st-fields-grid">
                                    <div className="st-field">
                                        <label htmlFor="st-old-pw">Current Password</label>
                                        <input
                                            id="st-old-pw"
                                            type="password"
                                            required
                                            placeholder="Enter current password"
                                            value={passwordData.old_password}
                                            onChange={(e) =>
                                                setPasswordData({ ...passwordData, old_password: e.target.value })
                                            }
                                        />
                                    </div>
                                    <div className="st-field">
                                        <label htmlFor="st-new-pw">New Password</label>
                                        <input
                                            id="st-new-pw"
                                            type="password"
                                            required
                                            placeholder="At least 8 characters"
                                            value={passwordData.new_password}
                                            onChange={(e) =>
                                                setPasswordData({ ...passwordData, new_password: e.target.value })
                                            }
                                        />
                                    </div>
                                    <div className="st-field">
                                        <label htmlFor="st-confirm-pw">Confirm New Password</label>
                                        <input
                                            id="st-confirm-pw"
                                            type="password"
                                            required
                                            placeholder="Re-enter new password"
                                            value={passwordData.confirm_password}
                                            onChange={(e) =>
                                                setPasswordData({ ...passwordData, confirm_password: e.target.value })
                                            }
                                        />
                                    </div>
                                </div>

                                <div className="st-security-actions">
                                    <button type="button" className="st-danger-btn" onClick={onLogout}>
                                        <LogOut size={15} />
                                        <span>Sign Out</span>
                                    </button>
                                    <button type="submit" className="st-primary-btn" disabled={passwordLoading}>
                                        <KeyRound size={15} />
                                        <span>{passwordLoading ? 'Updating...' : 'Update Password'}</span>
                                    </button>
                                </div>
                            </form>
                        </div>
                    )}

                    {/* TAB 5: BILLING */}
                    {activeTab === 'billing' && (
                        <div className="st-tab-panel">
                            <h2 className="st-section-title">Billing & Payments</h2>
                            {billingLoading ? (
                                <p className="st-muted">Loading payment history...</p>
                            ) : payments.length === 0 ? (
                                <div className="st-empty-box">
                                    <CreditCard size={28} />
                                    <h3>No payment transactions yet</h3>
                                    <p>Any course enrollments or subscription receipts will appear here.</p>
                                </div>
                            ) : (
                                <div className="st-billing-list">
                                    {payments.map((p) => (
                                        <div key={p.id} className="st-billing-row">
                                            <div>
                                                <div className="st-billing-title">{p.course_title || 'Course Purchase'}</div>
                                                <div className="st-billing-date">
                                                    {p.created_at
                                                        ? new Date(p.created_at).toLocaleDateString('en-US', {
                                                              month: 'short',
                                                              day: 'numeric',
                                                              year: 'numeric',
                                                          })
                                                        : 'Recent'}
                                                </div>
                                            </div>
                                            <div className="st-billing-right">
                                                <span className="st-billing-amount">${Number(p.amount ?? 0).toFixed(2)}</span>
                                                <span className={`st-billing-status ${p.status || 'completed'}`}>
                                                    {p.status || 'completed'}
                                                </span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </section>
            </div>

            {/* Photo & Avatar Picker Modal */}
            {avatarModalVisible && (
                <div className="st-modal-overlay" role="dialog" aria-modal="true">
                    <div className="st-modal">
                        <div className="st-modal-head">
                            <div>
                                <h3>Change Profile Photo</h3>
                                <p>Upload a custom image or select an avatar below.</p>
                            </div>
                            <button
                                type="button"
                                className="st-modal-close"
                                onClick={() => setAvatarModalVisible(false)}
                                aria-label="Close modal"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="st-upload-row">
                            <button
                                type="button"
                                className="st-primary-btn"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={uploadingImage}
                            >
                                <Upload size={15} />
                                <span>{uploadingImage ? 'Uploading...' : 'Upload Photo from Device'}</span>
                            </button>
                        </div>

                        <div className="st-avatar-grid">
                            {AVATARS.map((url) => {
                                const selected = profileAvatar === url;
                                return (
                                    <button
                                        key={url}
                                        type="button"
                                        className={`st-avatar-choice ${selected ? 'selected' : ''}`}
                                        onClick={() => handleAvatarSelect(url)}
                                    >
                                        <img src={url} alt="Avatar preset" />
                                        {selected && (
                                            <span className="st-avatar-check">
                                                <Check size={12} />
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
