from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.models.models import Student, User, UserRole
from app.schemas.schemas import (
    AdminRegisterRequest,
    LoginRequest,
    RecruiterRegisterRequest,
    StudentRegisterRequest,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def serialize_user(user: User) -> dict:
    return {
        "id": str(user.id),
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role.value,
        "organization": user.organization,
        "created_at": user.created_at.isoformat(),
    }


def serialize_student(student: Student | None) -> dict | None:
    if not student:
        return None
    return {
        "id": str(student.id),
        "roll_number": student.roll_number,
        "department": student.department,
        "graduation_year": student.graduation_year,
        "cgpa": student.cgpa,
        "github_username": student.github_username,
    }


@router.get("/admin-bootstrap-status")
def admin_bootstrap_status(db: Session = Depends(get_db)):
    settings = get_settings()
    has_admin = db.query(User).filter(User.role == UserRole.ADMIN).first() is not None
    passcode_required = bool(settings.ADMIN_BOOTSTRAP_PASSCODE.strip())
    recruiter_passcode_required = bool(settings.RECRUITER_ACCESS_PASSCODE.strip())
    return {
        "can_claim_admin": not has_admin,
        "passcode_required": passcode_required,
        "recruiter_passcode_required": recruiter_passcode_required,
    }


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register_student(payload: StudentRegisterRequest, db: Session = Depends(get_db)):
    if db.query(User).filter(User.email == payload.email.lower()).first():
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    if db.query(Student).filter(Student.roll_number == payload.roll_number.strip()).first():
        raise HTTPException(status_code=409, detail="This roll number is already registered.")

    user = User(
        email=payload.email.lower(),
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role=UserRole.STUDENT,
    )
    db.add(user)
    db.flush()

    student = Student(
        user_id=user.id,
        roll_number=payload.roll_number.strip(),
        department=payload.department.strip(),
        graduation_year=payload.graduation_year,
        cgpa=payload.cgpa,
    )
    db.add(student)
    db.commit()
    db.refresh(user)
    db.refresh(student)

    token = create_access_token(str(user.id), user.role.value)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": serialize_user(user),
        "student": serialize_student(student),
    }


@router.post("/register-admin", status_code=status.HTTP_201_CREATED)
def register_admin(payload: AdminRegisterRequest, db: Session = Depends(get_db)):
    expected_passcode = get_settings().ADMIN_BOOTSTRAP_PASSCODE.strip()
    existing_admin = db.query(User).filter(User.role == UserRole.ADMIN).first()

    if expected_passcode:
        if payload.passcode != expected_passcode:
            raise HTTPException(status_code=403, detail="Invalid placement officer passcode.")
    elif existing_admin is not None:
        raise HTTPException(
            status_code=403,
            detail="An admin account already exists. Configure ADMIN_BOOTSTRAP_PASSCODE to add more officers.",
        )

    if db.query(User).filter(User.email == payload.email.lower()).first():
        raise HTTPException(status_code=409, detail="Email is already registered.")

    user = User(
        email=payload.email.lower(),
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role=UserRole.ADMIN,
        organization="College Placement Cell",
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(str(user.id), user.role.value)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": serialize_user(user),
        "student": None,
    }


@router.post("/register-recruiter", status_code=status.HTTP_201_CREATED)
def register_recruiter(payload: RecruiterRegisterRequest, db: Session = Depends(get_db)):
    expected_passcode = get_settings().RECRUITER_ACCESS_PASSCODE.strip()
    if expected_passcode and payload.passcode != expected_passcode:
        raise HTTPException(status_code=403, detail="Invalid recruiter access code.")

    if db.query(User).filter(User.email == payload.email.lower()).first():
        raise HTTPException(status_code=409, detail="Email is already registered.")

    user = User(
        email=payload.email.lower(),
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role=UserRole.RECRUITER,
        organization=payload.organization.strip(),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(str(user.id), user.role.value)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": serialize_user(user),
        "student": None,
    }


@router.post("/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email.lower()).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    token = create_access_token(str(user.id), user.role.value)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": serialize_user(user),
        "student": serialize_student(user.student_profile),
    }


@router.get("/me")
def get_me(current_user: User = Depends(get_current_user)):
    return {
        "user": serialize_user(current_user),
        "student": serialize_student(current_user.student_profile),
    }
