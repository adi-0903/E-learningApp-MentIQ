import React, { useState, useEffect } from 'react';
import ReactDOM from 'react-dom';
import { X, Send, MessageSquare } from 'lucide-react';
import api from '../api';
import { extractApiError, getAvatarFallback } from '../utils/helpers';

export function AdminPersonalMessageModal({
    isOpen,
    target,
    roleLabel = 'user',
    endpointPrefix,
    accentColor = '6366f1',
    placeholderSubject = 'e.g. Important Update',
    onClose,
}) {
    const [msgForm, setMsgForm] = useState({ title: '', content: '', priority: 'high' });
    const [msgSending, setMsgSending] = useState(false);
    const [msgSuccess, setMsgSuccess] = useState('');
    const [msgError, setMsgError] = useState('');

    useEffect(() => {
        if (isOpen) {
            setMsgForm({ title: '', content: '', priority: 'high' });
            setMsgSuccess('');
            setMsgError('');
        }
    }, [isOpen, target?.id]);

    if (!isOpen || !target) return null;

    const handleSendMsg = async () => {
        if (!msgForm.title.trim() || !msgForm.content.trim()) {
            setMsgError('Title and message are required.');
            return;
        }
        setMsgSending(true);
        setMsgError('');
        setMsgSuccess('');
        try {
            const res = await api.post(`admin/${endpointPrefix}/${target.id}/send-announcement/`, {
                title: msgForm.title.trim(),
                content: msgForm.content.trim(),
                priority: msgForm.priority,
            });
            if (res.data?.success) {
                setMsgSuccess(res.data.message || 'Message sent!');
                setTimeout(() => {
                    onClose();
                    setMsgSuccess('');
                }, 1800);
            }
        } catch (err) {
            setMsgError(extractApiError(err, 'Failed to send message.'));
        } finally {
            setMsgSending(false);
        }
    };

    return ReactDOM.createPortal(
        <div className="admin-modal-overlay" onClick={onClose}>
            <div className="admin-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '540px' }}>
                <div className="admin-modal-header">
                    <h2><MessageSquare size={20} /> Send Personal Message</h2>
                    <button className="admin-modal-close" onClick={onClose}>
                        <X />
                    </button>
                </div>
                <div className="admin-modal-body">
                    <div className="admin-audience-preview" style={{ marginBottom: '1.2rem' }}>
                        <div className="admin-audience-preview-icon">
                            <img
                                src={getAvatarFallback(target.name, accentColor, 40)}
                                alt=""
                                style={{ width: 40, height: 40, borderRadius: '50%' }}
                            />
                        </div>
                        <div className="admin-audience-preview-text">
                            <strong>Sending to: {target.name}</strong>
                            <span>{target.email} — Only this {roleLabel} will see this message as a popup.</span>
                        </div>
                    </div>

                    <div className="admin-form-group">
                        <label>Subject</label>
                        <input
                            type="text"
                            placeholder={placeholderSubject}
                            value={msgForm.title}
                            onChange={(e) => setMsgForm({ ...msgForm, title: e.target.value })}
                        />
                    </div>

                    <div className="admin-form-group">
                        <label>Message</label>
                        <textarea
                            placeholder={`Write your personal message to this ${roleLabel}...`}
                            value={msgForm.content}
                            onChange={(e) => setMsgForm({ ...msgForm, content: e.target.value })}
                            rows={5}
                            style={{ resize: 'vertical' }}
                        />
                    </div>

                    <div className="admin-form-group">
                        <label>Priority</label>
                        <select
                            value={msgForm.priority}
                            onChange={(e) => setMsgForm({ ...msgForm, priority: e.target.value })}
                        >
                            <option value="normal">Normal</option>
                            <option value="high">High — Shows as popup twice</option>
                            <option value="urgent">Urgent — Shows popup every visit</option>
                        </select>
                    </div>

                    {msgError && <div className="admin-form-error">{msgError}</div>}
                    {msgSuccess && <div className="admin-form-success">{msgSuccess}</div>}

                    <button
                        className="admin-submit-btn"
                        onClick={handleSendMsg}
                        disabled={msgSending || !msgForm.title.trim() || !msgForm.content.trim()}
                    >
                        {msgSending ? 'Sending...' : (
                            <><Send size={16} /> Send Personal Message</>
                        )}
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
}
