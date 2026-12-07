# Skill Evidence Verification System

A full-stack campus placement platform that verifies students' claimed technical skills against concrete evidence across **resumes**, **certificates**, **public GitHub repositories**, and **submitted source code**.

---

## Architecture & Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS, Lucide Icons
- **Backend API**: Python FastAPI, SQLAlchemy 2.0, Alembic, Pydantic v2, PyMuPDF (`fitz`), ReportLab, `httpx`, PyJWT, `bcrypt`
- **Database**: Neon Serverless PostgreSQL (`psycopg` v3 with TLS `sslmode=require`)
- **Preview Runtime**: Node.js Express + Vite TypeScript server (`server.ts`) exposing matching `/api/*` endpoints when running inside container environments without Python `pip`

---

## Core Modules

1. **Role-Based Authentication & Security**
   - Student, Placement Officer (Admin), and Recruiter registration and sign-in (`POST /api/auth/register`, `register-admin`, `register-recruiter`, `login`).
   - JWT Bearer tokens held strictly in client memory; passwords hashed server-side with `bcrypt` (FastAPI) / `scrypt` (Node).
2. **Student Dashboard & Profile**
   - KPI summary, evidence completion checklist, score gauge, and inline student profile editor (`GET`/`PUT /api/students/me`).
3. **Resume Upload & Skill Extraction**
   - PDF parsing via PyMuPDF (`pdfjs-dist` in Node runtime), section detection, taxonomy normalization, and skill CRUD (`POST` / `PUT` / `DELETE`).
4. **Certificate Upload & Verification**
   - Accredited issuer matching, credential ID checks, HTTPS verification URL checks, and PDF text extraction (`POST` / `PUT` / `DELETE`).
5. **GitHub Repository Analysis**
   - Live GitHub REST API inspection for public repositories, language byte breakdowns, dependency manifests, README/test detection, and commit activity.
6. **Coding Assessment & Inspection**
   - Python AST and multi-language static analysis for functions, classes, imports, error handling, type annotations, documentation, async usage, and code quality scoring (`POST` / `PUT` / `DELETE`).
7. **Verification Engine & Student Score**
   - Cross-references resume claims with external sources and classifies every skill transparently as `VERIFIED`, `PARTIALLY_VERIFIED`, `UNVERIFIED`, or `INSUFFICIENT_EVIDENCE` (no synthetic scores).
8. **Downloadable Verification Reports**
   - Skill-by-skill evidence matrix, improvement recommendations, and generated PDF export (`GET /api/reports/me/pdf`).
9. **Placement Officer Admin Dashboard**
   - Cohort readiness metrics, distribution charts, student filtering, full report inspection, and PDF downloads (`/api/admin/*`).
10. **Recruiter Talent Discovery Dashboard**
    - Filter verified candidates by required technical skills, minimum readiness score, verification status, or cohort search; shortlist candidates, export shortlisted CSV, inspect evidence audits, and download verified PDFs (`/api/recruiter/*`).

---

## Database Schema & Migrations

Defined in `backend/app/models/models.py` and managed by Alembic (`backend/alembic/versions/`):

- `users` (UUID PK, role enum `student | admin | recruiter`, `organization`, `password_hash`)
- `students` (1:1 `users`, `roll_number`, `department`, `graduation_year`, `cgpa`, `github_username`)
- `resumes` (1:N `students`, extracted text & detected sections JSONB)
- `extracted_skills` (1:N `students` / `resumes`, unique per student + normalized skill)
- `certificates` (1:N `students`, verification status, trust score, claimed skills JSONB)
- `github_repositories` (1:N `students`, languages, frameworks, commits, tests/README flags)
- `code_analyses` (1:N `students`, AST/static metrics, detected skills, `code_score`)
- `skill_verifications` (1:N `students`, per-channel scores, final score, verification status)
- `verification_reports` (1:N `students`, cohort readiness summary & recommendations)

Migrations:
- `0001_initial_schema.py`: Creates all 9 PostgreSQL tables, indexes, foreign keys, and enums.
- `0002_add_recruiter_role.py`: Extends `user_role_enum` with `'recruiter'` and adds `users.organization`.

---

## Local Setup Instructions (FastAPI + Neon PostgreSQL + React)

### 1. Configure Environment Variables

Copy the example environment file inside `backend/`:

```bash
cp backend/.env.example backend/.env
```

Set your Neon PostgreSQL connection string and JWT secret in `backend/.env` (never commit `.env` files):

```env
DATABASE_URL=postgresql+psycopg://<USER>:<PASSWORD>@<HOST>.aws.neon.tech/<DBNAME>?sslmode=require
JWT_SECRET=<GENERATE_AT_LEAST_32_RANDOM_CHARS>
CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173
```

*(Optional)* Configure `GITHUB_TOKEN` for higher GitHub REST API rate limits, `ADMIN_BOOTSTRAP_PASSCODE` to gate Placement Officer creation, and `RECRUITER_ACCESS_PASSCODE` to gate Recruiter registration.

### 2. Install Backend Dependencies & Run Migrations

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate        # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head
```

### 3. Start the FastAPI Server

```bash
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Verify Neon PostgreSQL connectivity:

```bash
curl -i http://127.0.0.1:8000/api/health/db
```

### 4. Start the React + Vite Frontend

From the project root in a second terminal:

```bash
npm install
VITE_API_BASE_URL=http://127.0.0.1:8000 npx vite --port 5173
```

Open `http://localhost:5173` in your browser.

---

## All-in-One Node/Express Preview Mode

To run the full-stack app via the unified Express + Vite server on port `3000`:

```bash
npm install
npm run dev
```

When `DATABASE_URL` is configured in the root environment, `server/db.ts` connects directly to Neon PostgreSQL with TLS (`sslmode=require`). If `DATABASE_URL` is unset in local preview, `/api/health/db` reports `503 unconfigured` and uses an ephemeral in-memory session store so the UI remains testable without hardcoded credentials.
