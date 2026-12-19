import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import App from '../App';
import * as api from '../services/api';

// Mock the API module
vi.mock('../services/api', () => {
    const mockRequest = {
        post: vi.fn(),
        get: vi.fn(),
        put: vi.fn(),
        delete: vi.fn(),
        defaults: {
            headers: { common: {} },
        },
        interceptors: {
            request: { use: vi.fn(), eject: vi.fn() },
            response: { use: vi.fn(), eject: vi.fn() },
        },
    };

    return {
        default: mockRequest,
        schedulerAPI: {
            post: vi.fn(),
            get: vi.fn(),
            getWorkload: vi.fn().mockResolvedValue({ data: [] }),
            getRoomUtilization: vi.fn().mockResolvedValue({ data: [] }),
            getPartialDiagnostics: vi.fn().mockResolvedValue({
                data: {
                    partial_schedules: [],
                    schedule: null,
                    summary: { unallocated_count: 0, total_missing_slots: 0, tba_room_count: 0, conflict_count: 0 },
                    unallocated_courses: [],
                    tba_room_entries: [],
                },
            }),
            applyPartialAllocation: vi.fn().mockResolvedValue({ data: { success: true } }),
        },
        teacherAPI: { getAll: vi.fn().mockResolvedValue({ data: [] }) },
        courseAPI: { getAll: vi.fn().mockResolvedValue({ data: [] }) },
        roomAPI: { getAll: vi.fn().mockResolvedValue({ data: [] }) },
        sectionAPI: { getAll: vi.fn().mockResolvedValue({ data: [] }) },
        scheduleAPI: { getAll: vi.fn().mockResolvedValue({ data: [] }) },
        auditLogAPI: { getAll: vi.fn().mockResolvedValue({ data: [] }) },
        userAPI: { getAll: vi.fn().mockResolvedValue({ data: [] }) },
        changeRequestAPI: { getAll: vi.fn().mockResolvedValue({ data: [] }) },
        notificationAPI: {
            getAll: vi.fn().mockResolvedValue({ data: [] }),
            getUnreadCount: vi.fn().mockResolvedValue({ data: { unread_count: 0 } }),
            markRead: vi.fn().mockResolvedValue({ data: {} }),
            markAllRead: vi.fn().mockResolvedValue({ data: {} }),
        },
    };
});

describe('App Integration Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
    });

    it('Smoke Test: Renders successfully without crashing', () => {
        render(<App />);
        expect(screen.getByText('SCHEDULA')).toBeInTheDocument();
        expect(screen.getByText('Academic Scheduling')).toBeInTheDocument();
    });

    it('Unauthenticated State: Protected route redirects to login', async () => {
        window.history.pushState({}, 'Dashboard', '/dashboard');

        render(<App />);

        expect(screen.getByPlaceholderText(/username/i)).toBeInTheDocument();
        expect(screen.queryByText('Timetable System')).not.toBeInTheDocument();
    });

    it('Login Flow: Successful login redirects to Dashboard with Partial Timetables nav link', async () => {
        const user = userEvent.setup();
        render(<App />);

        const usernameInput = screen.getByPlaceholderText(/username/i);
        const passwordInput = screen.getByPlaceholderText(/••••••••/i);
        const submitButton = screen.getByRole('button', { name: /^Sign In$/i });

        await user.type(usernameInput, 'testadmin');
        await user.type(passwordInput, 'password123');

        const mockAuthResponse = {
            data: {
                access: 'fake-access-token',
                refresh: 'fake-refresh-token',
            },
        };
        const mockUserResponse = {
            data: {
                username: 'testadmin',
                role: 'ADMIN',
            },
        };

        api.default.post.mockResolvedValueOnce(mockAuthResponse);
        api.default.get.mockResolvedValueOnce(mockUserResponse);

        await user.click(submitButton);

        await waitFor(() => {
            expect(screen.getByText('Timetable System')).toBeInTheDocument();
            expect(screen.getByRole('link', { name: /Partial Timetables/i })).toBeInTheDocument();
        });
    });

    it('Error Handling: Shows error on failed login', async () => {
        const user = userEvent.setup();
        render(<App />);

        const usernameInput = screen.getByPlaceholderText(/username/i);
        const passwordInput = screen.getByPlaceholderText(/••••••••/i);
        const submitButton = screen.getByRole('button', { name: /^Sign In$/i });

        await user.type(usernameInput, 'wronguser');
        await user.type(passwordInput, 'wrongpass');

        const mockError = {
            response: {
                data: {
                    detail: 'Invalid credentials',
                },
                status: 401,
            },
        };

        api.default.post.mockRejectedValueOnce(mockError);

        await user.click(submitButton);

        await waitFor(() => {
            expect(screen.getByText(/invalid credentials/i)).toBeInTheDocument();
        });
    });
});
