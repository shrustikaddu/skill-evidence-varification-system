import time
from typing import Any, Dict, Generator, Optional

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings, sanitize_db_error


class Base(DeclarativeBase):
    pass


_engine: Optional[Engine] = None
_SessionLocal: Optional[sessionmaker[Session]] = None


def get_engine() -> Engine:
    global _engine
    if _engine is None:
        settings = get_settings()
        db_url = settings.sqlalchemy_database_url
        if not db_url:
            raise RuntimeError(
                "DATABASE_URL is not configured. Set DATABASE_URL in backend/.env to connect to Neon PostgreSQL."
            )
        connect_args: Dict[str, Any] = {}
        if ("neon.tech" in db_url or "supabase.com" in db_url) and "sslmode=" not in db_url:
            connect_args["sslmode"] = "require"

        _engine = create_engine(
            db_url,
            pool_pre_ping=True,
            pool_size=5,
            max_overflow=10,
            pool_recycle=180,
            connect_args=connect_args,
        )
    return _engine


def get_session_factory() -> sessionmaker[Session]:
    global _SessionLocal
    if _SessionLocal is None:
        _SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=get_engine())
    return _SessionLocal


def get_db() -> Generator[Session, None, None]:
    SessionLocal = get_session_factory()
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def test_database_connection() -> Dict[str, Any]:
    """Execute a live PostgreSQL diagnostic query against Neon PostgreSQL."""
    settings = get_settings()
    provider_label = f"Neon PostgreSQL ({settings.NEON_REGION})"
    if not settings.sqlalchemy_database_url:
        return {
            "status": "unconfigured",
            "configured": False,
            "connected": False,
            "provider": provider_label,
            "project": settings.NEON_PROJECT_NAME,
            "region": settings.NEON_REGION,
            "error": "DATABASE_URL is empty. Set DATABASE_URL in backend/.env with your Neon PostgreSQL connection URI.",
        }

    started = time.perf_counter()
    try:
        engine = get_engine()
        with engine.connect() as conn:
            row = conn.execute(
                text("SELECT version() AS version, current_database() AS database_name, current_user AS db_user")
            ).mappings().first()
            tables_rows = conn.execute(
                text(
                    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename"
                )
            ).scalars().all()
            latency_ms = round((time.perf_counter() - started) * 1000, 1)
            return {
                "status": "healthy",
                "configured": True,
                "connected": True,
                "provider": provider_label,
                "project": settings.NEON_PROJECT_NAME,
                "region": settings.NEON_REGION,
                "latency_ms": latency_ms,
                "postgres_version": row["version"] if row else None,
                "database": row["database_name"] if row else None,
                "user": row["db_user"] if row else None,
                "tables": list(tables_rows),
            }
    except Exception as exc:
        return {
            "status": "degraded",
            "configured": True,
            "connected": False,
            "provider": provider_label,
            "project": settings.NEON_PROJECT_NAME,
            "region": settings.NEON_REGION,
            "error": sanitize_db_error(f"PostgreSQL connection failed ({type(exc).__name__}): {exc}"),
        }
