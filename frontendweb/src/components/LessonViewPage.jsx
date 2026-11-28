import React, { useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight, ArrowLeft, Edit3, Save, X, ExternalLink } from 'lucide-react';
import api from '../api';
import { isSafeHttpUrl, extractApiError } from '../utils/helpers';
import { useInteractionTracker } from '../hooks/useInteractionTracker';
import './LessonViewPage.css';

function getVideoEmbedInfo(rawUrl) {
    if (!isSafeHttpUrl(rawUrl)) return null;
    try {
        const parsed = new URL(rawUrl);
        const host = parsed.hostname.replace(/^www\./, '');
        if (host === 'youtube.com' || host === 'm.youtube.com') {
            const vid = parsed.searchParams.get('v');
            if (vid) return { type: 'iframe', src: `https://www.youtube.com/embed/${encodeURIComponent(vid)}` };
            if (parsed.pathname.startsWith('/embed/')) return { type: 'iframe', src: rawUrl };
        }
        if (host === 'youtu.be') {
            const vid = parsed.pathname.slice(1).split('/')[0];
            if (vid) return { type: 'iframe', src: `https://www.youtube.com/embed/${encodeURIComponent(vid)}` };
        }
        if (host === 'vimeo.com') {
            const vid = parsed.pathname.slice(1).split('/')[0];
            if (vid) return { type: 'iframe', src: `https://player.vimeo.com/video/${encodeURIComponent(vid)}` };
        }
        if (/\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(parsed.pathname)) {
            return { type: 'video', src: rawUrl };
        }
        return { type: 'link', src: rawUrl };
    } catch {
        return null;
    }
}

