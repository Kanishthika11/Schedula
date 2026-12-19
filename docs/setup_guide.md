# SCHEDULA Local Setup Guide

Follow these steps after cloning the repository to run **SCHEDULA** locally.

## Terminal Commands

### Terminal 1: Backend Server
```bash
cd backend

# Create and activate virtual environment
python -m venv venv
# Windows:
venv\Scripts\activate
# macOS/Linux:
# source venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Configure environment variables
cp .env.example .env
# Update backend/.env with your own values before starting

# Initialize Databases
python manage.py migrate
python manage.py migrate --database=audit_db

# Import Seed Datasets & Create Your Admin User
python manage.py import_data --clear
python manage.py createsuperuser

# Run the server
python manage.py runserver 8000
```

### Terminal 2: Celery Worker *(Optional)*
```bash
cd backend
# Activate virtual environment first
celery -A timetable_project worker --loglevel=ERROR
```

### Terminal 3: Frontend Web App
```bash
cd frontend
npm install

# Configure environment variables
cp .env.example .env
# Update frontend/.env with your VITE_API_URL and VITE_GOOGLE_CLIENT_ID

npm run dev
```

---

## Account Management & Security Notes

- In local development, create your administrator account with `python manage.py createsuperuser` (and ensure its `role` is set to `ADMIN`) or use `python manage.py create_admin` **only for local testing**, changing the password immediately in any shared or deployed environment.
- Never commit `.env` files, database snapshots (`.sqlite3`), or OAuth/SMTP credentials to Git.

---

## Required Environment Variables

**Backend (`backend/.env`):**
- `SECRET_KEY`: Strong random Django secret key
- `EMAIL_HOST_USER` / `EMAIL_HOST_PASSWORD`: SMTP sender credentials *(optional)*
- `GOOGLE_CLIENT_ID`: Google OAuth 2.0 Web Client ID *(optional)*
- `CORS_ALLOWED_ORIGINS`: Allowed frontend origins (e.g., `http://localhost:5173`)

**Frontend (`frontend/.env`):**
- `VITE_API_URL`: Backend API URL (e.g., `http://localhost:8000/api`)
- `VITE_GOOGLE_CLIENT_ID`: Matching Google OAuth 2.0 Web Client ID *(optional)*
