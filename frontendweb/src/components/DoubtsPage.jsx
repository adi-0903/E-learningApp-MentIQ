import React, { useState, useEffect } from 'react';
import './DoubtsPage.css';
import { Calendar, MessageSquare, Video, Clock, CheckCircle2, Loader2 } from 'lucide-react';
import api from '../api.js';
import { extractApiError, extractList } from '../utils/helpers';

export function DoubtsPage({ userRole, userData }) {
    const isTeacher = userRole === 'teacher';
    const aiChatStorageKey = userData?.id ? `mentiq_ai_chat_${userData.id}` : 'mentiq_ai_chat';
    const [selectedMentor, setSelectedMentor] = useState(null);
    const [bookingMode, setBookingMode] = useState(false);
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
    const [newMessage, setNewMessage] = useState('');
    const [sending, setSending] = useState(false);
    const [chatError, setChatError] = useState('');
    const chatHistoryRef = React.useRef(null);

    useEffect(() => {
        try {
            sessionStorage.setItem(aiChatStorageKey, JSON.stringify(aiChatHistory.slice(-40)));
        } catch {
            // Ignore sessionStorage quota issues
        }
    }, [aiChatHistory, aiChatStorageKey]);

    // Auto-scroll chat
    useEffect(() => {
        if (chatHistoryRef.current) {
            chatHistoryRef.current.scrollTop = chatHistoryRef.current.scrollHeight;
        }
    }, [chatHistory, chatMode]);

    // Generate upcoming 7 days for the premium date selector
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
                isToday: i === 0
            });
        }
        return days;
    };

    const timeSlots = [
        "09:00 AM", "10:00 AM", "11:30 AM",
        "02:00 PM", "03:30 PM", "05:00 PM", "07:00 PM"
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
                    const mappedTeachers = teacherRows.map(t => ({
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
                        subject: t.subject
                    }));
                    setMentors(mappedTeachers);
                }
            } catch (error) {
                console.error("Error fetching data:", error);
            } finally {
                setLoading(false);
            }
        };

        fetchData();
    }, [isTeacher]);

    const handleBookSession = (mentor) => {
        setSelectedMentor(mentor);
        setBookingMode(true);
    };

    const handleConfirmBooking = async (e) => {
        e.preventDefault();
        try {
            const response = await api.post('students/book-session/', {
                teacher: selectedMentor.id,
                date: date,
                time: time,
                topic: topic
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
            setBookings(prev => prev.map(b => b.id === bookingId ? { ...b, status: 'confirmed' } : b));
            setStatusBanner({ type: 'success', text: 'Session confirmed. Student has been notified.' });
        } catch (err) {
            setStatusBanner({ type: 'error', text: extractApiError(err, 'Unable to confirm session right now.') });
        }
    };

    const handleOpenChat = async (mentor) => {
        setSelectedMentor(mentor);
        setChatError('');
        setChatMode(true);

        if (mentor.isAI) {
            setChatHistory(
                aiChatHistory.length > 0
                    ? aiChatHistory
                    : [{
                        id: 'ai-welcome',
                        sender: mentor.id,
                        message: "Hi! I'm MentiQ AI Mentor. Ask me anything about your courses, concepts, or code!",
                        created_at: new Date().toISOString(),
                    }]
            );
            return;
        }

        try {
            const response = await api.get(`students/messages/history/${mentor.id}/`);
            setChatHistory(extractList(response));
        } catch (error) {
            console.error("Error fetching chat history:", error);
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

        if (selectedMentor.isAI) {
            const userMsg = {
                id: `user-${Date.now()}`,
                sender: 'me',
                message: trimmed,
                created_at: new Date().toISOString(),
            };
            const baseHistory = [...chatHistory, userMsg];
            setChatHistory(baseHistory);
            setAiChatHistory(baseHistory);
            setNewMessage('');

            try {
                const res = await api.post('ai/ask/', { query: trimmed, scope: 'global' });
                const answer = res.data?.answer || 'I could not generate a response right now.';
                const aiMsg = {
                    id: `ai-${Date.now()}`,
                    sender: selectedMentor.id,
                    message: answer,
                    created_at: new Date().toISOString(),
                };
                setChatHistory(prev => {
                    const updated = [...prev, aiMsg];
                    setAiChatHistory(updated);
                    return updated;
                });
            } catch (error) {
                console.error("Error asking AI mentor:", error);
                setChatError(extractApiError(error, 'Failed to reach AI Mentor. Please try again.'));
            } finally {
                setSending(false);
            }
            return;
        }

        try {
            const response = await api.post('students/messages/send/', {
                receiver: selectedMentor.id,
                message: trimmed
            });
            if (response.data && response.data.success) {
                setChatHistory(prev => [...prev, response.data.data]);
                setNewMessage('');
            }
        } catch (error) {
            console.error("Error sending message:", error);
            setChatError(extractApiError(error, 'Failed to send message. Please try again.'));
        } finally {
            setSending(false);
        }
    };


    return (
        <div className="doubts-page-wrapper slide-up">
            <div className="page-header">
                <div className="header-info">
                    <h1 className="premium-title">{isTeacher ? "Student Doubt Requests" : "Doubts & Support"}</h1>
                    <p className="premium-subtitle">
                        {isTeacher
                            ? "Review and manage your upcoming 1:1 sessions with students who need guidance."
                            : "Connect with our expert mentors or get instant help from our 24/7 AI Assistant."}
                    </p>
                </div>
            </div>

            {statusBanner.text && (
                <div style={{ marginBottom: '1.25rem', padding: '0.85rem 1.2rem', borderRadius: '12px', background: statusBanner.type === 'error' ? 'rgba(239, 68, 68, 0.12)' : 'rgba(16, 185, 129, 0.12)', color: statusBanner.type === 'error' ? '#fca5a5' : '#6ee7b7', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>{statusBanner.text}</span>
                    <button onClick={() => setStatusBanner({ type: '', text: '' })} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}>✕</button>
                </div>
            )}

            <div className="mentors-grid">
                {loading ? (
                    <div className="mentors-loading">
                        <Loader2 className="spinner" size={32} color="#a855f7" />
                        <p>{isTeacher ? "Loading your schedule..." : "Finding your instructors..."}</p>
                    </div>
                ) : isTeacher ? (
                    bookings.length === 0 ? (
                        <div className="mentors-loading">
                            <CheckCircle2 size={48} color="#22c55e" />
                            <p>You're all caught up! No pending doubt requests.</p>
                        </div>
                    ) : (
                        bookings.map(booking => (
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
                                            <span className="status-badge" style={{
                                                background: booking.status === 'confirmed' ? 'rgba(34, 197, 94, 0.1)' : 'rgba(168, 85, 247, 0.1)',
                                                color: booking.status === 'confirmed' ? '#22c55e' : '#a855f7',
                                                padding: '2px 8px',
                                                borderRadius: '12px',
                                                fontSize: '0.75rem'
                                            }}>
                                                {booking.status}
                                            </span>
                                        </div>
                                        <div className="mentor-phone-chip">
                                            <MessageSquare size={14} className="phone-icon" />
                                            {booking.student_email}
                                        </div>
                                    </div>
                                </div>

                                <div className="mentor-expertise" style={{ marginTop: '1rem', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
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
                                        <button className="action-btn primary-action-btn" onClick={() => window.open('https://meet.google.com/new', '_blank', 'noopener,noreferrer')}>
                                            <Video size={18} /> Start Meeting
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))
                    )
                ) : (
                    mentors.map(mentor => (
                        <div key={mentor.id} className={`mentor-card ${mentor.isAI ? 'ai-mentor-card' : ''}`}>

                            <div className="mentor-header">
                                <div className="mentor-avatar-container">
                                    <img src={mentor.image} alt={mentor.name} className={`mentor-avatar ${mentor.isAI ? 'ai-avatar-img' : ''}`} />
                                    {mentor.isOnline && <div className="online-indicator"></div>}
                                </div>
                                <div className="mentor-info">
                                    <h3 className="mentor-name">{mentor.name}</h3>
                                    <div className="mentor-role-row">
                                        <span className="mentor-subject">{mentor.subject}</span>
                                        <span className="mentor-divider">•</span>
                                        <span className="mentor-role">{mentor.role}</span>
                                    </div>
                                    {mentor.phone_number && (
                                        <div className="mentor-phone-chip">
                                            <svg className="phone-icon" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                                            </svg>
                                            {mentor.phone_number}
                                        </div>
                                    )}
                                    <div className="mentor-stats">
                                        <span className="rating"><span className="star">★</span> {mentor.rating}</span>
                                        <span className="reviews">({mentor.reviews} sessions)</span>
                                    </div>
                                </div>
                            </div>

                            <div className="mentor-expertise">
                                {mentor.expertise.map((tag, idx) => (
                                    <span key={idx} className="expertise-tag">{tag}</span>
                                ))}
                            </div>

                            <div className="mentor-availability">
                                <Clock size={16} /> <span>{mentor.availability}</span>
                            </div>

                            <div className="mentor-actions">
                                {mentor.isAI ? (
                                    <>
                                        <button className="action-btn chat-btn" onClick={() => handleOpenChat(mentor)}>
                                            <MessageSquare size={18} /> CHAT NOW
                                        </button>
                                        <button className="action-btn primary-action-btn" onClick={() => setStatusBanner({ type: 'info', text: 'Live AI voice calls are available on the mobile app; use Chat Now here for instant help.' })}>
                                            <Video size={18} /> AI VOICE INFO
                                        </button>
                                    </>
                                ) : (
                                    <>
                                        <button className="action-btn chat-btn" onClick={() => handleOpenChat(mentor)}>
                                            <MessageSquare size={18} /> DROP A MESSAGE
                                        </button>
                                        <button className="action-btn primary-action-btn" onClick={() => handleBookSession(mentor)}>
                                            <Calendar size={18} /> BOOK 1:1 SESSION
                                        </button>
                                    </>
                                )}
                            </div>
                        </div>
                    ))
                )}
            </div>
            {/* Messaging Modal */}
            {chatMode && selectedMentor && (
                <div className="chat-modal-overlay fadeIn">
                    <div className="chat-modal slide-up">
                        <div className="chat-modal-header">
                            <div className="mentor-header">
                                <div className="mentor-avatar-container">
                                    <img src={selectedMentor.image} alt={selectedMentor.name} className="mentor-avatar small" />
                                    {selectedMentor.isOnline && <div className="online-indicator-header"></div>}
                                </div>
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
                                            {msg.sender !== selectedMentor.id && (
                                                <span className="read-receipt">
                                                    <svg className="check read" viewBox="0 0 24 24" fill="currentColor">
                                                        <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z"/>
                                                    </svg>
                                                    <svg className="check read" viewBox="0 0 24 24" fill="currentColor">
                                                        <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z"/>
                                                    </svg>
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                ))
                            )}
                            {sending && (
                                <div className="typing-indicator">
                                    <div className="typing-dot"></div>
                                    <div className="typing-dot"></div>
                                    <div className="typing-dot"></div>
                                </div>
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
                                onChange={e => setNewMessage(e.target.value)}
                                disabled={sending}
                            />
                            <button type="submit" className="send-btn" disabled={sending || !newMessage.trim()}>
                                {sending ? <Loader2 className="spinner" size={18} /> : "Send"}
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
                                <img src={selectedMentor.image} alt={selectedMentor.name} className="mentor-avatar small" />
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
                                <textarea placeholder="Briefly describe your doubt or topic..." required rows="4" value={topic} onChange={e => setTopic(e.target.value)}></textarea>
                            </div>

                            <button type="submit" className="confirm-booking-btn">Confirm Booking</button>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
