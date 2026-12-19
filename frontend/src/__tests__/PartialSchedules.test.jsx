import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import PartialSchedules from '../pages/PartialSchedules';
import { schedulerAPI } from '../services/api';

vi.mock('../services/api', () => ({
    schedulerAPI: {
        getPartialDiagnostics: vi.fn(),
        applyPartialAllocation: vi.fn(),
    },
}));

const mockDiagnostics = {
    partial_schedules: [
        {
            schedule_id: 13,
            name: '2027 test',
            semester: 'odd',
            year: null,
            status: 'PARTIAL',
            quality_score: 88.5,
            created_at: '2026-12-19T12:00:00Z',
            entry_count: 1071,
            conflict_count: 0,
        },
    ],
    schedule: {
        schedule_id: 13,
        name: '2027 test',
        semester: 'odd',
        year: null,
        status: 'PARTIAL',
        quality_score: 88.5,
        created_at: '2026-12-19T12:00:00Z',
        total_entries: 1071,
    },
    summary: {
        unallocated_count: 1,
        total_missing_slots: 2,
        tba_room_count: 1,
        conflict_count: 0,
    },
    unallocated_courses: [
        {
            id: 'CSE1F__23CSE102',
            section_id: 'CSE1F',
            year: 1,
            department: 'CSE',
            course_id: '23CSE102',
            course_name: 'Computer Hardware Essentials',
            is_lab: false,
            is_elective: false,
            lectures: 2,
            theory: 0,
            practicals: 0,
            expected_slots: 2,
            placed_slots: 0,
            missing_slots: 2,
            required_room_types: ['CLASSROOM'],
            primary_reason: 'All mapped teacher(s) are at capacity.',
            reasons: ['All mapped teacher(s) are at or near their <100% weekly hour limit.'],
            probable_allocation: {
                feasible: true,
                strategy: 'Assign Padmavathi S at WED Slot 6 (C-103), THU Slot 6 (A-101).',
                recommended_teacher: {
                    teacher_id: 'T046',
                    teacher_name: 'Padmavathi S',
                    department: 'CSE',
                    current_hours: 6,
                    max_hours: 16,
                    is_mapped: false,
                },
                recommended_slots: [
                    {
                        slot_id: 'WED6',
                        day: 'WED',
                        slot_number: 6,
                        label: 'WED Slot 6 (14:05-14:55)',
                        session_type: 'LECTURE',
                        room_id: 'C-103',
                    },
                    {
                        slot_id: 'THU6',
                        day: 'THU',
                        slot_number: 6,
                        label: 'THU Slot 6 (14:05-14:55)',
                        session_type: 'LECTURE',
                        room_id: 'A-101',
                    },
                ],
            },
            available_faculty: [
                { teacher_id: 'T046', teacher_name: 'Padmavathi S' },
                { teacher_id: 'T084', teacher_name: 'Vidhya Balasubramaniam' },
            ],
            available_rooms: [
                { room_id: 'C-103', room_type: 'CLASSROOM' },
                { room_id: 'A-101', room_type: 'CLASSROOM' },
            ],
        },
    ],
    tba_room_entries: [
        {
            entry_id: 999,
            section_id: 'CSE2A',
            course_id: '23CSE201',
            course_name: 'Operating Systems',
            teacher_id: 'T010',
            teacher_name: 'Aswathi T',
            session_type: 'LECTURE',
            timeslot: { label: 'MON Slot 3 (09:50-10:40)' },
            required_room_type: 'CLASSROOM',
            available_rooms: [{ room_id: 'A-101' }, { room_id: 'C-103' }],
        },
    ],
};

describe('PartialSchedules Page Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders unallocated course diagnostics, available faculty/room pills, and TBA tab', async () => {
        schedulerAPI.getPartialDiagnostics.mockResolvedValue({ data: mockDiagnostics });

        render(
            <MemoryRouter>
                <PartialSchedules />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText(/23CSE102 — Computer Hardware Essentials/i)).toBeInTheDocument();
        });

        // No #13 schedule prefix in title/dropdown labels
        expect(screen.queryByText(/#13/)).not.toBeInTheDocument();

        // Available faculty and rooms render concise names
        expect(screen.getByText('Padmavathi S')).toBeInTheDocument();
        expect(screen.getByText('Vidhya Balasubramaniam')).toBeInTheDocument();
        expect(screen.getByText('C-103')).toBeInTheDocument();
        expect(screen.getByText('A-101')).toBeInTheDocument();

        // Switch to TBA Room Classes tab
        const user = userEvent.setup();
        await user.click(screen.getByRole('button', { name: /TBA Room Classes/i }));
        expect(screen.getByText('Operating Systems')).toBeInTheDocument();
        expect(screen.getByText('A-101, C-103')).toBeInTheDocument();
    });

    it('opens confirmation modal and applies probable allocation', async () => {
        schedulerAPI.getPartialDiagnostics.mockResolvedValue({ data: mockDiagnostics });
        schedulerAPI.applyPartialAllocation.mockResolvedValue({
            data: { success: true, created_count: 2, message: 'Allocated 2 slot(s) for 23CSE102 (CSE1F).' },
        });

        render(
            <MemoryRouter>
                <PartialSchedules />
            </MemoryRouter>
        );

        const user = userEvent.setup();
        const applyBtn = await screen.findByRole('button', { name: /Apply Probable Allocation/i });
        await user.click(applyBtn);

        expect(screen.getByText(/Confirm Probable Allocation/i)).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: /Confirm & Allocate/i }));

        await waitFor(() => {
            expect(schedulerAPI.applyPartialAllocation).toHaveBeenCalledWith('13', {
                section_id: 'CSE1F',
                course_id: '23CSE102',
                teacher_id: 'T046',
                allocations: [
                    { slot_id: 'WED6', room_id: 'C-103', session_type: 'LECTURE' },
                    { slot_id: 'THU6', room_id: 'A-101', session_type: 'LECTURE' },
                ],
            });
        });
    });
});
