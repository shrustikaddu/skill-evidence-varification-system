from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.core.database import test_database_connection
from app.routers import auth, evidence, reports, students

settings = get_settings()

app = FastAPI(
    title="Skill Evidence Verification System API",
    version="1.0.0",
    description="Backend API for verifying college student technical skills across resumes, certificates, GitHub repositories, and code submissions.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$|^https://[a-zA-Z0-9-]+\.run\.app$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, exc: Exception):
    return JSONResponse(status_code=500, content={"detail": str(exc) or "Internal server error."})

app.include_router(auth.router)
app.include_router(students.router)
app.include_router(evidence.router)
app.include_router(reports.router)


@app.get("/api/health")
def health_check():
    return {"status": "ok", "service": settings.APP_NAME}


@app.get("/api/health/db")
def database_health_check():
    result = test_database_connection()
    status_code = 200 if result.get("connected") else 503
    return JSONResponse(status_code=status_code, content=result)


@app.get("/api/db/test")
def database_connection_test():
    return test_database_connection()
