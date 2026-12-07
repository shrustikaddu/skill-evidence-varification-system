# Supabase Cloud PostgreSQL & Alembic Setup Guide

## 1. Create a Supabase Project & Get `DATABASE_URL`
1. Sign in to [Supabase](https://supabase.com/) and create a new project.
2. Open **Project Settings -> Database** (or click **Connect** in the project header).
3. Copy the **Connection Pooler (Session or Transaction mode)** URI:
   ```text
   postgresql+psycopg://postgres.<project-ref>:<YOUR-DB-PASSWORD>@aws-0-<region>.pooler.supabase.com:6543/postgres?sslmode=require
   ```
   > Note: Use `postgresql+psycopg://` for SQLAlchemy + `psycopg` v3 (the backend also normalizes `postgresql://` and `postgres://` automatically).

## 2. Configure Environment Variables
1. Copy the template file:
   ```bash
   cp backend/.env.example backend/.env
   ```
2. Populate `backend/.env` (never commit `.env` to git):
   - `DATABASE_URL`: Your Supabase PostgreSQL URI with `?sslmode=require`
   - `JWT_SECRET`: Output of `python3 -c "import secrets; print(secrets.token_hex(32))"`
   - `GITHUB_TOKEN`: Optional GitHub personal access token to avoid 60 req/hr unauthenticated limits
3. If running the AI Studio Node/Express preview with Supabase PostgreSQL, also set `DATABASE_URL` and `JWT_SECRET` in the AI Studio **Secrets** panel.

## 3. Install Python Dependencies & Run Alembic Migrations
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Apply initial schema migration (creates all 9 tables & PostgreSQL enums)
alembic upgrade head
```

## 4. Verify Database Connection & Start FastAPI
```bash
uvicorn app.main:app --reload --port 8000
```
Test the live PostgreSQL connection diagnostic endpoint:
```bash
curl http://localhost:8000/api/db/test
```
It returns the PostgreSQL server version, current database name, connected user, and the list of migrated tables in `public` (`users`, `students`, `resumes`, `extracted_skills`, `certificates`, `github_repositories`, `code_analyses`, `skill_verifications`, `verification_reports`).
