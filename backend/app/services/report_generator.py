from io import BytesIO
from typing import List

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.models.models import SkillVerification, Student, User, VerificationReport


def build_verification_pdf(
    user: User,
    student: Student,
    report: VerificationReport,
    skills: List[SkillVerification],
) -> bytes:
    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=letter, topMargin=42, bottomMargin=42, leftMargin=42, rightMargin=42)
    styles = getSampleStyleSheet()

    title_style = ParagraphStyle(
        "ReportTitle",
        parent=styles["Heading1"],
        fontSize=18,
        textColor=colors.HexColor("#0F172A"),
        spaceAfter=6,
    )
    subtitle_style = ParagraphStyle(
        "ReportSubtitle",
        parent=styles["Normal"],
        fontSize=10,
        textColor=colors.HexColor("#475569"),
        spaceAfter=16,
    )
    section_style = ParagraphStyle(
        "SectionHeading",
        parent=styles["Heading2"],
        fontSize=13,
        textColor=colors.HexColor("#1D4ED8"),
        spaceBefore=14,
        spaceAfter=8,
    )

    elements = [
        Paragraph("Skill Evidence Verification Report", title_style),
        Paragraph(
            f"Candidate: {user.full_name} ({student.roll_number}) | Department: {student.department} | Class of {student.graduation_year}",
            subtitle_style,
        ),
    ]

    summary_data = [
        ["Overall Score", "Overall Status", "Claimed Skills", "Verified", "Partial", "Unverified", "Insufficient"],
        [
            f"{report.overall_score:.1f}%",
            report.overall_status.value.replace("_", " "),
            str(report.total_skills_claimed),
            str(report.verified_count),
            str(report.partially_verified_count),
            str(report.unverified_count),
            str(report.insufficient_evidence_count),
        ],
    ]
    summary_table = Table(summary_data, colWidths=[72, 118, 72, 60, 56, 68, 72])
    summary_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E3A8A")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("BACKGROUND", (0, 1), (-1, -1), colors.HexColor("#F8FAFC")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(summary_table)

    elements.append(Paragraph("Skill-Wise Verification Matrix", section_style))
    skill_rows = [["Skill", "Category", "Cert", "GitHub", "Code", "Final", "Status"]]
    for item in skills:
        skill_rows.append(
            [
                item.skill_name,
                item.category,
                f"{item.certificate_score:.0f}",
                f"{item.github_score:.0f}",
                f"{item.code_score:.0f}",
                f"{item.final_score:.1f}%",
                item.status.value.replace("_", " "),
            ]
        )

    skill_table = Table(skill_rows, colWidths=[108, 105, 44, 48, 44, 52, 117])
    skill_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#2563EB")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E2E8F0")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.append(skill_table)
    elements.append(Spacer(1, 12))

    elements.append(Paragraph("Placement Officer Recommendations", section_style))
    for rec in report.recommendations or []:
        elements.append(Paragraph(f"• {rec}", styles["Normal"]))
        elements.append(Spacer(1, 4))

    doc.build(elements)
    return buffer.getvalue()
