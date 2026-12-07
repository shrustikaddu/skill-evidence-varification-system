from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.models import (
    Certificate,
    CodeAnalysis,
    ExtractedSkill,
    GitHubRepository,
    Resume,
    Student,
    User,
)
from app.schemas.schemas import (
    CertificateUpdateRequest,
    CodeAnalyzeRequest,
    GitHubAnalyzeRequest,
    SkillManualAddRequest,
    SkillUpdateRequest,
)
from app.services.certificate_verifier import evaluate_certificate
from app.services.code_analyzer import analyze_source_code
from app.services.github_analyzer import (
    GitHubNotFoundError,
    GitHubRateLimitError,
    GitHubUsernameError,
    analyze_github_profile,
    get_github_api_status,
)
from app.services.resume_parser import extract_resume_pdf, extract_section_excerpts
from app.services.skill_taxonomy import SKILL_BY_NORMALIZED, normalize_skill_name
from app.services.verification_engine import recalculate_student_verification

router = APIRouter(prefix="/api/evidence", tags=["Evidence Modules"])
MAX_PDF_BYTES = 10 * 1024 * 1024


def _get_student_or_403(user: User, db: Session) -> Student:
    student = db.query(Student).filter(Student.user_id == user.id).first()
    if not student:
        raise HTTPException(status_code=403, detail="Student profile required for evidence submission.")
    return student


