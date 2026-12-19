/**
 * Faculty Course Mapping Module
 *
 * Tabs:
 *  1. Faculty Courses     — For each faculty, list all courses they handle
 *  2. Course → Faculty    — Search by course name/code to find the handling faculty
 *  3. Sections by Faculty — Which sections each faculty teaches
 *  4. Elective Slots      — Overview of PE/FE group slots and classrooms
 *
 * Author: Frontend Team
 */

import React, { useState, useEffect } from 'react';
import { Search } from 'lucide-react';
import { teacherAPI, courseAPI, teacherCourseMappingAPI, scheduleAPI, schedulerAPI } from '../services/api';
import SearchableSelect from '../components/SearchableSelect';

const ELECTIVE_COLORS = {
    PE: { bg: '#fce7f3', border: '#f472b6', text: '#be185d', badge: 'pe-badge' }, // Pink
    FREE: { bg: '#fef9c3', border: '#facc15', text: '#a16207', badge: 'fe-badge' }, // Yellow
};

function getElectiveStyle(elective_group) {
    if (!elective_group) return {};
    if (elective_group.includes('PE_')) return ELECTIVE_COLORS.PE;
    if (elective_group.includes('FREE_')) return ELECTIVE_COLORS.FREE;
    return {};
}

// ─── Helper Pill ─────────────────────────────────────────────────────────────
function ElectivePill({ group }) {
    if (!group) return null;
    if (group.includes('PE_')) return <span className="elective-badge pe-badge">PE</span>;
    if (group.includes('FREE_')) return <span className="elective-badge fe-badge">FE</span>;
    return null;
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function FacultyMapping() {
    const [activeTab, setActiveTab] = useState('faculty-courses');
    const [teachers, setTeachers] = useState([]);
    const [courses, setCourses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedFaculty, setSelectedFaculty] = useState('');
    const [schedules, setSchedules] = useState([]);
    const [selectedSchedule, setSelectedSchedule] = useState('');
    const [workloadMap, setWorkloadMap] = useState({});
    const [scheduledCoursesMap, setScheduledCoursesMap] = useState({});
    const [workloadLoading, setWorkloadLoading] = useState(false);

    const [mappings, setMappings] = useState([]);

    useEffect(() => {
        loadData();
    }, []);

    useEffect(() => {
        if (!selectedSchedule) {
            setWorkloadMap({});
            setScheduledCoursesMap({});
            return;
        }
        loadScheduleDetails(selectedSchedule);
    }, [selectedSchedule]);

    const loadScheduleDetails = async (scheduleId) => {
        setWorkloadLoading(true);
        try {
            const [workloadRes, entriesRes] = await Promise.all([
                schedulerAPI.getWorkload(scheduleId),
                scheduleAPI.getEntries(scheduleId).catch(() => ({ data: [] })),
            ]);

            const items = workloadRes.data?.results || workloadRes.data || [];
            const nextWorkload = {};
            items.forEach(item => {
                nextWorkload[item.teacher_id] = item;
            });
            setWorkloadMap(nextWorkload);

            const entries = entriesRes.data?.results || entriesRes.data || [];
            const byTeacher = {};
            entries.forEach(entry => {
                const tid = entry.teacher;
                if (!tid) return;
                if (!byTeacher[tid]) byTeacher[tid] = {};
                const cid = entry.course_code || entry.course;
                const sec = entry.section_name || entry.section || '';
                const key = `${cid}__${sec}`;
                if (!byTeacher[tid][key]) {
                    byTeacher[tid][key] = {
                        course_id: cid,
                        course_name: entry.course_name || cid,
                        section_name: sec,
                        elective_group: entry.elective_group,
                        slots: new Set(),
                    };
                }
                if (entry.timeslot) {
                    byTeacher[tid][key].slots.add(entry.timeslot);
                }
            });

            const nextCoursesMap = {};
            Object.entries(byTeacher).forEach(([tid, courseObj]) => {
                nextCoursesMap[tid] = Object.values(courseObj).map(c => ({
                    ...c,
                    hours: c.slots.size,
                }));
            });
            setScheduledCoursesMap(nextCoursesMap);
        } catch (err) {
            console.error('Error loading workload analytics:', err);
            setWorkloadMap({});
            setScheduledCoursesMap({});
        } finally {
            setWorkloadLoading(false);
        }
    };

    const loadData = async () => {
        setLoading(true);
        try {
            const [teachersRes, coursesRes, mappingsRes, schedulesRes] = await Promise.all([
                teacherAPI.getAll(),
                courseAPI.getAll(),
                teacherCourseMappingAPI.getAll(),
                scheduleAPI.getAll().catch(() => ({ data: [] })),
            ]);
            setTeachers(teachersRes.data?.results || teachersRes.data || []);
            setCourses(coursesRes.data?.results || coursesRes.data || []);
            setMappings(mappingsRes.data?.results || mappingsRes.data || []);

            const loadedSchedules = schedulesRes.data?.results || schedulesRes.data || [];
            setSchedules(loadedSchedules);
            if (loadedSchedules.length > 0) {
                setSelectedSchedule(loadedSchedules[0].schedule_id);
            }
        } catch (err) {
            console.error('Error loading faculty mapping data:', err);
        } finally {
            setLoading(false);
        }
    };

    const activeSchedule = schedules.find(s => String(s.schedule_id) === String(selectedSchedule));
    const hasWorkloadData = Boolean(selectedSchedule) && Object.keys(workloadMap).length > 0;

    // Filter teachers for display: when a schedule is selected and "All Faculty" is active,
    // match Analytics by showing only faculty scheduled in that schedule (no 0% unscheduled cards).
    const filteredTeachers = selectedFaculty
        ? teachers.filter(t => t.teacher_id === selectedFaculty)
        : hasWorkloadData
            ? teachers.filter(t => Boolean(workloadMap[t.teacher_id]))
            : teachers;

    // Course search results
    const lowerSearch = searchQuery.toLowerCase();
    const filteredCourses = courses.filter(c =>
        c.course_name?.toLowerCase().includes(lowerSearch) ||
        c.course_id?.toLowerCase().includes(lowerSearch)
    );

    // Group courses by elective group
    const electiveGroups = {};
    courses.filter(c => c.is_elective && c.elective_group).forEach(c => {
        if (!electiveGroups[c.elective_group]) electiveGroups[c.elective_group] = [];
        electiveGroups[c.elective_group].push(c);
    });

    const TABS = [
        { id: 'faculty-courses', label: 'Faculty Courses', desc: 'All courses per faculty' },
        { id: 'course-lookup', label: 'Course Lookup', desc: 'Find faculty by course' },
        { id: 'section-handling', label: 'Sections by Faculty', desc: 'Which sections each faculty covers' },
        { id: 'elective-slots', label: 'Elective Slots', desc: 'PE/FE group overview' },
    ];

    return (
        <div className="fade-in">
            <div className="page-header">
                <h1 className="page-title">Faculty Course Mapping</h1>
                <p className="page-description">
                    Explore course assignments, elective groupings, and faculty workload distribution
                </p>
            </div>

            {/* Tab Navigation */}
            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
                {TABS.map(tab => (
                    <button
                        key={tab.id}
                        onClick={() => setActiveTab(tab.id)}
                        style={{
                            padding: '0.6rem 1.2rem',
                            borderRadius: '0.75rem',
                            border: activeTab === tab.id ? 'none' : '1px solid var(--border)',
                            background: activeTab === tab.id
                                ? 'linear-gradient(135deg, var(--primary), var(--primary-dark))'
                                : 'var(--card-bg)',
                            color: activeTab === tab.id ? '#fff' : 'var(--text-primary)',
                            fontWeight: 600,
                            fontSize: '0.875rem',
                            cursor: 'pointer',
                            boxShadow: activeTab === tab.id ? '0 4px 12px rgba(164, 18, 63, 0.3)' : 'none',
                            transition: 'all 0.2s ease',
                        }}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>

            {loading ? (
                <div className="loading">
                    <div className="spinner" />
                    <p>Loading faculty mappings...</p>
                </div>
            ) : (
                <>
                    {/* ── Tab 1: Faculty Courses ─────────────────────────────────────── */}
                    {activeTab === 'faculty-courses' && (
                        <div>
                            <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.25rem', flexWrap: 'wrap', alignItems: 'center' }}>
                                <div className="filter-group">
                                    <label className="filter-label">Schedule (Workload Score)</label>
                                    <SearchableSelect
                                        value={selectedSchedule}
                                        onChange={val => setSelectedSchedule(val)}
                                        emptyLabel="-- Select Schedule --"
                                        placeholder="Search schedule..."
                                        options={schedules.map(s => ({
                                            value: s.schedule_id,
                                            label: `${s.name} (${s.year ? `Year ${s.year}` : 'All Years'}, ${s.semester})`
                                        }))}
                                        style={{ minWidth: '280px' }}
                                    />
                                </div>
                                <div className="filter-group">
                                    <label className="filter-label">Filter by Faculty</label>
                                    <SearchableSelect
                                        value={selectedFaculty}
                                        onChange={val => setSelectedFaculty(val)}
                                        emptyLabel="All Faculty"
                                        placeholder="Search faculty..."
                                        options={teachers.map(t => ({ value: t.teacher_id, label: `${t.teacher_name} (${t.teacher_id})` }))}
                                        style={{ minWidth: '260px' }}
                                    />
                                </div>
                            </div>

                            <div style={{ display: 'grid', gap: '1rem', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))' }}>
                                {filteredTeachers.map(teacher => {
                                    const scheduledCourses = scheduledCoursesMap[teacher.teacher_id] || [];
                                    // When no schedule is selected, fall back to static TeacherCourseMapping rows
                                    const teacherMappings = mappings.filter(m => m.teacher === teacher.teacher_id || m.teacher?.teacher_id === teacher.teacher_id);
                                    const displayCourses = selectedSchedule
                                        ? scheduledCourses
                                        : teacherMappings.map(m => {
                                            const cId = m.course?.course_id || m.course;
                                            const cData = courses.find(c => c.course_id === cId);
                                            return {
                                                course_id: cData?.course_id || cId,
                                                course_name: cData?.course_name || 'Unknown',
                                                section_name: m.section_group || m.section || '',
                                                elective_group: cData?.elective_group,
                                                domain_name: m.domain_name,
                                                hours: null,
                                            };
                                        });
                                    const analyticsEntry = workloadMap[teacher.teacher_id];
                                    const limit = analyticsEntry?.max_hours ?? teacher.max_hours_per_week ?? 0;
                                    const scheduledHours = analyticsEntry?.total_hours ?? 0;
                                    const pct = analyticsEntry?.utilization ?? 0;

                                    // Deduplicate courses visually if needed, though showing section instances separates them clearly
                                    return (
                                        <div key={teacher.teacher_id} className="card" style={{ padding: '1.25rem', marginBottom: 0 }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
                                                <div style={{
                                                    width: 42, height: 42, borderRadius: '50%',
                                                    background: 'linear-gradient(135deg, var(--primary), var(--primary-dark))',
                                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                    color: '#fff', fontWeight: 800, fontSize: '1rem', flexShrink: 0
                                                }}>
                                                    {teacher.teacher_name?.charAt(0) || 'T'}
                                                </div>
                                                <div>
                                                    <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{teacher.teacher_name}</div>
                                                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                                        {teacher.teacher_id} · {teacher.department}
                                                    </div>
                                                </div>
                                                <div style={{ marginLeft: 'auto', textAlign: 'right', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                                    {(() => {
                                                        if (workloadLoading) {
                                                            return <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Loading...</span>;
                                                        }
                                                        const color = pct >= 100 ? 'var(--danger)' : (pct >= 75 ? 'var(--warning)' : 'var(--success)');
                                                        return (
                                                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                                                                <div style={{ fontWeight: 800, color: color, fontSize: '1.25rem', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                                                    {pct}% <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)' }}>({scheduledHours}/{limit}h)</span>
                                                                </div>
                                                                <div style={{ fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '0.05em', marginTop: '2px' }}>
                                                                    {selectedSchedule ? (analyticsEntry ? 'Scheduled Workload' : `Not in ${activeSchedule?.semester || 'this'} schedule`) : 'Select Schedule'}
                                                                </div>
                                                            </div>
                                                        );
                                                    })()}
                                                </div>
                                            </div>

                                            {displayCourses.length === 0 ? (
                                                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                                                    {selectedSchedule ? 'No courses scheduled in this timetable' : 'No courses currently mapped'}
                                                </p>
                                            ) : (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                                    {displayCourses.map((c, idx) => {
                                                        const style = getElectiveStyle(c.elective_group);
                                                        return (
                                                            <div key={idx} style={{
                                                                display: 'flex', alignItems: 'center', gap: '0.5rem',
                                                                padding: '0.4rem 0.6rem', borderRadius: '0.5rem', fontSize: '0.8rem',
                                                                background: style.bg || 'var(--bg-tertiary)',
                                                                borderLeft: `3px solid ${style.border || 'var(--primary)'}`,
                                                                color: style.text || 'var(--text-primary)',
                                                            }}>
                                                                <span style={{ fontWeight: 600 }}>{c.course_id}</span>
                                                                <span style={{ flex: 1 }}>{c.course_name}</span>

                                                                {c.section_name && (
                                                                    <span style={{ background: 'rgba(0,0,0,0.06)', padding: '2px 6px', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 600 }}>
                                                                        Sec {c.section_name}
                                                                    </span>
                                                                )}
                                                                {c.hours !== null && c.hours !== undefined && (
                                                                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                                                                        {c.hours}h
                                                                    </span>
                                                                )}
                                                                {c.domain_name && (
                                                                    <span style={{ fontSize: '0.7rem', color: style.text || 'grey' }}>
                                                                        {c.domain_name}
                                                                    </span>
                                                                )}

                                                                <ElectivePill group={c.elective_group} />
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* ── Tab 2: Course Lookup ───────────────────────────────────────── */}
                    {activeTab === 'course-lookup' && (
                        <div>
                            <div style={{ marginBottom: '1.25rem', position: 'relative', maxWidth: 480 }}>
                                <Search size={16} style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }} />
                                <input
                                    type="text"
                                    className="filter-select"
                                    placeholder="Search by course name or code..."
                                    value={searchQuery}
                                    onChange={e => setSearchQuery(e.target.value)}
                                    style={{ width: '100%', fontSize: '0.95rem', padding: '0.75rem 1rem 0.75rem 2.5rem' }}
                                />
                            </div>

                            <div className="table-container card" style={{ padding: 0, overflow: 'hidden' }}>
                                <table className="data-table">
                                    <thead>
                                        <tr>
                                            <th>Course ID</th>
                                            <th>Course Name</th>
                                            <th>Year / Sem</th>
                                            <th>Type</th>
                                            <th>Elective Group</th>
                                            <th>Weekly Slots</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredCourses.length === 0 ? (
                                            <tr>
                                                <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>
                                                    {searchQuery ? `No courses matching "${searchQuery}"` : 'No courses found'}
                                                </td>
                                            </tr>
                                        ) : filteredCourses.map(c => {
                                            const style = getElectiveStyle(c.elective_group);
                                            return (
                                                <tr key={c.course_id} style={c.is_elective ? { background: style.bg } : {}}>
                                                    <td style={{ fontWeight: 700, color: 'var(--primary)' }}>{c.course_id}</td>
                                                    <td>{c.course_name}</td>
                                                    <td>Year {c.year} · {c.semester?.toUpperCase()}</td>
                                                    <td>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                                            {c.is_lab && (
                                                                <span style={{
                                                                    backgroundColor: '#007bff',
                                                                    color: '#fff',
                                                                    padding: '2px 6px',
                                                                    borderRadius: '4px',
                                                                    fontSize: '0.65rem',
                                                                    fontWeight: 800,
                                                                    textTransform: 'uppercase'
                                                                }}>
                                                                    LAB
                                                                </span>
                                                            )}
                                                            {(() => {
                                                                if (c.is_project || c.course_name?.toLowerCase().includes('project phase')) {
                                                                    return <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--primary)', textTransform: 'uppercase' }}>Project</span>;
                                                                }
                                                                if (c.is_adm || c.course_id?.toUpperCase().includes('AVP')) {
                                                                    return <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#d97706', textTransform: 'uppercase' }}>AVP</span>;
                                                                }
                                                                if (c.is_elective) {
                                                                    const g = c.elective_group || '';
                                                                    if (g.includes('PE_')) return <span className="elective-badge pe-badge">PE</span>;
                                                                    if (g.includes('FREE_')) return <span className="elective-badge fe-badge">FE</span>;
                                                                    return <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Elective</span>;
                                                                }
                                                                return <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Core Course</span>;
                                                            })()}
                                                        </div>
                                                    </td>
                                                    <td style={{ fontSize: '0.8rem', color: style.text || 'var(--text-muted)' }}>
                                                        {c.elective_group || '—'}
                                                    </td>
                                                    <td style={{ fontWeight: 600, textAlign: 'center' }}>{c.weekly_slots}</td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* ── Tab 3: Sections by Faculty ─────────────────────────────────── */}
                    {activeTab === 'section-handling' && (
                        <div>
                            <div style={{ marginBottom: '1rem', position: 'relative', maxWidth: 360 }}>
                                <Search size={16} style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }} />
                                <input
                                    type="text"
                                    className="filter-select"
                                    placeholder="Search faculty name..."
                                    value={searchQuery}
                                    onChange={e => setSearchQuery(e.target.value)}
                                    style={{ width: '100%', padding: '0.65rem 1rem 0.65rem 2.5rem' }}
                                />
                            </div>

                            <div className="table-container card" style={{ padding: 0, overflow: 'hidden' }}>
                                <table className="data-table">
                                    <thead>
                                        <tr>
                                            <th>Faculty ID</th>
                                            <th>Faculty Name</th>
                                            <th>Department</th>
                                            <th>Max Hrs/Wk</th>
                                            <th>Qualification</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {teachers
                                            .filter(t =>
                                                !searchQuery ||
                                                t.teacher_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
                                                t.teacher_id?.toLowerCase().includes(searchQuery.toLowerCase())
                                            )
                                            .map(teacher => (
                                                <tr key={teacher.teacher_id}>
                                                    <td style={{ fontWeight: 700, color: 'var(--primary)', fontFamily: 'monospace' }}>
                                                        {teacher.teacher_id}
                                                    </td>
                                                    <td style={{ fontWeight: 600 }}>{teacher.teacher_name}</td>
                                                    <td style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
                                                        {teacher.department || '—'}
                                                    </td>
                                                    <td style={{ textAlign: 'center', fontWeight: 600 }}>
                                                        {teacher.max_hours_per_week ?? '—'}
                                                    </td>
                                                    <td style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
                                                        {teacher.qualification || '—'}
                                                    </td>
                                                </tr>
                                            ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* ── Tab 4: Elective Slots ──────────────────────────────────────── */}
                    {activeTab === 'elective-slots' && (
                        <div>
                            <div style={{
                                display: 'flex', gap: '1rem', marginBottom: '1.5rem', flexWrap: 'wrap',
                            }}>
                                <div style={{
                                    display: 'flex', alignItems: 'center', gap: '0.5rem',
                                    fontSize: '0.85rem', color: 'var(--text-secondary)',
                                    padding: '0.4rem 0.75rem', border: '1px solid var(--border)', borderRadius: '0.5rem',
                                    background: 'var(--card-bg)'
                                }}>
                                    <span style={{ width: 12, height: 12, borderRadius: 3, background: '#f59e0b', display: 'inline-block' }} />
                                    Professional Elective (PE)
                                </div>
                                <div style={{
                                    display: 'flex', alignItems: 'center', gap: '0.5rem',
                                    fontSize: '0.85rem', color: 'var(--text-secondary)',
                                    padding: '0.4rem 0.75rem', border: '1px solid var(--border)', borderRadius: '0.5rem',
                                    background: 'var(--card-bg)'
                                }}>
                                    <span style={{ width: 12, height: 12, borderRadius: 3, background: '#10b981', display: 'inline-block' }} />
                                    Free Elective (FE)
                                </div>
                            </div>

                            {Object.entries(electiveGroups).length === 0 ? (
                                <div className="alert alert-info">No elective groups found in the database.</div>
                            ) : (
                                <div style={{ display: 'grid', gap: '1.5rem', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))' }}>
                                    {Object.entries(electiveGroups).map(([groupName, groupCourses]) => {
                                        const isPE = groupName.includes('PE_');
                                        const isFE = groupName.includes('FREE_');
                                        const borderColor = isPE ? '#f472b6' : isFE ? '#eab308' : 'var(--primary)';
                                        const headerBg = isPE ? 'linear-gradient(135deg, #f472b6, #db2777)'
                                            : isFE ? 'linear-gradient(135deg, #facc15, #ca8a04)'
                                                : 'linear-gradient(135deg, var(--primary), var(--primary-dark))';

                                        return (
                                            <div key={groupName} className="card" style={{
                                                padding: 0, borderTop: `4px solid ${borderColor}`, marginBottom: 0, overflow: 'hidden'
                                            }}>
                                                <div style={{
                                                    background: headerBg, padding: '0.75rem 1.25rem',
                                                    color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'space-between'
                                                }}>
                                                    <div>
                                                        <div style={{ fontWeight: 800, fontSize: '1rem' }}>{groupName}</div>
                                                        <div style={{ fontSize: '0.75rem', opacity: 0.85 }}>
                                                            {groupCourses.length} course options
                                                        </div>
                                                    </div>
                                                    <div style={{
                                                        fontSize: '0.7rem', background: 'rgba(255,255,255,0.2)',
                                                        padding: '0.2rem 0.6rem', borderRadius: '0.5rem', fontWeight: 700
                                                    }}>
                                                        {isPE ? 'PE' : isFE ? 'FE' : 'ELECTIVE'}
                                                    </div>
                                                </div>

                                                <div style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                                    {groupCourses.map(c => (
                                                        <div key={c.course_id} style={{
                                                            display: 'flex', gap: '0.5rem', alignItems: 'center',
                                                            padding: '0.4rem 0.6rem', borderRadius: '0.5rem',
                                                            background: 'var(--bg-tertiary)', fontSize: '0.8rem',
                                                        }}>
                                                            <span style={{ fontWeight: 700, color: borderColor, minWidth: 80 }}>{c.course_id}</span>
                                                            <span style={{ flex: 1, color: 'var(--text-primary)' }}>{c.course_name}</span>
                                                            <span style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>
                                                                {c.weekly_slots} slots
                                                            </span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
