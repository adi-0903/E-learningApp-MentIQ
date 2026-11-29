import React, { useState } from 'react';
import {
    Play,
    BarChart3,
    Trophy,
    Eye,
    EyeOff,
    Mail,
    Lock,
    User as UserIcon,
    ArrowRight,
    CheckCircle2,
    GraduationCap,
    Star,
} from 'lucide-react';
import './LoginPage.css';
import api from '../api.js';
import { extractApiError } from '../utils/helpers';

const HIGHLIGHTS = [
    {
        icon: <Play size={16} />,
        title: 'Expert-Led Courses',
        accent: 'blue',
    },
    {
        icon: <BarChart3 size={16} />,
        title: 'Track Your Progress',
        accent: 'indigo',
    },
    {
        icon: <Trophy size={16} />,
        title: 'Achieve Your Goals',
        accent: 'amber',
    },
];

export function LoginPage({ onBack }) {
    const [authMode, setAuthMode] = useState('login'); // 'login' | 'register'
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [rememberMe, setRememberMe] = useState(false);

    const [fullName, setFullName] = useState('');
    const [regEmail, setRegEmail] = useState('');
    const [regPassword, setRegPassword] = useState('');
    const [regConfirmPassword, setRegConfirmPassword] = useState('');
    const [showRegPassword, setShowRegPassword] = useState(false);
    const [showRegConfirm, setShowRegConfirm] = useState(false);

    const [loading, setLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');
    const [msg, setMsg] = useState('');
    const [forgotStep, setForgotStep] = useState(null); // 'identifier' | 'otp'
    const [forgotId, setForgotId] = useState('');
    const [otpCode, setOtpCode] = useState('');
    const [newPass, setNewPass] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [showNewPass, setShowNewPass] = useState(false);

    const switchMode = (mode) => {
        setErrorMsg('');
        setMsg('');
        setForgotStep(null);
        setAuthMode(mode);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setErrorMsg('');
        setMsg('');
        try {
            const response = await api.post('auth/login/', {
                email,
                password,
                remember_me: rememberMe,
            });
            const userData = response.data;
            if (userData?.user && userData?.access) {
                localStorage.setItem('accessToken', userData.access);
                if (userData.refresh) {
                    localStorage.setItem('refreshToken', userData.refresh);
                }
                onBack(userData.user);
            } else {
                setErrorMsg('Unexpected login response from server. Please try again.');
            }
        } catch (error) {
            if (error.response && error.response.data) {
                setErrorMsg(extractApiError(error, 'Invalid email or password. Please try again.'));
            } else if (error.code === 'ECONNABORTED') {
                setErrorMsg('Login timed out. Please check your connection and try again.');
            } else {
                setErrorMsg('Network error. Is the backend running?');
            }
        } finally {
            setLoading(false);
        }
    };

    const handleRegister = async (e) => {
        e.preventDefault();
        setErrorMsg('');
        setMsg('');

        if (fullName.trim().length < 2) {
            setErrorMsg('Please enter your full name (at least 2 characters).');
            return;
        }
        if (regPassword !== regConfirmPassword) {
            setErrorMsg('Passwords do not match.');
            return;
        }

        setLoading(true);
        try {
            const response = await api.post('auth/register/', {
                name: fullName.trim(),
                email: regEmail.trim(),
                password: regPassword,
                password_confirm: regConfirmPassword,
                role: 'student',
            });
            const payload = response.data?.data || response.data;
            if (payload?.user && payload?.tokens?.access) {
                localStorage.setItem('accessToken', payload.tokens.access);
                if (payload.tokens.refresh) {
                    localStorage.setItem('refreshToken', payload.tokens.refresh);
                }
                onBack(payload.user);
            } else {
                setMsg('Account created! Please sign in with your credentials.');
                setAuthMode('login');
            }
        } catch (error) {
            if (error.response && error.response.data) {
                setErrorMsg(extractApiError(error, 'Account creation failed. Please try again.'));
            } else {
                setErrorMsg('Network error. Is the backend running?');
            }
        } finally {
            setLoading(false);
        }
    };

    const handleForgotRequest = async (e) => {
        e.preventDefault();
        setLoading(true);
        setErrorMsg('');
        setMsg('');
        try {
            const res = await api.post('auth/forgot-password/request/', { identifier: forgotId });
            if (res.data && res.data.success) {
                setMsg(res.data.message);
                setForgotStep('otp');
            }
        } catch (error) {
            setErrorMsg(error.response?.data?.message || 'Failed to send OTP.');
        } finally {
            setLoading(false);
        }
    };

    const handleForgotVerify = async (e) => {
        e.preventDefault();
        setLoading(true);
        setErrorMsg('');
        setMsg('');
        try {
            const res = await api.post('auth/forgot-password/verify/', {
                identifier: forgotId,
                otp_code: otpCode,
                new_password: newPass,
            });
            if (res.data && res.data.success) {
                setMsg(res.data.message);
                setTimeout(() => {
                    setForgotStep(null);
                    setMsg('');
                }, 3000);
            }
        } catch (error) {
            setErrorMsg(error.response?.data?.message || 'Verification failed.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="immersive-auth">
            {/* Ambient layered gradient waves */}
            <div className="immersive-wave wave-top" />
            <div className="immersive-wave wave-bottom" />
            <div className="immersive-orb orb-violet" />
            <div className="immersive-orb orb-blue" />

            {/* Top Navigation Header */}
            <header className="immersive-topbar">
                <div className="immersive-brand">
                    <div className="immersive-logo-mark" aria-hidden="true">
                        <span>M</span>
                    </div>
                    <div className="immersive-brand-copy">
                        <span className="immersive-brand-title">MentiQ</span>
                        <span className="immersive-brand-sub">Learn • Practice • Grow</span>
                    </div>
                </div>

                <div className="immersive-tagline">
                    <span>Smarter Learning. Brighter Future.</span>
                    <span className="immersive-tagline-bar" />
                </div>
            </header>

            {/* Full-screen Split Content */}
            <div className="immersive-stage">
                {/* Left Hero Copy + Minimal Visual */}
                <section className="immersive-hero">
                    <h1 className="immersive-headline">
                        Learning
                        <br />
                        without{' '}
                        <span className="immersive-headline-accent">
                            Limits.
                            <svg className="headline-swoosh" viewBox="0 0 180 16" fill="none" aria-hidden="true">
                                <path
                                    d="M4 12C55 3 125 2 176 9"
                                    stroke="url(#swooshGrad)"
                                    strokeWidth="4"
                                    strokeLinecap="round"
                                />
                                <defs>
                                    <linearGradient id="swooshGrad" x1="0" y1="0" x2="180" y2="0" gradientUnits="userSpaceOnUse">
                                        <stop stopColor="#60a5fa" />
                                        <stop offset="1" stopColor="#c084fc" />
                                    </linearGradient>
                                </defs>
                            </svg>
                        </span>
                    </h1>

                    <p className="immersive-lead">
                        Personalized courses, interactive lessons and a smarter way to learn.
                    </p>

                    <ul className="immersive-features">
                        {HIGHLIGHTS.map((item) => (
                            <li className="immersive-feature-item" key={item.title}>
                                <span className={`immersive-feature-icon ${item.accent}`}>
                                    {item.icon}
                                </span>
                                <span>{item.title}</span>
                            </li>
                        ))}
                    </ul>

                    <div className="immersive-trust-pill">
                        <div className="trust-avatars" aria-hidden="true">
                            <span>A</span>
                            <span>R</span>
                            <span>K</span>
                            <span>S</span>
                        </div>
                        <div className="trust-copy">
                            <strong>Built for Learners Everywhere</strong>
                            <span className="trust-stars">
                                Worldwide <Star size={12} fill="#fbbf24" color="#fbbf24" />
                                <Star size={12} fill="#fbbf24" color="#fbbf24" />
                                <Star size={12} fill="#fbbf24" color="#fbbf24" />
                                <Star size={12} fill="#fbbf24" color="#fbbf24" />
                                <Star size={12} fill="#fbbf24" color="#fbbf24" />
                            </span>
                        </div>
                    </div>
                </section>

                {/* Right Crisp White Auth Card */}
                <section className="immersive-card-wrap">
                    <div className="immersive-card">
                        {!forgotStep && authMode === 'login' ? (
                            <div className="card-inner" key="login">
                                <div className="card-header">
                                    <h2>Welcome Back! <span aria-hidden="true">👋</span></h2>
                                    <p>Continue your learning journey</p>
                                </div>

                                <form className="card-form" onSubmit={handleSubmit}>
                                    {errorMsg && <div className="card-alert card-alert-error">{errorMsg}</div>}
                                    {msg && <div className="card-alert card-alert-success">{msg}</div>}

                                    <div className="card-input-group">
                                        <Mail size={18} className="card-input-icon" />
                                        <input
                                            type="text"
                                            placeholder="Email address or ID"
                                            required
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                        />
                                    </div>

                                    <div className="card-input-group">
                                        <Lock size={18} className="card-input-icon" />
                                        <input
                                            type={showPassword ? 'text' : 'password'}
                                            placeholder="Password"
                                            required
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                        />
                                        <button
                                            type="button"
                                            className="card-eye-btn"
                                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                                            onClick={() => setShowPassword(!showPassword)}
                                        >
                                            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                        </button>
                                    </div>

                                    <div className="card-row-between">
                                        <label className="card-checkbox">
                                            <input
                                                type="checkbox"
                                                checked={rememberMe}
                                                onChange={(e) => setRememberMe(e.target.checked)}
                                            />
                                            <span className="card-checkbox-box" />
                                            <span>Remember Me</span>
                                        </label>
                                        <a
                                            href="#forgot"
                                            className="card-text-link"
                                            onClick={(e) => {
                                                e.preventDefault();
                                                setErrorMsg('');
                                                setMsg('');
                                                setForgotStep('identifier');
                                            }}
                                        >
                                            Forgot Password?
                                        </a>
                                    </div>

                                    <button type="submit" className="card-primary-btn" disabled={loading}>
                                        <span>{loading ? 'Signing in...' : 'Sign In'}</span>
                                        <ArrowRight size={18} />
                                    </button>

                                    <div className="card-divider">
                                        <span>New to MentiQ?</span>
                                    </div>

                                    <div className="card-footer">
                                        Don&apos;t have an account?{' '}
                                        <a
                                            href="#register"
                                            className="card-text-link bold"
                                            onClick={(e) => {
                                                e.preventDefault();
                                                switchMode('register');
                                            }}
                                        >
                                            Create Student Account
                                        </a>
                                    </div>
                                </form>
                            </div>
                        ) : !forgotStep && authMode === 'register' ? (
                            <div className="card-inner" key="register">
                                <div className="card-header">
                                    <div className="card-role-pill">
                                        <GraduationCap size={14} />
                                        <span>Students only</span>
                                    </div>
                                    <h2>Join MentiQ</h2>
                                    <p>Create your free student account to start learning</p>
                                </div>

                                <form className="card-form" onSubmit={handleRegister}>
                                    {errorMsg && <div className="card-alert card-alert-error">{errorMsg}</div>}
                                    {msg && <div className="card-alert card-alert-success">{msg}</div>}

                                    <div className="card-input-group">
                                        <UserIcon size={18} className="card-input-icon" />
                                        <input
                                            type="text"
                                            placeholder="Full Name"
                                            required
                                            value={fullName}
                                            onChange={(e) => setFullName(e.target.value)}
                                        />
                                    </div>

                                    <div className="card-input-group">
                                        <Mail size={18} className="card-input-icon" />
                                        <input
                                            type="email"
                                            placeholder="Student Email Address"
                                            required
                                            value={regEmail}
                                            onChange={(e) => setRegEmail(e.target.value)}
                                        />
                                    </div>

                                    <div className="card-input-group">
                                        <Lock size={18} className="card-input-icon" />
                                        <input
                                            type={showRegPassword ? 'text' : 'password'}
                                            placeholder="Password"
                                            required
                                            value={regPassword}
                                            onChange={(e) => setRegPassword(e.target.value)}
                                        />
                                        <button
                                            type="button"
                                            className="card-eye-btn"
                                            aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                                            onClick={() => setShowRegPassword(!showRegPassword)}
                                        >
                                            {showRegPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                        </button>
                                    </div>

                                    <div className="card-input-group">
                                        <CheckCircle2 size={18} className="card-input-icon" />
                                        <input
                                            type={showRegConfirm ? 'text' : 'password'}
                                            placeholder="Confirm Password"
                                            required
                                            value={regConfirmPassword}
                                            onChange={(e) => setRegConfirmPassword(e.target.value)}
                                        />
                                        <button
                                            type="button"
                                            className="card-eye-btn"
                                            aria-label={showRegConfirm ? 'Hide password' : 'Show password'}
                                            onClick={() => setShowRegConfirm(!showRegConfirm)}
                                        >
                                            {showRegConfirm ? <EyeOff size={18} /> : <Eye size={18} />}
                                        </button>
                                    </div>

                                    <button type="submit" className="card-primary-btn" disabled={loading}>
                                        <span>{loading ? 'Creating Account...' : 'Create Student Account'}</span>
                                        <ArrowRight size={18} />
                                    </button>

                                    <div className="card-footer">
                                        Already have an account?{' '}
                                        <a
                                            href="#login"
                                            className="card-text-link bold"
                                            onClick={(e) => {
                                                e.preventDefault();
                                                switchMode('login');
                                            }}
                                        >
                                            Sign In
                                        </a>
                                    </div>
                                </form>
                            </div>
                        ) : forgotStep === 'identifier' ? (
                            <div className="card-inner" key="forgot-id">
                                <div className="card-header">
                                    <h2>Reset Password</h2>
                                    <p>Enter your email, phone, or ID to receive a 4-digit code</p>
                                </div>

                                <form className="card-form" onSubmit={handleForgotRequest}>
                                    {errorMsg && <div className="card-alert card-alert-error">{errorMsg}</div>}

                                    <div className="card-input-group">
                                        <Mail size={18} className="card-input-icon" />
                                        <input
                                            type="text"
                                            placeholder="Email, Phone, or ID"
                                            required
                                            value={forgotId}
                                            onChange={(e) => setForgotId(e.target.value)}
                                        />
                                    </div>

                                    <button type="submit" className="card-primary-btn" disabled={loading}>
                                        <span>{loading ? 'Sending...' : 'Send Code'}</span>
                                        <ArrowRight size={18} />
                                    </button>

                                    <div className="card-footer">
                                        <a
                                            href="#login"
                                            className="card-text-link bold"
                                            onClick={(e) => {
                                                e.preventDefault();
                                                switchMode('login');
                                            }}
                                        >
                                            Back to Sign In
                                        </a>
                                    </div>
                                </form>
                            </div>
                        ) : (
                            <div className="card-inner" key="forgot-otp">
                                <div className="card-header">
                                    <h2>Verify Code</h2>
                                    <p>Enter the 4-digit code sent to you and set a new password</p>
                                </div>

                                <form className="card-form" onSubmit={handleForgotVerify}>
                                    {errorMsg && <div className="card-alert card-alert-error">{errorMsg}</div>}
                                    {msg && <div className="card-alert card-alert-success">{msg}</div>}

                                    <div className="card-input-group">
                                        <CheckCircle2 size={18} className="card-input-icon" />
                                        <input
                                            type="text"
                                            placeholder="4-digit Code"
                                            required
                                            maxLength={4}
                                            value={otpCode}
                                            onChange={(e) => setOtpCode(e.target.value)}
                                        />
                                    </div>

                                    <div className="card-input-group">
                                        <Lock size={18} className="card-input-icon" />
                                        <input
                                            type={showNewPass ? 'text' : 'password'}
                                            placeholder="New Password"
                                            required
                                            value={newPass}
                                            onChange={(e) => setNewPass(e.target.value)}
                                        />
                                        <button
                                            type="button"
                                            className="card-eye-btn"
                                            aria-label={showNewPass ? 'Hide password' : 'Show password'}
                                            onClick={() => setShowNewPass(!showNewPass)}
                                        >
                                            {showNewPass ? <EyeOff size={18} /> : <Eye size={18} />}
                                        </button>
                                    </div>

                                    <button type="submit" className="card-primary-btn" disabled={loading}>
                                        <span>{loading ? 'Verifying...' : 'Reset Password'}</span>
                                        <ArrowRight size={18} />
                                    </button>

                                    <div className="card-footer">
                                        <a
                                            href="#identifier"
                                            className="card-text-link bold"
                                            onClick={(e) => {
                                                e.preventDefault();
                                                setErrorMsg('');
                                                setMsg('');
                                                setForgotStep('identifier');
                                            }}
                                        >
                                            Change Identifier
                                        </a>
                                    </div>
                                </form>
                            </div>
                        )}
                    </div>
                </section>
            </div>
        </div>
    );
}