@router.get("/overview")
def get_student_evidence_overview(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = _get_student_or_403(current_user, db)
    resumes = db.query(Resume).filter(Resume.student_id == student.id).order_by(Resume.uploaded_at.desc()).all()
    skills = db.query(ExtractedSkill).filter(ExtractedSkill.student_id == student.id).order_by(ExtractedSkill.skill_name.asc()).all()
    certs = db.query(Certificate).filter(Certificate.student_id == student.id).order_by(Certificate.created_at.desc()).all()
    repos = db.query(GitHubRepository).filter(GitHubRepository.student_id == student.id).order_by(GitHubRepository.analyzed_at.desc()).all()
    code_items = db.query(CodeAnalysis).filter(CodeAnalysis.student_id == student.id).order_by(CodeAnalysis.analyzed_at.desc()).all()

    return {
        "resumes": [
            {
                "id": str(r.id),
                "file_name": r.file_name,
                "file_size_bytes": r.file_size_bytes,
                "page_count": r.page_count,
                "sections_detected": r.sections_detected,
                "section_excerpts": extract_section_excerpts(r.extracted_text),
                "extracted_text_preview": r.extracted_text[:1200],
                "uploaded_at": r.uploaded_at.isoformat(),
            }
            for r in resumes
        ],
        "extracted_skills": [
            {
                "id": str(s.id),
                "skill_name": s.skill_name,
                "normalized_name": s.normalized_name,
                "category": s.category,
                "source_section": s.source_section,
                "mention_count": s.mention_count,
                "confidence": s.confidence,
            }
            for s in skills
        ],
        "certificates": [
            {
                "id": str(c.id),
                "title": c.title,
                "issuer": c.issuer,
                "credential_id": c.credential_id,
                "verification_url": c.verification_url,
                "issued_date": c.issued_date,
                "file_name": c.file_name,
                "claimed_skills": c.claimed_skills,
                "verification_status": c.verification_status.value,
                "verification_notes": c.verification_notes,
                "trust_score": c.trust_score,
                "created_at": c.created_at.isoformat(),
            }
            for c in certs
        ],
        "github_repositories": [
            {
                "id": str(g.id),
                "github_username": g.github_username,
                "repo_name": g.repo_name,
                "repo_full_name": g.repo_full_name,
                "repo_url": g.repo_url,
                "description": g.description,
                "primary_language": g.primary_language,
                "languages_breakdown": g.languages_breakdown,
                "detected_frameworks": g.detected_frameworks,
                "stars_count": g.stars_count,
                "forks_count": g.forks_count,
                "commits_count": g.commits_count,
                "has_readme": g.has_readme,
                "has_tests": g.has_tests,
                "last_pushed_at": g.last_pushed_at,
            }
            for g in repos
        ],
        "code_analyses": [
            {
                "id": str(ca.id),
                "file_name": ca.file_name,
                "language": ca.language,
                "lines_of_code": ca.lines_of_code,
                "function_count": ca.function_count,
                "class_count": ca.class_count,
                "import_statements": ca.import_statements,
                "detected_skills": ca.detected_skills,
                "quality_metrics": ca.quality_metrics,
                "code_score": ca.code_score,
                "analyzed_at": ca.analyzed_at.isoformat(),
            }
            for ca in code_items
        ],
    }


@router.post("/resume")
async def upload_resume(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = _get_student_or_403(current_user, db)
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF resume files are accepted.")

    pdf_bytes = await file.read()
    if len(pdf_bytes) == 0 or len(pdf_bytes) > MAX_PDF_BYTES:
        raise HTTPException(status_code=400, detail="Resume PDF must be between 1 byte and 10 MB.")

    try:
        parsed = extract_resume_pdf(pdf_bytes)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Failed to parse PDF resume: {exc}") from exc

    resume = Resume(
        student_id=student.id,
        file_name=file.filename,
        file_size_bytes=len(pdf_bytes),
        page_count=parsed["page_count"],
        extracted_text=parsed["extracted_text"],
        sections_detected=parsed["sections_detected"],
    )
    db.add(resume)
    db.flush()

    for skill_data in parsed["skills"]:
        existing = (
            db.query(ExtractedSkill)
            .filter(
                ExtractedSkill.student_id == student.id,
                ExtractedSkill.normalized_name == skill_data["normalized_name"],
            )
            .first()
        )
        if existing:
            existing.resume_id = resume.id
            existing.mention_count = max(existing.mention_count, skill_data["mention_count"])
            existing.confidence = max(existing.confidence, skill_data["confidence"])
            existing.source_section = skill_data["source_section"]
        else:
            db.add(
                ExtractedSkill(
                    student_id=student.id,
                    resume_id=resume.id,
                    skill_name=skill_data["skill_name"],
                    normalized_name=skill_data["normalized_name"],
                    category=skill_data["category"],
                    source_section=skill_data["source_section"],
                    mention_count=skill_data["mention_count"],
                    confidence=skill_data["confidence"],
                )
            )

    db.commit()
    report = recalculate_student_verification(db, student)
    return {
        "message": f"Extracted {len(parsed['skills'])} technical skills from {file.filename}.",
        "skills_count": len(parsed["skills"]),
        "report_id": str(report.id),
    }


@router.post("/skills")
def add_claimed_skill(
    payload: SkillManualAddRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = _get_student_or_403(current_user, db)
    norm = normalize_skill_name(payload.skill_name)
    spec = SKILL_BY_NORMALIZED.get(norm)
    canonical = spec.canonical if spec else payload.skill_name.strip()
    category = spec.category if spec else "Other Technical"

    existing = (
        db.query(ExtractedSkill)
        .filter(ExtractedSkill.student_id == student.id, ExtractedSkill.normalized_name == norm)
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail=f"{canonical} is already in your claimed skills.")

    db.add(
        ExtractedSkill(
            student_id=student.id,
            skill_name=canonical,
            normalized_name=norm,
            category=category,
            source_section="Manual Claim",
            mention_count=1,
            confidence=0.85,
        )
    )
    db.commit()
    recalculate_student_verification(db, student)
    return {"message": f"Added {canonical} to claimed skills."}


@router.post("/certificates")
async def upload_certificate(
    title: str = Form(...),
    issuer: str = Form(...),
    credential_id: Optional[str] = Form(default=None),
    verification_url: Optional[str] = Form(default=None),
    issued_date: Optional[str] = Form(default=None),
    file: Optional[UploadFile] = File(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = _get_student_or_403(current_user, db)
    pdf_bytes: Optional[bytes] = None
    file_name: Optional[str] = None

    if file is not None and file.filename:
        if not file.filename.lower().endswith(".pdf"):
            raise HTTPException(status_code=400, detail="Certificate uploads must be PDF files.")
        pdf_bytes = await file.read()
        if len(pdf_bytes) > MAX_PDF_BYTES:
            raise HTTPException(status_code=400, detail="Certificate PDF exceeds 10 MB limit.")
        file_name = file.filename

    evaluation = evaluate_certificate(
        title=title,
        issuer=issuer,
        credential_id=credential_id,
        verification_url=verification_url,
        issued_date=issued_date,
        pdf_bytes=pdf_bytes,
    )

    cert = Certificate(
        student_id=student.id,
        title=title.strip(),
        issuer=issuer.strip(),
        credential_id=credential_id.strip() if credential_id else None,
        verification_url=verification_url.strip() if verification_url else None,
        issued_date=issued_date.strip() if issued_date else None,
        file_name=file_name,
        extracted_text=evaluation["extracted_text"],
        claimed_skills=evaluation["claimed_skills"],
        verification_status=evaluation["verification_status"],
        verification_notes=evaluation["verification_notes"],
        trust_score=evaluation["trust_score"],
    )
    db.add(cert)
    db.commit()
    recalculate_student_verification(db, student)
    return {"message": "Certificate evaluated and stored.", "status": cert.verification_status.value}


@router.get("/github/status")
async def github_api_status(_: User = Depends(get_current_user)):
    """Return non-sensitive server-side GitHub API rate-limit and token state."""
    return await get_github_api_status()


@router.post("/github")
async def analyze_github(
    payload: GitHubAnalyzeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = _get_student_or_403(current_user, db)
    try:
        result = await analyze_github_profile(payload.username)
    except GitHubUsernameError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except GitHubNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except GitHubRateLimitError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc

    repos = result["repositories"]
    student.github_username = result["username"]
    db.query(GitHubRepository).filter(GitHubRepository.student_id == student.id).delete()

    for repo_data in repos:
        db.add(GitHubRepository(student_id=student.id, **repo_data))

    db.commit()
    recalculate_student_verification(db, student)
    return {
        "message": (
            f"Analyzed {len(repos)} public repositories for {result['username']}."
            if repos
            else f"No public non-forked repositories found for {result['username']}."
        ),
        "username": result["username"],
        "profile": result["profile"],
        "scope_note": result["scope_note"],
        "repositories": repos,
    }


@router.post("/github/explore")
async def explore_public_github(
    payload: GitHubAnalyzeRequest,
    _: User = Depends(get_current_user),
):
    """Explore any public GitHub profile without overwriting student evidence or scores."""
    try:
        result = await analyze_github_profile(payload.username)
    except GitHubUsernameError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except GitHubNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except GitHubRateLimitError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc

    repos = result["repositories"]
    return {
        "username": result["username"],
        "profile": result["profile"],
        "message": (
            f"Explored {len(repos)} public non-forked repositories for @{result['username']} (read-only; student evidence unchanged)."
            if repos
            else f"No public non-forked repositories found for @{result['username']}."
        ),
        "scope_note": result["scope_note"],
        "repositories": repos,
    }


@router.post("/code")
def analyze_code_submission(
    payload: CodeAnalyzeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = _get_student_or_403(current_user, db)
    result = analyze_source_code(payload.file_name, payload.source_code, payload.language)

    record = CodeAnalysis(
        student_id=student.id,
        file_name=result["file_name"],
        language=result["language"],
        source_code=payload.source_code,
        lines_of_code=result["lines_of_code"],
        function_count=result["function_count"],
        class_count=result["class_count"],
        import_statements=result["import_statements"],
        detected_skills=result["detected_skills"],
        quality_metrics=result["quality_metrics"],
        code_score=result["code_score"],
    )
    db.add(record)
    db.commit()
    recalculate_student_verification(db, student)
    return {"message": f"Analyzed {result['file_name']} ({result['language']}).", "analysis": result}


@router.delete("/resumes/{resume_id}")
def delete_resume(
    resume_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = _get_student_or_403(current_user, db)
    resume = db.query(Resume).filter(Resume.id == resume_id, Resume.student_id == student.id).first()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found.")
    db.delete(resume)
    db.commit()
    recalculate_student_verification(db, student)
    return {"message": "Resume removed and verification recalculated."}


@router.put("/skills/{skill_id}")
def update_claimed_skill(
    skill_id: UUID,
    payload: SkillUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = _get_student_or_403(current_user, db)
    skill = (
        db.query(ExtractedSkill)
        .filter(ExtractedSkill.id == skill_id, ExtractedSkill.student_id == student.id)
        .first()
    )
    if not skill:
        raise HTTPException(status_code=404, detail="Skill record not found.")

    if payload.skill_name:
        norm = normalize_skill_name(payload.skill_name)
        dup = (
            db.query(ExtractedSkill)
            .filter(
                ExtractedSkill.student_id == student.id,
                ExtractedSkill.normalized_name == norm,
                ExtractedSkill.id != skill_id,
            )
            .first()
        )
        if dup:
            raise HTTPException(status_code=409, detail="Skill with this normalized name already exists.")
        spec = SKILL_BY_NORMALIZED.get(norm)
        skill.skill_name = spec.canonical if spec else payload.skill_name.strip()
        skill.normalized_name = norm
        if spec and not payload.category:
            skill.category = spec.category

    if payload.category:
        skill.category = payload.category.strip()
    if payload.source_section:
        skill.source_section = payload.source_section.strip()

    db.commit()
    recalculate_student_verification(db, student)
    return {"message": f"Updated skill {skill.skill_name}."}


@router.delete("/skills/{skill_id}")
def delete_claimed_skill(
    skill_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = _get_student_or_403(current_user, db)
    skill = (
        db.query(ExtractedSkill)
        .filter(ExtractedSkill.id == skill_id, ExtractedSkill.student_id == student.id)
        .first()
    )
    if not skill:
        raise HTTPException(status_code=404, detail="Skill record not found.")
    db.delete(skill)
    db.commit()
    recalculate_student_verification(db, student)
    return {"message": "Skill removed."}


@router.put("/certificates/{cert_id}")
def update_certificate(
    cert_id: UUID,
    payload: CertificateUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = _get_student_or_403(current_user, db)
    cert = (
        db.query(Certificate)
        .filter(Certificate.id == cert_id, Certificate.student_id == student.id)
        .first()
    )
    if not cert:
        raise HTTPException(status_code=404, detail="Certificate not found.")

    if payload.title is not None:
        cert.title = payload.title.strip()
    if payload.issuer is not None:
        cert.issuer = payload.issuer.strip()
    if payload.credential_id is not None:
        cert.credential_id = payload.credential_id.strip() or None
    if payload.verification_url is not None:
        cert.verification_url = payload.verification_url.strip() or None
    if payload.issued_date is not None:
        cert.issued_date = payload.issued_date.strip() or None

    evaluation = evaluate_certificate(
        title=cert.title,
        issuer=cert.issuer,
        credential_id=cert.credential_id,
        verification_url=cert.verification_url,
        issued_date=cert.issued_date,
        pdf_bytes=None,
    )
    cert.claimed_skills = evaluation["claimed_skills"]
    cert.verification_status = evaluation["verification_status"]
    cert.verification_notes = evaluation["verification_notes"]
    cert.trust_score = evaluation["trust_score"]

    db.commit()
    recalculate_student_verification(db, student)
    return {"message": "Certificate updated and re-evaluated.", "status": cert.verification_status.value}


@router.delete("/certificates/{cert_id}")
def delete_certificate(
    cert_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = _get_student_or_403(current_user, db)
    cert = (
        db.query(Certificate)
        .filter(Certificate.id == cert_id, Certificate.student_id == student.id)
        .first()
    )
    if not cert:
        raise HTTPException(status_code=404, detail="Certificate not found.")
    db.delete(cert)
    db.commit()
    recalculate_student_verification(db, student)
    return {"message": "Certificate removed."}


@router.delete("/github/{repo_id}")
def delete_github_repository(
    repo_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = _get_student_or_403(current_user, db)
    repo = (
        db.query(GitHubRepository)
        .filter(GitHubRepository.id == repo_id, GitHubRepository.student_id == student.id)
        .first()
    )
    if not repo:
        raise HTTPException(status_code=404, detail="GitHub repository record not found.")
    db.delete(repo)
    db.commit()
    recalculate_student_verification(db, student)
    return {"message": "Repository removed from evidence."}


@router.put("/code/{analysis_id}")
def update_code_submission(
    analysis_id: UUID,
    payload: CodeAnalyzeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = _get_student_or_403(current_user, db)
    record = (
        db.query(CodeAnalysis)
        .filter(CodeAnalysis.id == analysis_id, CodeAnalysis.student_id == student.id)
        .first()
    )
    if not record:
        raise HTTPException(status_code=404, detail="Code analysis record not found.")

    result = analyze_source_code(payload.file_name, payload.source_code, payload.language)
    record.file_name = result["file_name"]
    record.language = result["language"]
    record.source_code = payload.source_code
    record.lines_of_code = result["lines_of_code"]
    record.function_count = result["function_count"]
    record.class_count = result["class_count"]
    record.import_statements = result["import_statements"]
    record.detected_skills = result["detected_skills"]
    record.quality_metrics = result["quality_metrics"]
    record.code_score = result["code_score"]

    db.commit()
    recalculate_student_verification(db, student)
    return {"message": f"Re-analyzed {result['file_name']}.", "analysis": result}


@router.delete("/code/{analysis_id}")
def delete_code_submission(
    analysis_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = _get_student_or_403(current_user, db)
    record = (
        db.query(CodeAnalysis)
        .filter(CodeAnalysis.id == analysis_id, CodeAnalysis.student_id == student.id)
        .first()
    )
    if not record:
        raise HTTPException(status_code=404, detail="Code analysis record not found.")
    db.delete(record)
    db.commit()
    recalculate_student_verification(db, student)
    return {"message": "Code submission removed."}