export function LessonViewPage({ lesson, onBack, onNext, onPrev, hasNext, hasPrev, userRole }) {
    const [isEditing, setIsEditing] = useState(false);
    const [currentLesson, setCurrentLesson] = useState(lesson);
    const [editForm, setEditForm] = useState({ title: '', content: '' });
    const [isSaving, setIsSaving] = useState(false);
    const [saveError, setSaveError] = useState('');

    useInteractionTracker({
        screen: 'lesson_view',
        lessonId: currentLesson?.id || '',
        courseId: currentLesson?.course || '',
        enabled: userRole === 'student' && Boolean(currentLesson?.id),
    });

    useEffect(() => {
        setCurrentLesson(lesson);
        setIsEditing(false);
        setSaveError('');
        const fetchFullLesson = async () => {
            try {
                const res = await api.get(`lessons/${lesson.id}/`);
                if (res.data?.success) {
                    setCurrentLesson(res.data.data);
                    setEditForm({
                        title: res.data.data.title || '',
                        content: res.data.data.content || ''
                    });
                }
            } catch (err) {
                console.error("Failed to fetch lesson detail:", err);
            }
        };

        if (lesson?.id) {
            fetchFullLesson();
        }
        window.scrollTo(0, 0);
    }, [lesson]);

    if (!currentLesson) return null;

    const handleSave = async () => {
        setIsSaving(true);
        setSaveError('');
        try {
            const res = await api.put(`lessons/${currentLesson.id}/`, editForm);
            if (res.data?.success) {
                setCurrentLesson(res.data.data);
                setIsEditing(false);
            }
        } catch (err) {
            console.error("Failed to update lesson:", err);
            setSaveError(extractApiError(err, 'Failed to save changes. Please try again.'));
        } finally {
            setIsSaving(false);
        }
    };

    const videoInfo = getVideoEmbedInfo(currentLesson.video_url);

    const contentParagraphs = (currentLesson.content || "No content available for this lesson.")
        .split('\n')
        .filter(p => p.trim() !== '');

    const isTeacher = userRole === 'teacher';

    return (
        <div className="lesson-view-container">
            <div className="progress-ley-line">
                <div className="progress-fill" style={{ width: `${((currentLesson.sequence_number || 1) / 5) * 100}%` }}></div>
            </div>

            {/* Top Navigation */}
            <nav className="lesson-top-nav">
                <button className="back-link" onClick={onBack}>
                    <ArrowLeft size={20} />
                    <span>BACK TO CURRICULUM</span>
                </button>
                
                <div className="lesson-progress-info">
                    <span className="lesson-meta">MODULE {currentLesson.sequence_number || 1} • {isEditing ? 'EDITING MODE' : 'LESSON ARCHIVE'}</span>
                    <div className="lesson-nav-title">{currentLesson.title}</div>
                </div>

                <div className="lesson-actions">
                    {isTeacher && (
                        !isEditing ? (
                            <button className="lesson-edit-trigger" onClick={() => setIsEditing(true)}>
                                <Edit3 size={18} />
                                <span>EDIT LESSON</span>
                            </button>
                        ) : (
                            <div className="edit-action-group">
                                <button className="lesson-save-btn" onClick={handleSave} disabled={isSaving}>
                                    <Save size={18} />
                                    <span>{isSaving ? 'SAVING...' : 'SAVE CHANGES'}</span>
                                </button>
                                <button className="lesson-cancel-btn" onClick={() => setIsEditing(false)}>
                                    <X size={18} />
                                </button>
                            </div>
                        )
                    )}
                </div>
            </nav>

            {/* Main Content Area */}
            <main className="lesson-main-content">
                {isEditing ? (
                    <div className="lesson-edit-form fade-in">
                        <div className="edit-field">
                            <label>Lesson Title</label>
                            <input 
                                type="text" 
                                value={editForm.title} 
                                onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                                placeholder="Enter lesson title..."
                            />
                        </div>
                        <div className="edit-field">
                            <label>Lesson Content (Markdown/Rich Text)</label>
                            <textarea 
                                value={editForm.content} 
                                onChange={(e) => setEditForm({ ...editForm, content: e.target.value })}
                                placeholder="Write your lesson content here..."
                                rows={20}
                            />
                        </div>
                    </div>
                ) : (
                    <>
                        <header className="lesson-header">
                            <h1 className="lesson-editorial-title">{currentLesson.title}</h1>
                        </header>

                        {saveError && (
                            <div style={{ marginBottom: '1rem', padding: '0.75rem 1rem', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.12)', color: '#fca5a5' }}>
                                {saveError}
                            </div>
                        )}

                        {videoInfo && (
                            <div style={{ marginBottom: '2rem', borderRadius: '16px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(0,0,0,0.35)' }}>
                                {videoInfo.type === 'iframe' && (
                                    <iframe
                                        src={videoInfo.src}
                                        title={currentLesson.title}
                                        style={{ width: '100%', aspectRatio: '16 / 9', border: 'none', display: 'block' }}
                                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                        allowFullScreen
                                    />
                                )}
                                {videoInfo.type === 'video' && (
                                    <video src={videoInfo.src} controls style={{ width: '100%', maxHeight: '480px', display: 'block' }} />
                                )}
                                {videoInfo.type === 'link' && (
                                    <div style={{ padding: '1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
                                        <span style={{ color: '#cbd5e1', fontSize: '0.95rem' }}>Video Lecture Resource</span>
                                        <a
                                            href={videoInfo.src}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: '#a5b4fc', fontWeight: 600, textDecoration: 'none' }}
                                        >
                                            Open Video <ExternalLink size={16} />
                                        </a>
                                    </div>
                                )}
                            </div>
                        )}

                        <article className="lesson-content-body">
                            {contentParagraphs.map((paragraph, i) => (
                                <React.Fragment key={i}>
                                    <p className="lesson-paragraph">{paragraph}</p>
                                    {i === 1 && <div className="lesson-section-divider" />}
                                </React.Fragment>
                            ))}
                        </article>
                    </>
                )}
            </main>

            {/* Bottom Navigation Controls */}
            {!isEditing && (
                <footer className="lesson-bottom-nav">
                    <button 
                        className="lesson-nav-btn btn-prev" 
                        onClick={onPrev}
                        disabled={!hasPrev}
                    >
                        <ChevronLeft size={20} />
                        <span>PREVIOUS</span>
                    </button>
                    
                    <button 
                        className="lesson-nav-btn btn-next" 
                        onClick={onNext}
                        disabled={!hasNext}
                    >
                        <span>NEXT LESSON</span>
                        <ChevronRight size={20} />
                    </button>
                </footer>
            )}
        </div>
    );
}
