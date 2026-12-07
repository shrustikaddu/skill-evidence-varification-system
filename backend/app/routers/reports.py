import re
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, require_admin, require_recruiter_or_admin
from app.models.models import (
    SkillVerification,
    Student,
    User,
    UserRole,
    VerificationReport,
)
from app.services.report_generator import build_verification_pdf
from app.services.verification_engine import recalculate_student_verification

router = APIRouter(prefix="/api", tags=["Verification, Admin & Recruiter"])


def _safe_filename(roll_number: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_-]", "_", roll_number)


def _build_report_payload(student: Student, user: User, report: VerificationReport, skills: list[SkillVerification]):
    return {
        "student": {
            "id": str(student.id),
            "full_name": user.full_name,
            "email": user.email,
            "roll_number": student.roll_number,
            "department": student.department,
            "graduation_year": student.graduation_year,
            "cgpa": student.cgpa,
            "github_username": student.github_username,
        },
        "report": {
            "id": str(report.id),
            "overall_score": report.overall_score,
            "overall_status": report.overall_status.value,
            "total_skills_claimed": report.total_skills_claimed,
            "verified_count": report.verified_count,
            "partially_verified_count": report.partially_verified_count,
            "unverified_count": report.unverified_count,
            "insufficient_evidence_count": report.insufficient_evidence_count,
            "evidence_summary": report.evidence_summary,
            "recommendations": report.recommendations,
            "generated_at": report.generated_at.isoformat(),
        },
        "skills": [
            {
                "id": str(s.id),
                "skill_name": s.skill_name,
                "normalized_skill": s.normalized_skill,
                "category": s.category,
                "claimed_in_resume": s.claimed_in_resume,
                "resume_score": s.resume_score,
                "certificate_score": s.certificate_score,
                "github_score": s.github_score,
                "code_score": s.code_score,
                "final_score": s.final_score,
                "status": s.status.value,
                "evidence_sources": s.evidence_sources,
                "evidence_details": s.evidence_details,
                "calculated_at": s.calculated_at.isoformat(),
            }
            for s in skills
        ],
    }


