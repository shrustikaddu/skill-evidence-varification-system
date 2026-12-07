export type UserRole = 'student' | 'admin' | 'recruiter';

export type VerificationStatus =
  | 'VERIFIED'
  | 'PARTIALLY_VERIFIED'
  | 'UNVERIFIED'
  | 'INSUFFICIENT_EVIDENCE';

export type CertificateStatus = 'VERIFIED' | 'PARTIALLY_VERIFIED' | 'UNVERIFIED';

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  organization?: string | null;
  created_at: string;
}

export interface StudentProfile {
  id: string;
  roll_number: string;
  department: string;
  graduation_year: number;
  cgpa: number | null;
  github_username: string | null;
}

export interface ResumeItem {
  id: string;
  file_name: string;
  file_size_bytes: number;
  page_count: number;
  sections_detected: Record<string, number>;
  section_excerpts?: Record<string, string>;
  extracted_text_preview: string;
  uploaded_at: string;
}

export interface ExtractedSkillItem {
  id: string;
  skill_name: string;
  normalized_name: string;
  category: string;
  source_section: string;
  mention_count: number;
  confidence: number;
}

export interface CertificateItem {
  id: string;
  title: string;
  issuer: string;
  credential_id: string | null;
  issued_date: string | null;
  file_name: string | null;
  claimed_skills: string[];
  verification_status: CertificateStatus;
  verification_notes: string;
  trust_score: number;
  created_at: string;
}

export interface GitHubRepoItem {
  id: string;
  github_username: string;
  repo_name: string;
  repo_full_name: string;
  repo_url: string;
  description: string | null;
  primary_language: string | null;
  languages_breakdown: Record<string, number>;
  detected_frameworks: string[];
  stars_count: number;
  forks_count: number;
  commits_count: number;
  has_readme: boolean;
  has_tests: boolean;
  last_pushed_at: string | null;
}

export interface PublicGitHubProfile {
  login: string;
  name: string | null;
  avatar_url: string | null;
  bio: string | null;
  company: string | null;
  location: string | null;
  html_url: string;
  public_repos: number;
  followers: number;
  following: number;
}

export interface PublicGitHubRepo {
  github_username: string;
  repo_name: string;
  repo_full_name: string;
  repo_url: string;
  description: string | null;
  primary_language: string | null;
  languages_breakdown: Record<string, number>;
  detected_frameworks: string[];
  stars_count: number;
  forks_count: number;
  commits_count: number;
  has_readme: boolean;
  has_tests: boolean;
  last_pushed_at: string | null;
}

export interface GitHubExploreResponse {
  username: string;
  profile: PublicGitHubProfile;
  message: string;
  scope_note?: string;
  repositories: PublicGitHubRepo[];
}

export type GitHubTokenStatus = 'missing' | 'placeholder' | 'invalid_or_expired' | 'active';

export interface GitHubApiStatus {
  token_configured: boolean;
  token_status: GitHubTokenStatus;
  authenticated: boolean;
  rate_limit: number;
  remaining: number;
  used: number;
  reset_at: string | null;
  matches_pat_format?: boolean;
  github_auth_message?: string | null;
  message: string;
}

export interface CodeAnalysisItem {
  id: string;
  file_name: string;
  language: string;
  lines_of_code: number;
  function_count: number;
  class_count: number;
  import_statements: string[];
  detected_skills: string[];
  quality_metrics: {
    has_error_handling: boolean;
    has_type_annotations: boolean;
    has_documentation: boolean;
    uses_async: boolean;
  };
  code_score: number;
  analyzed_at: string;
}

export interface EvidenceOverview {
  resumes: ResumeItem[];
  extracted_skills: ExtractedSkillItem[];
  certificates: CertificateItem[];
  github_repositories: GitHubRepoItem[];
  code_analyses: CodeAnalysisItem[];
}

export interface SkillVerificationItem {
  id: string;
  skill_name: string;
  normalized_skill: string;
  category: string;
  claimed_in_resume: boolean;
  resume_score: number;
  certificate_score: number;
  github_score: number;
  code_score: number;
  final_score: number;
  status: VerificationStatus;
  evidence_sources: string[];
  evidence_details: {
    certificates: Array<{ title: string; issuer: string; status: string }>;
    github: Array<{ repo: string; commits: number; has_tests: boolean }>;
    code: Array<{ file_name: string; language: string; code_score: number }>;
  };
  calculated_at: string;
}

export interface VerificationReportPayload {
  student: StudentProfile & { full_name: string; email: string };
  report: {
    id: string;
    overall_score: number;
    overall_status: VerificationStatus;
    total_skills_claimed: number;
    verified_count: number;
    partially_verified_count: number;
    unverified_count: number;
    insufficient_evidence_count: number;
    evidence_summary: {
      resumes_uploaded: number;
      certificates_uploaded: number;
      github_repos_analyzed: number;
      code_files_analyzed: number;
    };
    recommendations: string[];
    generated_at: string;
  };
  skills: SkillVerificationItem[];
}

export interface AdminStudentRow {
  student_id: string;
  full_name: string;
  email: string;
  roll_number: string;
  department: string;
  graduation_year: number;
  cgpa: number | null;
  github_username: string | null;
  overall_score: number;
  overall_status: VerificationStatus;
  total_skills_claimed: number;
  verified_count: number;
  partially_verified_count: number;
  unverified_count: number;
  insufficient_evidence_count: number;
  last_updated: string;
}

export interface RecruiterCandidateSkill {
  skill_name: string;
  normalized_skill: string;
  category: string;
  final_score: number;
  status: VerificationStatus;
  evidence_sources: string[];
}

export interface RecruiterCandidateRow extends AdminStudentRow {
  evidence_summary: {
    resumes_uploaded: number;
    certificates_uploaded: number;
    github_repos_analyzed: number;
    code_files_analyzed: number;
  };
  skills: RecruiterCandidateSkill[];
}
