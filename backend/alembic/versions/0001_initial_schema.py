"""Initial PostgreSQL schema for Skill Evidence Verification System

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-06 10:40:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    user_role_enum = postgresql.ENUM("student", "admin", name="user_role_enum", create_type=False)
    verification_status_enum = postgresql.ENUM(
        "VERIFIED",
        "PARTIALLY_VERIFIED",
        "UNVERIFIED",
        "INSUFFICIENT_EVIDENCE",
        name="verification_status_enum",
        create_type=False,
    )
    certificate_status_enum = postgresql.ENUM(
        "VERIFIED",
        "PARTIALLY_VERIFIED",
        "UNVERIFIED",
        name="certificate_status_enum",
        create_type=False,
    )

    user_role_enum.create(op.get_bind(), checkfirst=True)
    verification_status_enum.create(op.get_bind(), checkfirst=True)
    certificate_status_enum.create(op.get_bind(), checkfirst=True)

    op.create_table(
        "users",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("full_name", sa.String(length=255), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("role", user_role_enum, nullable=False, server_default="student"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    op.create_table(
        "students",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("roll_number", sa.String(length=64), nullable=False),
        sa.Column("department", sa.String(length=120), nullable=False),
        sa.Column("graduation_year", sa.Integer(), nullable=False),
        sa.Column("cgpa", sa.Float(), nullable=True),
        sa.Column("github_username", sa.String(length=100), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )
    op.create_index("ix_students_roll_number", "students", ["roll_number"], unique=True)

    op.create_table(
        "resumes",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "student_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("students.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("file_name", sa.String(length=255), nullable=False),
        sa.Column("file_size_bytes", sa.Integer(), nullable=False),
        sa.Column("page_count", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("extracted_text", sa.Text(), nullable=False),
        sa.Column("sections_detected", postgresql.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("uploaded_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )
    op.create_index("ix_resumes_student_id", "resumes", ["student_id"])

    op.create_table(
        "extracted_skills",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "student_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("students.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "resume_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("resumes.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column("skill_name", sa.String(length=120), nullable=False),
        sa.Column("normalized_name", sa.String(length=120), nullable=False),
        sa.Column("category", sa.String(length=80), nullable=False),
        sa.Column("source_section", sa.String(length=80), nullable=False, server_default="General"),
        sa.Column("mention_count", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("confidence", sa.Float(), nullable=False, server_default="0.8"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.UniqueConstraint("student_id", "normalized_name", name="uq_student_extracted_skill"),
    )
    op.create_index("ix_extracted_skills_student_id", "extracted_skills", ["student_id"])
    op.create_index("ix_extracted_skills_normalized_name", "extracted_skills", ["normalized_name"])

    op.create_table(
        "certificates",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "student_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("students.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("issuer", sa.String(length=255), nullable=False),
        sa.Column("credential_id", sa.String(length=120), nullable=True),
        sa.Column("verification_url", sa.String(length=500), nullable=True),
        sa.Column("issued_date", sa.String(length=32), nullable=True),
        sa.Column("file_name", sa.String(length=255), nullable=True),
        sa.Column("extracted_text", sa.Text(), nullable=True),
        sa.Column("claimed_skills", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("verification_status", certificate_status_enum, nullable=False, server_default="PARTIALLY_VERIFIED"),
        sa.Column("verification_notes", sa.Text(), nullable=False),
        sa.Column("trust_score", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )
    op.create_index("ix_certificates_student_id", "certificates", ["student_id"])

    op.create_table(
        "github_repositories",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "student_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("students.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("github_username", sa.String(length=100), nullable=False),
        sa.Column("repo_name", sa.String(length=200), nullable=False),
        sa.Column("repo_full_name", sa.String(length=300), nullable=False),
        sa.Column("repo_url", sa.String(length=500), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("primary_language", sa.String(length=80), nullable=True),
        sa.Column("languages_breakdown", postgresql.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("detected_frameworks", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("stars_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("forks_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("commits_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("has_readme", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("has_tests", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("last_pushed_at", sa.String(length=64), nullable=True),
        sa.Column("analyzed_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.UniqueConstraint("student_id", "repo_full_name", name="uq_student_github_repo"),
    )
    op.create_index("ix_github_repositories_student_id", "github_repositories", ["student_id"])

    op.create_table(
        "code_analyses",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "student_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("students.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("file_name", sa.String(length=255), nullable=False),
        sa.Column("language", sa.String(length=64), nullable=False),
        sa.Column("source_code", sa.Text(), nullable=False),
        sa.Column("lines_of_code", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("function_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("class_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("import_statements", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("detected_skills", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("quality_metrics", postgresql.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("code_score", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("analyzed_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )
    op.create_index("ix_code_analyses_student_id", "code_analyses", ["student_id"])

    op.create_table(
        "skill_verifications",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "student_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("students.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("skill_name", sa.String(length=120), nullable=False),
        sa.Column("normalized_skill", sa.String(length=120), nullable=False),
        sa.Column("category", sa.String(length=80), nullable=False),
        sa.Column("claimed_in_resume", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("resume_score", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("certificate_score", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("github_score", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("code_score", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("final_score", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("status", verification_status_enum, nullable=False, server_default="INSUFFICIENT_EVIDENCE"),
        sa.Column("evidence_sources", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("evidence_details", postgresql.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("calculated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.UniqueConstraint("student_id", "normalized_skill", name="uq_student_skill_verification"),
    )
    op.create_index("ix_skill_verifications_student_id", "skill_verifications", ["student_id"])
    op.create_index("ix_skill_verifications_normalized_skill", "skill_verifications", ["normalized_skill"])

    op.create_table(
        "verification_reports",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "student_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("students.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("overall_score", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("overall_status", verification_status_enum, nullable=False, server_default="INSUFFICIENT_EVIDENCE"),
        sa.Column("total_skills_claimed", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("verified_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("partially_verified_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("unverified_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("insufficient_evidence_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("evidence_summary", postgresql.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("recommendations", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("generated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )
    op.create_index("ix_verification_reports_student_id", "verification_reports", ["student_id"])


def downgrade() -> None:
    op.drop_table("verification_reports")
    op.drop_table("skill_verifications")
    op.drop_table("code_analyses")
    op.drop_table("github_repositories")
    op.drop_table("certificates")
    op.drop_table("extracted_skills")
    op.drop_table("resumes")
    op.drop_table("students")
    op.drop_table("users")
    sa.Enum(name="certificate_status_enum").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="verification_status_enum").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="user_role_enum").drop(op.get_bind(), checkfirst=True)
