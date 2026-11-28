import React, { useState, useEffect, useRef, useCallback } from 'react';
import './NotificationsPage.css'; // Reusing premium layouts
import api from '../api';
import { extractApiError } from '../utils/helpers';
import { useInteractionTracker } from '../hooks/useInteractionTracker';

export function QuizTakingPage({ quizId, userRole, onBack, onComplete }) {
    const [quiz, setQuiz] = useState(null);
    const [questions, setQuestions] = useState([]);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [answers, setAnswers] = useState({});
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [submitError, setSubmitError] = useState('');
    const [confirmUnanswered, setConfirmUnanswered] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [timeLeft, setTimeLeft] = useState(0);
    const totalSecondsRef = useRef(0);
    const answersRef = useRef({});
    const timerRef = useRef(null);
    const questionStartRef = useRef(0);

    const tracker = useInteractionTracker({
        screen: 'quiz_taking',
        quizId: quizId || '',
        enabled: userRole === 'student' && Boolean(quizId),
    });

    useEffect(() => {
        questionStartRef.current = Date.now();
    }, [currentIndex]);

    useEffect(() => {
        answersRef.current = answers;
    }, [answers]);

    useEffect(() => {
        const fetchQuizData = async () => {
            setIsLoading(true);
            setLoadError('');
            try {
                const res = await api.get(`quizzes/${quizId}/`);

                if (res.data && res.data.success) {
                    const quizData = res.data.data;
                    setQuiz(quizData);
                    const durationMins = quizData.duration || quizData.time_limit || 30;
                    const totalSecs = durationMins * 60;
                    totalSecondsRef.current = totalSecs;
                    setTimeLeft(totalSecs);

                    const questionList = quizData.questions || [];
                    setQuestions(questionList);
                }
            } catch (err) {
                console.error("Error loading quiz:", err);
                setLoadError(extractApiError(err, 'Failed to load quiz.'));
            } finally {
                setIsLoading(false);
            }
        };

        if (quizId) fetchQuizData();

        return () => {
            if (timerRef.current) clearInterval(timerRef.current);
        };
    }, [quizId]);

    const submitAssessment = useCallback(async (isAuto = false) => {
        if (isSubmitting) return;
        const currentAnswers = answersRef.current;

        const unanswered = questions.length - Object.keys(currentAnswers).length;
        if (!isAuto && unanswered > 0 && !confirmUnanswered) {
            setConfirmUnanswered(true);
            return;
        }

        setConfirmUnanswered(false);
        setSubmitError('');
        setIsSubmitting(true);
        try {
            const elapsed = Math.max(0, totalSecondsRef.current - timeLeft);
            const res = await api.post(`quizzes/${quizId}/submit/`, {
                answers: currentAnswers,
                time_taken: elapsed,
            });
            if (res.data && res.data.success) {
                onComplete(res.data.data);
            }
        } catch (err) {
            console.error("Submission failed:", err);
            setSubmitError(extractApiError(err, 'Failed to submit quiz. Please check your connection.'));
        } finally {
            setIsSubmitting(false);
        }
    }, [confirmUnanswered, isSubmitting, onComplete, questions.length, quizId, timeLeft]);

    const submitRef = useRef(submitAssessment);
    useEffect(() => {
        submitRef.current = submitAssessment;
    }, [submitAssessment]);

    const isTimerActive = !isLoading && timeLeft > 0 && !isSubmitting;

    useEffect(() => {
        if (!isTimerActive) return undefined;

        timerRef.current = setInterval(() => {
            setTimeLeft(prev => {
                if (prev <= 1) {
                    clearInterval(timerRef.current);
                    setTimeout(() => submitRef.current(true), 0);
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);

        return () => {
            if (timerRef.current) clearInterval(timerRef.current);
        };
    }, [isTimerActive]);

    const formatTime = (seconds) => {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
    };

    const handleOptionSelect = useCallback((questionId, optionValue) => {
        setConfirmUnanswered(false);
        const alreadyAnswered = answersRef.current[questionId] !== undefined;
        tracker.trackQuizAnswer({
            timeSeconds: questionStartRef.current ? Math.round((Date.now() - questionStartRef.current) / 1000) : 0,
            changed: alreadyAnswered,
        });
        setAnswers(prev => ({ ...prev, [questionId]: optionValue }));
    }, [tracker]);

    if (isLoading) {
        return (
            <div className="premium-page-wrapper">
                <div className="loading-state">
                    <div className="premium-spinner"></div>
                    <p>Building your assessment environment...</p>
                </div>
            </div>
        );
    }

    if (questions.length === 0) {
        return (
            <div className="premium-page-wrapper">
                <div className="empty-state">
                    <h3>{loadError || 'No questions found for this quiz.'}</h3>
                    <button className="cyber-submit-btn" onClick={onBack}>GO BACK</button>
                </div>
            </div>
        );
    }

    const currentQuestion = questions[currentIndex];
    const progress = ((currentIndex + 1) / questions.length) * 100;

    return (
        <div className="premium-page-wrapper slide-up">
            <div className="quiz-header" style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '2rem',
                background: 'linear-gradient(90deg, #1e1b4b 0%, #312e81 100%)',
                padding: '1.5rem 2rem',
                borderRadius: '24px',
                border: '1px solid rgba(99, 102, 241, 0.2)'
            }}>
                <div>
                    <h2 style={{ color: 'white', margin: 0, fontSize: '1.5rem' }}>{quiz?.title}</h2>
                    <span style={{ color: 'rgba(255,255,255,0.6)', fontSize: '0.9rem' }}>Question {currentIndex + 1} of {questions.length}</span>
                </div>
                <div className="timer-badge" style={{
                    background: timeLeft < 60 ? 'rgba(239, 68, 68, 0.2)' : 'rgba(0,0,0,0.3)',
                    color: timeLeft < 60 ? '#ef4444' : 'white',
                    padding: '10px 20px',
                    borderRadius: '16px',
                    fontSize: '1.2rem',
                    fontWeight: '800',
                    border: timeLeft < 60 ? '1px solid #ef4444' : '1px solid rgba(255,255,255,0.1)',
                    fontFamily: 'monospace'
                }}>
                    {formatTime(timeLeft)}
                </div>
            </div>

            <div className="quiz-progress-track" style={{ height: '8px', background: 'rgba(255,255,255,0.05)', borderRadius: '4px', marginBottom: '3rem', overflow: 'hidden' }}>
                <div style={{ width: `${progress}%`, height: '100%', background: '#6366f1', transition: 'width 0.3s ease' }}></div>
            </div>

            <div className="quiz-content-area" style={{ maxWidth: '800px', margin: '0 auto' }}>
                <div className="card question-card" style={{ padding: '2.5rem', marginBottom: '2rem', background: 'rgba(255,255,255,0.02)', borderRadius: '32px' }}>
                    <h3 style={{ color: 'white', fontSize: '1.6rem', lineHeight: '1.4', fontWeight: '500' }}>
                        {currentQuestion.question_text || currentQuestion.questionText}
                    </h3>
                </div>

                <div className="options-grid" style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '1rem' }}>
                    {['a', 'b', 'c', 'd'].map(opt => {
                        const optText = currentQuestion[`option_${opt}`];
                        if (!optText) return null;

                        const label = optText;

                        const isSelected = answers[currentQuestion.id] === opt;

                        return (
                            <div
                                key={opt}
                                onClick={() => handleOptionSelect(currentQuestion.id, opt)}
                                style={{
                                    padding: '1.5rem',
                                    background: isSelected ? 'rgba(99, 102, 241, 0.1)' : 'rgba(255,255,255,0.03)',
                                    borderRadius: '20px',
                                    border: isSelected ? '2px solid #6366f1' : '2px solid rgba(255,255,255,0.05)',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '1rem',
                                    transition: 'all 0.2s ease'
                                }}
                            >
                                <div style={{
                                    width: '32px',
                                    height: '32px',
                                    borderRadius: '8px',
                                    background: isSelected ? '#6366f1' : 'rgba(255,255,255,0.1)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    color: 'white',
                                    fontWeight: 'bold',
                                    textTransform: 'uppercase'
                                }}>
                                    {opt}
                                </div>
                                <span style={{ color: isSelected ? 'white' : '#94a3b8', fontSize: '1.1rem' }}>{label}</span>
                            </div>
                        );
                    })}
                </div>

                {submitError && (
                    <div style={{ marginTop: '1.5rem', padding: '0.85rem 1.2rem', borderRadius: '12px', background: 'rgba(239, 68, 68, 0.12)', border: '1px solid rgba(239, 68, 68, 0.35)', color: '#fca5a5' }}>
                        {submitError}
                    </div>
                )}

                {confirmUnanswered && (
                    <div style={{ marginTop: '1.5rem', padding: '1rem 1.25rem', borderRadius: '14px', background: 'rgba(245, 158, 11, 0.12)', border: '1px solid rgba(245, 158, 11, 0.35)', color: '#fde68a', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                        <span>You have {questions.length - Object.keys(answers).length} unanswered question(s). Submit anyway?</span>
                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                            <button type="button" onClick={() => setConfirmUnanswered(false)} style={{ padding: '6px 14px', borderRadius: '8px', background: 'rgba(255,255,255,0.08)', color: 'white', border: 'none', cursor: 'pointer' }}>Cancel</button>
                            <button type="button" onClick={() => submitAssessment(true)} style={{ padding: '6px 14px', borderRadius: '8px', background: '#6366f1', color: 'white', border: 'none', fontWeight: 600, cursor: 'pointer' }}>Confirm Submit</button>
                        </div>
                    </div>
                )}

                <div className="quiz-footer" style={{ display: 'flex', justifyContent: 'space-between', marginTop: '4rem', paddingBottom: '4rem' }}>
                    <button
                        onClick={() => setCurrentIndex(prev => Math.max(0, prev - 1))}
                        disabled={currentIndex === 0}
                        style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', opacity: currentIndex === 0 ? 0.3 : 1 }}
                    >
                        PREVIOUS QUESTION
                    </button>

                    {currentIndex === questions.length - 1 ? (
                        <button
                            className="cyber-submit-btn"
                            onClick={() => submitAssessment(false)}
                            disabled={isSubmitting}
                        >
                            {isSubmitting ? 'TRANSMITTING...' : 'SUBMIT ASSESSMENT'}
                        </button>
                    ) : (
                        <button
                            className="cyber-submit-btn"
                            onClick={() => setCurrentIndex(prev => Math.min(questions.length - 1, prev + 1))}
                        >
                            NEXT QUESTION
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}
