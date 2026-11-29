import React, { useState, useEffect, useCallback } from 'react';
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
    Plus,
} from 'lucide-react';
import './CommunityPage.css';
import { communityAPI } from '../api';
import { extractList, extractApiError, hasFeatureAccess, isUpgradeRequiredError, getPlanName } from '../utils/helpers';
import { UpgradeLockCard } from './UpgradeLockCard';

const AVATAR_TONES = ['amber', 'gold', 'indigo', 'teal', 'purple'];

const getInitials = (name = 'User') =>
    name
        .split(' ')
        .map((part) => part[0])
        .join('')
        .slice(0, 2)
        .toUpperCase() || 'U';

const formatTimeAgo = (iso) => {
    if (!iso) return 'Just now';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Recent';
    const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
    if (diffSec < 60) return 'Just now';
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

export function CommunityPage({ userData, onUpgrade }) {
    const hasAccess = hasFeatureAccess(userData, 'community_access');
    const planName = getPlanName(userData);
    const [activeTab, setActiveTab] = useState('discussions');
    const [posts, setPosts] = useState([]);
    const [groups, setGroups] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState('');
    const [upgradeLocked, setUpgradeLocked] = useState(false);

    const [openReplyId, setOpenReplyId] = useState(null);
    const [replyDrafts, setReplyDrafts] = useState({});
    const [isNewPostOpen, setIsNewPostOpen] = useState(false);
    const [newPostText, setNewPostText] = useState('');
    const [newPostGroupId, setNewPostGroupId] = useState('');
    const [isSubmittingPost, setIsSubmittingPost] = useState(false);

    const [isNewGroupOpen, setIsNewGroupOpen] = useState(false);
    const [newGroupName, setNewGroupName] = useState('');
    const [newGroupTopic, setNewGroupTopic] = useState('');
    const [isSubmittingGroup, setIsSubmittingGroup] = useState(false);

    const fetchCommunityData = useCallback(async (tab = activeTab) => {
        if (!hasAccess) {
            setUpgradeLocked(true);
            setPosts([]);
            setGroups([]);
            setIsLoading(false);
            return;
        }
        setIsLoading(true);
        setErrorMsg('');
        setUpgradeLocked(false);
        try {
            const postTab = tab === 'trending' ? 'trending' : 'discussions';
            const [postsRes, groupsRes] = await Promise.all([
                communityAPI.getPosts(postTab),
                communityAPI.getGroups(),
            ]);
            setPosts(extractList(postsRes));
            setGroups(extractList(groupsRes));
        } catch (err) {
            console.error('Error loading community:', err);
            if (isUpgradeRequiredError(err)) {
                setUpgradeLocked(true);
            } else {
                setErrorMsg(extractApiError(err, 'Failed to load community feed.'));
            }
        } finally {
            setIsLoading(false);
        }
    }, [activeTab, hasAccess]);

    useEffect(() => {
        fetchCommunityData(activeTab);
    }, [activeTab, fetchCommunityData]);

    const toggleLike = async (postId) => {
        try {
            const res = await communityAPI.toggleLike(postId);
            const { liked_by_me, likes_count } = res.data?.data || {};
            setPosts((prev) =>
                prev.map((p) =>
                    p.id === postId
                        ? {
                              ...p,
                              liked_by_me: typeof liked_by_me === 'boolean' ? liked_by_me : !p.liked_by_me,
                              likes_count: typeof likes_count === 'number' ? likes_count : p.likes_count,
                          }
                        : p
                )
            );
        } catch (err) {
            setErrorMsg(extractApiError(err, 'Could not update like.'));
        }
    };

    const handleAddReply = async (e, postId) => {
        e.preventDefault();
        const content = (replyDrafts[postId] || '').trim();
        if (!content) return;
        try {
            const res = await communityAPI.addReply(postId, content);
            const createdReply = res.data?.data;
            if (createdReply) {
                setPosts((prev) =>
                    prev.map((p) =>
                        p.id === postId ? { ...p, replies: [...(p.replies || []), createdReply] } : p
                    )
                );
            }
            setReplyDrafts((prev) => ({ ...prev, [postId]: '' }));
        } catch (err) {
            setErrorMsg(extractApiError(err, 'Failed to post reply.'));
        }
    };

    const handleCreatePost = async (e) => {
        e.preventDefault();
        const content = newPostText.trim();
        if (!content || isSubmittingPost) return;
        setIsSubmittingPost(true);
        setErrorMsg('');
        try {
            const payload = { content };
            if (newPostGroupId) {
                payload.group = newPostGroupId;
            }
            const res = await communityAPI.createPost(payload);
            const created = res.data?.data;
            if (created) {
                setPosts((prev) => [created, ...prev]);
            }
            setNewPostText('');
            setNewPostGroupId('');
            setIsNewPostOpen(false);
            setActiveTab('discussions');
        } catch (err) {
            setErrorMsg(extractApiError(err, 'Failed to publish post.'));
        } finally {
            setIsSubmittingPost(false);
        }
    };

    const handleCreateGroup = async (e) => {
        e.preventDefault();
        const name = newGroupName.trim();
        if (!name || isSubmittingGroup) return;
        setIsSubmittingGroup(true);
        setErrorMsg('');
        try {
            const res = await communityAPI.createGroup({
                name,
                topic: newGroupTopic.trim(),
            });
            const created = res.data?.data;
            if (created) {
                setGroups((prev) => [...prev, created]);
            }
            setNewGroupName('');
            setNewGroupTopic('');
            setIsNewGroupOpen(false);
            setActiveTab('study_groups');
        } catch (err) {
            setErrorMsg(extractApiError(err, 'Failed to create study group.'));
        } finally {
            setIsSubmittingGroup(false);
        }
    };

    const toggleJoinGroup = async (groupId) => {
        try {
            const res = await communityAPI.toggleJoinGroup(groupId);
            const { is_member, member_count } = res.data?.data || {};
            setGroups((prev) =>
                prev.map((g) =>
                    g.id === groupId
                        ? {
                              ...g,
                              is_member: typeof is_member === 'boolean' ? is_member : !g.is_member,
                              member_count: typeof member_count === 'number' ? member_count : g.member_count,
                          }
                        : g
                )
            );
        } catch (err) {
            setErrorMsg(extractApiError(err, 'Could not update group membership.'));
        }
    };

    if (!hasAccess || upgradeLocked) {
        return (
            <div className="com-page fade-in">
                <div className="com-header-row">
                    <div>
                        <h1 className="com-title">Community</h1>
                        <p className="com-subtitle">Connect, Discuss and Grow Together</p>
                    </div>
                </div>

                <UpgradeLockCard
                    title="Community & Study Groups Require a Paid Plan"
                    description={`Your current plan (${planName}) includes course access only. Upgrade to MentiQ Starter, Pro, or Ultimate to join discussions and study groups.`}
                    requiredPlan="Starter, Pro, or Ultimate"
                    onUpgrade={onUpgrade}
                />
            </div>
        );
    }

    return (
        <div className="com-page fade-in">
            {/* Header Row */}
            <div className="com-header-row">
                <div>
                    <h1 className="com-title">Community</h1>
                    <p className="com-subtitle">Connect, Discuss and Grow Together</p>
                </div>

                <div style={{ display: 'flex', gap: '10px' }}>
                    {activeTab === 'study_groups' && (
                        <button
                            type="button"
                            className="com-cancel-btn"
                            onClick={() => setIsNewGroupOpen(true)}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                        >
                            <Plus size={15} />
                            <span>New Group</span>
                        </button>
                    )}
                    <button type="button" className="com-new-post-btn" onClick={() => setIsNewPostOpen(true)}>
                        <PenSquare size={15} />
                        <span>New Post</span>
                    </button>
                </div>
            </div>

            {errorMsg && (
                <div
                    role="alert"
                    style={{
                        marginBottom: '16px',
                        padding: '10px 14px',
                        borderRadius: '10px',
                        background: 'rgba(239,68,68,0.14)',
                        border: '1px solid rgba(239,68,68,0.35)',
                        color: '#fecaca',
                        fontSize: '0.88rem',
                    }}
                >
                    {errorMsg}
                </div>
            )}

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

                    {isLoading ? (
                        <div className="com-post-card" style={{ textAlign: 'center', padding: '36px 20px', color: '#94a3b8' }}>
                            Loading community feed...
                        </div>
                    ) : activeTab === 'study_groups' ? (
                        groups.length === 0 ? (
                            <div className="com-post-card" style={{ textAlign: 'center', padding: '36px 20px' }}>
                                <Users size={28} style={{ color: '#818cf8', marginBottom: '10px' }} />
                                <h3 style={{ margin: '0 0 6px', color: '#f8fafc', fontSize: '1.05rem' }}>
                                    No study groups yet
                                </h3>
                                <p style={{ margin: '0 0 16px', color: '#94a3b8', fontSize: '0.9rem' }}>
                                    Create the first study group to collaborate with peers.
                                </p>
                                <button
                                    type="button"
                                    className="com-new-post-btn"
                                    onClick={() => setIsNewGroupOpen(true)}
                                >
                                    <Plus size={15} />
                                    <span>Create Study Group</span>
                                </button>
                            </div>
                        ) : (
                            <div className="com-groups-grid">
                                {groups.map((grp) => {
                                    const joined = Boolean(grp.is_member);
                                    return (
                                        <div key={grp.id} className="com-group-card">
                                            <div className="com-group-head">
                                                <div className="com-group-icon">
                                                    <Users size={18} />
                                                </div>
                                                <div>
                                                    <h3>{grp.name}</h3>
                                                    <span>{grp.member_count ?? 0} members</span>
                                                </div>
                                            </div>
                                            <p>{grp.topic || 'Peer study discussions and resource sharing.'}</p>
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
                        )
                    ) : posts.length === 0 ? (
                        <div className="com-post-card" style={{ textAlign: 'center', padding: '36px 20px' }}>
                            <MessageSquare size={28} style={{ color: '#818cf8', marginBottom: '10px' }} />
                            <h3 style={{ margin: '0 0 6px', color: '#f8fafc', fontSize: '1.05rem' }}>
                                No discussions yet
                            </h3>
                            <p style={{ margin: '0 0 16px', color: '#94a3b8', fontSize: '0.9rem' }}>
                                Start the conversation by asking a question or sharing study tips.
                            </p>
                            <button type="button" className="com-new-post-btn" onClick={() => setIsNewPostOpen(true)}>
                                <PenSquare size={15} />
                                <span>Create First Post</span>
                            </button>
                        </div>
                    ) : (
                        <div className="com-posts-list">
                            {posts.map((post, idx) => {
                                const isReplyOpen = openReplyId === post.id;
                                const authorName = post.author_name || 'Learner';
                                const tone = AVATAR_TONES[idx % AVATAR_TONES.length];
                                const replies = post.replies || [];
                                return (
                                    <div key={post.id} className="com-post-card">
                                        <div className="com-post-head">
                                            <div className={`com-avatar ${tone}`}>{getInitials(authorName)}</div>
                                            <div>
                                                <div className="com-author">{authorName}</div>
                                                <div className="com-time">
                                                    {formatTimeAgo(post.created_at)}
                                                    {post.group_name ? ` • ${post.group_name}` : ''}
                                                </div>
                                            </div>
                                        </div>

                                        <p className="com-post-text">{post.content}</p>

                                        <div className="com-post-foot">
                                            <div className="com-metrics">
                                                <button
                                                    type="button"
                                                    className={`com-metric-btn ${post.liked_by_me ? 'liked' : ''}`}
                                                    onClick={() => toggleLike(post.id)}
                                                >
                                                    <ThumbsUp size={15} />
                                                    <span>{post.likes_count ?? 0}</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    className="com-metric-btn"
                                                    onClick={() => setOpenReplyId(isReplyOpen ? null : post.id)}
                                                >
                                                    <MessageSquare size={15} />
                                                    <span>{replies.length}</span>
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
                                                {replies.map((rep) => (
                                                    <div key={rep.id} className="com-reply-item">
                                                        <strong>{rep.author_name || 'Learner'}:</strong> {rep.content}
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
                            <circle cx="38" cy="49" r="11" fill="url(#grpSide)" />
                            <path d="M16 96C16 78 26 68 38 68C50 68 58 78 58 96Z" fill="url(#grpSide)" />
                            <circle cx="122" cy="49" r="11" fill="url(#grpSide)" />
                            <path d="M102 96C102 78 110 68 122 68C134 68 144 78 144 96Z" fill="url(#grpSide)" />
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
                                Study Group Topic (Optional)
                                <select value={newPostGroupId} onChange={(e) => setNewPostGroupId(e.target.value)}>
                                    <option value="">General Discussion</option>
                                    {groups.map((g) => (
                                        <option key={g.id} value={g.id}>{g.name}</option>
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
                                <button type="submit" className="com-new-post-btn" disabled={isSubmittingPost}>
                                    {isSubmittingPost ? 'Publishing...' : 'Publish Post'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* New Study Group Modal */}
            {isNewGroupOpen && (
                <div className="com-modal-overlay">
                    <div className="com-modal">
                        <div className="com-modal-head">
                            <h3>Create Study Group</h3>
                            <button type="button" onClick={() => setIsNewGroupOpen(false)} aria-label="Close modal">
                                <X size={16} />
                            </button>
                        </div>
                        <form onSubmit={handleCreateGroup} className="com-modal-form">
                            <label>
                                Group Name
                                <input
                                    type="text"
                                    required
                                    placeholder="e.g. DSA & Algorithms Squad"
                                    value={newGroupName}
                                    onChange={(e) => setNewGroupName(e.target.value)}
                                />
                            </label>
                            <label>
                                Focus Topic
                                <input
                                    type="text"
                                    placeholder="e.g. Daily coding problems & peer code reviews"
                                    value={newGroupTopic}
                                    onChange={(e) => setNewGroupTopic(e.target.value)}
                                />
                            </label>
                            <div className="com-modal-actions">
                                <button type="button" className="com-cancel-btn" onClick={() => setIsNewGroupOpen(false)}>
                                    Cancel
                                </button>
                                <button type="submit" className="com-new-post-btn" disabled={isSubmittingGroup}>
                                    {isSubmittingGroup ? 'Creating...' : 'Create Group'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
