from datetime import datetime, timezone
from typing import Any, Dict, List

from sqlalchemy.orm import Session

from app.models.models import (
    Certificate,
    CertificateStatus,
    CodeAnalysis,
    ExtractedSkill,
    GitHubRepository,
    SkillVerification,
    Student,
    VerificationReport,
    VerificationStatus,
)
from app.services.skill_taxonomy import SKILL_BY_NORMALIZED, normalize_skill_name


def recalculate_student_verification(db: Session, student: Student) -> VerificationReport:
    """Compare claimed skills against real evidence from Certificates, GitHub, and Code."""
    extracted = db.query(ExtractedSkill).filter(ExtractedSkill.student_id == student.id).all()
    certificates = db.query(Certificate).filter(Certificate.student_id == student.id).all()
    repos = db.query(GitHubRepository).filter(GitHubRepository.student_id == student.id).all()
    code_items = db.query(CodeAnalysis).filter(CodeAnalysis.student_id == student.id).all()

    submitted_evidence_pillars = sum(
        [
            1 if len(certificates) > 0 else 0,
            1 if len(repos) > 0 else 0,
            1 if len(code_items) > 0 else 0,
        ]
    )

    skill_map: Dict[str, Dict[str, Any]] = {}
    for sk in extracted:
        skill_map[sk.normalized_name] = {
            "skill_name": sk.skill_name,
            "normalized_skill": sk.normalized_name,
            "category": sk.category,
            "claimed_in_resume": True,
            "resume_score": round(sk.confidence * 100.0, 1),
        }

    # Include verified skills demonstrated in code/GitHub even if omitted from resume
    for repo in repos:
        for lang in (repo.languages_breakdown or {}).keys():
            norm = normalize_skill_name(lang)
            if norm not in skill_map and norm in SKILL_BY_NORMALIZED:
                spec = SKILL_BY_NORMALIZED[norm]
                skill_map[norm] = {
                    "skill_name": spec.canonical,
                    "normalized_skill": norm,
                    "category": spec.category,
                    "claimed_in_resume": False,
                    "resume_score": 0.0,
                }
        for fw in repo.detected_frameworks or []:
            norm = normalize_skill_name(fw)
            if norm not in skill_map and norm in SKILL_BY_NORMALIZED:
                spec = SKILL_BY_NORMALIZED[norm]
                skill_map[norm] = {
                    "skill_name": spec.canonical,
                    "normalized_skill": norm,
                    "category": spec.category,
                    "claimed_in_resume": False,
                    "resume_score": 0.0,
                }

    db.query(SkillVerification).filter(SkillVerification.student_id == student.id).delete()

    verified_count = 0
    partial_count = 0
    unverified_count = 0
    insufficient_count = 0
    total_score_sum = 0.0
    skill_count = 0

    for norm_skill, info in skill_map.items():
        # Certificate evidence
        cert_matches: List[Dict[str, Any]] = []
        cert_score = 0.0
        for cert in certificates:
            cert_norm_skills = {normalize_skill_name(s) for s in (cert.claimed_skills or [])}
            if norm_skill in cert_norm_skills:
                multiplier = 1.0 if cert.verification_status == CertificateStatus.VERIFIED else 0.65 if cert.verification_status == CertificateStatus.PARTIALLY_VERIFIED else 0.2
                cert_score = max(cert_score, min(100.0, cert.trust_score * multiplier))
                cert_matches.append({"title": cert.title, "issuer": cert.issuer, "status": cert.verification_status.value})

        # GitHub evidence
        gh_matches: List[Dict[str, Any]] = []
        gh_score = 0.0
        for repo in repos:
            lang_norms = {normalize_skill_name(k): v for k, v in (repo.languages_breakdown or {}).items()}
            fw_norms = {normalize_skill_name(f) for f in (repo.detected_frameworks or [])}
            if norm_skill in lang_norms or norm_skill in fw_norms:
                repo_strength = 55.0 + min(25.0, repo.commits_count * 1.5) + (10.0 if repo.has_readme else 0.0) + (10.0 if repo.has_tests else 0.0)
                gh_score = max(gh_score, min(100.0, round(repo_strength, 1)))
                gh_matches.append({"repo": repo.repo_full_name, "commits": repo.commits_count, "has_tests": repo.has_tests})

        # Code analysis evidence
        code_matches: List[Dict[str, Any]] = []
        code_score = 0.0
        for item in code_items:
            detected_norms = {normalize_skill_name(s) for s in (item.detected_skills or [])}
            if norm_skill in detected_norms:
                code_score = max(code_score, float(item.code_score))
                code_matches.append({"file_name": item.file_name, "language": item.language, "code_score": item.code_score})

        evidence_sources: List[str] = []
        if info["claimed_in_resume"]:
            evidence_sources.append("Resume")
        if cert_matches:
            evidence_sources.append("Certificate")
        if gh_matches:
            evidence_sources.append("GitHub")
        if code_matches:
            evidence_sources.append("Code Analysis")

        corroborating_sources = sum([1 if cert_matches else 0, 1 if gh_matches else 0, 1 if code_matches else 0])

        # Weighted verification score across external evidence (40% GitHub, 35% Code, 25% Certificate)
        weighted_evidence = round(gh_score * 0.40 + code_score * 0.35 + cert_score * 0.25, 1)

        if submitted_evidence_pillars == 0:
            status = VerificationStatus.INSUFFICIENT_EVIDENCE
            final_score = 0.0
        elif corroborating_sources == 0:
            if submitted_evidence_pillars < 2:
                status = VerificationStatus.INSUFFICIENT_EVIDENCE
            else:
                status = VerificationStatus.UNVERIFIED
            final_score = 0.0
        elif corroborating_sources >= 2 and weighted_evidence >= 55.0:
            status = VerificationStatus.VERIFIED
            final_score = min(100.0, round(max(weighted_evidence, 72.0), 1))
        elif corroborating_sources == 1 and max(gh_score, code_score, cert_score) >= 75.0:
            status = VerificationStatus.PARTIALLY_VERIFIED
            final_score = round(max(weighted_evidence, 55.0), 1)
        elif weighted_evidence >= 30.0:
            status = VerificationStatus.PARTIALLY_VERIFIED
            final_score = weighted_evidence
        else:
            status = VerificationStatus.UNVERIFIED
            final_score = weighted_evidence

        if status == VerificationStatus.VERIFIED:
            verified_count += 1
        elif status == VerificationStatus.PARTIALLY_VERIFIED:
            partial_count += 1
        elif status == VerificationStatus.UNVERIFIED:
            unverified_count += 1
        else:
            insufficient_count += 1

        if info["claimed_in_resume"]:
            total_score_sum += final_score
            skill_count += 1

        db.add(
            SkillVerification(
                student_id=student.id,
                skill_name=info["skill_name"],
                normalized_skill=norm_skill,
                category=info["category"],
                claimed_in_resume=info["claimed_in_resume"],
                resume_score=info["resume_score"],
                certificate_score=round(cert_score, 1),
                github_score=round(gh_score, 1),
                code_score=round(code_score, 1),
                final_score=final_score,
                status=status,
                evidence_sources=evidence_sources,
                evidence_details={
                    "certificates": cert_matches,
                    "github": gh_matches,
                    "code": code_matches,
                },
                calculated_at=datetime.now(timezone.utc),
            )
        )

    overall_score = round(total_score_sum / skill_count, 1) if skill_count > 0 else 0.0
    if submitted_evidence_pillars == 0 or skill_count == 0:
        overall_status = VerificationStatus.INSUFFICIENT_EVIDENCE
    elif overall_score >= 70.0 and verified_count >= max(1, skill_count // 2):
        overall_status = VerificationStatus.VERIFIED
    elif overall_score >= 35.0 or (verified_count + partial_count) > 0:
        overall_status = VerificationStatus.PARTIALLY_VERIFIED
    else:
        overall_status = VerificationStatus.UNVERIFIED

    recommendations: List[str] = []
    if len(repos) == 0:
        recommendations.append("Connect and analyze a public GitHub profile to corroborate claimed frameworks and languages.")
    if len(code_items) == 0:
        recommendations.append("Submit representative source code samples to verify coding quality, modularity, and language fluency.")
    if len(certificates) == 0:
        recommendations.append("Upload accredited course or cloud certificates with verifiable credential IDs and HTTPS URLs.")
    if unverified_count > 0:
        recommendations.append(f"{unverified_count} claimed skill(s) lack corroborating evidence; push projects or code samples demonstrating them.")
    if not recommendations:
        recommendations.append("All primary evidence channels are populated. Review skill scores below 70% to strengthen placement readiness.")

    report = VerificationReport(
        student_id=student.id,
        overall_score=overall_score,
        overall_status=overall_status,
        total_skills_claimed=skill_count,
        verified_count=verified_count,
        partially_verified_count=partial_count,
        unverified_count=unverified_count,
        insufficient_evidence_count=insufficient_count,
        evidence_summary={
            "resumes_uploaded": len(student.resumes),
            "certificates_uploaded": len(certificates),
            "github_repos_analyzed": len(repos),
            "code_files_analyzed": len(code_items),
        },
        recommendations=recommendations,
        generated_at=datetime.now(timezone.utc),
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return report
