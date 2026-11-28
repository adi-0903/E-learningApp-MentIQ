import React, { useState, useEffect } from 'react';
import { Users, BookOpen, Clock, Activity } from 'lucide-react';
import api from '../api';
import './TeacherStatsCard.css';

export function TeacherStatsCard() {
    const [stats, setStats] = useState(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        api.get('teachers/dashboard-stats/')
            .then(res => {
                if (res.data && res.data.success) {
                    setStats(res.data.data);
                }
            })
            .catch(err => {
                console.error("Error fetching teacher stats:", err);
                setStats({
                    total_students: 0,
                    active_courses: 0,
                    avg_attendance: 0,
                    pending_doubts: 0
                });
            })
            .finally(() => setIsLoading(false));
    }, []);

    if (isLoading) return <div className="teacher-stats-wrapper skeleton"></div>;

    const totalStudents = stats?.total_students || 0;
    const activeCourses = stats?.active_courses || 0;
    const avgAttendance = stats?.avg_attendance || 0;
    const pendingDoubts = stats?.pending_doubts || 0;

    const statItems = [
        { label: "Total Students", value: totalStudents, icon: <Users size={20} />, colorClass: "blue", change: totalStudents > 0 ? "Enrolled across courses" : "No enrollments yet" },
        { label: "Active Courses", value: activeCourses, icon: <BookOpen size={20} />, colorClass: "purple", change: activeCourses > 0 ? "Published & live" : "Create a course" },
        { label: "Avg Attendance", value: `${avgAttendance}%`, icon: <Activity size={20} />, colorClass: "green", change: avgAttendance >= 75 ? "Strong attendance" : avgAttendance > 0 ? "Needs follow-up" : "No sessions yet" },
        { label: "Pending Doubts", value: pendingDoubts, icon: <Clock size={20} />, colorClass: "orange", change: pendingDoubts > 0 ? "Requires attention" : "All caught up" }
    ];

    return (
        <div className="teacher-stats-wrapper slide-up">
            {statItems.map((item, idx) => (
                <div key={idx} className="teacher-stat-card" style={{ animationDelay: `${idx * 0.1}s` }}>
                    <div className="ts-header">
                        <div className={`ts-icon ${item.colorClass}`}>
                            {item.icon}
                        </div>
                        <span className="ts-label">{item.label}</span>
                    </div>
                    <div className="ts-body">
                        <div className="ts-value">{item.value}</div>
                        <div className="ts-change">{item.change}</div>
                    </div>
                </div>
            ))}
        </div>
    );
}
