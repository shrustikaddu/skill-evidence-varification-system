import type {
  AdminStudentRow,
  AuthUser,
  EvidenceOverview,
  GitHubApiStatus,
  GitHubExploreResponse,
  RecruiterCandidateRow,
  StudentProfile,
  VerificationReportPayload,
} from './types';

const rawApiBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
const API_BASE = rawApiBase.endsWith('/api') ? rawApiBase.slice(0, -4) : rawApiBase;

function buildUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE}${normalizedPath}`;
}

function formatNetworkError(err: unknown): Error {
  const target = API_BASE || 'same-origin backend';
  if (err instanceof TypeError) {
    return new Error(
      `Unable to reach the backend API (${target}). Verify the server is running and CORS allows this origin.`
    );
  }
  return err instanceof Error ? err : new Error('Network request failed.');
}

async function parseBodySafe(response: Response): Promise<unknown> {
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const rawText = await response.text().catch(() => '');
  if (!rawText) return null;
  if (contentType.includes('application/json') || rawText.trim().startsWith('{') || rawText.trim().startsWith('[')) {
    try {
      return JSON.parse(rawText);
    } catch {
      return null;
    }
  }
  const plain = rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return plain ? { __nonJsonText: plain.slice(0, 240) } : null;
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(buildUrl(path), { ...options, headers });
  } catch (err: unknown) {
    throw formatNetworkError(err);
  }

  const data = await parseBodySafe(response);
  const obj = data && typeof data === 'object' ? (data as Record<string, unknown>) : null;

  if (!response.ok) {
    const serverMsg = obj?.error || obj?.detail || obj?.message || obj?.__nonJsonText;
    const message =
      typeof serverMsg === 'string' && serverMsg.trim()
        ? serverMsg
        : `Request failed with status ${response.status}.`;
    throw new Error(message);
  }

  if (!obj || '__nonJsonText' in obj) {
    throw new Error(
      `Unexpected non-JSON response from ${buildUrl(path)} (HTTP ${response.status}). Check your backend API URL and server status.`
    );
  }

  return obj as T;
}

export const apiClient = {
  getAdminBootstrapStatus(): Promise<{
    can_claim_admin: boolean;
    passcode_required: boolean;
    recruiter_passcode_required?: boolean;
  }> {
    return requestJson('/api/auth/admin-bootstrap-status');
  },

  registerStudent(payload: {
    email: string;
    full_name: string;
    password: string;
    roll_number: string;
    department: string;
    graduation_year: number;
    cgpa: number | null;
  }): Promise<{ access_token: string; user: AuthUser; student: StudentProfile }> {
    return requestJson('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  registerAdmin(payload: {
    email: string;
    full_name: string;
    password: string;
    passcode?: string;
  }): Promise<{ access_token: string; user: AuthUser; student: null }> {
    return requestJson('/api/auth/register-admin', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  registerRecruiter(payload: {
    email: string;
    full_name: string;
    organization: string;
    password: string;
    passcode?: string;
  }): Promise<{ access_token: string; user: AuthUser; student: null }> {
    return requestJson('/api/auth/register-recruiter', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  login(payload: {
    email: string;
    password: string;
  }): Promise<{ access_token: string; user: AuthUser; student: StudentProfile | null }> {
    return requestJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateStudentProfile(
    token: string,
    payload: {
      full_name?: string;
      department?: string;
      graduation_year?: number;
      cgpa?: number | null;
      github_username?: string | null;
    }
  ): Promise<{ message: string; user: AuthUser; student: StudentProfile }> {
    return requestJson(
      '/api/students/me',
      { method: 'PUT', body: JSON.stringify(payload) },
      token
    );
  },

  getEvidenceOverview(token: string): Promise<EvidenceOverview> {
    return requestJson('/api/evidence/overview', {}, token);
  },

  uploadResume(token: string, file: File): Promise<{ message: string; skills_count: number }> {
    const form = new FormData();
    form.append('file', file);
    return requestJson('/api/evidence/resume', { method: 'POST', body: form }, token);
  },

  deleteResume(token: string, resumeId: string): Promise<{ message: string }> {
    return requestJson(`/api/evidence/resumes/${encodeURIComponent(resumeId)}`, { method: 'DELETE' }, token);
  },

  addManualSkill(token: string, skillName: string): Promise<{ message: string }> {
    return requestJson(
      '/api/evidence/skills',
      { method: 'POST', body: JSON.stringify({ skill_name: skillName }) },
      token
    );
  },

  updateSkill(
    token: string,
    skillId: string,
    payload: { skill_name?: string; category?: string; source_section?: string }
  ): Promise<{ message: string }> {
    return requestJson(
      `/api/evidence/skills/${encodeURIComponent(skillId)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      token
    );
  },

  deleteSkill(token: string, skillId: string): Promise<{ message: string }> {
    return requestJson(`/api/evidence/skills/${encodeURIComponent(skillId)}`, { method: 'DELETE' }, token);
  },

  uploadCertificate(
    token: string,
    payload: {
      title: string;
      issuer: string;
      credential_id?: string;
      issued_date?: string;
      file?: File | null;
    }
  ): Promise<{ message: string; status: string }> {
    const form = new FormData();
    form.append('title', payload.title);
    form.append('issuer', payload.issuer);
    if (payload.credential_id) form.append('credential_id', payload.credential_id);
    if (payload.issued_date) form.append('issued_date', payload.issued_date);
    if (payload.file) form.append('file', payload.file);
    return requestJson('/api/evidence/certificates', { method: 'POST', body: form }, token);
  },

  updateCertificate(
    token: string,
    certId: string,
    payload: {
      title?: string;
      issuer?: string;
      credential_id?: string;
      issued_date?: string;
    }
  ): Promise<{ message: string; status: string }> {
    return requestJson(
      `/api/evidence/certificates/${encodeURIComponent(certId)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      token
    );
  },

  deleteCertificate(token: string, certId: string): Promise<{ message: string }> {
    return requestJson(`/api/evidence/certificates/${encodeURIComponent(certId)}`, { method: 'DELETE' }, token);
  },

  getGitHubStatus(token: string): Promise<GitHubApiStatus> {
    return requestJson('/api/evidence/github/status', {}, token);
  },

  analyzeGitHub(token: string, username: string): Promise<GitHubExploreResponse> {
    return requestJson(
      '/api/evidence/github',
      { method: 'POST', body: JSON.stringify({ username }) },
      token
    );
  },

  exploreGitHub(token: string, username: string): Promise<GitHubExploreResponse> {
    return requestJson(
      '/api/evidence/github/explore',
      { method: 'POST', body: JSON.stringify({ username }) },
      token
    );
  },

  deleteGitHubRepo(token: string, repoId: string): Promise<{ message: string }> {
    return requestJson(`/api/evidence/github/${encodeURIComponent(repoId)}`, { method: 'DELETE' }, token);
  },

  analyzeCode(
    token: string,
    payload: { file_name: string; language?: string; source_code: string }
  ): Promise<{ message: string }> {
    return requestJson(
      '/api/evidence/code',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  },

  updateCodeAnalysis(
    token: string,
    analysisId: string,
    payload: { file_name: string; language?: string; source_code: string }
  ): Promise<{ message: string }> {
    return requestJson(
      `/api/evidence/code/${encodeURIComponent(analysisId)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      token
    );
  },

  deleteCodeAnalysis(token: string, analysisId: string): Promise<{ message: string }> {
    return requestJson(`/api/evidence/code/${encodeURIComponent(analysisId)}`, { method: 'DELETE' }, token);
  },

  recalculateVerification(token: string): Promise<VerificationReportPayload> {
    return requestJson('/api/verification/recalculate', { method: 'POST' }, token);
  },

  getMyReport(token: string): Promise<VerificationReportPayload> {
    return requestJson('/api/reports/me', {}, token);
  },

  async downloadPdf(token: string, urlPath: string, fallbackFileName: string): Promise<void> {
    let response: Response;
    try {
      response = await fetch(buildUrl(urlPath), {
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (err: unknown) {
      throw formatNetworkError(err);
    }
    if (!response.ok) {
      const errBody = await parseBodySafe(response);
      const obj = errBody && typeof errBody === 'object' ? (errBody as Record<string, unknown>) : null;
      const msg = obj?.error || obj?.detail || obj?.message;
      throw new Error(typeof msg === 'string' && msg.trim() ? msg : 'Failed to generate PDF report.');
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fallbackFileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },

  adminListStudents(token: string): Promise<{ students: AdminStudentRow[] }> {
    return requestJson('/api/admin/students', {}, token);
  },

  adminGetStudentReport(token: string, studentId: string): Promise<VerificationReportPayload> {
    return requestJson(`/api/admin/students/${encodeURIComponent(studentId)}/report`, {}, token);
  },

  recruiterListCandidates(token: string): Promise<{ candidates: RecruiterCandidateRow[] }> {
    return requestJson('/api/recruiter/candidates', {}, token);
  },

  recruiterGetCandidateReport(token: string, studentId: string): Promise<VerificationReportPayload> {
    return requestJson(`/api/recruiter/candidates/${encodeURIComponent(studentId)}/report`, {}, token);
  },
};
