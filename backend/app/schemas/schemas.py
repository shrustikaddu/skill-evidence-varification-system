from datetime import datetime
from typing import Any, Dict, List, Optional
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field


class StudentRegisterRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=6, max_length=128)
    roll_number: str = Field(min_length=2, max_length=64)
    department: str = Field(min_length=2, max_length=120)
    graduation_year: int = Field(ge=2020, le=2035)
    cgpa: Optional[float] = Field(default=None, ge=0.0, le=10.0)


class AdminRegisterRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=8, max_length=128)
    passcode: Optional[str] = None


class RecruiterRegisterRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    organization: str = Field(min_length=2, max_length=160)
    password: str = Field(min_length=8, max_length=128)
    passcode: Optional[str] = None


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: Dict[str, Any]
    student: Optional[Dict[str, Any]] = None


class GitHubAnalyzeRequest(BaseModel):
    username: str = Field(min_length=1, max_length=39, pattern=r"^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$")


class CodeAnalyzeRequest(BaseModel):
    file_name: str = Field(min_length=1, max_length=255)
    language: Optional[str] = None
    source_code: str = Field(min_length=10, max_length=200000)


class SkillManualAddRequest(BaseModel):
    skill_name: str = Field(min_length=1, max_length=100)


class SkillUpdateRequest(BaseModel):
    skill_name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    category: Optional[str] = Field(default=None, min_length=2, max_length=80)
    source_section: Optional[str] = Field(default=None, min_length=2, max_length=80)


class StudentUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    department: Optional[str] = Field(default=None, min_length=2, max_length=120)
    graduation_year: Optional[int] = Field(default=None, ge=2020, le=2035)
    cgpa: Optional[float] = Field(default=None, ge=0.0, le=10.0)
    github_username: Optional[str] = Field(default=None, max_length=39)


class CertificateUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=255)
    issuer: Optional[str] = Field(default=None, min_length=2, max_length=255)
    credential_id: Optional[str] = Field(default=None, max_length=120)
    verification_url: Optional[str] = Field(default=None, max_length=500)
    issued_date: Optional[str] = Field(default=None, max_length=32)


class VerificationResultItem(BaseModel):
    id: UUID
    skill_name: str
    category: str
    claimed_in_resume: bool
    resume_score: float
    certificate_score: float
    github_score: float
    code_score: float
    final_score: float
    status: str
    evidence_sources: List[str]
    evidence_details: Dict[str, Any]
    calculated_at: datetime
