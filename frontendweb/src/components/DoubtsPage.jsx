import React, { useState, useEffect, useRef } from 'react';
import './DoubtsPage.css';
import {
    Calendar,
    MessageSquare,
    Video,
    Clock,
    CheckCircle2,
    Loader2,
    Sparkles,
    ChevronRight,
    Users,
    Trash2,
    X,
} from 'lucide-react';
import api from '../api.js';
import { extractApiError, extractList, hasFeatureAccess, isUpgradeRequiredError, getPlanName } from '../utils/helpers';
import { UpgradeLockCard } from './UpgradeLockCard';

const QUICK_PROMPTS = [
    'Explain Machine Learning in simple terms',
    'Give me practice questions on Python',
    'Summarize this concept',
    'Help me with my assignment',
];

export function DoubtsPage({ userRole, userData, onUpgrade }) {
    const isTeacher = userRole === 'teacher';
    const hasAiAccess = hasFeatureAccess(userData, 'ai_tutor_access');
    const planName = getPlanName(userData);
    const [aiUpgradeLocked, setAiUpgradeLocked] = useState(false);
    const aiChatStorageKey = userData?.id ? `mentiq_ai_chat_${userData.id}` : 'mentiq_ai_chat';
    const [selectedMentor, setSelectedMentor] = useState(null);
    const [bookingMode, setBookingMode] = useState(false);
    const [showMentorsModal, setShowMentorsModal] = useState(false);
    const [date, setDate] = useState('');
    const [time, setTime] = useState('');
    const [topic, setTopic] = useState('');
    const [mentors, setMentors] = useState([]);
    const [bookings, setBookings] = useState([]);
    const [loading, setLoading] = useState(true);
    const [statusBanner, setStatusBanner] = useState({ type: '', text: '' });

    // Chat State
    const [chatMode, setChatMode] = useState(false);
    const [chatHistory, setChatHistory] = useState([]);
    const [aiChatHistory, setAiChatHistory] = useState(() => {
        try {
            const saved = sessionStorage.getItem(aiChatStorageKey);
            return saved ? JSON.parse(saved) : [];
        } catch {
            return [];
        }
    });
    const [aiInput, setAiInput] = useState('');
    const [newMessage, setNewMessage] = useState('');
    const [sending, setSending] = useState(false);
    const [aiSending, setAiSending] = useState(false);
    const [chatError, setChatError] = useState('');
    const [aiError, setAiError] = useState('');
    const chatHistoryRef = useRef(null);
    const aiThreadRef = useRef(null);
    const msgSeqRef = useRef(0);

    useEffect(() => {
        try {
            sessionStorage.setItem(aiChatStorageKey, JSON.stringify(aiChatHistory.slice(-40)));
        } catch {
            // Ignore sessionStorage quota issues
        }
    }, [aiChatHistory, aiChatStorageKey]);

    useEffect(() => {
        if (chatHistoryRef.current) {
            chatHistoryRef.current.scrollTop = chatHistoryRef.current.scrollHeight;
        }
    }, [chatHistory, chatMode]);

    useEffect(() => {
        if (aiThreadRef.current) {
            aiThreadRef.current.scrollTop = aiThreadRef.current.scrollHeight;
        }
    }, [aiChatHistory, aiSending]);

    const getUpcomingDays = () => {
        const days = [];
        const today = new Date();
        for (let i = 0; i < 7; i++) {
            const nextDay = new Date(today);
            nextDay.setDate(today.getDate() + i);
            days.push({
                fullDate: nextDay.toISOString().split('T')[0],
                dayName: nextDay.toLocaleDateString('en-US', { weekday: 'short' }),
                dayNumber: nextDay.getDate(),
                isToday: i === 0,
            });
        }
        return days;
    };

    const timeSlots = [
        '09:00 AM', '10:00 AM', '11:30 AM',
        '02:00 PM', '03:30 PM', '05:00 PM', '07:00 PM',
    ];
    const upcomingDays = getUpcomingDays();

    useEffect(() => {
        const fetchData = async () => {
            setLoading(true);
            try {
                if (isTeacher) {
                    const response = await api.get('teachers/bookings/');
                    setBookings(extractList(response));
                } else {
                    const response = await api.get('students/my-teachers/');
                    const teacherRows = extractList(response);
                    const mappedTeachers = teacherRows.map((t) => ({
                        id: t.id,
                        name: t.name,
                        role: t.role === 'teacher' ? 'Course Instructor' : t.role,
                        expertise: t.expertise || [],
                        availability: t.availability,
                        isOnline: Boolean(t.is_ai || t.is_online),
                        isAI: t.is_ai || false,
                        image: t.image,
                        rating: t.rating,
                        reviews: t.reviews,
                        phone_number: t.phone_number,
                        subject: t.subject,
                    }));
                    setMentors(mappedTeachers);
                }
            } catch (error) {
                console.error('Error fetching data:', error);
            } finally {
                setLoading(false);
            }
        };

        fetchData();
    }, [isTeacher]);

    const askAiTutor = async (promptText) => {
        if (!hasAiAccess || aiUpgradeLocked) {
            setAiUpgradeLocked(true);
            return;
        }
        const trimmed = (promptText ?? aiInput).trim();
        if (!trimmed || aiSending) return;

        setAiSending(true);
        setAiError('');
        msgSeqRef.current += 1;
        const userMsg = {
            id: `user-${msgSeqRef.current}`,
            sender: 'me',
            message: trimmed,
            created_at: new Date().toISOString(),
        };
        setAiChatHistory((prev) => [...prev, userMsg]);
        if (!promptText) setAiInput('');

        try {
            const res = await api.post('ai/ask/', { query: trimmed, scope: 'global' });
            const answer = res.data?.answer || 'I could not generate a response right now.';
            msgSeqRef.current += 1;
            const aiMsg = {
                id: `ai-${msgSeqRef.current}`,
                sender: 'ai',
                message: answer,
                created_at: new Date().toISOString(),
            };
            setAiChatHistory((prev) => [...prev, aiMsg]);
        } catch (error) {
            console.error('Error asking AI mentor:', error);
            if (isUpgradeRequiredError(error)) {
                setAiUpgradeLocked(true);
            } else {
                setAiError(extractApiError(error, 'Failed to reach AI Tutor. Please try again.'));
            }
        } finally {
            setAiSending(false);
        }
    };

    const handleBookSession = (mentor) => {
        setSelectedMentor(mentor);
        setShowMentorsModal(false);
        setBookingMode(true);
    };

    const handleConfirmBooking = async (e) => {
        e.preventDefault();
        try {
            const response = await api.post('students/book-session/', {
                teacher: selectedMentor.id,
                date,
                time,
                topic,
            });
            if (response.data && response.data.success) {
                setStatusBanner({ type: 'success', text: `Session booked with ${selectedMentor.name} for ${date} at ${time}.` });
                setBookingMode(false);
                setSelectedMentor(null);
                setDate('');
                setTime('');
                setTopic('');
            } else {
                setStatusBanner({ type: 'error', text: 'Session booking failed. Please try again.' });
            }
        } catch (error) {
            console.error('Error booking session:', error);
            setStatusBanner({ type: 'error', text: extractApiError(error, 'Failed to book session. Please try again later.') });
        }
    };

    const handleConfirmSession = async (bookingId) => {
        setStatusBanner({ type: '', text: '' });
        try {
            await api.patch(`teachers/bookings/${bookingId}/`, { status: 'confirmed' });
            setBookings((prev) => prev.map((b) => (b.id === bookingId ? { ...b, status: 'confirmed' } : b)));
            setStatusBanner({ type: 'success', text: 'Session confirmed. Student has been notified.' });
        } catch (err) {
            setStatusBanner({ type: 'error', text: extractApiError(err, 'Unable to confirm session right now.') });
        }
    };

    const handleOpenChat = async (mentor) => {
        setSelectedMentor(mentor);
        setShowMentorsModal(false);
        setChatError('');
        setChatMode(true);

        try {
            const response = await api.get(`students/messages/history/${mentor.id}/`);
            setChatHistory(extractList(response));
        } catch (error) {
            console.error('Error fetching chat history:', error);
            setChatHistory([]);
            setChatError(extractApiError(error, 'Failed to load chat history.'));
        }
    };

    const handleSendMessage = async (e) => {
        e.preventDefault();
        const trimmed = newMessage.trim();
        if (!trimmed || !selectedMentor) return;

        setSending(true);
        setChatError('');
        try {
            const response = await api.post('students/messages/send/', {
                receiver: selectedMentor.id,
                message: trimmed,
            });
            if (response.data && response.data.success) {
                setChatHistory((prev) => [...prev, response.data.data]);
                setNewMessage('');
            }
        } catch (error) {
            console.error('Error sending message:', error);
            setChatError(extractApiError(error, 'Failed to send message. Please try again.'));
        } finally {
            setSending(false);
        }
    };

    const humanMentors = mentors.filter((m) => !m.isAI);

    // ─── TEACHER VIEW (PRESERVED) ──────────────────────────────────
    if (isTeacher) {
        return (
            <div className="doubts-page-wrapper slide-up">
                <div className="page-header">
                    <div className="header-info">
                        <h1 className="premium-title">Student Doubt Requests</h1>
                        <p className="premium-subtitle">
                            Review and manage your upcoming 1:1 sessions with students who need guidance.
                        </p>
                    </div>
                </div>

                {statusBanner.text && (
                    <div className={`ai-status-banner ${statusBanner.type}`}>
                        <span>{statusBanner.text}</span>
                        <button onClick={() => setStatusBanner({ type: '', text: '' })}>✕</button>
                    </div>
                )}

                <div className="mentors-grid">
                    {loading ? (
                        <div className="mentors-loading">
                            <Loader2 className="spinner" size={32} color="#a855f7" />
                            <p>Loading your schedule...</p>
                        </div>
                    ) : bookings.length === 0 ? (
                        <div className="mentors-loading">
                            <CheckCircle2 size={48} color="#22c55e" />
                            <p>You&apos;re all caught up! No pending doubt requests.</p>
                        </div>
                    ) : (
                        bookings.map((booking) => (
                            <div key={booking.id} className="mentor-card booking-card">
                                <div className="mentor-header">
                                    <div className="mentor-avatar-container">
                                        <div className="mentor-avatar-initials">
                                            {booking.student_name ? booking.student_name[0].toUpperCase() : 'S'}
                                        </div>
                                    </div>
                                    <div className="mentor-info">
                                        <h3 className="mentor-name">{booking.student_name}</h3>
                                        <div className="mentor-role-row">
                                            <span className="mentor-role">Student</span>
                                            <span className="mentor-divider">•</span>
                                            <span className={`booking-status-tag ${booking.status}`}>
                                                {booking.status}
                                            </span>
                                        </div>
                                        <div className="mentor-phone-chip">
                                            <MessageSquare size={14} className="phone-icon" />
                                            {booking.student_email}
                                        </div>
                                    </div>
                                </div>

                                <div className="mentor-expertise">
                                    <strong>Topic:</strong> {booking.topic}
                                </div>

                                <div className="mentor-availability">
                                    <Calendar size={16} /> <span>{booking.date} at {booking.time}</span>
                                </div>

                                <div className="mentor-actions">
                                    {booking.status === 'pending' ? (
                                        <button className="action-btn primary-action-btn" onClick={() => handleConfirmSession(booking.id)}>
                                            <CheckCircle2 size={18} /> Confirm Session
                                        </button>
                                    ) : (
                                        <button
                                            className="action-btn primary-action-btn"
                                            onClick={() => window.open('https://meet.google.com/new', '_blank', 'noopener,noreferrer')}
                                        >
                                            <Video size={18} /> Start Meeting
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>
        );
    }

    // ─── STUDENT AI TUTOR VIEW (MATCHES REFERENCE IMAGE) ───────────
    return (
        <div className="ait-page fade-in">
            {statusBanner.text && (
                <div className={`ai-status-banner ${statusBanner.type}`}>
                    <span>{statusBanner.text}</span>
                    <button onClick={() => setStatusBanner({ type: '', text: '' })}>✕</button>
                </div>
            )}

            <div className="ait-canvas">
                {/* Left Column: Title + 4 Stacked Quick Prompt Pills */}
                <div className="ait-left">
                    <div className="ait-title-block">
                        <h1 className="ait-title">AI Tutor</h1>
                        <p className="ait-subtitle">Your personal AI learning assistant</p>
                    </div>

                    <div className="ait-prompts-stack">
                        {QUICK_PROMPTS.map((prompt) => (
                            <button
                                key={prompt}
                                type="button"
                                className="ait-prompt-pill"
                                onClick={() => askAiTutor(prompt)}
                                disabled={aiSending}
                            >
                                <span className="ait-prompt-icon">
                                    <Sparkles size={15} />
                                </span>
                                <span className="ait-prompt-text">{prompt}</span>
                            </button>
                        ))}
                    </div>

                    {humanMentors.length > 0 && (
                        <button
                            type="button"
                            className="ait-mentors-link"
                            onClick={() => setShowMentorsModal(true)}
                        >
                            <Users size={14} />
                            <span>Need a human mentor? Message or Book 1:1 ({humanMentors.length})</span>
                        </button>
                    )}
                </div>

                {/* Right Column: 3D Robot Hero / Active Chat + "Ask Anything..." Box */}
                <div className="ait-right">
                    {(!hasAiAccess || aiUpgradeLocked) ? (
                        <UpgradeLockCard
                            title="24/7 AI Tutor Requires MentiQ Pro or Ultimate"
                            description={`Your current plan (${planName}) does not include the 24/7 AI Tutor. Upgrade to MentiQ Pro or Ultimate for instant explanations, quizzes, flashcards, and personalized study plans.`}
                            requiredPlan="Pro or Ultimate"
                            ctaLabel="Upgrade to Pro"
                            onUpgrade={onUpgrade}
                        />
                    ) : (
                        <>
                            <div className="ait-stage">
                                {aiChatHistory.length === 0 ? (
                                    <div className="ait-robot-stage" />
                                ) : (
                                    <div className="ait-chat-panel">
                                        <div className="ait-chat-bar">
                                            <div className="ait-chat-bar-left">
                                                <span className="ait-online-dot" />
                                                <span>MentiQ AI Tutor</span>
                                            </div>
                                            <button
                                                type="button"
                                                className="ait-clear-btn"
                                                onClick={() => {
                                                    setAiChatHistory([]);
                                                    setAiError('');
                                                }}
                                                title="Clear conversation"
                                            >
                                                <Trash2 size={14} />
                                                <span>Clear</span>
                                            </button>
                                        </div>

                                        <div className="ait-thread" ref={aiThreadRef}>
                                            {aiChatHistory.map((msg) => (
                                                <div key={msg.id} className={`ait-msg ${msg.sender === 'me' ? 'me' : 'ai'}`}>
                                                    <div className="ait-msg-bubble">{msg.message}</div>
                                                </div>
                                            ))}
                                            {aiSending && (
                                                <div className="ait-msg ai">
                                                    <div className="ait-msg-bubble typing">
                                                        <span />
                                                        <span />
                                                        <span />
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Ask Anything Input Box */}
                            <form
                                className="ait-ask-box"
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    askAiTutor();
                                }}
                            >
                                <div className="ait-ask-label">Ask Anything...</div>
                                {aiError && <div className="ait-ask-error">{aiError}</div>}
                                <div className="ait-ask-row">
                                    <input
                                        type="text"
                                        className="ait-ask-input"
                                        placeholder="Type your question here..."
                                        value={aiInput}
                                        onChange={(e) => setAiInput(e.target.value)}
                                        disabled={aiSending}
                                    />
                                    <button
                                        type="submit"
                                        className="ait-send-circle"
                                        aria-label="Send question"
                                        disabled={aiSending || !aiInput.trim()}
                                    >
                                        {aiSending ? <Loader2 size={18} className="spinner" /> : <ChevronRight size={20} />}
                                    </button>
                                </div>
                            </form>
                        </>
                    )}
                </div>
            </div>

            {/* Human Mentors Modal (optional secondary access) */}
            {showMentorsModal && (
                <div className="chat-modal-overlay fadeIn">
                    <div className="ait-mentors-modal slide-up">
                        <div className="chat-modal-header">
                            <div>
                                <h3>Course Instructors</h3>
                                <p>Drop a message or book a 1:1 doubt session</p>
                            </div>
                            <button className="close-modal-btn" onClick={() => setShowMentorsModal(false)}>
                                <X size={18} />
                            </button>
                        </div>
                        <div className="ait-mentors-list">
                            {humanMentors.map((mentor) => (
                                <div key={mentor.id} className="ait-mentor-item">
                                    <div className="ait-mentor-meta">
                                        <div className="ait-mentor-name">{mentor.name}</div>
                                        <div className="ait-mentor-sub">{mentor.subject || mentor.role}</div>
                                    </div>
                                    <div className="ait-mentor-btns">
                                        <button type="button" className="ait-m-btn" onClick={() => handleOpenChat(mentor)}>
                                            Message
                                        </button>
                                        <button type="button" className="ait-m-btn primary" onClick={() => handleBookSession(mentor)}>
                                            Book 1:1
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* Human Mentor Messaging Modal */}
            {chatMode && selectedMentor && (
                <div className="chat-modal-overlay fadeIn">
                    <div className="chat-modal slide-up">
                        <div className="chat-modal-header">
                            <div className="mentor-header">
                                <div className="mentor-info">
                                    <h3>{selectedMentor.name}</h3>
                                    <p>{selectedMentor.role}</p>
                                </div>
                            </div>
                            <button className="close-modal-btn" onClick={() => { setChatMode(false); setSelectedMentor(null); }}>×</button>
                        </div>

                        <div className="chat-history" ref={chatHistoryRef}>
                            {chatHistory.length === 0 ? (
                                <div className="empty-chat">
                                    <MessageSquare size={32} />
                                    <p>Start a conversation with {selectedMentor.name}. Your history will be saved here.</p>
                                </div>
                            ) : (
                                chatHistory.map((msg, idx) => (
                                    <div key={idx} className={`chat-bubble ${msg.sender === selectedMentor.id ? 'mentor' : 'me'}`}>
                                        <div className="bubble-content">{msg.message}</div>
                                        <div className="bubble-time">
                                            {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>

                        <form className="chat-input-area" onSubmit={handleSendMessage}>
                            {chatError && (
                                <div style={{ width: '100%', color: '#fca5a5', fontSize: '0.8rem', marginBottom: '0.4rem' }}>
                                    {chatError}
                                </div>
                            )}
                            <input
                                type="text"
                                placeholder="Type your message..."
                                value={newMessage}
                                onChange={(e) => setNewMessage(e.target.value)}
                                disabled={sending}
                            />
                            <button type="submit" className="send-btn" disabled={sending || !newMessage.trim()}>
                                {sending ? <Loader2 className="spinner" size={18} /> : 'Send'}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* Booking Modal */}
            {bookingMode && selectedMentor && (
                <div className="booking-modal-overlay fadeIn">
                    <div className="booking-modal slide-up">
                        <div className="booking-modal-header">
                            <div className="mentor-header">
                                <div className="mentor-info">
                                    <h3>Book Session with {selectedMentor.name}</h3>
                                    <p>{selectedMentor.role}</p>
                                </div>
                            </div>
                            <button className="close-modal-btn" onClick={() => { setBookingMode(false); setSelectedMentor(null); }}>×</button>
                        </div>

                        <form className="booking-modal-form" onSubmit={handleConfirmBooking}>
                            <div className="form-group">
                                <label><Calendar size={18} /> Select Date</label>
                                <div className="premium-date-selector">
                                    {upcomingDays.map((d, idx) => (
                                        <div
                                            key={idx}
                                            className={`date-tile ${date === d.fullDate ? 'selected' : ''}`}
                                            onClick={() => setDate(d.fullDate)}
                                        >
                                            <span className="date-tile-name">{d.isToday ? 'Today' : d.dayName}</span>
                                            <span className="date-tile-number">{d.dayNumber}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div className="form-group">
                                <label><Clock size={18} /> Select Time Slot</label>
                                <div className="premium-time-selector">
                                    {timeSlots.map((t, idx) => (
                                        <div
                                            key={idx}
                                            className={`time-tile ${time === t ? 'selected' : ''}`}
                                            onClick={() => setTime(t)}
                                        >
                                            {t}
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div className="form-group">
                                <label><MessageSquare size={18} /> What do you need help with?</label>
                                <textarea
                                    placeholder="Briefly describe your doubt or topic..."
                                    required
                                    rows="4"
                                    value={topic}
                                    onChange={(e) => setTopic(e.target.value)}
                                ></textarea>
                            </div>

                            <button type="submit" className="confirm-booking-btn">Confirm Booking</button>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
