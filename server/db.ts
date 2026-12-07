import { Pool } from 'pg';
import type {
  CertificateRecord,
  CodeAnalysisRecord,
  ExtractedSkillRecord,
  GitHubRepoRecord,
  ResumeRecord,
  SkillVerificationRecord,
  StudentRecord,
  UserRecord,
  VerificationReportRecord,
} from './types.ts';

declare global {
  var _neonPgPool: Pool | undefined;
}

function normalizeNodePgUrl(rawUrl: string): string {
  let trimmed = rawUrl.trim();
  if (trimmed.startsWith('postgresql+psycopg://')) {
    trimmed = 'postgresql://' + trimmed.slice('postgresql+psycopg://'.length);
  }
  if (trimmed.includes('neon.tech') && !trimmed.includes('sslmode=')) {
    trimmed += (trimmed.includes('?') ? '&' : '?') + 'sslmode=require';
  }
  return trimmed;
}

function sanitizeDbError(message: string): string {
  return message.replace(/postgres(?:ql)?(?:\+\w+)?:\/\/[^\s'"]+/gi, 'postgresql://***:***@***');
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

export function getPgPool(): Pool | null {
  if (!isDatabaseConfigured()) return null;
  if (!global._neonPgPool) {
    const connStr = normalizeNodePgUrl(process.env.DATABASE_URL!);
    const needsSsl =
      connStr.includes('neon.tech') ||
      connStr.includes('supabase.com') ||
      connStr.includes('sslmode=require');
    global._neonPgPool = new Pool({
      connectionString: connStr,
      max: 8,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    });
    global._neonPgPool.on('error', (err) => {
      console.error('Idle PostgreSQL pool error:', sanitizeDbError(err.message));
    });
  }
  return global._neonPgPool;
}

export async function testSupabaseConnection() {
  const providerLabel = 'Neon PostgreSQL (aws-ap-southeast-1)';
  if (!isDatabaseConfigured()) {
    return {
      status: 'unconfigured',
      configured: false,
      connected: false,
      provider: providerLabel,
      project: 'skill-evidence-verification-agent',
      region: 'aws-ap-southeast-1',
      storageMode: 'ephemeral-session',
      error: 'DATABASE_URL is not configured. Add your Neon PostgreSQL URI in Secrets or backend/.env.',
    };
  }

  const pool = getPgPool()!;
  const started = Date.now();
  try {
    const infoRes = await pool.query(
      'SELECT version() AS version, current_database() AS database_name, current_user AS db_user'
    );
    const tablesRes = await pool.query(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename"
    );
    return {
      status: 'healthy',
      configured: true,
      connected: true,
      provider: providerLabel,
      project: 'skill-evidence-verification-agent',
      region: 'aws-ap-southeast-1',
      latencyMs: Date.now() - started,
      storageMode: 'postgresql',
      postgresVersion: infoRes.rows[0]?.version || null,
      database: infoRes.rows[0]?.database_name || null,
      user: infoRes.rows[0]?.db_user || null,
      tables: tablesRes.rows.map((r: { tablename: string }) => r.tablename),
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? sanitizeDbError(err.message) : 'Connection failed';
    return {
      status: 'degraded',
      configured: true,
      connected: false,
      provider: providerLabel,
      project: 'skill-evidence-verification-agent',
      region: 'aws-ap-southeast-1',
      storageMode: 'ephemeral-session',
      error: message,
    };
  }
}

export async function ensurePgSchema(): Promise<void> {
  const pool = getPgPool();
  if (!pool) return;

  await pool.query(`
    DO $$ BEGIN
      CREATE TYPE user_role_enum AS ENUM ('student', 'admin', 'recruiter');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    ALTER TYPE user_role_enum ADD VALUE IF NOT EXISTS 'recruiter';

    DO $$ BEGIN
      CREATE TYPE verification_status_enum AS ENUM ('VERIFIED', 'PARTIALLY_VERIFIED', 'UNVERIFIED', 'INSUFFICIENT_EVIDENCE');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      CREATE TYPE certificate_status_enum AS ENUM ('VERIFIED', 'PARTIALLY_VERIFIED', 'UNVERIFIED');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY,
      email VARCHAR(255) NOT NULL UNIQUE,
      full_name VARCHAR(255) NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      role user_role_enum NOT NULL DEFAULT 'student',
      organization VARCHAR(160),
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    ALTER TABLE users ADD COLUMN IF NOT EXISTS organization VARCHAR(160);

    CREATE TABLE IF NOT EXISTS students (
      id UUID PRIMARY KEY,
      user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      roll_number VARCHAR(64) NOT NULL UNIQUE,
      department VARCHAR(120) NOT NULL,
      graduation_year INTEGER NOT NULL,
      cgpa DOUBLE PRECISION,
      github_username VARCHAR(100),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS resumes (
      id UUID PRIMARY KEY,
      student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      file_name VARCHAR(255) NOT NULL,
      file_size_bytes INTEGER NOT NULL,
      page_count INTEGER NOT NULL DEFAULT 1,
      extracted_text TEXT NOT NULL,
      sections_detected JSONB NOT NULL DEFAULT '{}'::jsonb,
      uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS extracted_skills (
      id UUID PRIMARY KEY,
      student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      resume_id UUID REFERENCES resumes(id) ON DELETE CASCADE,
      skill_name VARCHAR(120) NOT NULL,
      normalized_name VARCHAR(120) NOT NULL,
      category VARCHAR(80) NOT NULL,
      source_section VARCHAR(80) NOT NULL DEFAULT 'General',
      mention_count INTEGER NOT NULL DEFAULT 1,
      confidence DOUBLE PRECISION NOT NULL DEFAULT 0.8,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      CONSTRAINT uq_student_extracted_skill UNIQUE (student_id, normalized_name)
    );

    CREATE TABLE IF NOT EXISTS certificates (
      id UUID PRIMARY KEY,
      student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      title VARCHAR(255) NOT NULL,
      issuer VARCHAR(255) NOT NULL,
      credential_id VARCHAR(120),
      verification_url VARCHAR(500),
      issued_date VARCHAR(32),
      file_name VARCHAR(255),
      extracted_text TEXT,
      claimed_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
      verification_status certificate_status_enum NOT NULL DEFAULT 'PARTIALLY_VERIFIED',
      verification_notes TEXT NOT NULL,
      trust_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS github_repositories (
      id UUID PRIMARY KEY,
      student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      github_username VARCHAR(100) NOT NULL,
      repo_name VARCHAR(200) NOT NULL,
      repo_full_name VARCHAR(300) NOT NULL,
      repo_url VARCHAR(500) NOT NULL,
      description TEXT,
      primary_language VARCHAR(80),
      languages_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
      detected_frameworks JSONB NOT NULL DEFAULT '[]'::jsonb,
      stars_count INTEGER NOT NULL DEFAULT 0,
      forks_count INTEGER NOT NULL DEFAULT 0,
      commits_count INTEGER NOT NULL DEFAULT 0,
      has_readme BOOLEAN NOT NULL DEFAULT false,
      has_tests BOOLEAN NOT NULL DEFAULT false,
      last_pushed_at VARCHAR(64),
      analyzed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      CONSTRAINT uq_student_github_repo UNIQUE (student_id, repo_full_name)
    );

    CREATE TABLE IF NOT EXISTS code_analyses (
      id UUID PRIMARY KEY,
      student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      file_name VARCHAR(255) NOT NULL,
      language VARCHAR(64) NOT NULL,
      source_code TEXT NOT NULL,
      lines_of_code INTEGER NOT NULL DEFAULT 0,
      function_count INTEGER NOT NULL DEFAULT 0,
      class_count INTEGER NOT NULL DEFAULT 0,
      import_statements JSONB NOT NULL DEFAULT '[]'::jsonb,
      detected_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
      quality_metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
      code_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
      analyzed_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS skill_verifications (
      id UUID PRIMARY KEY,
      student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      skill_name VARCHAR(120) NOT NULL,
      normalized_skill VARCHAR(120) NOT NULL,
      category VARCHAR(80) NOT NULL,
      claimed_in_resume BOOLEAN NOT NULL DEFAULT true,
      resume_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
      certificate_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
      github_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
      code_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
      final_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
      status verification_status_enum NOT NULL DEFAULT 'INSUFFICIENT_EVIDENCE',
      evidence_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
      evidence_details JSONB NOT NULL DEFAULT '{}'::jsonb,
      calculated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      CONSTRAINT uq_student_skill_verification UNIQUE (student_id, normalized_skill)
    );

    CREATE TABLE IF NOT EXISTS verification_reports (
      id UUID PRIMARY KEY,
      student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      overall_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
      overall_status verification_status_enum NOT NULL DEFAULT 'INSUFFICIENT_EVIDENCE',
      total_skills_claimed INTEGER NOT NULL DEFAULT 0,
      verified_count INTEGER NOT NULL DEFAULT 0,
      partially_verified_count INTEGER NOT NULL DEFAULT 0,
      unverified_count INTEGER NOT NULL DEFAULT 0,
      insufficient_evidence_count INTEGER NOT NULL DEFAULT 0,
      evidence_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
      recommendations JSONB NOT NULL DEFAULT '[]'::jsonb,
      generated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
}

// Ephemeral in-memory store used only when DATABASE_URL is not configured in preview
const memoryState = {
  users: new Map<string, UserRecord>(),
  students: new Map<string, StudentRecord>(),
  resumes: new Map<string, ResumeRecord>(),
  extractedSkills: new Map<string, ExtractedSkillRecord>(),
  certificates: new Map<string, CertificateRecord>(),
  githubRepos: new Map<string, GitHubRepoRecord>(),
  codeAnalyses: new Map<string, CodeAnalysisRecord>(),
  skillVerifications: new Map<string, SkillVerificationRecord>(),
  verificationReports: new Map<string, VerificationReportRecord>(),
};

let schemaInitialized = false;
async function withSchemaIfPg(): Promise<Pool | null> {
  const pool = getPgPool();
  if (!pool) return null;
  if (!schemaInitialized) {
    await ensurePgSchema();
    schemaInitialized = true;
  }
  return pool;
}

export const dbStore = {
  async hasAnyAdmin(): Promise<boolean> {
    const pool = await withSchemaIfPg();
    if (pool) {
      const res = await pool.query("SELECT 1 FROM users WHERE role = 'admin' LIMIT 1");
      return res.rowCount !== null && res.rowCount > 0;
    }
    return Array.from(memoryState.users.values()).some((u) => u.role === 'admin');
  },

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const cleanEmail = email.trim().toLowerCase();
    const pool = await withSchemaIfPg();
    if (pool) {
      const res = await pool.query(
        'SELECT id, email, full_name, password_hash, role, organization, is_active, created_at FROM users WHERE email = $1',
        [cleanEmail]
      );
      if (!res.rows[0]) return null;
      const r = res.rows[0];
      return {
        id: r.id,
        email: r.email,
        fullName: r.full_name,
        passwordHash: r.password_hash,
        role: r.role,
        organization: r.organization || null,
        isActive: r.is_active,
        createdAt: new Date(r.created_at).toISOString(),
      };
    }
    return Array.from(memoryState.users.values()).find((u) => u.email === cleanEmail) || null;
  },

  async findUserById(id: string): Promise<UserRecord | null> {
    const pool = await withSchemaIfPg();
    if (pool) {
      const res = await pool.query(
        'SELECT id, email, full_name, password_hash, role, organization, is_active, created_at FROM users WHERE id = $1',
        [id]
      );
      if (!res.rows[0]) return null;
      const r = res.rows[0];
      return {
        id: r.id,
        email: r.email,
        fullName: r.full_name,
        passwordHash: r.password_hash,
        role: r.role,
        organization: r.organization || null,
        isActive: r.is_active,
        createdAt: new Date(r.created_at).toISOString(),
      };
    }
    return memoryState.users.get(id) || null;
  },

  async createUser(user: UserRecord): Promise<void> {
    const pool = await withSchemaIfPg();
    if (pool) {
      await pool.query(
        'INSERT INTO users (id, email, full_name, password_hash, role, organization, is_active, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
        [
          user.id,
          user.email,
          user.fullName,
          user.passwordHash,
          user.role,
          user.organization || null,
          user.isActive,
          user.createdAt,
        ]
      );
      return;
    }
    memoryState.users.set(user.id, user);
  },

  async findStudentByRoll(rollNumber: string): Promise<StudentRecord | null> {
    const cleanRoll = rollNumber.trim();
    const pool = await withSchemaIfPg();
    if (pool) {
      const res = await pool.query('SELECT * FROM students WHERE roll_number = $1', [cleanRoll]);
      return res.rows[0] ? mapStudentRow(res.rows[0]) : null;
    }
    return Array.from(memoryState.students.values()).find((s) => s.rollNumber === cleanRoll) || null;
  },

  async findStudentByUserId(userId: string): Promise<StudentRecord | null> {
    const pool = await withSchemaIfPg();
    if (pool) {
      const res = await pool.query('SELECT * FROM students WHERE user_id = $1', [userId]);
      return res.rows[0] ? mapStudentRow(res.rows[0]) : null;
    }
    return Array.from(memoryState.students.values()).find((s) => s.userId === userId) || null;
  },

  async findStudentById(studentId: string): Promise<StudentRecord | null> {
    const pool = await withSchemaIfPg();
    if (pool) {
      const res = await pool.query('SELECT * FROM students WHERE id = $1', [studentId]);
      return res.rows[0] ? mapStudentRow(res.rows[0]) : null;
    }
    return memoryState.students.get(studentId) || null;
  },

  async createStudent(student: StudentRecord): Promise<void> {
    const pool = await withSchemaIfPg();
    if (pool) {
      await pool.query(
        'INSERT INTO students (id, user_id, roll_number, department, graduation_year, cgpa, github_username, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
        [
          student.id,
          student.userId,
          student.rollNumber,
          student.department,
          student.graduationYear,
          student.cgpa,
          student.githubUsername,
          student.createdAt,
          student.updatedAt,
        ]
      );
      return;
    }
    memoryState.students.set(student.id, student);
  },

  async updateStudentGitHub(studentId: string, githubUsername: string): Promise<void> {
    const now = new Date().toISOString();
    const pool = await withSchemaIfPg();
    if (pool) {
      await pool.query('UPDATE students SET github_username = $1, updated_at = $2 WHERE id = $3', [
        githubUsername,
        now,
        studentId,
      ]);
      return;
    }
    const existing = memoryState.students.get(studentId);
    if (existing) {
      existing.githubUsername = githubUsername;
      existing.updatedAt = now;
    }
  },

  async listAllStudents(): Promise<Array<{ student: StudentRecord; user: UserRecord }>> {
    const pool = await withSchemaIfPg();
    if (pool) {
      const res = await pool.query(`
        SELECT s.*, u.email, u.full_name, u.password_hash, u.role, u.organization, u.is_active, u.created_at AS u_created_at
        FROM students s
        JOIN users u ON u.id = s.user_id
        WHERE u.role = 'student'
        ORDER BY s.created_at DESC
      `);
      return res.rows.map((r: Record<string, unknown>) => ({
        student: mapStudentRow(r),
        user: {
          id: String(r.user_id),
          email: String(r.email),
          fullName: String(r.full_name),
          passwordHash: String(r.password_hash),
          role: r.role as UserRecord['role'],
          organization: r.organization ? String(r.organization) : null,
          isActive: Boolean(r.is_active),
          createdAt: new Date(String(r.u_created_at)).toISOString(),
        },
      }));
    }
    const list: Array<{ student: StudentRecord; user: UserRecord }> = [];
    for (const student of memoryState.students.values()) {
      const user = memoryState.users.get(student.userId);
      if (user && user.role === 'student') list.push({ student, user });
    }
    return list;
  },

  async addResumeAndSkills(resume: ResumeRecord, skills: ExtractedSkillRecord[]): Promise<void> {
    const pool = await withSchemaIfPg();
    if (pool) {
      await pool.query(
        'INSERT INTO resumes (id, student_id, file_name, file_size_bytes, page_count, extracted_text, sections_detected, uploaded_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
        [
          resume.id,
          resume.studentId,
          resume.fileName,
          resume.fileSizeBytes,
          resume.pageCount,
          resume.extractedText,
          JSON.stringify(resume.sectionsDetected),
          resume.uploadedAt,
        ]
      );
      for (const sk of skills) {
        await pool.query(
          `INSERT INTO extracted_skills (id, student_id, resume_id, skill_name, normalized_name, category, source_section, mention_count, confidence, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (student_id, normalized_name)
           DO UPDATE SET resume_id = EXCLUDED.resume_id, source_section = EXCLUDED.source_section, mention_count = GREATEST(extracted_skills.mention_count, EXCLUDED.mention_count), confidence = GREATEST(extracted_skills.confidence, EXCLUDED.confidence)`,
          [
            sk.id,
            sk.studentId,
            sk.resumeId,
            sk.skillName,
            sk.normalizedName,
            sk.category,
            sk.sourceSection,
            sk.mentionCount,
            sk.confidence,
            sk.createdAt,
          ]
        );
      }
      return;
    }

    memoryState.resumes.set(resume.id, resume);
    for (const sk of skills) {
      const existing = Array.from(memoryState.extractedSkills.values()).find(
        (item) => item.studentId === sk.studentId && item.normalizedName === sk.normalizedName
      );
      if (existing) {
        existing.resumeId = sk.resumeId;
        existing.sourceSection = sk.sourceSection;
        existing.mentionCount = Math.max(existing.mentionCount, sk.mentionCount);
        existing.confidence = Math.max(existing.confidence, sk.confidence);
      } else {
        memoryState.extractedSkills.set(sk.id, sk);
      }
    }
  },

  async addManualSkill(skill: ExtractedSkillRecord): Promise<boolean> {
    const pool = await withSchemaIfPg();
    if (pool) {
      const existing = await pool.query(
        'SELECT 1 FROM extracted_skills WHERE student_id = $1 AND normalized_name = $2',
        [skill.studentId, skill.normalizedName]
      );
      if (existing.rowCount && existing.rowCount > 0) return false;
      await pool.query(
        'INSERT INTO extracted_skills (id, student_id, resume_id, skill_name, normalized_name, category, source_section, mention_count, confidence, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)',
        [
          skill.id,
          skill.studentId,
          skill.resumeId,
          skill.skillName,
          skill.normalizedName,
          skill.category,
          skill.sourceSection,
          skill.mentionCount,
          skill.confidence,
          skill.createdAt,
        ]
      );
      return true;
    }
    const dup = Array.from(memoryState.extractedSkills.values()).some(
      (s) => s.studentId === skill.studentId && s.normalizedName === skill.normalizedName
    );
    if (dup) return false;
    memoryState.extractedSkills.set(skill.id, skill);
    return true;
  },

  async addCertificate(cert: CertificateRecord): Promise<void> {
    const pool = await withSchemaIfPg();
    if (pool) {
      await pool.query(
        `INSERT INTO certificates (id, student_id, title, issuer, credential_id, verification_url, issued_date, file_name, extracted_text, claimed_skills, verification_status, verification_notes, trust_score, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [
          cert.id,
          cert.studentId,
          cert.title,
          cert.issuer,
          cert.credentialId,
          cert.verificationUrl,
          cert.issuedDate,
          cert.fileName,
          cert.extractedText,
          JSON.stringify(cert.claimedSkills),
          cert.verificationStatus,
          cert.verificationNotes,
          cert.trustScore,
          cert.createdAt,
        ]
      );
      return;
    }
    memoryState.certificates.set(cert.id, cert);
  },

  async replaceGitHubRepos(studentId: string, repos: GitHubRepoRecord[]): Promise<void> {
    const pool = await withSchemaIfPg();
    if (pool) {
      await pool.query('DELETE FROM github_repositories WHERE student_id = $1', [studentId]);
      for (const r of repos) {
        await pool.query(
          `INSERT INTO github_repositories (id, student_id, github_username, repo_name, repo_full_name, repo_url, description, primary_language, languages_breakdown, detected_frameworks, stars_count, forks_count, commits_count, has_readme, has_tests, last_pushed_at, analyzed_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
          [
            r.id,
            r.studentId,
            r.githubUsername,
            r.repoName,
            r.repoFullName,
            r.repoUrl,
            r.description,
            r.primaryLanguage,
            JSON.stringify(r.languagesBreakdown),
            JSON.stringify(r.detectedFrameworks),
            r.starsCount,
            r.forksCount,
            r.commitsCount,
            r.hasReadme,
            r.hasTests,
            r.lastPushedAt,
            r.analyzedAt,
          ]
        );
      }
      return;
    }
    for (const [key, val] of memoryState.githubRepos.entries()) {
      if (val.studentId === studentId) memoryState.githubRepos.delete(key);
    }
    for (const r of repos) memoryState.githubRepos.set(r.id, r);
  },

  async addCodeAnalysis(item: CodeAnalysisRecord): Promise<void> {
    const pool = await withSchemaIfPg();
    if (pool) {
      await pool.query(
        `INSERT INTO code_analyses (id, student_id, file_name, language, source_code, lines_of_code, function_count, class_count, import_statements, detected_skills, quality_metrics, code_score, analyzed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [
          item.id,
          item.studentId,
          item.fileName,
          item.language,
          item.sourceCode,
          item.linesOfCode,
          item.functionCount,
          item.classCount,
          JSON.stringify(item.importStatements),
          JSON.stringify(item.detectedSkills),
          JSON.stringify(item.qualityMetrics),
          item.codeScore,
          item.analyzedAt,
        ]
      );
      return;
    }
    memoryState.codeAnalyses.set(item.id, item);
  },

  async updateStudentProfile(
    userId: string,
    studentId: string,
    patch: {
      fullName?: string;
      department?: string;
      graduationYear?: number;
      cgpa?: number | null;
      githubUsername?: string | null;
    }
  ): Promise<void> {
    const now = new Date().toISOString();
    const pool = await withSchemaIfPg();
    if (pool) {
      if (patch.fullName !== undefined) {
        await pool.query('UPDATE users SET full_name = $1 WHERE id = $2', [patch.fullName, userId]);
      }
      await pool.query(
        `UPDATE students
         SET department = COALESCE($1, department),
             graduation_year = COALESCE($2, graduation_year),
             cgpa = $3,
             github_username = $4,
             updated_at = $5
         WHERE id = $6`,
        [
          patch.department ?? null,
          patch.graduationYear ?? null,
          patch.cgpa !== undefined ? patch.cgpa : null,
          patch.githubUsername !== undefined ? patch.githubUsername : null,
          now,
          studentId,
        ]
      );
      return;
    }
    const user = memoryState.users.get(userId);
    if (user && patch.fullName !== undefined) user.fullName = patch.fullName;
    const student = memoryState.students.get(studentId);
    if (student) {
      if (patch.department !== undefined) student.department = patch.department;
      if (patch.graduationYear !== undefined) student.graduationYear = patch.graduationYear;
      if (patch.cgpa !== undefined) student.cgpa = patch.cgpa;
      if (patch.githubUsername !== undefined) student.githubUsername = patch.githubUsername;
      student.updatedAt = now;
    }
  },

  async deleteResume(studentId: string, resumeId: string): Promise<boolean> {
    const pool = await withSchemaIfPg();
    if (pool) {
      const res = await pool.query('DELETE FROM resumes WHERE id = $1 AND student_id = $2', [
        resumeId,
        studentId,
      ]);
      return Boolean(res.rowCount && res.rowCount > 0);
    }
    const existing = memoryState.resumes.get(resumeId);
    if (!existing || existing.studentId !== studentId) return false;
    memoryState.resumes.delete(resumeId);
    for (const [k, sk] of memoryState.extractedSkills.entries()) {
      if (sk.studentId === studentId && sk.resumeId === resumeId) {
        memoryState.extractedSkills.delete(k);
      }
    }
    return true;
  },

  async updateSkill(
    studentId: string,
    skillId: string,
    patch: {
      skillName?: string;
      normalizedName?: string;
      category?: string;
      sourceSection?: string;
    }
  ): Promise<'updated' | 'not_found' | 'conflict'> {
    const pool = await withSchemaIfPg();
    if (pool) {
      const current = await pool.query(
        'SELECT id FROM extracted_skills WHERE id = $1 AND student_id = $2',
        [skillId, studentId]
      );
      if (!current.rowCount) return 'not_found';
      if (patch.normalizedName) {
        const dup = await pool.query(
          'SELECT id FROM extracted_skills WHERE student_id = $1 AND normalized_name = $2 AND id <> $3',
          [studentId, patch.normalizedName, skillId]
        );
        if (dup.rowCount) return 'conflict';
      }
      await pool.query(
        `UPDATE extracted_skills
         SET skill_name = COALESCE($1, skill_name),
             normalized_name = COALESCE($2, normalized_name),
             category = COALESCE($3, category),
             source_section = COALESCE($4, source_section)
         WHERE id = $5 AND student_id = $6`,
        [
          patch.skillName ?? null,
          patch.normalizedName ?? null,
          patch.category ?? null,
          patch.sourceSection ?? null,
          skillId,
          studentId,
        ]
      );
      return 'updated';
    }
    const existing = memoryState.extractedSkills.get(skillId);
    if (!existing || existing.studentId !== studentId) return 'not_found';
    if (patch.normalizedName) {
      const dup = Array.from(memoryState.extractedSkills.values()).some(
        (s) => s.studentId === studentId && s.normalizedName === patch.normalizedName && s.id !== skillId
      );
      if (dup) return 'conflict';
      existing.normalizedName = patch.normalizedName;
    }
    if (patch.skillName) existing.skillName = patch.skillName;
    if (patch.category) existing.category = patch.category;
    if (patch.sourceSection) existing.sourceSection = patch.sourceSection;
    return 'updated';
  },

  async deleteSkill(studentId: string, skillId: string): Promise<boolean> {
    const pool = await withSchemaIfPg();
    if (pool) {
      const res = await pool.query(
        'DELETE FROM extracted_skills WHERE id = $1 AND student_id = $2',
        [skillId, studentId]
      );
      return Boolean(res.rowCount && res.rowCount > 0);
    }
    const existing = memoryState.extractedSkills.get(skillId);
    if (!existing || existing.studentId !== studentId) return false;
    memoryState.extractedSkills.delete(skillId);
    return true;
  },

  async findCertificateById(studentId: string, certId: string): Promise<CertificateRecord | null> {
    const pool = await withSchemaIfPg();
    if (pool) {
      const res = await pool.query('SELECT * FROM certificates WHERE id = $1 AND student_id = $2', [
        certId,
        studentId,
      ]);
      const r = res.rows[0];
      if (!r) return null;
      return {
        id: String(r.id),
        studentId: String(r.student_id),
        title: String(r.title),
        issuer: String(r.issuer),
        credentialId: r.credential_id ? String(r.credential_id) : null,
        verificationUrl: r.verification_url ? String(r.verification_url) : null,
        issuedDate: r.issued_date ? String(r.issued_date) : null,
        fileName: r.file_name ? String(r.file_name) : null,
        extractedText: r.extracted_text ? String(r.extracted_text) : null,
        claimedSkills: (r.claimed_skills || []) as string[],
        verificationStatus: r.verification_status,
        verificationNotes: String(r.verification_notes),
        trustScore: Number(r.trust_score),
        createdAt: new Date(String(r.created_at)).toISOString(),
      };
    }
    const cert = memoryState.certificates.get(certId);
    return cert && cert.studentId === studentId ? cert : null;
  },

  async updateCertificate(cert: CertificateRecord): Promise<void> {
    const pool = await withSchemaIfPg();
    if (pool) {
      await pool.query(
        `UPDATE certificates
         SET title = $1, issuer = $2, credential_id = $3, verification_url = $4, issued_date = $5,
             claimed_skills = $6, verification_status = $7, verification_notes = $8, trust_score = $9
         WHERE id = $10 AND student_id = $11`,
        [
          cert.title,
          cert.issuer,
          cert.credentialId,
          cert.verificationUrl,
          cert.issuedDate,
          JSON.stringify(cert.claimedSkills),
          cert.verificationStatus,
          cert.verificationNotes,
          cert.trustScore,
          cert.id,
          cert.studentId,
        ]
      );
      return;
    }
    memoryState.certificates.set(cert.id, cert);
  },

  async deleteCertificate(studentId: string, certId: string): Promise<boolean> {
    const pool = await withSchemaIfPg();
    if (pool) {
      const res = await pool.query('DELETE FROM certificates WHERE id = $1 AND student_id = $2', [
        certId,
        studentId,
      ]);
      return Boolean(res.rowCount && res.rowCount > 0);
    }
    const existing = memoryState.certificates.get(certId);
    if (!existing || existing.studentId !== studentId) return false;
    memoryState.certificates.delete(certId);
    return true;
  },

  async deleteGitHubRepo(studentId: string, repoId: string): Promise<boolean> {
    const pool = await withSchemaIfPg();
    if (pool) {
      const res = await pool.query(
        'DELETE FROM github_repositories WHERE id = $1 AND student_id = $2',
        [repoId, studentId]
      );
      return Boolean(res.rowCount && res.rowCount > 0);
    }
    const existing = memoryState.githubRepos.get(repoId);
    if (!existing || existing.studentId !== studentId) return false;
    memoryState.githubRepos.delete(repoId);
    return true;
  },

  async findCodeAnalysisById(studentId: string, analysisId: string): Promise<CodeAnalysisRecord | null> {
    const pool = await withSchemaIfPg();
    if (pool) {
      const res = await pool.query('SELECT * FROM code_analyses WHERE id = $1 AND student_id = $2', [
        analysisId,
        studentId,
      ]);
      const r = res.rows[0];
      if (!r) return null;
      return {
        id: String(r.id),
        studentId: String(r.student_id),
        fileName: String(r.file_name),
        language: String(r.language),
        sourceCode: String(r.source_code),
        linesOfCode: Number(r.lines_of_code),
        functionCount: Number(r.function_count),
        classCount: Number(r.class_count),
        importStatements: (r.import_statements || []) as string[],
        detectedSkills: (r.detected_skills || []) as string[],
        qualityMetrics: r.quality_metrics,
        codeScore: Number(r.code_score),
        analyzedAt: new Date(String(r.analyzed_at)).toISOString(),
      };
    }
    const item = memoryState.codeAnalyses.get(analysisId);
    return item && item.studentId === studentId ? item : null;
  },

  async updateCodeAnalysis(item: CodeAnalysisRecord): Promise<void> {
    const pool = await withSchemaIfPg();
    if (pool) {
      await pool.query(
        `UPDATE code_analyses
         SET file_name = $1, language = $2, source_code = $3, lines_of_code = $4,
             function_count = $5, class_count = $6, import_statements = $7,
             detected_skills = $8, quality_metrics = $9, code_score = $10, analyzed_at = $11
         WHERE id = $12 AND student_id = $13`,
        [
          item.fileName,
          item.language,
          item.sourceCode,
          item.linesOfCode,
          item.functionCount,
          item.classCount,
          JSON.stringify(item.importStatements),
          JSON.stringify(item.detectedSkills),
          JSON.stringify(item.qualityMetrics),
          item.codeScore,
          item.analyzedAt,
          item.id,
          item.studentId,
        ]
      );
      return;
    }
    memoryState.codeAnalyses.set(item.id, item);
  },

  async deleteCodeAnalysis(studentId: string, analysisId: string): Promise<boolean> {
    const pool = await withSchemaIfPg();
    if (pool) {
      const res = await pool.query('DELETE FROM code_analyses WHERE id = $1 AND student_id = $2', [
        analysisId,
        studentId,
      ]);
      return Boolean(res.rowCount && res.rowCount > 0);
    }
    const existing = memoryState.codeAnalyses.get(analysisId);
    if (!existing || existing.studentId !== studentId) return false;
    memoryState.codeAnalyses.delete(analysisId);
    return true;
  },

  async saveVerificationAndReport(
    studentId: string,
    verifications: SkillVerificationRecord[],
    report: VerificationReportRecord
  ): Promise<void> {
    const pool = await withSchemaIfPg();
    if (pool) {
      await pool.query('DELETE FROM skill_verifications WHERE student_id = $1', [studentId]);
      for (const v of verifications) {
        await pool.query(
          `INSERT INTO skill_verifications (id, student_id, skill_name, normalized_skill, category, claimed_in_resume, resume_score, certificate_score, github_score, code_score, final_score, status, evidence_sources, evidence_details, calculated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
          [
            v.id,
            v.studentId,
            v.skillName,
            v.normalizedSkill,
            v.category,
            v.claimedInResume,
            v.resumeScore,
            v.certificateScore,
            v.githubScore,
            v.codeScore,
            v.finalScore,
            v.status,
            JSON.stringify(v.evidenceSources),
            JSON.stringify(v.evidenceDetails),
            v.calculatedAt,
          ]
        );
      }
      await pool.query(
        `INSERT INTO verification_reports (id, student_id, overall_score, overall_status, total_skills_claimed, verified_count, partially_verified_count, unverified_count, insufficient_evidence_count, evidence_summary, recommendations, generated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          report.id,
          report.studentId,
          report.overallScore,
          report.overallStatus,
          report.totalSkillsClaimed,
          report.verifiedCount,
          report.partiallyVerifiedCount,
          report.unverifiedCount,
          report.insufficientEvidenceCount,
          JSON.stringify(report.evidenceSummary),
          JSON.stringify(report.recommendations),
          report.generatedAt,
        ]
      );
      return;
    }

    for (const [key, val] of memoryState.skillVerifications.entries()) {
      if (val.studentId === studentId) memoryState.skillVerifications.delete(key);
    }
    for (const v of verifications) memoryState.skillVerifications.set(v.id, v);
    memoryState.verificationReports.set(report.id, report);
  },

  async getStudentBundle(studentId: string): Promise<{
    resumes: ResumeRecord[];
    extractedSkills: ExtractedSkillRecord[];
    certificates: CertificateRecord[];
    repos: GitHubRepoRecord[];
    codeAnalyses: CodeAnalysisRecord[];
    verifications: SkillVerificationRecord[];
    latestReport: VerificationReportRecord | null;
  }> {
    const pool = await withSchemaIfPg();
    if (pool) {
      const [resumesR, skillsR, certsR, reposR, codeR, verifsR, repR] = await Promise.all([
        pool.query('SELECT * FROM resumes WHERE student_id = $1 ORDER BY uploaded_at DESC', [studentId]),
        pool.query('SELECT * FROM extracted_skills WHERE student_id = $1 ORDER BY skill_name ASC', [studentId]),
        pool.query('SELECT * FROM certificates WHERE student_id = $1 ORDER BY created_at DESC', [studentId]),
        pool.query('SELECT * FROM github_repositories WHERE student_id = $1 ORDER BY analyzed_at DESC', [studentId]),
        pool.query('SELECT * FROM code_analyses WHERE student_id = $1 ORDER BY analyzed_at DESC', [studentId]),
        pool.query('SELECT * FROM skill_verifications WHERE student_id = $1 ORDER BY final_score DESC', [studentId]),
        pool.query('SELECT * FROM verification_reports WHERE student_id = $1 ORDER BY generated_at DESC LIMIT 1', [studentId]),
      ]);

      return {
        resumes: resumesR.rows.map((r: Record<string, unknown>) => ({
          id: String(r.id),
          studentId: String(r.student_id),
          fileName: String(r.file_name),
          fileSizeBytes: Number(r.file_size_bytes),
          pageCount: Number(r.page_count),
          extractedText: String(r.extracted_text),
          sectionsDetected: (r.sections_detected || {}) as Record<string, number>,
          uploadedAt: new Date(String(r.uploaded_at)).toISOString(),
        })),
        extractedSkills: skillsR.rows.map((r: Record<string, unknown>) => ({
          id: String(r.id),
          studentId: String(r.student_id),
          resumeId: r.resume_id ? String(r.resume_id) : null,
          skillName: String(r.skill_name),
          normalizedName: String(r.normalized_name),
          category: String(r.category),
          sourceSection: String(r.source_section),
          mentionCount: Number(r.mention_count),
          confidence: Number(r.confidence),
          createdAt: new Date(String(r.created_at)).toISOString(),
        })),
        certificates: certsR.rows.map((r: Record<string, unknown>) => ({
          id: String(r.id),
          studentId: String(r.student_id),
          title: String(r.title),
          issuer: String(r.issuer),
          credentialId: r.credential_id ? String(r.credential_id) : null,
          verificationUrl: r.verification_url ? String(r.verification_url) : null,
          issuedDate: r.issued_date ? String(r.issued_date) : null,
          fileName: r.file_name ? String(r.file_name) : null,
          extractedText: r.extracted_text ? String(r.extracted_text) : null,
          claimedSkills: (r.claimed_skills || []) as string[],
          verificationStatus: r.verification_status as CertificateRecord['verificationStatus'],
          verificationNotes: String(r.verification_notes),
          trustScore: Number(r.trust_score),
          createdAt: new Date(String(r.created_at)).toISOString(),
        })),
        repos: reposR.rows.map((r: Record<string, unknown>) => ({
          id: String(r.id),
          studentId: String(r.student_id),
          githubUsername: String(r.github_username),
          repoName: String(r.repo_name),
          repoFullName: String(r.repo_full_name),
          repoUrl: String(r.repo_url),
          description: r.description ? String(r.description) : null,
          primaryLanguage: r.primary_language ? String(r.primary_language) : null,
          languagesBreakdown: (r.languages_breakdown || {}) as Record<string, number>,
          detectedFrameworks: (r.detected_frameworks || []) as string[],
          starsCount: Number(r.stars_count),
          forksCount: Number(r.forks_count),
          commitsCount: Number(r.commits_count),
          hasReadme: Boolean(r.has_readme),
          hasTests: Boolean(r.has_tests),
          lastPushedAt: r.last_pushed_at ? String(r.last_pushed_at) : null,
          analyzedAt: new Date(String(r.analyzed_at)).toISOString(),
        })),
        codeAnalyses: codeR.rows.map((r: Record<string, unknown>) => ({
          id: String(r.id),
          studentId: String(r.student_id),
          fileName: String(r.file_name),
          language: String(r.language),
          sourceCode: String(r.source_code),
          linesOfCode: Number(r.lines_of_code),
          functionCount: Number(r.function_count),
          classCount: Number(r.class_count),
          importStatements: (r.import_statements || []) as string[],
          detectedSkills: (r.detected_skills || []) as string[],
          qualityMetrics: r.quality_metrics as CodeAnalysisRecord['qualityMetrics'],
          codeScore: Number(r.code_score),
          analyzedAt: new Date(String(r.analyzed_at)).toISOString(),
        })),
        verifications: verifsR.rows.map((r: Record<string, unknown>) => ({
          id: String(r.id),
          studentId: String(r.student_id),
          skillName: String(r.skill_name),
          normalizedSkill: String(r.normalized_skill),
          category: String(r.category),
          claimedInResume: Boolean(r.claimed_in_resume),
          resumeScore: Number(r.resume_score),
          certificateScore: Number(r.certificate_score),
          githubScore: Number(r.github_score),
          codeScore: Number(r.code_score),
          finalScore: Number(r.final_score),
          status: r.status as SkillVerificationRecord['status'],
          evidenceSources: (r.evidence_sources || []) as string[],
          evidenceDetails: r.evidence_details as SkillVerificationRecord['evidenceDetails'],
          calculatedAt: new Date(String(r.calculated_at)).toISOString(),
        })),
        latestReport: repR.rows[0] ? mapReportRow(repR.rows[0]) : null,
      };
    }

    const resumes = Array.from(memoryState.resumes.values())
      .filter((r) => r.studentId === studentId)
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
    const extractedSkills = Array.from(memoryState.extractedSkills.values())
      .filter((s) => s.studentId === studentId)
      .sort((a, b) => a.skillName.localeCompare(b.skillName));
    const certificates = Array.from(memoryState.certificates.values())
      .filter((c) => c.studentId === studentId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const repos = Array.from(memoryState.githubRepos.values())
      .filter((g) => g.studentId === studentId)
      .sort((a, b) => b.analyzedAt.localeCompare(a.analyzedAt));
    const codeAnalyses = Array.from(memoryState.codeAnalyses.values())
      .filter((ca) => ca.studentId === studentId)
      .sort((a, b) => b.analyzedAt.localeCompare(a.analyzedAt));
    const verifications = Array.from(memoryState.skillVerifications.values())
      .filter((v) => v.studentId === studentId)
      .sort((a, b) => b.finalScore - a.finalScore);
    const reports = Array.from(memoryState.verificationReports.values())
      .filter((rep) => rep.studentId === studentId)
      .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));

    return {
      resumes,
      extractedSkills,
      certificates,
      repos,
      codeAnalyses,
      verifications,
      latestReport: reports[0] || null,
    };
  },
};

function mapStudentRow(r: Record<string, unknown>): StudentRecord {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    rollNumber: String(r.roll_number),
    department: String(r.department),
    graduationYear: Number(r.graduation_year),
    cgpa: r.cgpa !== null && r.cgpa !== undefined ? Number(r.cgpa) : null,
    githubUsername: r.github_username ? String(r.github_username) : null,
    createdAt: new Date(String(r.created_at)).toISOString(),
    updatedAt: new Date(String(r.updated_at)).toISOString(),
  };
}

function mapReportRow(r: Record<string, unknown>): VerificationReportRecord {
  return {
    id: String(r.id),
    studentId: String(r.student_id),
    overallScore: Number(r.overall_score),
    overallStatus: r.overall_status as VerificationReportRecord['overallStatus'],
    totalSkillsClaimed: Number(r.total_skills_claimed),
    verifiedCount: Number(r.verified_count),
    partiallyVerifiedCount: Number(r.partially_verified_count),
    unverifiedCount: Number(r.unverified_count),
    insufficientEvidenceCount: Number(r.insufficient_evidence_count),
    evidenceSummary: r.evidence_summary as VerificationReportRecord['evidenceSummary'],
    recommendations: (r.recommendations || []) as string[],
    generatedAt: new Date(String(r.generated_at)).toISOString(),
  };
}
