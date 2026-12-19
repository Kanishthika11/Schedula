/**
 * Change Requests Page (Admin Only)
 * 
 * Review and approve/reject HOD modification requests
 */

import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, X } from 'lucide-react';
import { changeRequestAPI, teacherAPI, courseAPI, timeslotAPI } from '../services/api';

const FIELD_LABELS = {
    entry_id: 'Schedule Entry',
    new_teacher_id: 'Replacement Teacher',
    new_teacher_name: 'Replacement Teacher Name',
    current_teacher_id: 'Current Teacher ID',
    current_teacher_name: 'Current Teacher Name',
    course_id: 'Course',
    section_id: 'Section',
    timeslot_id: 'Time Slot',
    teacher_id: 'Teacher ID',
    teacher_name: 'Teacher Name',
    email: 'Email',
    department: 'Department',
    max_hours_per_week: 'Max Hours / Week',
};

function ChangeRequests() {
    const [searchParams, setSearchParams] = useSearchParams();
    const [requests, setRequests] = useState([]);
    const [teacherMap, setTeacherMap] = useState({});
    const [courseMap, setCourseMap] = useState({});
    const [timeslotMap, setTimeslotMap] = useState({});
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState('PENDING'); // PENDING, APPROVED, REJECTED, ALL
    const [selectedRequest, setSelectedRequest] = useState(null);
    const [adminNotes, setAdminNotes] = useState('');
    const [processing, setProcessing] = useState(false);

    useEffect(() => {
        loadRequests();
    }, []);

    useEffect(() => {
        const targetParam = searchParams.get('target');
        const requestIdParam = searchParams.get('requestId');
        if ((!targetParam && !requestIdParam) || requests.length === 0) return;

        const match = requests.find(r =>
            (requestIdParam && String(r.id) === String(requestIdParam)) ||
            (targetParam && String(r.target_id) === String(targetParam))
        );
        if (match) {
            setSelectedRequest(match);
            if (match.status !== 'PENDING') {
                setFilter('ALL');
            }
        }
    }, [searchParams, requests]);

    const loadRequests = async () => {
        try {
            const [reqRes, teachRes, courseRes, slotRes] = await Promise.all([
                changeRequestAPI.getAll(),
                teacherAPI.getAll().catch(() => ({ data: [] })),
                courseAPI.getAll().catch(() => ({ data: [] })),
                timeslotAPI.getAll().catch(() => ({ data: [] })),
            ]);

            const loadedRequests = reqRes.data.results || reqRes.data || [];
            setRequests(loadedRequests);

            const tList = teachRes.data.results || teachRes.data || [];
            const tMap = {};
            tList.forEach(t => { tMap[t.teacher_id] = t.teacher_name; });
            setTeacherMap(tMap);

            const cList = courseRes.data.results || courseRes.data || [];
            const cMap = {};
            cList.forEach(c => { cMap[c.course_id] = c.course_name; });
            setCourseMap(cMap);

            const sList = slotRes.data.results || slotRes.data || [];
            const sMap = {};
            sList.forEach(s => { sMap[s.slot_id] = s; });
            setTimeslotMap(sMap);

            const targetParam = searchParams.get('target');
            const requestIdParam = searchParams.get('requestId');
            if (requestIdParam || targetParam) {
                const match = loadedRequests.find(r =>
                    (requestIdParam && String(r.id) === String(requestIdParam)) ||
                    (targetParam && String(r.target_id) === String(targetParam))
                );
                if (match) {
                    setSelectedRequest(match);
                    if (match.status !== 'PENDING') {
                        setFilter('ALL');
                    }
                }
            }
        } catch (error) {
            console.error('Error loading change requests:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleApprove = async (requestId) => {
        if (!window.confirm('Approve this change request? This will apply the changes to the database.')) {
            return;
        }

        setProcessing(true);
        try {
            await changeRequestAPI.approve(requestId, adminNotes);
            alert('Request approved successfully!');
            setSelectedRequest(null);
            setAdminNotes('');
            loadRequests();
        } catch (error) {
            console.error('Error approving request:', error);
            alert('Failed to approve request: ' + (error.response?.data?.error || error.message));
        } finally {
            setProcessing(false);
        }
    };

    const handleReject = async (requestId) => {
        if (!window.confirm('Reject this change request?')) {
            return;
        }

        setProcessing(true);
        try {
            await changeRequestAPI.reject(requestId, adminNotes);
            alert('Request rejected.');
            setSelectedRequest(null);
            setAdminNotes('');
            loadRequests();
        } catch (error) {
            console.error('Error rejecting request:', error);
            alert('Failed to reject request.');
        } finally {
            setProcessing(false);
        }
    };

    const closeDetailsModal = () => {
        setSelectedRequest(null);
        setAdminNotes('');
        if (searchParams.get('target') || searchParams.get('requestId')) {
            setSearchParams({}, { replace: true });
        }
    };

    const formatFieldValue = (key, value) => {
        if (value === null || value === undefined || value === '') return '—';
        if (key === 'new_teacher_id' || key === 'teacher_id') {
            return teacherMap[value] ? `${teacherMap[value]} (${value})` : value;
        }
        if (key === 'course_id') {
            return courseMap[value] ? `${courseMap[value]} (${value})` : value;
        }
        if (key === 'timeslot_id') {
            const slot = timeslotMap[value];
            return slot
                ? `${slot.day} · Slot ${slot.slot_number} (${slot.start_time?.slice(0, 5)} – ${slot.end_time?.slice(0, 5)})`
                : value;
        }
        if (key === 'entry_id') {
            return `#${value}`;
        }
        if (typeof value === 'boolean') {
            return value ? 'Yes' : 'No';
        }
        return String(value);
    };

    const renderReadableData = (req, data, isCurrent = false) => {
        if (!data || typeof data !== 'object') {
            return <p style={{ margin: 0, color: 'var(--text-muted)' }}>No details available.</p>;
        }

        if (req.change_type === 'SWAP') {
            if (isCurrent) {
                const teacherLabel = data.current_teacher_name
                    ? `${data.current_teacher_name} (${data.current_teacher_id || 'N/A'})`
                    : formatFieldValue('teacher_id', data.current_teacher_id);
                return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.92rem' }}>
                        <div><strong>Current Teacher:</strong> {teacherLabel}</div>
                    </div>
                );
            }
            const orderedKeys = ['course_id', 'section_id', 'new_teacher_id', 'timeslot_id', 'entry_id'];
            const extraKeys = Object.keys(data).filter(k => !orderedKeys.includes(k));
            return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.92rem' }}>
                    {[...orderedKeys, ...extraKeys].filter(k => data[k] !== undefined).map(key => (
                        <div key={key}>
                            <strong>{FIELD_LABELS[key] || key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}:</strong>{' '}
                            {formatFieldValue(key, data[key])}
                        </div>
                    ))}
                </div>
            );
        }

        if (req.change_type === 'DELETE' && !isCurrent) {
            const fallback = req.current_data || {};
            const tid = data.teacher_id || fallback.teacher_id || req.target_id;
            const tname = data.teacher_name || fallback.teacher_name;
            const email = data.email || fallback.email;
            const dept = data.department || fallback.department;
            return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.92rem' }}>
                    <div><strong>Requested Action:</strong> Remove {req.target_model || 'Teacher'}</div>
                    {tid && <div><strong>Teacher ID:</strong> {tid}</div>}
                    {tname && <div><strong>Teacher Name:</strong> {tname}</div>}
                    {email && <div><strong>Email:</strong> {email}</div>}
                    {dept && <div><strong>Department:</strong> {dept}</div>}
                </div>
            );
        }

        const mappings = Array.isArray(data.mappings) ? data.mappings : null;
        const scalarEntries = Object.entries(data).filter(([k, val]) => k !== 'mappings' && val !== '' && val !== null && val !== undefined);

        return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.92rem' }}>
                {scalarEntries.map(([key, val]) => (
                    <div key={key}>
                        <strong>{FIELD_LABELS[key] || key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}:</strong>{' '}
                        {formatFieldValue(key, val)}
                    </div>
                ))}
                {mappings && mappings.length > 0 && (
                    <div style={{ marginTop: '0.35rem' }}>
                        <strong>Course Assignments:</strong>
                        <ul style={{ margin: '0.35rem 0 0 1.25rem', padding: 0, display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                            {mappings.map((m, idx) => {
                                const cid = m.course_id || m.course;
                                const sid = m.section_id || m.section;
                                const cname = courseMap[cid] ? `${courseMap[cid]} (${cid})` : cid;
                                return (
                                    <li key={idx}>
                                        {cname}{sid ? ` — Section ${sid}` : ''}
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                )}
            </div>
        );
    };

    const filteredRequests = requests.filter(req =>
        filter === 'ALL' ? true : req.status === filter
    );

    if (loading) return <div className="loading-spinner">Loading requests...</div>;

    const getStatusBadge = (status) => {
        switch (status) {
            case 'PENDING': return 'badge-warning';
            case 'APPROVED': return 'badge-success';
            case 'REJECTED': return 'badge-danger';
            default: return 'badge-secondary';
        }
    };

    const getChangeTypeBadge = (type) => {
        switch (type) {
            case 'CREATE': return 'badge-success';
            case 'UPDATE': return 'badge-warning';
            case 'DELETE': return 'badge-danger';
            case 'SWAP': return 'badge-info';
            default: return 'badge-secondary';
        }
    };

    return (
        <div className="change-requests-page">
            <div className="page-header">
                <h1 className="page-title">Change Requests</h1>
                <p className="page-description">Review and approve HOD modification requests.</p>
            </div>

            <div className="filters" style={{ marginBottom: '1rem' }}>
                <button
                    className={`btn ${filter === 'PENDING' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setFilter('PENDING')}
                >
                    Pending ({requests.filter(r => r.status === 'PENDING').length})
                </button>
                <button
                    className={`btn ${filter === 'APPROVED' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setFilter('APPROVED')}
                    style={{ marginLeft: '0.5rem' }}
                >
                    Approved
                </button>
                <button
                    className={`btn ${filter === 'REJECTED' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setFilter('REJECTED')}
                    style={{ marginLeft: '0.5rem' }}
                >
                    Rejected
                </button>
                <button
                    className={`btn ${filter === 'ALL' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setFilter('ALL')}
                    style={{ marginLeft: '0.5rem' }}
                >
                    All
                </button>
            </div>

            <div className="card">
                {filteredRequests.length === 0 ? (
                    <p>No {filter.toLowerCase()} requests found.</p>
                ) : (
                    <div className="table-container">
                        <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                            <thead>
                                <tr style={{ background: 'var(--bg-tertiary)', textAlign: 'left' }}>
                                    <th style={{ padding: '12px', borderBottom: '2px solid var(--border)' }}>Requested By</th>
                                    <th style={{ padding: '12px', borderBottom: '2px solid var(--border)' }}>Type</th>
                                    <th style={{ padding: '12px', borderBottom: '2px solid var(--border)' }}>Target</th>
                                    <th style={{ padding: '12px', borderBottom: '2px solid var(--border)' }}>Status</th>
                                    <th style={{ padding: '12px', borderBottom: '2px solid var(--border)' }}>Date</th>
                                    <th style={{ padding: '12px', borderBottom: '2px solid var(--border)' }}>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredRequests.map((req) => (
                                    <tr key={req.id} style={{ borderBottom: '1px solid var(--border)' }}>
                                        <td style={{ padding: '12px' }}>
                                            {req.requested_by_name}
                                            <br />
                                            <small style={{ color: 'var(--text-muted)' }}>{req.requested_by_department}</small>
                                        </td>
                                        <td style={{ padding: '12px' }}>
                                            <span className={`badge ${getChangeTypeBadge(req.change_type)}`}>
                                                {req.change_type}
                                            </span>
                                        </td>
                                        <td style={{ padding: '12px' }}>
                                            {req.change_type === 'SWAP' ? (
                                                <>
                                                    <strong>{req.proposed_data?.course_id}</strong>
                                                    <br />
                                                    <small>Section: {req.proposed_data?.section_id}</small>
                                                </>
                                            ) : (
                                                <>
                                                    {req.target_model}
                                                    {req.target_id && <><br /><small>{req.target_id}</small></>}
                                                </>
                                            )}
                                        </td>
                                        <td style={{ padding: '12px' }}>
                                            <span className={`badge ${getStatusBadge(req.status)}`}>
                                                {req.status}
                                            </span>
                                        </td>
                                        <td style={{ padding: '12px', fontSize: '0.875rem' }}>
                                            {new Date(req.created_at).toLocaleDateString()}
                                        </td>
                                        <td style={{ padding: '12px' }}>
                                            <button
                                                onClick={() => setSelectedRequest(req)}
                                                className="btn btn-sm btn-secondary"
                                                style={{ padding: '0.25rem 0.5rem' }}
                                            >
                                                View Details
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Detail Modal */}
            {selectedRequest && (
                <div className="modal-overlay" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
                    <div className="modal-content" style={{ background: 'var(--card-bg)', color: 'var(--text-primary)', padding: '2rem', borderRadius: '12px', maxWidth: '720px', maxHeight: '82vh', overflow: 'auto', width: '90%', border: '1px solid var(--card-border)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', gap: '1rem' }}>
                            <h2 style={{ margin: 0 }}>Change Request Details</h2>
                            <button type="button" onClick={closeDetailsModal} className="btn btn-secondary" style={{ padding: '0.45rem 0.85rem' }}>
                                <ArrowLeft size={16} /> Back
                            </button>
                        </div>

                        <div style={{ marginBottom: '1rem', lineHeight: '1.7' }}>
                            <strong>Requested by:</strong> {selectedRequest.requested_by_name} ({selectedRequest.requested_by_department || 'N/A'})<br />
                            <strong>Type:</strong> {selectedRequest.change_type} ({selectedRequest.target_model})<br />
                            <strong>Status:</strong> <span className={`badge ${getStatusBadge(selectedRequest.status)}`}>{selectedRequest.status}</span><br />
                            <strong>Date:</strong> {new Date(selectedRequest.created_at).toLocaleString()}
                        </div>

                        {selectedRequest.request_notes && (
                            <div style={{ marginBottom: '1rem', padding: '1rem', background: 'var(--bg-tertiary)', borderRadius: '8px', border: '1px solid var(--border)' }}>
                                <strong>HOD Notes:</strong>
                                <div style={{ marginTop: '0.35rem', color: 'var(--text-secondary)' }}>{selectedRequest.request_notes}</div>
                            </div>
                        )}

                        <div style={{ marginBottom: '1rem' }}>
                            <h3 style={{ marginBottom: '0.5rem', fontSize: '1.05rem' }}>Proposed Changes:</h3>
                            <div style={{ background: 'var(--bg-tertiary)', padding: '1rem', borderRadius: '8px', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
                                {renderReadableData(selectedRequest, selectedRequest.proposed_data, false)}
                            </div>
                        </div>

                        {selectedRequest.current_data && (
                            <div style={{ marginBottom: '1rem' }}>
                                <h3 style={{ marginBottom: '0.5rem', fontSize: '1.05rem' }}>Current Data:</h3>
                                <div style={{ background: 'rgba(245, 158, 11, 0.12)', padding: '1rem', borderRadius: '8px', border: '1px solid rgba(245, 158, 11, 0.3)', color: 'var(--text-primary)' }}>
                                    {renderReadableData(selectedRequest, selectedRequest.current_data, true)}
                                </div>
                            </div>
                        )}

                        {selectedRequest.status === 'PENDING' && (
                            <div style={{ marginBottom: '1rem' }}>
                                <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '500' }}>
                                    Admin Notes:
                                </label>
                                <textarea
                                    value={adminNotes}
                                    onChange={(e) => setAdminNotes(e.target.value)}
                                    placeholder="Optional notes about your decision..."
                                    style={{ width: '100%', padding: '0.65rem', border: '1px solid var(--border)', borderRadius: '8px', minHeight: '80px', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}
                                />
                            </div>
                        )}

                        {selectedRequest.admin_notes && (
                            <div style={{ marginBottom: '1rem', padding: '1rem', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.25)', borderRadius: '8px' }}>
                                <strong>Admin Review Notes:</strong><br />
                                {selectedRequest.admin_notes}<br />
                                <small>Reviewed by: {selectedRequest.reviewed_by_name} on {new Date(selectedRequest.reviewed_at).toLocaleString()}</small>
                            </div>
                        )}

                        <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
                            {selectedRequest.status === 'PENDING' && (
                                <>
                                    <button
                                        onClick={() => handleApprove(selectedRequest.id)}
                                        className="btn btn-success"
                                        disabled={processing}
                                    >
                                        <Check size={16} /> Approve
                                    </button>
                                    <button
                                        onClick={() => handleReject(selectedRequest.id)}
                                        className="btn btn-danger"
                                        disabled={processing}
                                    >
                                        <X size={16} /> Reject
                                    </button>
                                </>
                            )}
                            <button
                                onClick={closeDetailsModal}
                                className="btn btn-secondary"
                            >
                                <ArrowLeft size={16} /> Back
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default ChangeRequests;
