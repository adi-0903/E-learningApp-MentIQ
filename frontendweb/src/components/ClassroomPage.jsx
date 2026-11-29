import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
    Calendar,
    ArrowRight,
    Bell,
    Check,
    Code2,
    BarChart3,
    BrainCircuit,
    Laptop,
    Palette,
    Briefcase,
    Radio,
    Clock,
    BadgeCheck,
    PlayCircle,
    Download,
    LayoutGrid,
    Plus,
} from 'lucide-react';
import './ClassroomPage.css';
import api, { API_URL } from '../api';
import { extractApiError, extractList, isSafeHttpUrl, toSafeUrl, hasFeatureAccess, isUpgradeRequiredError, getPlanName } from '../utils/helpers';
import { UpgradeLockCard } from './UpgradeLockCard';

const CATEGORIES = [
    { id: 'programming', title: 'Programming & Development', subtitle: 'Python, Java, C++', theme: 'blue', icon: Code2 },
    { id: 'data', title: 'Data Science & Analytics', subtitle: 'SQL, Pandas, BI', theme: 'teal', icon: BarChart3 },
    { id: 'ai', title: 'AI & Machine Learning', subtitle: 'LLMs, Neural Nets', theme: 'purple', icon: BrainCircuit },
    { id: 'web', title: 'Web Development', subtitle: 'React, Next.js, APIs', theme: 'indigo', icon: Laptop },
    { id: 'design', title: 'Design & Creativity', subtitle: 'UI/UX, Figma, 3D', theme: 'amber', icon: Palette },
    { id: 'career', title: 'Career & Growth', subtitle: 'Interviews, Prep', theme: 'cyan', icon: Briefcase },
];

const getClassThumbnail = (title = '') => {
    const t = title.toLowerCase();
    if (t.includes('ai') || t.includes('ml') || t.includes('machine') || t.includes('llm') || t.includes('brain')) {
        return '/course-thumb-ml.jpg';
    }
    if (t.includes('analytic') || t.includes('data') || t.includes('sql')) {
        return '/course-thumb-analytics.jpg';
    }
    if (t.includes('web') || t.includes('react') || t.includes('next') || t.includes('js')) {
        return '/course-thumb-web.jpg';
    }
    return '/course-thumb-python.jpg';
};

const formatScheduleLine = (iso) => {
    if (!iso) return 'Scheduled Soon';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Scheduled Soon';
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    const tomorrow = new Date(now);
    tomorrow.setDate(now.getDate() + 1);
    const isTomorrow = d.toDateString() === tomorrow.toDateString();
    const dayLabel = isToday
        ? 'Today'
        : isTomorrow
            ? 'Tomorrow'
            : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const timeLabel = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return `${dayLabel} • ${timeLabel}`;
};

