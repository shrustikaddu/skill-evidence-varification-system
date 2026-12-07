# Neon PostgreSQL & Alembic Setup Guide

**Neon Project Details**
- **Organization**: `org-patient-wind-52123452`
- **Project**: `skill-evidence-verification-agent`
- **Region**: `aws-ap-southeast-1`

## 1. Copy Your Neon Connection String
1. Open the [Neon Console](https://console.neon.tech/) under organization `org-patient-wind-52123452`.
2. Select project `skill-evidence-verification-agent` (`aws-ap-southeast-1`).
3. Click **Connect** -> select **SQLAlchemy** or **Connection string** (pooled connection recommended).
   It will look like:
   ```text
   postgresql://neondb_owner:<password>@<endpoint>-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
   ```
   *(The backend automatically normalizes `postgresql://` to `postgresql+psycopg://` and enforces `sslmode=require`.)*

## 2. Configure Environment Variables (Never Commit Secrets)
1. Copy the template file:
   ```bash
   cp backend/.env.example backend/.env
   ```
2. Edit `backend/.env` and set:
   - `DATABASE_URL=<your-neon-connection-string>`
   - `JWT_SECRET=<random-64-char-hex-secret>`
   - `GITHUB_TOKEN=<optional-github-pat>`

## 3. Install Dependencies & Run Alembic Migrations
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate   # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head
```

## 4. Start FastAPI & Verify Neon Database Health
```bash
uvicorn app.main:app --reload --port 8000
```
Verify the Neon connection & tables:
```bash
curl http://127.0.0.1:8000/api/health/db
```

## 5. Run the React Frontend Connected to FastAPI
In a second terminal from the project root:
```bash
VITE_API_BASE_URL=http://127.0.0.1:8000 npm run dev
```
Or if running standalone Vite directly against FastAPI:
```bash
VITE_API_BASE_URL=http://127.0.0.1:8000 npx vite --port 5173
```
