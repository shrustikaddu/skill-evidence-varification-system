import re
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.models import Student, User
from app.schemas.schemas import StudentUpdateRequest

router = APIRouter(prefix="/api/students", tags=["Students"])


@router.get("/me")
def get_my_student_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = db.query(Student).filter(Student.user_id == current_user.id).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student profile not found.")
    return {
        "user": {
            "id": str(current_user.id),
            "email": current_user.email,
            "full_name": current_user.full_name,
            "role": current_user.role.value,
        },
        "student": {
            "id": str(student.id),
            "roll_number": student.roll_number,
            "department": student.department,
            "graduation_year": student.graduation_year,
            "cgpa": student.cgpa,
            "github_username": student.github_username,
        },
    }


@router.put("/me")
def update_my_student_profile(
    payload: StudentUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = db.query(Student).filter(Student.user_id == current_user.id).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student profile not found.")

    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.department is not None:
        student.department = payload.department.strip()
    if payload.graduation_year is not None:
        student.graduation_year = payload.graduation_year
    if payload.cgpa is not None:
        student.cgpa = payload.cgpa
    if payload.github_username is not None:
        gh = payload.github_username.strip()
        if gh and not re.match(r"^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$", gh):
            raise HTTPException(status_code=400, detail="Invalid GitHub username format.")
        student.github_username = gh or None

    db.commit()
    db.refresh(current_user)
    db.refresh(student)

    return {
        "message": "Student profile updated.",
        "user": {
            "id": str(current_user.id),
            "email": current_user.email,
            "full_name": current_user.full_name,
            "role": current_user.role.value,
            "created_at": current_user.created_at.isoformat(),
        },
        "student": {
            "id": str(student.id),
            "roll_number": student.roll_number,
            "department": student.department,
            "graduation_year": student.graduation_year,
            "cgpa": student.cgpa,
            "github_username": student.github_username,
        },
    }