export function ClassroomPage({ userRole, userData, onUpgrade }) {
    const hasLiveAccess = userRole === 'teacher' || hasFeatureAccess(userData, 'live_classes_access');
    const planName = getPlanName(userData);
    const [liveUpgradeLocked, setLiveUpgradeLocked] = useState(false);
    const [liveClasses, setLiveClasses] = useState([]);
    const [studentStats, setStudentStats] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isScheduling, setIsScheduling] = useState(false);
    const [joiningId, setJoiningId] = useState(null);
    const [statusBanner, setStatusBanner] = useState({ type: '', text: '' });
    const [selectedCategory, setSelectedCategory] = useState('all');
    const [remindedIds, setRemindedIds] = useState(() => {
        try {
            const raw = localStorage.getItem('mentiq_class_reminders');
            return raw ? JSON.parse(raw) : [];
        } catch {
            return [];
        }
    });

    // Scheduling states
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [newClassTitle, setNewClassTitle] = useState('');
    const [newClassDescription, setNewClassDescription] = useState('');
    const [newClassDate, setNewClassDate] = useState('');
    const [newClassTime, setNewClassTime] = useState('');
    const [selectedCourseId, setSelectedCourseId] = useState('');
    const [teacherCourses, setTeacherCourses] = useState([]);

    // Meeting & Recording states
    const [activeMeeting, setActiveMeeting] = useState(null);
    const [isRecording, setIsRecording] = useState(false);
    const [recordingTime, setRecordingTime] = useState(0);
    const [recordedChunkCount, setRecordedChunkCount] = useState(0);
    const [isUploading, setIsUploading] = useState(false);
    const mediaRecorderRef = useRef(null);
    const recordedChunksRef = useRef([]);
    const recordingTimerRef = useRef(null);
    const streamRef = useRef(null);
    const upcomingSectionRef = useRef(null);
    const recordingsSectionRef = useRef(null);
    const isRecordedOnlyMode = userRole !== 'teacher' && (!hasLiveAccess || liveUpgradeLocked);

    const fetchLiveClasses = async () => {
        setIsLoading(true);
        try {
            const res = await api.get('live-classes/');
            setLiveClasses(extractList(res));
            if (userRole === 'student') {
                try {
                    const dashRes = await api.get('students/dashboard/');
                    if (dashRes.data?.success) {
                        setStudentStats(dashRes.data.data);
                    }
                } catch {
                    // optional telemetry
                }
            }
        } catch (err) {
            console.error('Error fetching live classes:', err);
            setStatusBanner({ type: 'error', text: extractApiError(err, 'Failed to load live classes.') });
        } finally {
            setIsLoading(false);
        }
    };

    const fetchTeacherCourses = async () => {
        try {
            const res = await api.get('teachers/courses/');
            setTeacherCourses(extractList(res));
        } catch (err) {
            console.error('Error fetching courses', err);
        }
    };

    useEffect(() => {
        fetchLiveClasses();
    }, []);

    useEffect(() => {
        if (isModalOpen && userRole === 'teacher') {
            fetchTeacherCourses();
        }
    }, [isModalOpen, userRole]);

    useEffect(() => {
        return () => {
            if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
            if (streamRef.current) {
                streamRef.current.getTracks().forEach((t) => t.stop());
            }
        };
    }, []);

    const toggleReminder = (id) => {
        setRemindedIds((prev) => {
            const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
            localStorage.setItem('mentiq_class_reminders', JSON.stringify(next));
            return next;
        });
    };

    const handleActionClass = async (liveClassObj) => {
        if (userRole !== 'teacher' && !hasLiveAccess) {
            setLiveUpgradeLocked(true);
            return;
        }
        setJoiningId(liveClassObj.id);
        setLiveUpgradeLocked(false);
        try {
            const isTeacherStarting = userRole === 'teacher' && liveClassObj.status === 'scheduled';
            const endpoint = isTeacherStarting
                ? `live-classes/${liveClassObj.id}/start/`
                : `live-classes/${liveClassObj.id}/join/`;
            const res = await api.post(endpoint);
            if (res.data && res.data.success) {
                const { room_name, meeting_url } = res.data.data;
                if (!isSafeHttpUrl(meeting_url)) {
                    setStatusBanner({ type: 'error', text: 'Invalid meeting URL returned by server.' });
                    return;
                }
                setActiveMeeting({
                    id: liveClassObj.id,
                    roomName: room_name || liveClassObj.channel_name,
                    meetingUrl: meeting_url,
                    title: liveClassObj.title,
                });
                if (isTeacherStarting) {
                    fetchLiveClasses();
                }
            } else {
                setStatusBanner({ type: 'error', text: 'Could not process your request. Please try again later.' });
            }
        } catch (err) {
            console.error('Error connecting to live class:', err);
            if (isUpgradeRequiredError(err)) {
                setLiveUpgradeLocked(true);
            } else {
                setStatusBanner({ type: 'error', text: extractApiError(err, 'Failed to connect to class.') });
            }
        } finally {
            setJoiningId(null);
        }
    };

    const startRecording = async () => {
        try {
            const displayStream = await navigator.mediaDevices.getDisplayMedia({
                video: { displaySurface: 'browser', width: 1920, height: 1080 },
                audio: true,
            });

            let audioStream;
            try {
                audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            } catch {
                console.warn('Could not capture microphone audio, proceeding with display audio only.');
            }

            const tracks = [...displayStream.getVideoTracks()];
            let audioCtx = null;

            const hasDisplayAudio = displayStream.getAudioTracks().length > 0;
            const hasMicAudio = Boolean(audioStream && audioStream.getAudioTracks().length > 0);

            if (hasDisplayAudio && hasMicAudio && typeof AudioContext !== 'undefined') {
                audioCtx = new AudioContext();
                const dest = audioCtx.createMediaStreamDestination();
                audioCtx.createMediaStreamSource(new MediaStream(displayStream.getAudioTracks())).connect(dest);
                audioCtx.createMediaStreamSource(new MediaStream(audioStream.getAudioTracks())).connect(dest);
                tracks.push(...dest.stream.getAudioTracks());
            } else if (hasMicAudio) {
                tracks.push(...audioStream.getAudioTracks());
            } else if (hasDisplayAudio) {
                tracks.push(...displayStream.getAudioTracks());
            }

            const combinedStream = new MediaStream(tracks);
            streamRef.current = combinedStream;

            const preferredMime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
                .find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(m));
            const recorder = preferredMime
                ? new MediaRecorder(combinedStream, { mimeType: preferredMime })
                : new MediaRecorder(combinedStream);

            recordedChunksRef.current = [];
            setRecordedChunkCount(0);

            recorder.ondataavailable = (e) => {
                if (e.data.size > 0) {
                    recordedChunksRef.current.push(e.data);
                    setRecordedChunkCount(recordedChunksRef.current.length);
                }
            };

            recorder.onstop = () => {
                clearInterval(recordingTimerRef.current);
                combinedStream.getTracks().forEach((t) => t.stop());
                displayStream.getTracks().forEach((t) => t.stop());
                audioStream?.getTracks().forEach((t) => t.stop());
                audioCtx?.close().catch(() => {});
            };

            displayStream.getVideoTracks()[0].onended = () => {
                if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
                    stopRecording();
                }
            };

            recorder.start(1000);
            mediaRecorderRef.current = recorder;
            setIsRecording(true);
            setRecordingTime(0);
            recordingTimerRef.current = setInterval(() => {
                setRecordingTime((prev) => prev + 1);
            }, 1000);
        } catch (err) {
            console.error('Failed to start recording:', err);
            if (err.name !== 'NotAllowedError') {
                setStatusBanner({ type: 'error', text: 'Failed to start screen recording. Please allow screen sharing.' });
            }
        }
    };

    const stopRecording = () => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
            mediaRecorderRef.current.stop();
        }
        setIsRecording(false);
        clearInterval(recordingTimerRef.current);
    };

    const uploadRecording = async () => {
        if (recordedChunksRef.current.length === 0 || !activeMeeting) return;

        setIsUploading(true);
        setStatusBanner({ type: '', text: '' });
        try {
            const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
            const formData = new FormData();
            formData.append('recording', blob, `recording-${activeMeeting.roomName}.webm`);

            const res = await api.post(`live-classes/${activeMeeting.id}/upload-recording/`, formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
                timeout: 300000,
            });

            if (res.data && res.data.success) {
                setStatusBanner({ type: 'success', text: 'Recording uploaded successfully! Students can now access it.' });
                recordedChunksRef.current = [];
                setRecordedChunkCount(0);
            } else {
                setStatusBanner({ type: 'error', text: 'Failed to upload recording.' });
            }
        } catch (err) {
            console.error('Upload error:', err);
            setStatusBanner({ type: 'error', text: extractApiError(err, 'Failed to upload recording. You can try again.') });
        } finally {
            setIsUploading(false);
        }
    };

    const downloadRecording = () => {
        if (recordedChunksRef.current.length === 0) return;
        const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `recording-${activeMeeting?.roomName || 'class'}.webm`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const leaveMeeting = async () => {
        if (isRecording) stopRecording();
        if (userRole === 'teacher' && activeMeeting) {
            try {
                await api.post(`live-classes/${activeMeeting.id}/end/`);
            } catch (err) {
                console.error('Error ending class:', err);
            }
        }
        setActiveMeeting(null);
        fetchLiveClasses();
    };

    const formatTime = (secs) => {
        const m = String(Math.floor(secs / 60)).padStart(2, '0');
        const s = String(secs % 60).padStart(2, '0');
        return `${m}:${s}`;
    };

    const handleScheduleClass = async (e) => {
        e.preventDefault();
        setIsScheduling(true);
        setStatusBanner({ type: '', text: '' });
        try {
            const datetime = new Date(`${newClassDate}T${newClassTime}`).toISOString();
            const payload = {
                title: newClassTitle,
                description: newClassDescription,
                scheduled_at: datetime,
                max_participants: 100,
            };
            if (selectedCourseId) {
                payload.course = selectedCourseId;
            }
            const res = await api.post('live-classes/', payload);
            if (res.data && res.data.success) {
                setIsModalOpen(false);
                setNewClassTitle('');
                setNewClassDescription('');
                setNewClassDate('');
                setNewClassTime('');
                setSelectedCourseId('');
                setStatusBanner({ type: 'success', text: 'Live class scheduled successfully!' });
                fetchLiveClasses();
            }
        } catch (err) {
            console.error('Error creating live class:', err);
            setStatusBanner({ type: 'error', text: extractApiError(err, 'Failed to schedule class.') });
        } finally {
            setIsScheduling(false);
        }
    };

    const filteredClasses = useMemo(() => {
        if (selectedCategory === 'all') return liveClasses;
        const kwMap = {
            programming: ['python', 'java', 'c++', 'programming', 'code', 'algorithm'],
            data: ['data', 'analytics', 'sql', 'pandas', 'bi'],
            ai: ['ai', 'ml', 'machine', 'llm', 'neural', 'deep'],
            web: ['web', 'react', 'next', 'html', 'css', 'django', 'api'],
            design: ['design', 'ui', 'ux', 'figma'],
            career: ['career', 'interview', 'resume', 'growth'],
        };
        const keys = kwMap[selectedCategory] || [];
        return liveClasses.filter((c) => {
            const text = `${c.title || ''} ${c.description || ''}`.toLowerCase();
            return keys.some((k) => text.includes(k));
        });
    }, [liveClasses, selectedCategory]);

    const upcomingList = useMemo(
        () => (isRecordedOnlyMode ? [] : filteredClasses.filter((c) => c.status !== 'ended').slice(0, 3)),
        [filteredClasses, isRecordedOnlyMode]
    );

    const activeLiveSession = useMemo(() => {
        if (isRecordedOnlyMode) return null;
        const live = filteredClasses.find((c) => c.status === 'live' || c.status === 'ongoing');
        if (live) return live;
        return filteredClasses.find((c) => c.status === 'scheduled') || null;
    }, [filteredClasses, isRecordedOnlyMode]);

    const recentRecordings = useMemo(
        () => {
            const list = filteredClasses.filter((c) => c.recording_url || c.status === 'ended');
            return isRecordedOnlyMode ? list : list.slice(0, 3);
        },
        [filteredClasses, isRecordedOnlyMode]
    );

    const attendanceRate = Math.min(100, Math.max(0, Math.round(Number(studentStats?.attendance_percentage ?? 0))));
    const attendedCount = Number(studentStats?.total_lessons_completed ?? liveClasses.filter((c) => c.status === 'ended').length);
    const totalSessionsCount = liveClasses.length;

    // ─── MEETING VIEW (Embedded Jitsi) ─────────────────────────────
    if (activeMeeting) {
        return (
            <div className="classroom-wrapper fade-in" style={{ padding: 0 }}>
                <div className="meeting-toolbar">
                    <div className="meeting-toolbar-left">
                        <div className="meeting-live-dot"></div>
                        <span className="meeting-title">{activeMeeting.title}</span>
                    </div>
                    <div className="meeting-toolbar-center">
                        {isRecording && (
                            <div className="recording-indicator">
                                <span className="rec-dot"></span>
                                <span>REC {formatTime(recordingTime)}</span>
                            </div>
                        )}
                    </div>
                    <div className="meeting-toolbar-right">
                        {userRole === 'teacher' && !isRecording && recordedChunkCount === 0 && (
                            <button className="toolbar-btn rec-btn" onClick={startRecording}>
                                ⏺ Start Recording
                            </button>
                        )}
                        {isRecording && (
                            <button className="toolbar-btn stop-btn" onClick={stopRecording}>
                                ⏹ Stop Recording
                            </button>
                        )}
                        {!isRecording && recordedChunkCount > 0 && (
                            <>
                                <button className="toolbar-btn upload-btn" onClick={uploadRecording} disabled={isUploading}>
                                    {isUploading ? '⏳ Uploading...' : '☁ Upload to Platform'}
                                </button>
                                <button className="toolbar-btn download-btn" onClick={downloadRecording}>
                                    ⬇ Download
                                </button>
                            </>
                        )}
                        <button className="toolbar-btn leave-btn" onClick={leaveMeeting}>
                            ✕ Leave Meeting
                        </button>
                    </div>
                </div>

                {statusBanner.text && (
                    <div className={`lc-banner ${statusBanner.type}`}>
                        <span>{statusBanner.text}</span>
                        <button onClick={() => setStatusBanner({ type: '', text: '' })}>✕</button>
                    </div>
                )}
                <iframe
                    src={activeMeeting.meetingUrl}
                    className="jitsi-iframe"
                    allow="camera; microphone; fullscreen; display-capture; autoplay; clipboard-write"
                    allowFullScreen
                />
            </div>
        );
    }

    // ─── MAIN LIVE CLASSES VIEW ───────────────────────────────────
    return (
        <div className="lc-page fade-in">
            {statusBanner.text && (
                <div className={`lc-banner ${statusBanner.type}`}>
                    <span>{statusBanner.text}</span>
                    <button onClick={() => setStatusBanner({ type: '', text: '' })}>✕</button>
                </div>
            )}

            {isRecordedOnlyMode && (
                <UpgradeLockCard
                    compact
                    title="Recorded Lectures Included • Live Lectures Locked"
                    description={`Your current plan (${planName}) lets you watch recorded lectures only. Upgrade to MentiQ Pro or Ultimate to attend live interactive sessions.`}
                    requiredPlan="Pro or Ultimate"
                    ctaLabel="Upgrade to Pro"
                    onUpgrade={onUpgrade}
                    secondaryLabel="Watch Recordings"
                    onSecondaryAction={() => recordingsSectionRef.current?.scrollIntoView({ behavior: 'smooth' })}
                />
            )}

            {/* Top Row: Hero Banner + Upcoming Live Classes */}
            <div className="lc-top-grid">
                <div
                    className="lc-hero"
                    style={{ backgroundImage: 'url("/live-classes-hero.jpg")' }}
                >
                    <div className="lc-hero-overlay" />
                    <div className="lc-hero-content">
                        <span className="lc-live-badge">
                            <span className="lc-live-dot" />
                            <span>{isRecordedOnlyMode ? 'RECORDED LECTURES' : 'LIVE NOW'}</span>
                        </span>
                        <h1 className="lc-hero-title">
                            {isRecordedOnlyMode ? 'Recorded Lectures' : 'Live Classes'}
                            <span>
                                Learn from the <span className="lc-accent">Best!</span>
                            </span>
                        </h1>
                        <p className="lc-hero-sub">
                            {isRecordedOnlyMode
                                ? 'Revisit recorded sessions anytime. Live classes require MentiQ Pro or Ultimate.'
                                : 'Join interactive live sessions, ask questions and level up your skills.'}
                        </p>
                        <div className="lc-hero-actions">
                            <button
                                type="button"
                                className="lc-hero-cta"
                                onClick={() =>
                                    (isRecordedOnlyMode ? recordingsSectionRef : upcomingSectionRef).current?.scrollIntoView({ behavior: 'smooth' })
                                }
                            >
                                <span>{isRecordedOnlyMode ? 'Browse Recordings' : 'Explore Schedule'}</span>
                                <ArrowRight size={15} />
                            </button>
                            {userRole === 'teacher' && (
                                <button
                                    type="button"
                                    className="lc-schedule-btn"
                                    onClick={() => setIsModalOpen(true)}
                                >
                                    <Plus size={15} />
                                    <span>Schedule Class</span>
                                </button>
                            )}
                        </div>
                    </div>
                </div>

                <div className="lc-card lc-upcoming-card" ref={upcomingSectionRef}>
                    <div className="lc-card-head">
                        <div className="lc-card-head-title">
                            <Calendar size={17} className="lc-head-icon" />
                            <h2>Upcoming Live Classes</h2>
                        </div>
                        <button
                            type="button"
                            className="lc-link-btn"
                            onClick={() => (isRecordedOnlyMode ? onUpgrade?.() : setSelectedCategory('all'))}
                        >
                            <span>{isRecordedOnlyMode ? 'Unlock Live' : 'View All'}</span>
                            <ArrowRight size={13} />
                        </button>
                    </div>

                    {isRecordedOnlyMode ? (
                        <div className="lc-empty-box">
                            <p>Live lectures are locked on {planName}. You can watch recorded lectures below.</p>
                            {onUpgrade && (
                                <button type="button" className="lc-mini-purple-btn" onClick={onUpgrade}>
                                    Upgrade for Live Classes
                                </button>
                            )}
                        </div>
                    ) : isLoading ? (
                        <div className="lc-loading-inline">Syncing live schedule...</div>
                    ) : upcomingList.length === 0 ? (
                        <div className="lc-empty-box">
                            <p>No upcoming live sessions scheduled yet.</p>
                            {userRole === 'teacher' && (
                                <button
                                    type="button"
                                    className="lc-mini-purple-btn"
                                    onClick={() => setIsModalOpen(true)}
                                >
                                    Schedule First Class
                                </button>
                            )}
                        </div>
                    ) : (
                        <div className="lc-upcoming-list">
                            {upcomingList.map((item) => {
                                const isLive = item.status === 'live' || item.status === 'ongoing';
                                const canAction = isLive || (userRole === 'teacher' && item.status === 'scheduled');
                                const isReminded = remindedIds.includes(item.id);
                                return (
                                    <div key={item.id} className="lc-upcoming-row">
                                        <img
                                            src={getClassThumbnail(item.title)}
                                            alt={item.title}
                                            className="lc-row-thumb"
                                        />
                                        <div className="lc-row-info">
                                            <div className="lc-row-title">
                                                <span>{item.title}</span>
                                                {isLive && <span className="lc-green-dot" />}
                                            </div>
                                            <div className="lc-row-time">{formatScheduleLine(item.scheduled_at)}</div>
                                        </div>
                                        {canAction ? (
                                            <button
                                                type="button"
                                                className="lc-join-pill"
                                                disabled={joiningId === item.id}
                                                onClick={() => handleActionClass(item)}
                                            >
                                                {joiningId === item.id
                                                    ? 'Joining...'
                                                    : userRole === 'teacher' && item.status === 'scheduled'
                                                        ? 'Start Now'
                                                        : 'Join Now'}
                                            </button>
                                        ) : (
                                            <button
                                                type="button"
                                                className={`lc-reminder-pill ${isReminded ? 'active' : ''}`}
                                                onClick={() => toggleReminder(item.id)}
                                            >
                                                {isReminded ? <Check size={12} /> : <Bell size={12} />}
                                                <span>{isReminded ? 'Reminded' : 'Set Reminder'}</span>
                                            </button>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>

            {/* Middle Row: Browse by Category */}
            <div className="lc-category-section">
                <div className="lc-section-head">
                    <div className="lc-card-head-title">
                        <LayoutGrid size={17} className="lc-head-icon" />
                        <h2>Browse by Category</h2>
                    </div>
                    <button
                        type="button"
                        className="lc-link-btn"
                        onClick={() => setSelectedCategory('all')}
                    >
                        <span>View All Categories</span>
                        <ArrowRight size={13} />
                    </button>
                </div>

                <div className="lc-category-grid">
                    {CATEGORIES.map((cat) => {
                        const Icon = cat.icon;
                        const active = selectedCategory === cat.id;
                        return (
                            <button
                                key={cat.id}
                                type="button"
                                className={`lc-cat-card theme-${cat.theme} ${active ? 'active' : ''}`}
                                onClick={() => setSelectedCategory(active ? 'all' : cat.id)}
                            >
                                <div className="lc-cat-icon">
                                    <Icon size={20} />
                                </div>
                                <div className="lc-cat-title">{cat.title}</div>
                                <div className="lc-cat-footer">
                                    <span className="lc-cat-sub">{cat.subtitle}</span>
                                    <span className="lc-cat-arrow">
                                        <ArrowRight size={13} />
                                    </span>
                                </div>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Bottom Row: Live Now + My Live Class Stats + Recent Recordings */}
            <div className="lc-bottom-grid">
                {/* Live Now Featured Card */}
                <div className="lc-card lc-live-now-card">
                    <div className="lc-card-head">
                        <div className="lc-card-head-title">
                            <Radio size={17} className="lc-head-icon pink" />
                            <h2>Live Now</h2>
                        </div>
                        <span className="lc-live-status-pill">
                            <span className="lc-green-dot" />
                            <span>{activeLiveSession && (activeLiveSession.status === 'live' || activeLiveSession.status === 'ongoing') ? 'Live' : 'Next Up'}</span>
                        </span>
                    </div>

                    {isRecordedOnlyMode ? (
                        <div className="lc-empty-box">
                            <p>Live streaming sessions are reserved for MentiQ Pro &amp; Ultimate students.</p>
                        </div>
                    ) : activeLiveSession ? (
                        <div className="lc-featured-body">
                            <div className="lc-featured-main">
                                <div className="lc-featured-thumb">
                                    <img
                                        src={getClassThumbnail(activeLiveSession.title)}
                                        alt={activeLiveSession.title}
                                    />
                                    <span className="lc-thumb-live-tag">
                                        <span className="lc-live-dot" />
                                        <span>{activeLiveSession.status === 'live' || activeLiveSession.status === 'ongoing' ? 'LIVE' : 'SOON'}</span>
                                    </span>
                                </div>

                                <div className="lc-featured-details">
                                    <h3>{activeLiveSession.title}</h3>
                                    <div className="lc-mentor-line">
                                        <span className="lc-mentor-avatar">
                                            {(activeLiveSession.teacher_name || 'M')[0].toUpperCase()}
                                        </span>
                                        <span>by {activeLiveSession.teacher_name || 'Mentor'}</span>
                                        <BadgeCheck size={14} className="lc-verified" />
                                    </div>
                                    <div className="lc-time-line">
                                        <Clock size={13} />
                                        <span>{formatScheduleLine(activeLiveSession.scheduled_at)}</span>
                                    </div>
                                    <p className="lc-featured-desc">
                                        {activeLiveSession.description || 'Interactive live session with real-time Q&A and guided examples.'}
                                    </p>
                                </div>
                            </div>

                            <div className="lc-featured-footer">
                                <div className="lc-attending">
                                    <div className="lc-avatar-stack">
                                        <span>A</span>
                                        <span>R</span>
                                        <span>S</span>
                                        <span>K</span>
                                    </div>
                                    <span>{activeLiveSession.max_participants || 100} seats</span>
                                </div>

                                <button
                                    type="button"
                                    className="lc-join-live-btn"
                                    disabled={
                                        joiningId === activeLiveSession.id ||
                                        (!(activeLiveSession.status === 'live' || activeLiveSession.status === 'ongoing') &&
                                            !(userRole === 'teacher' && activeLiveSession.status === 'scheduled'))
                                    }
                                    onClick={() => handleActionClass(activeLiveSession)}
                                >
                                    <span>
                                        {joiningId === activeLiveSession.id
                                            ? 'Connecting...'
                                            : userRole === 'teacher' && activeLiveSession.status === 'scheduled'
                                                ? 'Start Live'
                                                : activeLiveSession.status === 'live' || activeLiveSession.status === 'ongoing'
                                                    ? 'Join Live'
                                                    : 'Scheduled'}
                                    </span>
                                    <ArrowRight size={14} />
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="lc-empty-box">
                            <p>No live session is currently active.</p>
                        </div>
                    )}
                </div>

                {/* My Live Class Stats */}
                <div className="lc-card lc-stats-card">
                    <div className="lc-card-head">
                        <div className="lc-card-head-title">
                            <BarChart3 size={17} className="lc-head-icon" />
                            <h2>My Live Class Stats</h2>
                        </div>
                        <button type="button" className="lc-link-btn" onClick={fetchLiveClasses}>
                            <span>Refresh</span>
                            <ArrowRight size={13} />
                        </button>
                    </div>

                    <div className="lc-rings-row">
                        <div className="lc-ring-item">
                            <div className="lc-ring teal" style={{ '--pct': attendanceRate }}>
                                <span>{attendanceRate}%</span>
                            </div>
                            <span className="lc-ring-label">Attendance Rate</span>
                        </div>

                        <div className="lc-ring-item">
                            <div className="lc-ring indigo" style={{ '--pct': Math.min(100, attendedCount * 10) }}>
                                <span>{attendedCount}</span>
                            </div>
                            <span className="lc-ring-label">Classes Attended</span>
                        </div>

                        <div className="lc-ring-item">
                            <div className="lc-ring gold" style={{ '--pct': Math.min(100, totalSessionsCount * 10) }}>
                                <span>{totalSessionsCount}</span>
                            </div>
                            <span className="lc-ring-label">Total Sessions</span>
                        </div>
                    </div>
                </div>

                {/* Recent Recordings */}
                <div className="lc-card lc-recordings-card" ref={recordingsSectionRef}>
                    <div className="lc-card-head">
                        <div className="lc-card-head-title">
                            <PlayCircle size={17} className="lc-head-icon" />
                            <h2>{isRecordedOnlyMode ? 'Recorded Lectures' : 'Recent Recordings'}</h2>
                        </div>
                        <button type="button" className="lc-link-btn" onClick={() => setSelectedCategory('all')}>
                            <span>View All</span>
                            <ArrowRight size={13} />
                        </button>
                    </div>

                    {recentRecordings.length === 0 ? (
                        <div className="lc-empty-box">
                            <p>No class recordings available yet.</p>
                        </div>
                    ) : (
                        <div className="lc-recordings-list">
                            {recentRecordings.map((rec) => {
                                const safeRecUrl = toSafeUrl(rec.recording_url, API_URL.split('/api/v1/')[0]);
                                return (
                                    <div key={rec.id} className="lc-recording-row">
                                        <img
                                            src={getClassThumbnail(rec.title)}
                                            alt={rec.title}
                                            className="lc-rec-thumb"
                                        />
                                        <div className="lc-rec-info">
                                            <div className="lc-rec-title">{rec.title}</div>
                                            <div className="lc-rec-meta">{formatScheduleLine(rec.scheduled_at)}</div>
                                        </div>
                                        {safeRecUrl ? (
                                            <a
                                                href={safeRecUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="lc-rec-dl"
                                                aria-label={`Open recording for ${rec.title}`}
                                            >
                                                <Download size={15} />
                                            </a>
                                        ) : (
                                            <span className="lc-rec-dl disabled">
                                                <Download size={15} />
                                            </span>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>

            {/* Schedule Class Modal (Teachers) */}
            {isModalOpen && (
                <div className="modal-overlay fade-in">
                    <div className="modal-content-premium">
                        <div className="modal-header">
                            <h2 className="modal-title">Schedule Class</h2>
                            <button className="modal-close" onClick={() => setIsModalOpen(false)}>&times;</button>
                        </div>

                        <form onSubmit={handleScheduleClass} className="modal-form">
                            <div className="premium-input-group">
                                <label className="input-label">Class Title</label>
                                <input
                                    type="text"
                                    className="premium-input"
                                    placeholder="e.g. Advanced System Design"
                                    required
                                    value={newClassTitle}
                                    onChange={(e) => setNewClassTitle(e.target.value)}
                                />
                            </div>

                            <div className="premium-input-group">
                                <label className="input-label">Link to Course (Optional)</label>
                                <select
                                    className="premium-input"
                                    value={selectedCourseId}
                                    onChange={(e) => setSelectedCourseId(e.target.value)}
                                >
                                    <option value="">-- Platform Wide Session --</option>
                                    {teacherCourses.map((c) => (
                                        <option key={c.id} value={c.id}>{c.title}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="premium-input-group">
                                <label className="input-label">Description</label>
                                <textarea
                                    className="premium-input"
                                    placeholder="What will be covered in this session?"
                                    rows="3"
                                    required
                                    value={newClassDescription}
                                    onChange={(e) => setNewClassDescription(e.target.value)}
                                ></textarea>
                            </div>

                            <div className="premium-date-time-wrapper">
                                <div className="premium-input-group" style={{ flex: 1 }}>
                                    <label className="input-label">Date</label>
                                    <input
                                        type="date"
                                        className="premium-input"
                                        required
                                        value={newClassDate}
                                        onChange={(e) => setNewClassDate(e.target.value)}
                                    />
                                </div>
                                <div className="premium-input-group" style={{ flex: 1 }}>
                                    <label className="input-label">Time</label>
                                    <input
                                        type="time"
                                        className="premium-input"
                                        required
                                        value={newClassTime}
                                        onChange={(e) => setNewClassTime(e.target.value)}
                                    />
                                </div>
                            </div>

                            <div className="modal-actions">
                                <button type="button" className="premium-cancel-btn" onClick={() => setIsModalOpen(false)}>CANCEL</button>
                                <button type="submit" className="premium-submit-btn" disabled={isScheduling}>
                                    {isScheduling ? 'SCHEDULING...' : 'SCHEDULE NOW'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
