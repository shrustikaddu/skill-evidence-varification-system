export type UserRole = 'student' | 'admin' | 'recruiter';

export type VerificationStatus =
  | 'VERIFIED'
  | 'PARTIALLY_VERIFIED'
  | 'UNVERIFIED'
  | 'INSUFFICIENT_EVIDENCE';

export type CertificateStatus = 'VERIFIED' | 'PARTIALLY_VERIFIED' | 'UNVERIFIED';

export interface UserRecord {
  id: string;
  email: string;
  fullName: string;
  passwordHash: string;
  role: UserRole;
  organization?: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface StudentRecord {
  id: string;
  userId: string;
  rollNumber: string;
  department: string;
  graduationYear: number;
  cgpa: number | null;
  githubUsername: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ResumeRecord {
  id: string;
  studentId: string;
  fileName: string;
  fileSizeBytes: number;
  pageCount: number;
  extractedText: string;
  sectionsDetected: Record<string, number>;
  uploadedAt: string;
}

export interface ExtractedSkillRecord {
  id: string;
  studentId: string;
  resumeId: string | null;
  skillName: string;
  normalizedName: string;
  category: string;
  sourceSection: string;
  mentionCount: number;
  confidence: number;
  createdAt: string;
}

export interface CertificateRecord {
  id: string;
  studentId: string;
  title: string;
  issuer: string;
  credentialId: string | null;
  verificationUrl: string | null;
  issuedDate: string | null;
  fileName: string | null;
  extractedText: string | null;
  claimedSkills: string[];
  verificationStatus: CertificateStatus;
  verificationNotes: string;
  trustScore: number;
  createdAt: string;
}

export interface GitHubRepoRecord {
  id: string;
  studentId: string;
  githubUsername: string;
  repoName: string;
  repoFullName: string;
  repoUrl: string;
  description: string | null;
  primaryLanguage: string | null;
  languagesBreakdown: Record<string, number>;
  detectedFrameworks: string[];
  starsCount: number;
  forksCount: number;
  commitsCount: number;
  hasReadme: boolean;
  hasTests: boolean;
  lastPushedAt: string | null;
  analyzedAt: string;
}

export interface CodeAnalysisRecord {
  id: string;
  studentId: string;
  fileName: string;
  language: string;
  sourceCode: string;
  linesOfCode: number;
  functionCount: number;
  classCount: number;
  importStatements: string[];
  detectedSkills: string[];
  qualityMetrics: {
    has_error_handling: boolean;
    has_type_annotations: boolean;
    has_documentation: boolean;
    uses_async: boolean;
  };
  codeScore: number;
  analyzedAt: string;
}

export interface SkillVerificationRecord {
  id: string;
  studentId: string;
  skillName: string;
  normalizedSkill: string;
  category: string;
  claimedInResume: boolean;
  resumeScore: number;
  certificateScore: number;
  githubScore: number;
  codeScore: number;
  finalScore: number;
  status: VerificationStatus;
  evidenceSources: string[];
  evidenceDetails: {
    certificates: Array<{ title: string; issuer: string; status: string }>;
    github: Array<{ repo: string; commits: number; has_tests: boolean }>;
    code: Array<{ file_name: string; language: string; code_score: number }>;
  };
  calculatedAt: string;
}

export interface VerificationReportRecord {
  id: string;
  studentId: string;
  overallScore: number;
  overallStatus: VerificationStatus;
  totalSkillsClaimed: number;
  verifiedCount: number;
  partiallyVerifiedCount: number;
  unverifiedCount: number;
  insufficientEvidenceCount: number;
  evidenceSummary: {
    resumes_uploaded: number;
    certificates_uploaded: number;
    github_repos_analyzed: number;
    code_files_analyzed: number;
  };
  recommendations: string[];
  generatedAt: string;
}
