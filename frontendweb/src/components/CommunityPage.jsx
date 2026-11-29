import React, { useState, useMemo } from 'react';
import {
    PenSquare,
    ThumbsUp,
    MessageSquare,
    ChevronDown,
    ChevronUp,
    ArrowRight,
    Users,
    Send,
    X,
    Check,
} from 'lucide-react';
import './CommunityPage.css';

const INITIAL_POSTS = [
    {
        id: 'post-1',
        author: 'Priya Sharma',
        initials: 'PS',
        tone: 'amber',
        timeAgo: '2h ago',
        content: 'What are the best resources for DSA?',
        group: 'DSA & Algorithms Squad',
        likes: 24,
        liked: false,
        replies: [
            { id: 'r-1', author: 'Aarav Mehta', text: 'Striver A2Z sheet + NeetCode 150 worked great for me!' },
        ],
    },
    {
        id: 'post-2',
        author: 'Rohit Singh',
        initials: 'RS',
        tone: 'gold',
        timeAgo: '3h ago',
        content: 'Anyone facing issues with the assignment?',
        group: 'Python Data Pioneers',
        likes: 18,
        liked: false,
        replies: [
            { id: 'r-2', author: 'Sneha Verma', text: 'Check the regression notebook hints in Module 2!' },
        ],
    },
];

const STUDY_GROUPS = [
    { id: 'grp-1', name: 'DSA & Algorithms Squad', members: 142, topic: 'Daily LeetCode & interview prep' },
    { id: 'grp-2', name: 'AI & ML Builders', members: 98, topic: 'Model training, LLMs, and projects' },
    { id: 'grp-3', name: 'Full-Stack Web Devs', members: 116, topic: 'React, Next.js, Django REST & APIs' },
    { id: 'grp-4', name: 'Python Data Pioneers', members: 84, topic: 'NumPy, Pandas & data visualization' },
];

