# SCHEDULA — Academic Timetable Scheduling System

**SCHEDULA** is a full-stack academic timetable generation, conflict-resolution, diagnostics, and governance platform. Built with **React + Vite** on the frontend and **Django REST Framework** on the backend, it uses a constraint-satisfaction scheduling engine to allocate conflict-free lectures, tutorials, practical labs, project phases, and parallel electives while enforcing strict faculty workload limits and institutional policies.

> More technical docs are available in [`/docs`](docs/):
> - [API Documentation](docs/api.md)
> - [Auth Documentation](docs/auth.md)
> - [Database Documentation](docs/database.md)

---

## Table of Contents

- [Live Demo](#live-demo)
- [Features](#features)
- [Tech Stack](#tech-stack)
- [System Architecture](#system-architecture)
- [Role-Based Access Control (RBAC)](#role-based-access-control-rbac)
- [How to Use SCHEDULA](#how-to-use-schedula)
- [Getting Started (Local Development)](#getting-started-local-development)
- [Project Structure](#project-structure)
- [Testing](#testing)
- [Deployment](#deployment)
- [Project Background](#project-background)

---

## Live Demo

| Component | URL | Hosting |
| :--- | :--- | :--- |
| **Web Application** | https://schedula-ivory.vercel.app | Vercel |
| **REST API** | https://timetable-backend-k1d1.onrender.com/api | Render |

- **Faculty Demo Login:** Username `T001` (or `T002`–`T086`), Password `faculty123`
- **Admin Access:** Configured securely via `ADMIN_INITIAL_PASSWORD` in Render environment settings
- **Cold-Start Note:** The backend runs on Render's free tier and spins down during inactivity, so the first API request after idle periods may take ~30–60 seconds to wake up.

---

## Features

### 1. Constraint-Based Timetable Generator
- **Core & Lab Scheduling (`backend/scheduler/algorithm.py`, `constraints.py`)**: Schedules lectures, tutorials, practical lab blocks (multi-hour contiguous non-break windows), and project phases across odd/even semesters and year groups (`Year 1`–`Year 4` or all years).
- **Strict Faculty Workload Cap (`< 100%`)**: Enforces a hard upper bound of `max_hours_per_week - 1` distinct timeslots per week across every faculty member, with department-level fallback matching when direct `TeacherCourseMapping` coverage is incomplete.
- **Parallel Elective Resolution**: Supports multi-section elective blocks (`ElectiveMappingModal`) and unified timeslot grouping so electives never double-book faculty or rooms.
- **Async + Sync Execution**: Runs via **Celery + Redis** when available, with automatic synchronous fallback inside the Django API if no broker is running.

### 2. Partial Timetables Diagnostics & Recovery
- **Partial Schedule Inspector (`/partial-schedules`)**: Dedicated Admin & HOD diagnostic dashboard for timetables with `PARTIAL` status.
- **Root-Cause Explanations**: Automatically identifies unallocated or under-allocated courses per section and reports the reason (missing mapping, faculty at `< 100%` weekly cap, lack of common open slots, or missing lab/classroom availability).
- **Most Probable Allocation Plan**: Computes a verified conflict-free teacher, timeslot, and room plan respecting `< 100%` workload limits and continuous-hour rules, with one-click **Apply Probable Allocation** + confirmation modal.
- **Available Faculty & Rooms + TBA Inspector**: Lists open candidate faculty and rooms per unallocated course, plus scheduled non-project entries currently missing a physical room (`TBA`).

### 3. Interactive Timetable Viewer, Drag-and-Drop Editor & Publishing
- **Multi-Filter Grid View (`/timetable`)**: Filter timetables by Schedule, Section, Faculty, Course, or Room using live `SearchableSelect` dropdowns.
- **Drag-and-Drop Rescheduling (`@dnd-kit`)**: Pre-validates slot moves against section, faculty, room, break, and continuous-hour rules before saving (`validate-move` / `move-entry`).
- **One-Click Publishing & Notifications**: Transitions a schedule to `PUBLISHED` (`COMPLETED` / `PUBLISHED` workflow), sends SMTP email notifications (`email_utils.py`), and creates in-app alerts via `NotificationBell`.
- **PDF & CSV Export**: Export formatted timetables using `jspdf` / `jspdf-autotable`.

### 4. Workload Analytics & Faculty Mapping
- **Analytics Dashboard (`/analytics`)**: Computes actual teacher weekly hours, utilization percentages (`< 100%`), average utilization, and per-room usage from distinct scheduled timeslots.
- **Faculty Mapping (`/faculty-mapping`)**: Synchronizes scheduled workload percentages and actual assigned courses with Analytics across four views (**Faculty Courses**, **Course Lookup**, **Sections by Faculty**, **Elective Slots**).

### 5. Governance, Change Requests & Notifications
- **Change Request Workflow (`/change-requests`, `/teacher-requests`)**:
  - **HODs** submit teacher addition, deletion, swap, or schedule adjustment requests with readable notes.
  - **Admins** review human-readable change details, approve/reject requests, and trigger notifications.
- **Clickable In-App Notifications (`NotificationBell`)**: Unread counter polling; clicking change-request notifications redirects straight to the Change Requests review view.
- **Audit Logging (`/audit-logs`)**: Records CREATE/UPDATE/DELETE actions, schedule publishes, allocations, and rollovers in an isolated **`audit_db`** database (`AuditLogRouter`).

### 6. Data Management, Rollover & Authentication
- **Inline CRUD & CSV Import (`/data`)**: Editable tables, bulk selection/deletion, sorting, and CSV seeding for Teachers, Courses, Rooms, Sections, Teacher-Course Mappings, and TimeSlots.
- **Semester Rollover & System Health (`/system-health`)**: Automated DB backup (`backup_db`) and semester archive/reset tools protected by explicit `CONFIRM` verification.
- **JWT + Google OAuth 2.0 + Multi-Role Switching**: Standard username/password authentication (`SimpleJWT`), Google One Tap / OAuth sign-in (`@react-oauth/google` + `google-auth`), and master-account role switching.
- **Brand & Theme System**: Amrita Crimson (`rgb(164, 18, 63)`) palette across Light and Dark modes, animated `SCHEDULA` wordmark, Lucide vector icons, modal `Back` navigation, and searchable portal dropdowns (`SearchableSelect`).

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React `19.2`, Vite `7.2`, React Router DOM `7.13`, Tailwind CSS `v4`, Framer Motion `12.33`, `@dnd-kit/core` + `@dnd-kit/sortable`, Lucide React `0.563`, Axios `1.13`, `jspdf` + `jspdf-autotable`, `@react-oauth/google` |
| **Backend** | Python `3.12`, Django `5.0.1`, Django REST Framework `3.14.0`, SimpleJWT `5.3.1`, `django-cors-headers`, `python-decouple`, `dj-database-url`, `google-auth` `2.27.0` |
| **Async / Queue** | Celery `5.3.6`, Redis `5.0.1` (with synchronous fallback) |
| **Databases** | SQLite (`db.sqlite3` + `audit_db.sqlite3`) in local dev; PostgreSQL (`psycopg` `3.3+`) in production |
| **Testing & Tooling** | `pytest` `7.4.4`, `pytest-django`, `pytest-cov`, ESLint `9`, Vitest `4` |
| **Deployment** | Render (`render.yaml`, Gunicorn + WhiteNoise), Vercel (`vercel.json`) |

---

## System Architecture

```mermaid
flowchart TB
    User["User Browser (Admin / HOD / Faculty)"] --> FE["React + Vite SPA (frontend/)"]

    subgraph Frontend ["Frontend Layer"]
        FE --> AuthCtx["AuthContext (JWT + Google OAuth)"]
        FE --> Pages["Role Dashboards, Partial Timetables, Grid DnD, Analytics, Data Mgmt"]
        FE --> API["Axios Client (services/api.js + Token Refresh)"]
    end

    API -->|"REST API (/api/*)"| DRF["Django + DRF Backend (backend/)"]

    subgraph Backend ["Backend Layer"]
        DRF --> Accounts["accounts/ (RBAC Permissions, Multi-Role Switch, Google Auth)"]
        DRF --> Core["core/ (Models, Serializers, Rollover, Audit, Notifications, Data CRUD)"]
        DRF --> Scheduler["scheduler/ (Algorithm Engine, Constraints, Partial Diagnostics, Views)"]
        Scheduler -->|"Async or Sync Fallback"| Tasks["Celery Worker / Email SMTP"]
    end

    Accounts --> DB1[("Primary DB: default\n(db.sqlite3 / PostgreSQL)")]
    Core --> DB1
    Scheduler --> DB1
    Core -->|"AuditLogRouter"| DB2[("Audit DB: audit_db\n(audit_db.sqlite3 / PostgreSQL)")]
    Tasks --> Broker[("Redis Broker")]
```

### Key Architectural Highlights
- **Dual-Database Isolation**: [settings.py](backend/timetable_project/settings.py) separates operational scheduling data (`default`) from immutable governance records (`audit_db`) via `timetable_project.db_router.AuditLogRouter`.
- **Modular Scheduling Package**:
  - `algorithm.py` & `engine.py`: Constraint solver placing practical blocks, core courses, parallel electives, and project phases under strict faculty `< 100%` weekly caps.
  - `constraints.py`: Validation rules for continuous class limits, break boundaries, room/teacher/section conflicts, and drag-and-drop move checks.
  - `diagnostics.py`: Post-generation analyzer for `PARTIAL` schedules identifying missing courses, causes, candidate faculty/rooms, and conflict-free recovery allocations.
- **Portal-Based Reusable UI Controls**: `SearchableSelect` uses a React portal anchored to `document.body` so searchable dropdowns float cleanly above frosted `.card` surfaces across all views.

---

## Role-Based Access Control (RBAC)

| Role | Access & Responsibilities |
| :--- | :--- |
| **ADMIN** | Full system access: Data Management, Faculty Mapping, Generate Schedule, Partial Timetables Diagnostics & Allocation, View/Edit/Publish Timetables, Analytics, User Management, Approve/Reject Change Requests, Audit Logs, Database Backup & Semester Rollover. |
| **HOD** | Department governance: Manage Faculty Requests, submit Change Requests, View Timetables, inspect Analytics, Faculty Mapping, and Partial Timetables Diagnostics. |
| **FACULTY** | Personal timetable view (`/timetable`), scheduled class overview, notifications, and multi-role account switching when mapped. |

---

## How to Use SCHEDULA

### 1. Sign In
- Navigate to `/login` and authenticate with your username & password or **Sign in with Google** (when `GOOGLE_CLIENT_ID` / `VITE_GOOGLE_CLIENT_ID` are configured).
- If an account holds multiple linked roles (e.g., Admin + Faculty), use the role switcher in the header/login prompt.

### 2. Manage Academic Data & Mappings (Admin)
1. Open **Data Management** (`/data`) to add, inline-edit, bulk-delete, or CSV-import **Teachers**, **Courses**, **Rooms**, **Sections**, **Mappings**, and **TimeSlots**.
2. Open **Faculty Mapping** (`/faculty-mapping`) to inspect course assignments, elective slot groupings, and live scheduled workload percentages alongside **Analytics**.

### 3. Generate & Inspect Timetables (Admin / HOD)
1. Go to **Generate Schedule** (`/generate`), choose a semester (`odd` / `even`), year filter, and schedule name, and run generation.
2. Open **View Timetable** (`/timetable`) to inspect any generated schedule by section, teacher, course, or room, drag-and-drop sessions cleanly, export PDF/CSV, or **Publish** the timetable to notify faculty.
3. If any timetable finishes with `PARTIAL` status:
   - Open **Partial Timetables** (`/partial-schedules`) from the sidebar or Admin Dashboard.
   - Select the partial timetable from the searchable dropdown.
   - Review each unallocated course's **Reason Behind Unallocation**, **Available Faculty**, **Available Rooms**, and **Most Probable Way of Allocating**.
   - Click **Apply Probable Allocation** (and confirm in the modal) to commit a conflict-free allocation within the faculty member's `< 100%` weekly cap, or switch to the **TBA Room Classes** tab to inspect entries missing physical rooms.

### 4. Change Requests & System Operations
- **HODs** submit teacher or schedule change requests via **Teacher Requests** (`/teacher-requests`) or timetable actions.
- **Admins** review readable request diffs and approve/reject via **Change Requests** (`/change-requests`), monitor **Audit Logs** (`/audit-logs`), and perform backups or semester rollovers on **System Health** (`/system-health`).

---

## Getting Started (Local Development)

### Prerequisites
- **Python** `3.10+` (tested on `3.12.3`)
- **Node.js** `20+` & `npm`
- **Redis** *(optional — Celery tasks automatically fall back to synchronous execution if unavailable)*

### 1. Clone the Repository
```bash
git clone https://github.com/Kanishthika11/Schedula.git
cd Schedula
```

### 2. Configure Environment Variables
Copy `backend/.env.example` to `backend/.env`:
```env
EMAIL_HOST_PASSWORD=your_gmail_app_password
GOOGLE_CLIENT_ID=your_google_client_id
SECRET_KEY=django-insecure-change-me-in-production
DEBUG=True
CELERY_BROKER_URL=redis://localhost:6379/0
CELERY_RESULT_BACKEND=redis://localhost:6379/0
```
For Google Sign-In on the frontend, create `frontend/.env`:
```env
VITE_GOOGLE_CLIENT_ID=your_google_client_id
```

### 3. Backend Setup & Seeding
```bash
cd backend
python -m venv venv
# Windows:
venv\Scripts\activate
# macOS/Linux:
# source venv/bin/activate

pip install -r requirements.txt
python manage.py migrate
python manage.py migrate --database=audit_db
python manage.py import_data --clear
python manage.py create_admin
```

Start the Django development server:
```bash
python manage.py runserver 8000
```

### 4. Frontend Setup
In a separate terminal:
```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173** in your browser.

---

## Project Structure

```text
Schedula/
├── backend/
│   ├── accounts/                     # User model, RBAC permissions, JWT & Google OAuth views
│   ├── core/                         # Core academic models, rollover, backups, notifications, seed commands
│   │   └── management/commands/      # import_data, ensure_admin, ensure_audit_table, backup_db, etc.
│   ├── scheduler/                    # Scheduling API, constraint engine, solver & diagnostics
│   │   ├── algorithm.py              # Backtracking / heuristic timetable generator (<100% teacher cap)
│   │   ├── constraints.py            # Clash, break, lab window & continuous-hours validation
│   │   ├── diagnostics.py            # Partial timetable root-cause & probable allocation analyzer
│   │   ├── email_utils.py            # Schedule publish & deadline reminder emails
│   │   ├── tasks.py                  # Celery task wrappers with synchronous fallback
│   │   └── views.py / urls.py        # Generation, analytics, DnD move, publish & partial diagnostics APIs
│   ├── tests/                        # Pytest suite (API, models, constraints, notifications, rollover, diagnostics)
│   ├── timetable_project/            # Django settings, WSGI, Celery app & AuditLogRouter
│   ├── .env.example
│   ├── manage.py
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/               # SearchableSelect, NotificationBell, ElectiveMappingModal, ProtectedRoute
│   │   ├── context/                  # AuthContext
│   │   ├── pages/
│   │   │   ├── dashboards/           # AdminDashboard, HODDashboard, FacultyDashboard
│   │   │   ├── Analytics.jsx         # Faculty load & room utilization charts
│   │   │   ├── AuditLogs.jsx         # Immutable audit trail viewer
│   │   │   ├── ChangeRequests.jsx    # Admin approval workflow
│   │   │   ├── DataManagement.jsx    # Tabbed CRUD & CSV import
│   │   │   ├── FacultyMapping.jsx    # Faculty courses, lookup, sections & workload %
│   │   │   ├── GenerateSchedule.jsx  # Schedule generator form
│   │   │   ├── Login.jsx             # Credentials + Google SSO login screen
│   │   │   ├── PartialSchedules.jsx  # Partial timetables diagnostics & probable allocation UI
│   │   │   ├── SystemHealth.jsx      # DB backup & semester rollover controls
│   │   │   ├── TeacherRequests.jsx   # HOD faculty/swap request manager
│   │   │   ├── UserManagement.jsx    # Role & user management
│   │   │   └── ViewTimetable.jsx     # Interactive grid, DnD editing & PDF/CSV export
│   │   ├── services/api.js           # Centralized Axios API client & token interceptors
│   │   ├── styles/                   # Page stylesheets (Login.css, etc.)
│   │   ├── __tests__/                # Vitest + RTL tests (App.test.jsx, PartialSchedules.test.jsx)
│   │   ├── App.jsx                   # Sidebar navigation, Light/Dark theme & routes
│   │   └── index.css                 # Amrita Crimson design system & shared UI styles
│   ├── package.json
│   └── vercel.json                   # Vercel standalone frontend build & SPA rewrite config
├── Datasets/                         # Seed CSV datasets for teachers, courses, rooms, sections & timeslots
├── docs/                             # Detailed API, Auth & Database markdown guides
├── .github/workflows/                # CI workflows
├── render.yaml                       # Render backend + PostgreSQL blueprint
├── vercel.json                       # Vercel frontend SPA deployment config
└── README.md
```

---

## Testing

### Backend (`pytest` — 75 Tests)
The backend suite covers scheduler APIs, constraint validation, models, notifications, semester rollover, `< 100%` allocation algorithm rules, RBAC permissions, CSV data ingestion, HOD-Admin workflows, deployment admin bootstrap (`tests/test_ensure_admin.py`), and Partial Timetables diagnostics (`tests/test_partial_diagnostics.py`).

```bash
cd backend
pytest -v
```
Run specific suites (e.g., partial timetable diagnostics or constraints):
```bash
pytest tests/test_partial_diagnostics.py -v
pytest tests/test_constraints.py -v
```

### Frontend (`ESLint`, `Vite Build`, and `Vitest`)
Frontend component and integration tests live in `frontend/src/__tests__/`:
- `App.test.jsx`: Login flow, unauthenticated redirects, `SCHEDULA` branding, and Admin sidebar `Partial Timetables` routing.
- `PartialSchedules.test.jsx`: Partial schedule selector labels, unallocated course reasons, compact faculty/room name chips, TBA room table, and `Apply Probable Allocation` modal flow.

```bash
cd frontend
npm run lint
npm run build
npm run test -- --run   # Requires Node.js >= 20.19 (for jsdom v28)
```

---

## Deployment
- **Backend ([render.yaml](render.yaml))**: Provisions the Django + Gunicorn web service and a free PostgreSQL database (`timetable-db` shared by `DATABASE_URL` and `AUDIT_DATABASE_URL`), runs `collectstatic`, migrates `default` & `audit_db`, runs `ensure_audit_table` & `ensure_admin`, seeds initial `Datasets/` if empty (`import_data`), and enforces Vercel CORS via `CORS_ALLOWED_ORIGINS` and `CORS_ALLOWED_ORIGIN_REGEXES`.
- **Frontend ([frontend/vercel.json](frontend/vercel.json) & [vercel.json](vercel.json))**: Builds `frontend/dist` via Vite with `VITE_API_URL` pointing to the Render API and configures SPA client-side route rewrites.

---

## Project Background

This project was initially developed as part of an academic team project for the Software Engineering course. Following its completion, I continued working on the application independently, making improvements, fixing existing issues, introducing additional features, and preparing it for deployment.

This repository represents my independently maintained and enhanced version of the original academic project.