@router.post("/verification/recalculate")
def recalculate_my_verification(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = db.query(Student).filter(Student.user_id == current_user.id).first()
    if not student:
        raise HTTPException(status_code=403, detail="Student profile required.")
    report = recalculate_student_verification(db, student)
    skills = db.query(SkillVerification).filter(SkillVerification.student_id == student.id).order_by(SkillVerification.final_score.desc()).all()
    return _build_report_payload(student, current_user, report, skills)


@router.get("/reports/me")
def get_my_report(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = db.query(Student).filter(Student.user_id == current_user.id).first()
    if not student:
        raise HTTPException(status_code=403, detail="Student profile required.")
    report = (
        db.query(VerificationReport)
        .filter(VerificationReport.student_id == student.id)
        .order_by(VerificationReport.generated_at.desc())
        .first()
    )
    if not report:
        report = recalculate_student_verification(db, student)
    skills = db.query(SkillVerification).filter(SkillVerification.student_id == student.id).order_by(SkillVerification.final_score.desc()).all()
    return _build_report_payload(student, current_user, report, skills)


@router.get("/reports/me/pdf")
def download_my_report_pdf(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = db.query(Student).filter(Student.user_id == current_user.id).first()
    if not student:
        raise HTTPException(status_code=403, detail="Student profile required.")
    report = (
        db.query(VerificationReport)
        .filter(VerificationReport.student_id == student.id)
        .order_by(VerificationReport.generated_at.desc())
        .first()
    )
    if not report:
        report = recalculate_student_verification(db, student)
    skills = db.query(SkillVerification).filter(SkillVerification.student_id == student.id).order_by(SkillVerification.final_score.desc()).all()
    pdf_bytes = build_verification_pdf(current_user, student, report, skills)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="verification_report_{_safe_filename(student.roll_number)}.pdf"'},
    )


@router.get("/admin/students")
def admin_list_students(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    students = db.query(Student).join(User).filter(User.role == UserRole.STUDENT).all()
    items = []
    for student in students:
        latest_report = (
            db.query(VerificationReport)
            .filter(VerificationReport.student_id == student.id)
            .order_by(VerificationReport.generated_at.desc())
            .first()
        )
        items.append(
            {
                "student_id": str(student.id),
                "full_name": student.user.full_name,
                "email": student.user.email,
                "roll_number": student.roll_number,
                "department": student.department,
                "graduation_year": student.graduation_year,
                "cgpa": student.cgpa,
                "github_username": student.github_username,
                "overall_score": latest_report.overall_score if latest_report else 0.0,
                "overall_status": latest_report.overall_status.value if latest_report else "INSUFFICIENT_EVIDENCE",
                "total_skills_claimed": latest_report.total_skills_claimed if latest_report else 0,
                "verified_count": latest_report.verified_count if latest_report else 0,
                "partially_verified_count": latest_report.partially_verified_count if latest_report else 0,
                "unverified_count": latest_report.unverified_count if latest_report else 0,
                "insufficient_evidence_count": latest_report.insufficient_evidence_count if latest_report else 0,
                "last_updated": latest_report.generated_at.isoformat() if latest_report else student.updated_at.isoformat(),
            }
        )
    return {"students": items}


@router.get("/admin/students/{student_id}/report")
def admin_student_report(
    student_id: UUID,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    student = db.query(Student).filter(Student.id == student_id).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student record not found.")
    report = (
        db.query(VerificationReport)
        .filter(VerificationReport.student_id == student.id)
        .order_by(VerificationReport.generated_at.desc())
        .first()
    )
    if not report:
        report = recalculate_student_verification(db, student)
    skills = db.query(SkillVerification).filter(SkillVerification.student_id == student.id).order_by(SkillVerification.final_score.desc()).all()
    return _build_report_payload(student, student.user, report, skills)


@router.get("/admin/students/{student_id}/pdf")
def admin_student_report_pdf(
    student_id: UUID,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    student = db.query(Student).filter(Student.id == student_id).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student record not found.")
    report = (
        db.query(VerificationReport)
        .filter(VerificationReport.student_id == student.id)
        .order_by(VerificationReport.generated_at.desc())
        .first()
    )
    if not report:
        report = recalculate_student_verification(db, student)
    skills = db.query(SkillVerification).filter(SkillVerification.student_id == student.id).order_by(SkillVerification.final_score.desc()).all()
    pdf_bytes = build_verification_pdf(student.user, student, report, skills)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="verification_report_{_safe_filename(student.roll_number)}.pdf"'},
    )


@router.get("/recruiter/candidates")
def recruiter_list_candidates(
    _: User = Depends(require_recruiter_or_admin),
    db: Session = Depends(get_db),
):
    students = db.query(Student).join(User).filter(User.role == UserRole.STUDENT).all()
    candidates = []
    for student in students:
        latest_report = (
            db.query(VerificationReport)
            .filter(VerificationReport.student_id == student.id)
            .order_by(VerificationReport.generated_at.desc())
            .first()
        )
        skills = (
            db.query(SkillVerification)
            .filter(SkillVerification.student_id == student.id)
            .order_by(SkillVerification.final_score.desc())
            .all()
        )
        candidates.append(
            {
                "student_id": str(student.id),
                "full_name": student.user.full_name,
                "email": "Contact via Placement Cell",
                "roll_number": student.roll_number,
                "department": student.department,
                "graduation_year": student.graduation_year,
                "cgpa": student.cgpa,
                "github_username": student.github_username,
                "overall_score": latest_report.overall_score if latest_report else 0.0,
                "overall_status": latest_report.overall_status.value if latest_report else "INSUFFICIENT_EVIDENCE",
                "total_skills_claimed": latest_report.total_skills_claimed if latest_report else 0,
                "verified_count": latest_report.verified_count if latest_report else 0,
                "partially_verified_count": latest_report.partially_verified_count if latest_report else 0,
                "unverified_count": latest_report.unverified_count if latest_report else 0,
                "insufficient_evidence_count": latest_report.insufficient_evidence_count if latest_report else 0,
                "evidence_summary": latest_report.evidence_summary if latest_report else {
                    "resumes_uploaded": 0,
                    "certificates_uploaded": 0,
                    "github_repos_analyzed": 0,
                    "code_files_analyzed": 0,
                },
                "skills": [
                    {
                        "skill_name": s.skill_name,
                        "normalized_skill": s.normalized_skill,
                        "category": s.category,
                        "final_score": s.final_score,
                        "status": s.status.value,
                        "evidence_sources": s.evidence_sources,
                    }
                    for s in skills
                ],
                "last_updated": latest_report.generated_at.isoformat() if latest_report else student.updated_at.isoformat(),
            }
        )
    candidates.sort(key=lambda item: item["overall_score"], reverse=True)
    return {"candidates": candidates}


@router.get("/recruiter/candidates/{student_id}/report")
def recruiter_candidate_report(
    student_id: UUID,
    _: User = Depends(require_recruiter_or_admin),
    db: Session = Depends(get_db),
):
    student = db.query(Student).filter(Student.id == student_id).first()
    if not student:
        raise HTTPException(status_code=404, detail="Candidate record not found.")
    report = (
        db.query(VerificationReport)
        .filter(VerificationReport.student_id == student.id)
        .order_by(VerificationReport.generated_at.desc())
        .first()
    )
    if not report:
        report = recalculate_student_verification(db, student)
    skills = db.query(SkillVerification).filter(SkillVerification.student_id == student.id).order_by(SkillVerification.final_score.desc()).all()
    payload = _build_report_payload(student, student.user, report, skills)
    payload["student"]["email"] = "Contact via Placement Cell"
    return payload


@router.get("/recruiter/candidates/{student_id}/pdf")
def recruiter_candidate_report_pdf(
    student_id: UUID,
    _: User = Depends(require_recruiter_or_admin),
    db: Session = Depends(get_db),
):
    student = db.query(Student).filter(Student.id == student_id).first()
    if not student:
        raise HTTPException(status_code=404, detail="Candidate record not found.")
    report = (
        db.query(VerificationReport)
        .filter(VerificationReport.student_id == student.id)
        .order_by(VerificationReport.generated_at.desc())
        .first()
    )
    if not report:
        report = recalculate_student_verification(db, student)
    skills = db.query(SkillVerification).filter(SkillVerification.student_id == student.id).order_by(SkillVerification.final_score.desc()).all()
    pdf_bytes = build_verification_pdf(student.user, student, report, skills)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="verification_report_{_safe_filename(student.roll_number)}.pdf"'},
    )
