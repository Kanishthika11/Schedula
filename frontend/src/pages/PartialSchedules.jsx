import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  Check,
  CheckCircle2,
  DoorOpen,
  RefreshCw,
  Search,
  Sparkles,
  Users,
  XCircle,
} from 'lucide-react';
import { schedulerAPI } from '../services/api';
import SearchableSelect from '../components/SearchableSelect';

function PartialSchedules() {
  const [data, setData] = useState(null);
  const [selectedScheduleId, setSelectedScheduleId] = useState('');
  const [loading, setLoading] = useState(true);
  const [applyingId, setApplyingId] = useState(null);
  const [confirmCourse, setConfirmCourse] = useState(null);
  const [activeTab, setActiveTab] = useState('unallocated');
  const [filterText, setFilterText] = useState('');
  const [banner, setBanner] = useState(null);

  const loadDiagnostics = async (scheduleId = null, preserveBanner = false) => {
    setLoading(true);
    if (!preserveBanner) setBanner(null);
    try {
      const res = await schedulerAPI.getPartialDiagnostics(scheduleId || null);
      const payload = res.data;
      setData(payload);
      if (payload?.schedule?.schedule_id) {
        setSelectedScheduleId(String(payload.schedule.schedule_id));
      } else {
        setSelectedScheduleId('');
      }
    } catch (err) {
      setBanner({
        type: 'error',
        text: err.response?.data?.error || 'Failed to load partial timetable diagnostics.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDiagnostics();
  }, []);

  const handleScheduleChange = (val) => {
    setSelectedScheduleId(val);
    if (val) {
      loadDiagnostics(val);
    }
  };

  const handleApplyAllocation = async (courseItem) => {
    if (!selectedScheduleId || !courseItem?.probable_allocation?.feasible) return;
    const plan = courseItem.probable_allocation;
    setApplyingId(courseItem.id);
    setBanner(null);
    try {
      const res = await schedulerAPI.applyPartialAllocation(selectedScheduleId, {
        section_id: courseItem.section_id,
        course_id: courseItem.course_id,
        teacher_id: plan.recommended_teacher.teacher_id,
        allocations: plan.recommended_slots.map((s) => ({
          slot_id: s.slot_id,
          room_id: s.room_id,
          session_type: s.session_type,
        })),
      });
      setConfirmCourse(null);
      setBanner({
        type: 'success',
        text: res.data?.message || `Allocated ${courseItem.course_id} for ${courseItem.section_id}.`,
      });
      await loadDiagnostics(selectedScheduleId, true);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err.response?.data?.error || 'Could not apply probable allocation.',
      });
    } finally {
      setApplyingId(null);
    }
  };

  const partialSchedules = useMemo(() => data?.partial_schedules || [], [data]);
  const summary = data?.summary || {
    unallocated_count: 0,
    total_missing_slots: 0,
    tba_room_count: 0,
    conflict_count: 0,
  };
  const scheduleInfo = data?.schedule;

  const scheduleOptions = useMemo(
    () =>
      partialSchedules.map((s) => ({
        value: String(s.schedule_id),
        label: `${s.name} (${String(s.semester || '').toUpperCase()} Sem${s.year ? `, Year ${s.year}` : ''}) • Score ${s.quality_score ?? 'N/A'}`,
      })),
    [partialSchedules]
  );

  const filteredUnallocated = useMemo(() => {
    const items = data?.unallocated_courses || [];
    const q = filterText.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (c) =>
        c.course_id.toLowerCase().includes(q) ||
        c.course_name.toLowerCase().includes(q) ||
        c.section_id.toLowerCase().includes(q) ||
        c.department.toLowerCase().includes(q)
    );
  }, [data, filterText]);

  const filteredTba = useMemo(() => {
    const items = data?.tba_room_entries || [];
    const q = filterText.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (e) =>
        e.course_id.toLowerCase().includes(q) ||
        e.course_name.toLowerCase().includes(q) ||
        e.section_id.toLowerCase().includes(q) ||
        e.teacher_name.toLowerCase().includes(q)
    );
  }, [data, filterText]);

  return (
    <div className="fade-in">
      <div
        className="page-header"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '1rem',
        }}
      >
        <div>
          <h1 className="page-title">Partial Timetables</h1>
          <p className="page-description">
            Inspect unallocated courses, causes, available faculty &amp; rooms, and probable allocations
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          <Link to="/dashboard" className="btn btn-secondary" style={{ textDecoration: 'none' }}>
            <ArrowLeft size={16} /> Back
          </Link>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => loadDiagnostics(selectedScheduleId)}
            disabled={loading}
          >
            <RefreshCw size={16} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
            Refresh
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`alert ${banner.type === 'success' ? 'alert-success' : 'alert-error'}`}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 500 }}>
            {banner.type === 'success' ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
            {banner.text}
          </span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'inherit',
              cursor: 'pointer',
              fontWeight: 600,
            }}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Selector Card */}
      <div
        className="card"
        style={{
          position: 'relative',
          zIndex: 30,
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: '1rem',
          alignItems: 'end',
        }}
      >
        <div>
          <label
            style={{
              display: 'block',
              fontSize: '0.88rem',
              fontWeight: 600,
              color: 'var(--text-secondary)',
              marginBottom: '0.45rem',
            }}
          >
            Partially Generated Timetable ({partialSchedules.length})
          </label>
          <SearchableSelect
            options={scheduleOptions}
            value={selectedScheduleId}
            onChange={handleScheduleChange}
            placeholder="Select a partially generated timetable..."
            disabled={loading || partialSchedules.length === 0}
          />
        </div>

        <div>
          <label
            style={{
              display: 'block',
              fontSize: '0.88rem',
              fontWeight: 600,
              color: 'var(--text-secondary)',
              marginBottom: '0.45rem',
            }}
          >
            Filter Courses / Sections / Departments
          </label>
          <div style={{ position: 'relative' }}>
            <Search
              size={16}
              style={{
                position: 'absolute',
                left: '0.8rem',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="e.g. CSE1F, 23CSE102..."
              style={{
                width: '100%',
                padding: '0.62rem 0.85rem 0.62rem 2.3rem',
                borderRadius: '0.5rem',
                border: '1px solid var(--border)',
                background: 'var(--bg-primary)',
                color: 'var(--text-primary)',
                fontSize: '0.92rem',
              }}
            />
          </div>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="stats-grid" style={{ marginBottom: '1.5rem' }}>
        <div className="stat-card">
          <div className="stat-label">Partial Timetables</div>
          <div className="stat-value">{partialSchedules.length}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Unallocated Courses</div>
          <div className="stat-value">{summary.unallocated_count}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Missing Weekly Slots</div>
          <div className="stat-value">{summary.total_missing_slots}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Classes Without Room (TBA)</div>
          <div className="stat-value">{summary.tba_room_count}</div>
        </div>
      </div>

      {loading && !data ? (
        <div className="loading">
          <div className="spinner" />
          <p>Analyzing partially generated timetable...</p>
        </div>
      ) : partialSchedules.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '3rem' }}>
          <CheckCircle2 size={40} style={{ color: 'var(--success)', marginBottom: '0.75rem' }} />
          <h3 style={{ marginBottom: '0.4rem' }}>No Partial Timetables Found</h3>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
            All existing generated timetables are marked without PARTIAL status.
          </p>
        </div>
      ) : (
        <div className="card">
          {/* Tabs matching Data Management style */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '1rem',
              marginBottom: '1.5rem',
              borderBottom: '1px solid var(--border)',
              paddingBottom: '1rem',
            }}
          >
            <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`btn ${activeTab === 'unallocated' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setActiveTab('unallocated')}
              >
                Unallocated Courses ({filteredUnallocated.length})
              </button>
              <button
                type="button"
                className={`btn ${activeTab === 'tba' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setActiveTab('tba')}
              >
                TBA Room Classes ({filteredTba.length})
              </button>
            </div>

            {scheduleInfo && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  fontSize: '0.88rem',
                  color: 'var(--text-secondary)',
                }}
              >
                <span>
                  <strong>{scheduleInfo.name}</strong>
                </span>
                <span>•</span>
                <span>{scheduleInfo.total_entries} scheduled slots</span>
                <span>•</span>
                <Link
                  to={`/timetable?schedule=${scheduleInfo.schedule_id}`}
                  style={{ color: 'var(--primary)', fontWeight: 600, textDecoration: 'none' }}
                >
                  Open Grid View
                </Link>
              </div>
            )}
          </div>

          {activeTab === 'unallocated' ? (
            filteredUnallocated.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '2.5rem 1rem' }}>
                <CheckCircle2 size={36} style={{ color: 'var(--success)', marginBottom: '0.6rem' }} />
                <h3>No Unallocated Core Courses</h3>
                <p style={{ color: 'var(--text-secondary)', marginTop: '0.3rem' }}>
                  {filterText
                    ? 'No unallocated courses match your current search filter.'
                    : 'Every expected curriculum course for this schedule has all its weekly slots placed.'}
                </p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                {filteredUnallocated.map((item) => {
                  const plan = item.probable_allocation;
                  return (
                    <div
                      key={item.id}
                      style={{
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border)',
                        borderRadius: 'var(--radius-md)',
                        padding: '1.25rem',
                      }}
                    >
                      {/* Course Card Header */}
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          gap: '1rem',
                          marginBottom: '1rem',
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.45rem' }}>
                            <span
                              style={{
                                padding: '0.2rem 0.6rem',
                                borderRadius: '999px',
                                fontSize: '0.76rem',
                                fontWeight: 700,
                                background: 'rgba(var(--primary-rgb), 0.14)',
                                color: 'var(--primary)',
                              }}
                            >
                              {item.section_id}
                            </span>
                            <span
                              style={{
                                padding: '0.2rem 0.6rem',
                                borderRadius: '999px',
                                fontSize: '0.76rem',
                                fontWeight: 600,
                                background: 'var(--bg-tertiary)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              {item.department} • Year {item.year}
                            </span>
                            <span
                              style={{
                                padding: '0.2rem 0.6rem',
                                borderRadius: '999px',
                                fontSize: '0.76rem',
                                fontWeight: 600,
                                background: 'rgba(245, 158, 11, 0.15)',
                                color: 'var(--warning)',
                              }}
                            >
                              Placed {item.placed_slots}/{item.expected_slots} hrs • {item.missing_slots} missing
                            </span>
                          </div>
                          <h2 className="card-title" style={{ fontSize: '1.2rem', margin: 0 }}>
                            {item.course_id} — {item.course_name}
                          </h2>
                          <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                            Weekly Structure: L {item.lectures} / T {item.theory} / P {item.practicals}
                          </div>
                        </div>

                        {plan?.feasible && (
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => setConfirmCourse(item)}
                            disabled={applyingId === item.id}
                          >
                            <Check size={16} />
                            {applyingId === item.id ? 'Allocating...' : 'Apply Probable Allocation'}
                          </button>
                        )}
                      </div>

                      {/* Reason Behind Unallocation */}
                      <div
                        style={{
                          padding: '0.85rem 1rem',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--bg-primary)',
                          border: '1px solid var(--border)',
                          marginBottom: '0.85rem',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.45rem',
                            fontWeight: 600,
                            fontSize: '0.88rem',
                            color: 'var(--warning)',
                            marginBottom: '0.3rem',
                          }}
                        >
                          <AlertCircle size={16} />
                          Reason Behind Unallocation
                        </div>
                        <ul style={{ margin: 0, paddingLeft: '1.2rem', color: 'var(--text-primary)', fontSize: '0.9rem' }}>
                          {item.reasons.map((r, idx) => (
                            <li key={idx} style={{ marginBottom: '0.15rem' }}>
                              {r}
                            </li>
                          ))}
                        </ul>
                      </div>

                      {/* Most Probable Way of Allocating */}
                      <div
                        style={{
                          padding: '0.85rem 1rem',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--bg-primary)',
                          border: '1px solid var(--border)',
                          marginBottom: '0.95rem',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.45rem',
                            fontWeight: 600,
                            fontSize: '0.88rem',
                            color: plan?.feasible ? 'var(--success)' : 'var(--primary)',
                            marginBottom: '0.3rem',
                          }}
                        >
                          <Sparkles size={16} />
                          Most Probable Way of Allocating
                        </div>
                        <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                          {plan?.strategy}
                        </p>

                        {plan?.feasible && plan.recommended_slots?.length > 0 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.65rem' }}>
                            {plan.recommended_slots.map((slot) => (
                              <span
                                key={`${slot.slot_id}-${slot.room_id || 'none'}`}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.35rem',
                                  padding: '0.3rem 0.65rem',
                                  borderRadius: '0.5rem',
                                  background: 'var(--bg-tertiary)',
                                  border: '1px solid var(--border)',
                                  fontSize: '0.82rem',
                                  fontWeight: 600,
                                  color: 'var(--text-primary)',
                                }}
                              >
                                <CalendarClock size={14} style={{ color: 'var(--primary)' }} />
                                {slot.label} • {slot.room_id || 'Project'}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Available Faculty & Available Rooms (names only) */}
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                          gap: '1rem',
                        }}
                      >
                        <div
                          style={{
                            background: 'var(--bg-primary)',
                            border: '1px solid var(--border)',
                            borderRadius: 'var(--radius-sm)',
                            padding: '0.85rem',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              marginBottom: '0.55rem',
                            }}
                          >
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.4rem',
                                fontWeight: 600,
                                fontSize: '0.88rem',
                              }}
                            >
                              <Users size={16} style={{ color: 'var(--primary)' }} />
                              Available Faculty
                            </span>
                            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                              {item.available_faculty.length}
                            </span>
                          </div>

                          {item.available_faculty.length === 0 ? (
                            <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                              None available
                            </p>
                          ) : (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                              {item.available_faculty.map((f) => (
                                <span
                                  key={f.teacher_id}
                                  style={{
                                    padding: '0.32rem 0.65rem',
                                    borderRadius: '0.45rem',
                                    background: 'var(--bg-tertiary)',
                                    border: '1px solid var(--border)',
                                    fontSize: '0.84rem',
                                    fontWeight: 500,
                                    color: 'var(--text-primary)',
                                  }}
                                >
                                  {f.teacher_name}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        <div
                          style={{
                            background: 'var(--bg-primary)',
                            border: '1px solid var(--border)',
                            borderRadius: 'var(--radius-sm)',
                            padding: '0.85rem',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              marginBottom: '0.55rem',
                            }}
                          >
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.4rem',
                                fontWeight: 600,
                                fontSize: '0.88rem',
                              }}
                            >
                              <DoorOpen size={16} style={{ color: 'var(--primary)' }} />
                              Available Rooms
                            </span>
                            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                              {item.available_rooms.length}
                            </span>
                          </div>

                          {item.available_rooms.length === 0 ? (
                            <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                              {item.required_room_types.includes('NO_ROOM_PROJECT')
                                ? 'No room required'
                                : 'None available'}
                            </p>
                          ) : (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                              {item.available_rooms.map((r) => (
                                <span
                                  key={r.room_id}
                                  style={{
                                    padding: '0.32rem 0.65rem',
                                    borderRadius: '0.45rem',
                                    background: 'var(--bg-tertiary)',
                                    border: '1px solid var(--border)',
                                    fontSize: '0.84rem',
                                    fontWeight: 500,
                                    color: 'var(--text-primary)',
                                  }}
                                >
                                  {r.room_id}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <div>
              {filteredTba.length === 0 ? (
                <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
                  No matching TBA room entries found.
                </p>
              ) : (
                <div className="table-container">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Section</th>
                        <th>Course</th>
                        <th>Faculty</th>
                        <th>Slot</th>
                        <th>Room Type</th>
                        <th>Available Rooms</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredTba.slice(0, 100).map((row) => (
                        <tr key={row.entry_id}>
                          <td><strong>{row.section_id}</strong></td>
                          <td>
                            <strong>{row.course_id}</strong> — {row.course_name}
                          </td>
                          <td>{row.teacher_name}</td>
                          <td>{row.timeslot?.label}</td>
                          <td>{row.required_room_type}</td>
                          <td>
                            {row.available_rooms?.length > 0 ? (
                              row.available_rooms.map((rm) => rm.room_id).join(', ')
                            ) : (
                              <span style={{ color: 'var(--danger)' }}>None available</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Confirm Probable Allocation Modal */}
      {confirmCourse && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1200,
            padding: '1rem',
          }}
        >
          <div
            className="card"
            style={{
              maxWidth: '520px',
              width: '100%',
              margin: 0,
            }}
          >
            <h3 className="card-title" style={{ margin: '0 0 0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Sparkles size={20} style={{ color: 'var(--primary)' }} />
              Confirm Probable Allocation
            </h3>
            <p style={{ margin: '0 0 1rem', fontSize: '0.92rem', color: 'var(--text-secondary)' }}>
              Apply the recommended conflict-free plan for{' '}
              <strong>
                {confirmCourse.course_id} — {confirmCourse.course_name}
              </strong>{' '}
              in section <strong>{confirmCourse.section_id}</strong>?
            </p>

            <div
              style={{
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-sm)',
                padding: '0.9rem',
                marginBottom: '1.25rem',
                fontSize: '0.88rem',
              }}
            >
              <div style={{ marginBottom: '0.45rem' }}>
                <strong>Faculty:</strong> {confirmCourse.probable_allocation.recommended_teacher.teacher_name}
              </div>
              <div>
                <strong>Assigned Slots &amp; Rooms:</strong>
                <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.2rem' }}>
                  {confirmCourse.probable_allocation.recommended_slots.map((s) => (
                    <li key={`${s.slot_id}-${s.room_id || 'p'}`}>
                      {s.label} — {s.room_id || 'Project'} ({s.session_type})
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfirmCourse(null)}
                disabled={applyingId === confirmCourse.id}
              >
                <ArrowLeft size={15} /> Back
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleApplyAllocation(confirmCourse)}
                disabled={applyingId === confirmCourse.id}
              >
                <Check size={16} />
                {applyingId === confirmCourse.id ? 'Applying...' : 'Confirm & Allocate'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default PartialSchedules;