export function CommunityPage({ userData }) {
    const [activeTab, setActiveTab] = useState('discussions');
    const [posts, setPosts] = useState(() => {
        try {
            const raw = localStorage.getItem('mentiq_community_posts');
            return raw ? JSON.parse(raw) : INITIAL_POSTS;
        } catch {
            return INITIAL_POSTS;
        }
    });
    const [joinedGroups, setJoinedGroups] = useState(() => {
        try {
            const raw = localStorage.getItem('mentiq_joined_groups');
            return raw ? JSON.parse(raw) : ['grp-1'];
        } catch {
            return ['grp-1'];
        }
    });

    const [openReplyId, setOpenReplyId] = useState(null);
    const [replyDrafts, setReplyDrafts] = useState({});
    const [isNewPostOpen, setIsNewPostOpen] = useState(false);
    const [newPostText, setNewPostText] = useState('');
    const [newPostGroup, setNewPostGroup] = useState('DSA & Algorithms Squad');

    const savePosts = (updater) => {
        setPosts((prev) => {
            const next = typeof updater === 'function' ? updater(prev) : updater;
            try {
                localStorage.setItem('mentiq_community_posts', JSON.stringify(next));
            } catch {
                // ignore storage errors
            }
            return next;
        });
    };

    const toggleLike = (postId) => {
        savePosts((prev) =>
            prev.map((p) =>
                p.id === postId
                    ? { ...p, liked: !p.liked, likes: p.liked ? Math.max(0, p.likes - 1) : p.likes + 1 }
                    : p
            )
        );
    };

    const handleAddReply = (e, postId) => {
        e.preventDefault();
        const text = (replyDrafts[postId] || '').trim();
        if (!text) return;
        const authorName = userData?.name || 'Aditya Singhal';
        savePosts((prev) =>
            prev.map((p) =>
                p.id === postId
                    ? {
                          ...p,
                          replies: [...(p.replies || []), { id: `r-${Date.now()}`, author: authorName, text }],
                      }
                    : p
            )
        );
        setReplyDrafts((prev) => ({ ...prev, [postId]: '' }));
    };

    const handleCreatePost = (e) => {
        e.preventDefault();
        const text = newPostText.trim();
        if (!text) return;
        const authorName = userData?.name || 'Aditya Singhal';
        const initials = authorName
            .split(' ')
            .map((part) => part[0])
            .join('')
            .slice(0, 2)
            .toUpperCase();
        const created = {
            id: `post-${Date.now()}`,
            author: authorName,
            initials: initials || 'AS',
            tone: 'indigo',
            timeAgo: 'Just now',
            content: text,
            group: newPostGroup,
            likes: 0,
            liked: false,
            replies: [],
        };
        savePosts((prev) => [created, ...prev]);
        setNewPostText('');
        setIsNewPostOpen(false);
        setActiveTab('discussions');
    };

    const toggleJoinGroup = (groupId) => {
        setJoinedGroups((prev) => {
            const next = prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId];
            try {
                localStorage.setItem('mentiq_joined_groups', JSON.stringify(next));
            } catch {
                // ignore storage errors
            }
            return next;
        });
    };

    const visiblePosts = useMemo(() => {
        if (activeTab === 'trending') {
            return [...posts].sort((a, b) => b.likes + (b.replies?.length || 0) - (a.likes + (a.replies?.length || 0)));
        }
        return posts;
    }, [posts, activeTab]);

    return (
        <div className="com-page fade-in">
            {/* Header Row */}
            <div className="com-header-row">
                <div>
                    <h1 className="com-title">Community</h1>
                    <p className="com-subtitle">Connect, Discuss and Grow Together</p>
                </div>

                <button type="button" className="com-new-post-btn" onClick={() => setIsNewPostOpen(true)}>
                    <PenSquare size={15} />
                    <span>New Post</span>
                </button>
            </div>

            {/* Main 2-Column Layout */}
            <div className="com-main-grid">
                <div className="com-left-col">
                    <div className="com-tabs" role="tablist" aria-label="Community views">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'discussions'}
                            className={`com-tab ${activeTab === 'discussions' ? 'active' : ''}`}
                            onClick={() => setActiveTab('discussions')}
                        >
                            Discussions
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'study_groups'}
                            className={`com-tab ${activeTab === 'study_groups' ? 'active' : ''}`}
                            onClick={() => setActiveTab('study_groups')}
                        >
                            Study Groups
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'trending'}
                            className={`com-tab ${activeTab === 'trending' ? 'active' : ''}`}
                            onClick={() => setActiveTab('trending')}
                        >
                            Trending
                        </button>
                    </div>

                    {activeTab === 'study_groups' ? (
                        <div className="com-groups-grid">
                            {STUDY_GROUPS.map((grp) => {
                                const joined = joinedGroups.includes(grp.id);
                                return (
                                    <div key={grp.id} className="com-group-card">
                                        <div className="com-group-head">
                                            <div className="com-group-icon">
                                                <Users size={18} />
                                            </div>
                                            <div>
                                                <h3>{grp.name}</h3>
                                                <span>{grp.members + (joined ? 1 : 0)} members</span>
                                            </div>
                                        </div>
                                        <p>{grp.topic}</p>
                                        <button
                                            type="button"
                                            className={`com-join-btn ${joined ? 'joined' : ''}`}
                                            onClick={() => toggleJoinGroup(grp.id)}
                                        >
                                            {joined ? <Check size={14} /> : null}
                                            <span>{joined ? 'Joined' : 'Join Group'}</span>
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="com-posts-list">
                            {visiblePosts.map((post) => {
                                const isReplyOpen = openReplyId === post.id;
                                return (
                                    <div key={post.id} className="com-post-card">
                                        <div className="com-post-head">
                                            <div className={`com-avatar ${post.tone}`}>{post.initials}</div>
                                            <div>
                                                <div className="com-author">{post.author}</div>
                                                <div className="com-time">{post.timeAgo}</div>
                                            </div>
                                        </div>

                                        <p className="com-post-text">{post.content}</p>

                                        <div className="com-post-foot">
                                            <div className="com-metrics">
                                                <button
                                                    type="button"
                                                    className={`com-metric-btn ${post.liked ? 'liked' : ''}`}
                                                    onClick={() => toggleLike(post.id)}
                                                >
                                                    <ThumbsUp size={15} />
                                                    <span>{post.likes}</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    className="com-metric-btn"
                                                    onClick={() => setOpenReplyId(isReplyOpen ? null : post.id)}
                                                >
                                                    <MessageSquare size={15} />
                                                    <span>{post.replies?.length || 0}</span>
                                                </button>
                                            </div>

                                            <button
                                                type="button"
                                                className="com-reply-pill"
                                                onClick={() => setOpenReplyId(isReplyOpen ? null : post.id)}
                                            >
                                                <span>Reply</span>
                                                {isReplyOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                            </button>
                                        </div>

                                        {isReplyOpen && (
                                            <div className="com-replies-box">
                                                {(post.replies || []).map((rep) => (
                                                    <div key={rep.id} className="com-reply-item">
                                                        <strong>{rep.author}:</strong> {rep.text}
                                                    </div>
                                                ))}
                                                <form className="com-reply-form" onSubmit={(e) => handleAddReply(e, post.id)}>
                                                    <input
                                                        type="text"
                                                        placeholder="Write a reply..."
                                                        value={replyDrafts[post.id] || ''}
                                                        onChange={(e) =>
                                                            setReplyDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
                                                        }
                                                    />
                                                    <button type="submit" aria-label="Post reply">
                                                        <Send size={14} />
                                                    </button>
                                                </form>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* Right Card: Join Study Groups */}
                <aside className="com-study-card">
                    <div>
                        <h2 className="com-study-title">Join Study Groups</h2>
                        <p className="com-study-sub">Find your learning group</p>
                    </div>

                    <div className="com-study-art" aria-hidden="true">
                        <div className="com-study-glow" />
                        <svg width="160" height="118" viewBox="0 0 160 118" fill="none">
                            <defs>
                                <linearGradient id="grpCenter" x1="80" y1="22" x2="80" y2="108" gradientUnits="userSpaceOnUse">
                                    <stop offset="0%" stopColor="#a5b4fc" />
                                    <stop offset="55%" stopColor="#6366f1" />
                                    <stop offset="100%" stopColor="#312e81" />
                                </linearGradient>
                                <linearGradient id="grpSide" x1="0" y1="36" x2="0" y2="104" gradientUnits="userSpaceOnUse">
                                    <stop offset="0%" stopColor="#818cf8" stopOpacity="0.82" />
                                    <stop offset="100%" stopColor="#1e1b4b" stopOpacity="0.78" />
                                </linearGradient>
                            </defs>
                            {/* Left Silhouette */}
                            <circle cx="38" cy="49" r="11" fill="url(#grpSide)" />
                            <path d="M16 96C16 78 26 68 38 68C50 68 58 78 58 96Z" fill="url(#grpSide)" />
                            {/* Right Silhouette */}
                            <circle cx="122" cy="49" r="11" fill="url(#grpSide)" />
                            <path d="M102 96C102 78 110 68 122 68C134 68 144 78 144 96Z" fill="url(#grpSide)" />
                            {/* Center Silhouette */}
                            <circle cx="80" cy="39" r="16" fill="url(#grpCenter)" />
                            <path d="M48 104C48 79 62 65 80 65C98 65 112 79 112 104Z" fill="url(#grpCenter)" />
                        </svg>
                    </div>

                    <button
                        type="button"
                        className="com-browse-groups-btn"
                        onClick={() => setActiveTab('study_groups')}
                    >
                        <span>Browse Groups</span>
                        <ArrowRight size={15} />
                    </button>
                </aside>
            </div>

            {/* New Post Modal */}
            {isNewPostOpen && (
                <div className="com-modal-overlay">
                    <div className="com-modal">
                        <div className="com-modal-head">
                            <h3>Create New Discussion Post</h3>
                            <button type="button" onClick={() => setIsNewPostOpen(false)} aria-label="Close modal">
                                <X size={16} />
                            </button>
                        </div>
                        <form onSubmit={handleCreatePost} className="com-modal-form">
                            <label>
                                Study Group Topic
                                <select value={newPostGroup} onChange={(e) => setNewPostGroup(e.target.value)}>
                                    {STUDY_GROUPS.map((g) => (
                                        <option key={g.id} value={g.name}>{g.name}</option>
                                    ))}
                                </select>
                            </label>
                            <label>
                                Your Question or Thought
                                <textarea
                                    rows="4"
                                    required
                                    placeholder="Ask a question, share resources, or discuss an assignment..."
                                    value={newPostText}
                                    onChange={(e) => setNewPostText(e.target.value)}
                                />
                            </label>
                            <div className="com-modal-actions">
                                <button type="button" className="com-cancel-btn" onClick={() => setIsNewPostOpen(false)}>
                                    Cancel
                                </button>
                                <button type="submit" className="com-new-post-btn">
                                    Publish Post
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
