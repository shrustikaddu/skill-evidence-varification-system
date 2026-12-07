import re
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

import fitz

from app.models.models import CertificateStatus
from app.services.skill_taxonomy import find_skills_in_text


TRUSTED_ISSUER_DOMAINS = {
    "coursera.org": "Coursera",
    "edx.org": "edX",
    "udemy.com": "Udemy",
    "credly.com": "Credly",
    "aws.amazon.com": "Amazon Web Services",
    "cloud.google.com": "Google Cloud",
    "learn.microsoft.com": "Microsoft Learn",
    "nptel.ac.in": "NPTEL",
    "hackerrank.com": "HackerRank",
    "kaggle.com": "Kaggle",
    "oracle.com": "Oracle",
    "cisco.com": "Cisco Networking Academy",
    "freecodecamp.org": "freeCodeCamp",
    "deeplearning.ai": "DeepLearning.AI",
}

RECOGNIZED_ISSUERS = (
    "coursera",
    "edx",
    "aws",
    "amazon web services",
    "google",
    "microsoft",
    "oracle",
    "ibm",
    "meta",
    "nptel",
    "iit",
    "mit",
    "stanford",
    "udemy",
    "hackerrank",
    "cisco",
    "freecodecamp",
    "deeplearning.ai",
    "mongodb",
    "linux foundation",
    "cncf",
)


def evaluate_certificate(
    title: str,
    issuer: str,
    credential_id: Optional[str],
    verification_url: Optional[str],
    issued_date: Optional[str],
    pdf_bytes: Optional[bytes] = None,
) -> Dict[str, Any]:
    extracted_text = ""
    if pdf_bytes:
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
        try:
            extracted_text = "\n".join(page.get_text("text") for page in doc).strip()
        finally:
            doc.close()

    combined_text = f"{title}\n{issuer}\n{extracted_text}"
    matched_skills = [s["skill_name"] for s in find_skills_in_text(combined_text)]

    score = 0.0
    reasons: List[str] = []

    issuer_lower = issuer.strip().lower()
    if any(known in issuer_lower for known in RECOGNIZED_ISSUERS):
        score += 30.0
        reasons.append("Recognized issuing authority matched.")
    elif issuer.strip():
        score += 10.0
        reasons.append("Issuer provided, not in standard accreditation registry.")

    url_valid_domain = False
    if verification_url:
        parsed = urlparse(verification_url.strip())
        if parsed.scheme == "https" and parsed.netloc:
            host = parsed.netloc.lower()
            if any(host == dom or host.endswith(f".{dom}") for dom in TRUSTED_ISSUER_DOMAINS):
                score += 35.0
                url_valid_domain = True
                reasons.append(f"HTTPS verification link points to trusted issuer domain ({host}).")
            else:
                score += 15.0
                reasons.append(f"HTTPS verification URL provided ({host}), external domain requires manual officer audit.")
        else:
            reasons.append("Verification URL is not a valid HTTPS link.")

    if credential_id and re.match(r"^[A-Za-z0-9_-]{5,80}$", credential_id.strip()):
        score += 20.0
        reasons.append("Credential ID matches structured identifier format.")
    elif credential_id:
        score += 8.0
        reasons.append("Credential ID provided with non-standard format.")
    else:
        reasons.append("No credential ID supplied.")

    if extracted_text:
        title_tokens = [w for w in re.findall(r"[a-zA-Z]{3,}", title.lower())]
        overlap = sum(1 for tok in title_tokens if tok in extracted_text.lower())
        if overlap >= max(1, len(title_tokens) // 2):
            score += 15.0
            reasons.append("Uploaded certificate PDF text aligns with claimed certificate title.")
        else:
            reasons.append("Uploaded PDF text has limited overlap with certificate title.")

    score = min(100.0, round(score, 1))

    if score >= 70.0 and (url_valid_domain or (credential_id and extracted_text)):
        status = CertificateStatus.VERIFIED
    elif score >= 40.0:
        status = CertificateStatus.PARTIALLY_VERIFIED
    else:
        status = CertificateStatus.UNVERIFIED

    return {
        "extracted_text": extracted_text or None,
        "claimed_skills": matched_skills,
        "verification_status": status,
        "trust_score": score,
        "verification_notes": " ".join(reasons),
    }
