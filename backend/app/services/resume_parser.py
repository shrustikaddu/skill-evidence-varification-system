import re
from typing import Any, Dict, List

import fitz  # PyMuPDF

from app.services.skill_taxonomy import SKILL_TAXONOMY


SECTION_HEADERS = {
    "Skills": re.compile(r"^\s*(technical\s+skills|skills|core\s+competencies|tech\s+stack)\b", re.IGNORECASE),
    "Experience": re.compile(r"^\s*(experience|work\s+experience|internships|employment)\b", re.IGNORECASE),
    "Projects": re.compile(r"^\s*(projects|academic\s+projects|personal\s+projects)\b", re.IGNORECASE),
    "Education": re.compile(r"^\s*(education|academic\s+background)\b", re.IGNORECASE),
    "Certifications": re.compile(r"^\s*(certifications|certificates|licenses)\b", re.IGNORECASE),
}


def extract_resume_pdf(pdf_bytes: bytes) -> Dict[str, Any]:
    """Extract full text and section-aware technical skills using PyMuPDF."""
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        page_count = len(doc)
        pages_text = [page.get_text("text") for page in doc]
    finally:
        doc.close()

    full_text = "\n".join(pages_text).strip()
    if not full_text:
        raise ValueError("No selectable text could be extracted from the uploaded PDF.")

    sections: Dict[str, str] = {"General": ""}
    current_section = "General"

    for line in full_text.splitlines():
        matched_section = None
        for sec_name, header_re in SECTION_HEADERS.items():
            if len(line.strip()) <= 45 and header_re.search(line):
                matched_section = sec_name
                break
        if matched_section:
            current_section = matched_section
            sections.setdefault(current_section, "")
        else:
            sections[current_section] = sections.get(current_section, "") + line + "\n"

    extracted_skills: List[Dict[str, Any]] = []
    for spec in SKILL_TAXONOMY:
        total_mentions = 0
        best_section = "General"
        best_section_count = 0

        for sec_name, sec_text in sections.items():
            sec_count = 0
            for pattern in spec.patterns:
                sec_count += len(re.findall(pattern, sec_text, flags=re.IGNORECASE))
            if sec_count > 0:
                total_mentions += sec_count
                if sec_count > best_section_count or (sec_count == best_section_count and sec_name == "Skills"):
                    best_section_count = sec_count
                    best_section = sec_name

        if total_mentions > 0:
            confidence = min(0.98, 0.65 + (0.1 if best_section in ("Skills", "Projects", "Experience") else 0.0) + min(total_mentions, 4) * 0.05)
            extracted_skills.append(
                {
                    "skill_name": spec.canonical,
                    "normalized_name": spec.normalized,
                    "category": spec.category,
                    "source_section": best_section,
                    "mention_count": total_mentions,
                    "confidence": round(confidence, 2),
                }
            )

    sections_detected = {k: len(v.strip()) for k, v in sections.items() if v.strip()}
    section_excerpts = {
        k: v.strip()[:500] for k, v in sections.items() if v.strip() and k != "General"
    }

    return {
        "page_count": page_count,
        "extracted_text": full_text,
        "sections_detected": sections_detected,
        "section_excerpts": section_excerpts,
        "skills": extracted_skills,
    }


def extract_section_excerpts(full_text: str) -> Dict[str, str]:
    sections: Dict[str, str] = {"General": ""}
    current_section = "General"
    for line in full_text.splitlines():
        matched_section = None
        for sec_name, header_re in SECTION_HEADERS.items():
            if len(line.strip()) <= 45 and header_re.search(line):
                matched_section = sec_name
                break
        if matched_section:
            current_section = matched_section
            sections.setdefault(current_section, "")
        else:
            sections[current_section] = sections.get(current_section, "") + line + "\n"
    return {k: v.strip()[:500] for k, v in sections.items() if v.strip() and k != "General"}
