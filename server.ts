import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express, { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { dbStore, ensurePgSchema, isDatabaseConfigured, testSupabaseConnection } from './server/db.ts';
import {
  GitHubNotFoundError,
  GitHubRateLimitError,
  GitHubUsernameError,
  analyzeGitHubProfile,
  analyzeSourceCode,
  computeVerificationResults,
  evaluateCertificate,
  getGitHubApiStatus,
} from './server/services/analyzers.ts';
import { extractSectionExcerpts, parseResumePdf } from './server/services/pdfParser.ts';
import { generateVerificationReportPdf } from './server/services/pdfReport.ts';
import { normalizeSkillName, SKILL_BY_NORMALIZED } from './server/services/skillTaxonomy.ts';
import type { StudentRecord, UserRecord } from './server/types.ts';

const PORT = 3000;
const EPHEMERAL_JWT_SECRET = crypto.randomBytes(32).toString('hex');

function getJwtSecret(): string {
  const configured = process.env.JWT_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_JWT_SECRET;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function issueToken(user: UserRecord): string {
  return jwt.sign({ sub: user.id, role: user.role }, getJwtSecret(), { expiresIn: '24h' });
}

interface AuthedRequest extends Request {
  authUser?: UserRecord;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing Bearer authentication token.' });
  }
  const token = header.slice('Bearer '.length).trim();
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as { sub?: string };
    if (!decoded.sub) {
      return res.status(401).json({ error: 'Invalid authentication token.' });
    }
    const user = await dbStore.findUserById(decoded.sub);
    if (!user) {
      return res.status(401).json({ error: 'Authenticated user account no longer exists.' });
    }
    req.authUser = user;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.authUser || req.authUser.role !== 'admin') {
    return res.status(403).json({ error: 'Placement Officer (Admin) access required.' });
  }
  next();
}

function requireRecruiterOrAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.authUser || (req.authUser.role !== 'recruiter' && req.authUser.role !== 'admin')) {
    return res.status(403).json({ error: 'Recruiter or Placement Officer access required.' });
  }
  next();
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

function serializeUser(u: UserRecord) {
  return {
    id: u.id,
    email: u.email,
    full_name: u.fullName,
    role: u.role,
    organization: u.organization || null,
    created_at: u.createdAt,
  };
}

function serializeStudent(s: StudentRecord | null) {
  if (!s) return null;
  return {
    id: s.id,
    roll_number: s.rollNumber,
    department: s.department,
    graduation_year: s.graduationYear,
    cgpa: s.cgpa,
    github_username: s.githubUsername,
  };
}

async function recalculateAndPersist(student: StudentRecord) {
  const bundle = await dbStore.getStudentBundle(student.id);
  const { verifications, report } = computeVerificationResults({
    student,
    resumes: bundle.resumes,
    extractedSkills: bundle.extractedSkills,
    certificates: bundle.certificates,
    repos: bundle.repos,
    codeAnalyses: bundle.codeAnalyses,
  });
  await dbStore.saveVerificationAndReport(student.id, verifications, report);
  return { verifications, report };
}

function formatReportPayload(
  user: UserRecord,
  student: StudentRecord,
  report: Awaited<ReturnType<typeof recalculateAndPersist>>['report'],
  skills: Awaited<ReturnType<typeof recalculateAndPersist>>['verifications']
) {
  return {
    student: {
      id: student.id,
      full_name: user.fullName,
      email: user.email,
      roll_number: student.rollNumber,
      department: student.department,
      graduation_year: student.graduationYear,
      cgpa: student.cgpa,
      github_username: student.githubUsername,
    },
    report: {
      id: report.id,
      overall_score: report.overallScore,
      overall_status: report.overallStatus,
      total_skills_claimed: report.totalSkillsClaimed,
      verified_count: report.verifiedCount,
      partially_verified_count: report.partiallyVerifiedCount,
      unverified_count: report.unverifiedCount,
      insufficient_evidence_count: report.insufficientEvidenceCount,
      evidence_summary: report.evidenceSummary,
      recommendations: report.recommendations,
      generated_at: report.generatedAt,
    },
    skills: skills.map((s) => ({
      id: s.id,
      skill_name: s.skillName,
      normalized_skill: s.normalizedSkill,
      category: s.category,
      claimed_in_resume: s.claimedInResume,
      resume_score: s.resumeScore,
      certificate_score: s.certificateScore,
      github_score: s.githubScore,
      code_score: s.codeScore,
      final_score: s.finalScore,
      status: s.status,
      evidence_sources: s.evidenceSources,
      evidence_details: s.evidenceDetails,
      calculated_at: s.calculatedAt,
    })),
  };
}

async function startServer() {
  const app = express();
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      const configured = (process.env.CORS_ORIGINS || '')
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean);
      const appOrigin = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
      const isAllowed =
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin) ||
        /^https:\/\/[a-zA-Z0-9-]+\.run\.app$/i.test(origin) ||
        (appOrigin && origin === appOrigin) ||
        configured.includes(origin);
      if (isAllowed) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      }
    }
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });
  app.use(express.json({ limit: '2mb' }));

  // Health & Database Diagnostic Endpoints
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'Skill Evidence Verification System' });
  });

  app.get('/api/health/db', async (_req, res) => {
    const status = await testSupabaseConnection();
    res.status(status.connected ? 200 : 503).json(status);
  });

  app.get('/api/db/test', async (_req, res) => {
    const status = await testSupabaseConnection();
    res.json(status);
  });

  app.post('/api/db/init-schema', requireAuth, requireAdmin, async (_req, res) => {
    if (!isDatabaseConfigured()) {
      return res.status(400).json({ error: 'DATABASE_URL is not configured.' });
    }
    try {
      await ensurePgSchema();
      const status = await testSupabaseConnection();
      return res.json({ message: 'PostgreSQL schema initialized.', ...status });
    } catch (err: unknown) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Schema initialization failed.' });
    }
  });

  // Authentication Endpoints
  app.get('/api/auth/admin-bootstrap-status', async (_req, res) => {
    try {
      const hasAdmin = await dbStore.hasAnyAdmin();
      const passcodeRequired = Boolean(process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim());
      const recruiterPasscodeRequired = Boolean(process.env.RECRUITER_ACCESS_PASSCODE?.trim());
      res.json({
        can_claim_admin: !hasAdmin,
        passcode_required: passcodeRequired,
        recruiter_passcode_required: recruiterPasscodeRequired,
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to check admin status.' });
    }
  });

  app.post('/api/auth/register', async (req, res) => {
    try {
      const { email, full_name, password, roll_number, department, graduation_year, cgpa } = req.body || {};
      if (!email || !full_name || !password || !roll_number || !department || !graduation_year) {
        return res.status(400).json({ error: 'All required student registration fields must be provided.' });
      }
      if (String(password).length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });
      }
      const cleanEmail = String(email).trim().toLowerCase();
      if (await dbStore.findUserByEmail(cleanEmail)) {
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }
      if (await dbStore.findStudentByRoll(String(roll_number))) {
        return res.status(409).json({ error: 'This roll number is already registered.' });
      }

      const now = new Date().toISOString();
      const user: UserRecord = {
        id: crypto.randomUUID(),
        email: cleanEmail,
        fullName: String(full_name).trim(),
        passwordHash: hashPassword(String(password)),
        role: 'student',
        isActive: true,
        createdAt: now,
      };
      const student: StudentRecord = {
        id: crypto.randomUUID(),
        userId: user.id,
        rollNumber: String(roll_number).trim(),
        department: String(department).trim(),
        graduationYear: Number(graduation_year),
        cgpa: cgpa !== undefined && cgpa !== null && cgpa !== '' ? Number(cgpa) : null,
        githubUsername: null,
        createdAt: now,
        updatedAt: now,
      };

      await dbStore.createUser(user);
      await dbStore.createStudent(student);
      const token = issueToken(user);

      res.status(201).json({
        access_token: token,
        token_type: 'bearer',
        user: serializeUser(user),
        student: serializeStudent(student),
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
    }
  });

  app.post('/api/auth/register-admin', async (req, res) => {
    try {
      const { email, full_name, password, passcode } = req.body || {};
      if (!email || !full_name || !password || String(password).length < 8) {
        return res.status(400).json({ error: 'Valid email, name, and password (min 8 chars) are required.' });
      }

      const configuredPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
      const hasAdmin = await dbStore.hasAnyAdmin();

      if (configuredPasscode) {
        if (passcode !== configuredPasscode) {
          return res.status(403).json({ error: 'Invalid placement officer passcode.' });
        }
      } else if (hasAdmin) {
        return res.status(403).json({
          error: 'An admin account has already been claimed. Set ADMIN_BOOTSTRAP_PASSCODE to register additional officers.',
        });
      }

      const cleanEmail = String(email).trim().toLowerCase();
      if (await dbStore.findUserByEmail(cleanEmail)) {
        return res.status(409).json({ error: 'Email is already registered.' });
      }

      const user: UserRecord = {
        id: crypto.randomUUID(),
        email: cleanEmail,
        fullName: String(full_name).trim(),
        passwordHash: hashPassword(String(password)),
        role: 'admin',
        organization: 'College Placement Cell',
        isActive: true,
        createdAt: new Date().toISOString(),
      };

      await dbStore.createUser(user);
      const token = issueToken(user);

      res.status(201).json({
        access_token: token,
        token_type: 'bearer',
        user: serializeUser(user),
        student: null,
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Admin setup failed.' });
    }
  });

  app.post('/api/auth/register-recruiter', async (req, res) => {
    try {
      const { email, full_name, organization, password, passcode } = req.body || {};
      if (!email || !full_name || !organization || !password || String(password).length < 8) {
        return res.status(400).json({
          error: 'Valid email, full name, company/organization, and password (min 8 chars) are required.',
        });
      }

      const expectedPasscode = process.env.RECRUITER_ACCESS_PASSCODE?.trim();
      if (expectedPasscode && passcode !== expectedPasscode) {
        return res.status(403).json({ error: 'Invalid recruiter access code.' });
      }

      const cleanEmail = String(email).trim().toLowerCase();
      if (await dbStore.findUserByEmail(cleanEmail)) {
        return res.status(409).json({ error: 'Email is already registered.' });
      }

      const user: UserRecord = {
        id: crypto.randomUUID(),
        email: cleanEmail,
        fullName: String(full_name).trim(),
        passwordHash: hashPassword(String(password)),
        role: 'recruiter',
        organization: String(organization).trim(),
        isActive: true,
        createdAt: new Date().toISOString(),
      };

      await dbStore.createUser(user);
      const token = issueToken(user);

      res.status(201).json({
        access_token: token,
        token_type: 'bearer',
        user: serializeUser(user),
        student: null,
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Recruiter registration failed.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const { email, password } = req.body || {};
      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required.' });
      }
      const user = await dbStore.findUserByEmail(String(email));
      if (!user || !verifyPassword(String(password), user.passwordHash)) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }
      const student = user.role === 'student' ? await dbStore.findStudentByUserId(user.id) : null;
      const token = issueToken(user);
      res.json({
        access_token: token,
        token_type: 'bearer',
        user: serializeUser(user),
        student: serializeStudent(student),
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Login failed.' });
    }
  });

  app.get('/api/auth/me', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = user.role === 'student' ? await dbStore.findStudentByUserId(user.id) : null;
    res.json({ user: serializeUser(user), student: serializeStudent(student) });
  });

  // Student Profile CRUD
  app.get('/api/students/me', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = await dbStore.findStudentByUserId(user.id);
    if (!student) return res.status(404).json({ error: 'Student profile not found.' });
    res.json({ user: serializeUser(user), student: serializeStudent(student) });
  });

  app.put('/api/students/me', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const user = req.authUser!;
      const student = await dbStore.findStudentByUserId(user.id);
      if (!student) return res.status(404).json({ error: 'Student profile not found.' });

      const { full_name, department, graduation_year, cgpa, github_username } = req.body || {};
      const cleanGh =
        github_username !== undefined && github_username !== null
          ? String(github_username).trim()
          : undefined;
      if (cleanGh && !/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(cleanGh)) {
        return res.status(400).json({ error: 'Invalid GitHub username format.' });
      }
      if (graduation_year !== undefined && (Number(graduation_year) < 2020 || Number(graduation_year) > 2035)) {
        return res.status(400).json({ error: 'Graduation year must be between 2020 and 2035.' });
      }
      if (cgpa !== undefined && cgpa !== null && cgpa !== '' && (Number(cgpa) < 0 || Number(cgpa) > 10)) {
        return res.status(400).json({ error: 'CGPA must be between 0 and 10.' });
      }

      await dbStore.updateStudentProfile(user.id, student.id, {
        fullName: full_name !== undefined ? String(full_name).trim() : undefined,
        department: department !== undefined ? String(department).trim() : undefined,
        graduationYear: graduation_year !== undefined ? Number(graduation_year) : undefined,
        cgpa: cgpa !== undefined ? (cgpa === null || cgpa === '' ? null : Number(cgpa)) : student.cgpa,
        githubUsername: cleanGh !== undefined ? (cleanGh || null) : student.githubUsername,
      });

      const updatedUser = await dbStore.findUserById(user.id);
      const updatedStudent = await dbStore.findStudentById(student.id);
      res.json({
        message: 'Student profile updated.',
        user: serializeUser(updatedUser!),
        student: serializeStudent(updatedStudent),
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update profile.' });
    }
  });

  // Student Evidence Endpoints
  app.get('/api/evidence/overview', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const student = await dbStore.findStudentByUserId(req.authUser!.id);
      if (!student) return res.status(403).json({ error: 'Student profile required.' });

      const bundle = await dbStore.getStudentBundle(student.id);
      res.json({
        resumes: bundle.resumes.map((r) => ({
          id: r.id,
          file_name: r.fileName,
          file_size_bytes: r.fileSizeBytes,
          page_count: r.pageCount,
          sections_detected: r.sectionsDetected,
          section_excerpts: extractSectionExcerpts(r.extractedText),
          extracted_text_preview: r.extractedText.slice(0, 1200),
          uploaded_at: r.uploadedAt,
        })),
        extracted_skills: bundle.extractedSkills.map((s) => ({
          id: s.id,
          skill_name: s.skillName,
          normalized_name: s.normalizedName,
          category: s.category,
          source_section: s.sourceSection,
          mention_count: s.mentionCount,
          confidence: s.confidence,
        })),
        certificates: bundle.certificates.map((c) => ({
          id: c.id,
          title: c.title,
          issuer: c.issuer,
          credential_id: c.credentialId,
          verification_url: c.verificationUrl,
          issued_date: c.issuedDate,
          file_name: c.fileName,
          claimed_skills: c.claimedSkills,
          verification_status: c.verificationStatus,
          verification_notes: c.verificationNotes,
          trust_score: c.trustScore,
          created_at: c.createdAt,
        })),
        github_repositories: bundle.repos.map((g) => ({
          id: g.id,
          github_username: g.githubUsername,
          repo_name: g.repoName,
          repo_full_name: g.repoFullName,
          repo_url: g.repoUrl,
          description: g.description,
          primary_language: g.primaryLanguage,
          languages_breakdown: g.languagesBreakdown,
          detected_frameworks: g.detectedFrameworks,
          stars_count: g.starsCount,
          forks_count: g.forksCount,
          commits_count: g.commitsCount,
          has_readme: g.hasReadme,
          has_tests: g.hasTests,
          last_pushed_at: g.lastPushedAt,
        })),
        code_analyses: bundle.codeAnalyses.map((ca) => ({
          id: ca.id,
          file_name: ca.fileName,
          language: ca.language,
          lines_of_code: ca.linesOfCode,
          function_count: ca.functionCount,
          class_count: ca.classCount,
          import_statements: ca.importStatements,
          detected_skills: ca.detectedSkills,
          quality_metrics: ca.qualityMetrics,
          code_score: ca.codeScore,
          analyzed_at: ca.analyzedAt,
        })),
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load evidence.' });
    }
  });

  app.post('/api/evidence/resume', requireAuth, upload.single('file'), async (req: AuthedRequest, res) => {
    try {
      const student = await dbStore.findStudentByUserId(req.authUser!.id);
      if (!student) return res.status(403).json({ error: 'Student profile required.' });

      const file = req.file;
      if (!file || !file.originalname.toLowerCase().endsWith('.pdf')) {
        return res.status(400).json({ error: 'Please upload a valid PDF resume file.' });
      }

      const parsed = await parseResumePdf(file.buffer);
      const now = new Date().toISOString();
      const resumeId = crypto.randomUUID();

      await dbStore.addResumeAndSkills(
        {
          id: resumeId,
          studentId: student.id,
          fileName: file.originalname,
          fileSizeBytes: file.size,
          pageCount: parsed.pageCount,
          extractedText: parsed.extractedText,
          sectionsDetected: parsed.sectionsDetected,
          uploadedAt: now,
        },
        parsed.skills.map((s) => ({
          id: crypto.randomUUID(),
          studentId: student.id,
          resumeId,
          skillName: s.skillName,
          normalizedName: s.normalizedName,
          category: s.category,
          sourceSection: s.sourceSection,
          mentionCount: s.mentionCount,
          confidence: s.confidence,
          createdAt: now,
        }))
      );

      const { report } = await recalculateAndPersist(student);
      res.json({
        message: `Extracted ${parsed.skills.length} technical skill(s) from ${file.originalname}.`,
        skills_count: parsed.skills.length,
        report_id: report.id,
      });
    } catch (err: unknown) {
      res.status(422).json({ error: err instanceof Error ? err.message : 'Failed to parse resume PDF.' });
    }
  });

  app.post('/api/evidence/skills', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const student = await dbStore.findStudentByUserId(req.authUser!.id);
      if (!student) return res.status(403).json({ error: 'Student profile required.' });

      const skillName = String(req.body?.skill_name || '').trim();
      if (!skillName) return res.status(400).json({ error: 'Skill name is required.' });

      const norm = normalizeSkillName(skillName);
      const spec = SKILL_BY_NORMALIZED.get(norm);
      const canonical = spec ? spec.canonical : skillName;
      const category = spec ? spec.category : 'Other Technical';

      const added = await dbStore.addManualSkill({
        id: crypto.randomUUID(),
        studentId: student.id,
        resumeId: null,
        skillName: canonical,
        normalizedName: norm,
        category,
        sourceSection: 'Manual Claim',
        mentionCount: 1,
        confidence: 0.85,
        createdAt: new Date().toISOString(),
      });

      if (!added) {
        return res.status(409).json({ error: `${canonical} is already in your claimed skills.` });
      }
      await recalculateAndPersist(student);
      res.json({ message: `Added ${canonical} to claimed skills.` });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to add skill.' });
    }
  });

  app.post('/api/evidence/certificates', requireAuth, upload.single('file'), async (req: AuthedRequest, res) => {
    try {
      const student = await dbStore.findStudentByUserId(req.authUser!.id);
      if (!student) return res.status(403).json({ error: 'Student profile required.' });

      const { title, issuer, credential_id, verification_url, issued_date } = req.body || {};
      if (!title || !issuer) {
        return res.status(400).json({ error: 'Certificate title and issuer are required.' });
      }
      if (req.file && !req.file.originalname.toLowerCase().endsWith('.pdf')) {
        return res.status(400).json({ error: 'Certificate attachment must be a PDF.' });
      }

      const evaluation = await evaluateCertificate({
        title: String(title),
        issuer: String(issuer),
        credentialId: credential_id ? String(credential_id) : null,
        verificationUrl: verification_url ? String(verification_url) : null,
        issuedDate: issued_date ? String(issued_date) : null,
        pdfBuffer: req.file?.buffer || null,
      });

      await dbStore.addCertificate({
        id: crypto.randomUUID(),
        studentId: student.id,
        title: String(title).trim(),
        issuer: String(issuer).trim(),
        credentialId: credential_id ? String(credential_id).trim() : null,
        verificationUrl: verification_url ? String(verification_url).trim() : null,
        issuedDate: issued_date ? String(issued_date).trim() : null,
        fileName: req.file ? req.file.originalname : null,
        extractedText: evaluation.extractedText,
        claimedSkills: evaluation.claimedSkills,
        verificationStatus: evaluation.verificationStatus,
        verificationNotes: evaluation.verificationNotes,
        trustScore: evaluation.trustScore,
        createdAt: new Date().toISOString(),
      });

      await recalculateAndPersist(student);
      res.json({ message: 'Certificate evaluated and recorded.', status: evaluation.verificationStatus });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Certificate verification failed.' });
    }
  });

  app.get('/api/evidence/github/status', requireAuth, async (_req: AuthedRequest, res) => {
    try {
      const status = await getGitHubApiStatus();
      res.json(status);
    } catch (err: unknown) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to check GitHub API status.',
      });
    }
  });

  app.post('/api/evidence/github', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const student = await dbStore.findStudentByUserId(req.authUser!.id);
      if (!student) return res.status(403).json({ error: 'Student profile required.' });

      const username = String(req.body?.username || '').trim();
      if (!username) return res.status(400).json({ error: 'GitHub username is required.' });

      const result = await analyzeGitHubProfile(username);
      const now = new Date().toISOString();
      const records = result.repositories.map((repo) => ({
        id: crypto.randomUUID(),
        studentId: student.id,
        ...repo,
        analyzedAt: now,
      }));

      await dbStore.updateStudentGitHub(student.id, result.username);
      await dbStore.replaceGitHubRepos(student.id, records);
      await recalculateAndPersist(student);

      res.json({
        message:
          records.length > 0
            ? `Analyzed ${records.length} public repositories for ${result.username}.`
            : `No public non-forked repositories found for ${result.username}.`,
        username: result.username,
        profile: result.profile,
        scope_note: result.scope_note,
        repositories: records.map((g) => ({
          id: g.id,
          github_username: g.githubUsername,
          repo_name: g.repoName,
          repo_full_name: g.repoFullName,
          repo_url: g.repoUrl,
          description: g.description,
          primary_language: g.primaryLanguage,
          languages_breakdown: g.languagesBreakdown,
          detected_frameworks: g.detectedFrameworks,
          stars_count: g.starsCount,
          forks_count: g.forksCount,
          commits_count: g.commitsCount,
          has_readme: g.hasReadme,
          has_tests: g.hasTests,
          last_pushed_at: g.lastPushedAt,
        })),
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'GitHub analysis failed.';
      const status =
        err instanceof GitHubNotFoundError
          ? 404
          : err instanceof GitHubRateLimitError
            ? 429
            : err instanceof GitHubUsernameError
              ? 400
              : 502;
      res.status(status).json({ error: msg });
    }
  });

  app.post('/api/evidence/github/explore', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const username = String(req.body?.username || '').trim();
      if (!username) return res.status(400).json({ error: 'GitHub username is required.' });

      const result = await analyzeGitHubProfile(username);
      res.json({
        username: result.username,
        profile: result.profile,
        message:
          result.repositories.length > 0
            ? `Explored ${result.repositories.length} public non-forked repositories for @${result.username} (read-only; student evidence unchanged).`
            : `No public non-forked repositories found for @${result.username}.`,
        scope_note: result.scope_note,
        repositories: result.repositories.map((g) => ({
          github_username: g.githubUsername,
          repo_name: g.repoName,
          repo_full_name: g.repoFullName,
          repo_url: g.repoUrl,
          description: g.description,
          primary_language: g.primaryLanguage,
          languages_breakdown: g.languagesBreakdown,
          detected_frameworks: g.detectedFrameworks,
          stars_count: g.starsCount,
          forks_count: g.forksCount,
          commits_count: g.commitsCount,
          has_readme: g.hasReadme,
          has_tests: g.hasTests,
          last_pushed_at: g.lastPushedAt,
        })),
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Public GitHub exploration failed.';
      const status =
        err instanceof GitHubNotFoundError
          ? 404
          : err instanceof GitHubRateLimitError
            ? 429
            : err instanceof GitHubUsernameError
              ? 400
              : 502;
      res.status(status).json({ error: msg });
    }
  });

  app.post('/api/evidence/code', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const student = await dbStore.findStudentByUserId(req.authUser!.id);
      if (!student) return res.status(403).json({ error: 'Student profile required.' });

      const { file_name, language, source_code } = req.body || {};
      if (!file_name || !source_code || String(source_code).trim().length < 10) {
        return res.status(400).json({ error: 'File name and source code (min 10 characters) are required.' });
      }

      const result = analyzeSourceCode(String(file_name).trim(), String(source_code), language);
      await dbStore.addCodeAnalysis({
        id: crypto.randomUUID(),
        studentId: student.id,
        fileName: result.fileName,
        language: result.language,
        sourceCode: String(source_code),
        linesOfCode: result.linesOfCode,
        functionCount: result.functionCount,
        classCount: result.classCount,
        importStatements: result.importStatements,
        detectedSkills: result.detectedSkills,
        qualityMetrics: result.qualityMetrics,
        codeScore: result.codeScore,
        analyzedAt: new Date().toISOString(),
      });

      await recalculateAndPersist(student);
      res.json({ message: `Analyzed ${result.fileName} (${result.language}).`, analysis: result });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Code analysis failed.' });
    }
  });

  app.delete('/api/evidence/resumes/:resumeId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const student = await dbStore.findStudentByUserId(req.authUser!.id);
      if (!student) return res.status(403).json({ error: 'Student profile required.' });
      const deleted = await dbStore.deleteResume(student.id, String(req.params.resumeId));
      if (!deleted) return res.status(404).json({ error: 'Resume not found.' });
      await recalculateAndPersist(student);
      res.json({ message: 'Resume removed and verification recalculated.' });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to remove resume.' });
    }
  });

  app.put('/api/evidence/skills/:skillId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const student = await dbStore.findStudentByUserId(req.authUser!.id);
      if (!student) return res.status(403).json({ error: 'Student profile required.' });
      const { skill_name, category, source_section } = req.body || {};

      let normalizedName: string | undefined;
      let canonicalName: string | undefined;
      let resolvedCategory = category ? String(category).trim() : undefined;

      if (skill_name) {
        normalizedName = normalizeSkillName(String(skill_name));
        const spec = SKILL_BY_NORMALIZED.get(normalizedName);
        canonicalName = spec ? spec.canonical : String(skill_name).trim();
        if (spec && !resolvedCategory) resolvedCategory = spec.category;
      }

      const result = await dbStore.updateSkill(student.id, String(req.params.skillId), {
        skillName: canonicalName,
        normalizedName,
        category: resolvedCategory,
        sourceSection: source_section ? String(source_section).trim() : undefined,
      });

      if (result === 'not_found') return res.status(404).json({ error: 'Skill not found.' });
      if (result === 'conflict') return res.status(409).json({ error: 'Skill already exists.' });
      await recalculateAndPersist(student);
      res.json({ message: 'Skill updated.' });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update skill.' });
    }
  });

  app.delete('/api/evidence/skills/:skillId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const student = await dbStore.findStudentByUserId(req.authUser!.id);
      if (!student) return res.status(403).json({ error: 'Student profile required.' });
      const deleted = await dbStore.deleteSkill(student.id, String(req.params.skillId));
      if (!deleted) return res.status(404).json({ error: 'Skill not found.' });
      await recalculateAndPersist(student);
      res.json({ message: 'Skill removed.' });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to remove skill.' });
    }
  });

  app.put('/api/evidence/certificates/:certId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const student = await dbStore.findStudentByUserId(req.authUser!.id);
      if (!student) return res.status(403).json({ error: 'Student profile required.' });
      const existing = await dbStore.findCertificateById(student.id, String(req.params.certId));
      if (!existing) return res.status(404).json({ error: 'Certificate not found.' });

      const { title, issuer, credential_id, verification_url, issued_date } = req.body || {};
      const nextTitle = title !== undefined ? String(title).trim() : existing.title;
      const nextIssuer = issuer !== undefined ? String(issuer).trim() : existing.issuer;
      const nextCredId = credential_id !== undefined ? (String(credential_id).trim() || null) : existing.credentialId;
      const nextUrl = verification_url !== undefined ? (String(verification_url).trim() || null) : existing.verificationUrl;
      const nextDate = issued_date !== undefined ? (String(issued_date).trim() || null) : existing.issuedDate;

      const evaluation = await evaluateCertificate({
        title: nextTitle,
        issuer: nextIssuer,
        credentialId: nextCredId,
        verificationUrl: nextUrl,
        issuedDate: nextDate,
      });

      await dbStore.updateCertificate({
        ...existing,
        title: nextTitle,
        issuer: nextIssuer,
        credentialId: nextCredId,
        verificationUrl: nextUrl,
        issuedDate: nextDate,
        claimedSkills: evaluation.claimedSkills,
        verificationStatus: evaluation.verificationStatus,
        verificationNotes: evaluation.verificationNotes,
        trustScore: evaluation.trustScore,
      });

      await recalculateAndPersist(student);
      res.json({ message: 'Certificate updated and re-evaluated.', status: evaluation.verificationStatus });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update certificate.' });
    }
  });

  app.delete('/api/evidence/certificates/:certId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const student = await dbStore.findStudentByUserId(req.authUser!.id);
      if (!student) return res.status(403).json({ error: 'Student profile required.' });
      const deleted = await dbStore.deleteCertificate(student.id, String(req.params.certId));
      if (!deleted) return res.status(404).json({ error: 'Certificate not found.' });
      await recalculateAndPersist(student);
      res.json({ message: 'Certificate removed.' });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to remove certificate.' });
    }
  });

  app.delete('/api/evidence/github/:repoId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const student = await dbStore.findStudentByUserId(req.authUser!.id);
      if (!student) return res.status(403).json({ error: 'Student profile required.' });
      const deleted = await dbStore.deleteGitHubRepo(student.id, String(req.params.repoId));
      if (!deleted) return res.status(404).json({ error: 'Repository not found.' });
      await recalculateAndPersist(student);
      res.json({ message: 'Repository removed from evidence.' });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to remove repository.' });
    }
  });

  app.put('/api/evidence/code/:analysisId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const student = await dbStore.findStudentByUserId(req.authUser!.id);
      if (!student) return res.status(403).json({ error: 'Student profile required.' });
      const existing = await dbStore.findCodeAnalysisById(student.id, String(req.params.analysisId));
      if (!existing) return res.status(404).json({ error: 'Code analysis not found.' });

      const { file_name, language, source_code } = req.body || {};
      const nextFile = file_name ? String(file_name).trim() : existing.fileName;
      const nextSource = source_code ? String(source_code) : existing.sourceCode;
      if (nextSource.trim().length < 10) {
        return res.status(400).json({ error: 'Source code must be at least 10 characters.' });
      }
      const result = analyzeSourceCode(nextFile, nextSource, language ?? existing.language);

      await dbStore.updateCodeAnalysis({
        ...existing,
        fileName: result.fileName,
        language: result.language,
        sourceCode: nextSource,
        linesOfCode: result.linesOfCode,
        functionCount: result.functionCount,
        classCount: result.classCount,
        importStatements: result.importStatements,
        detectedSkills: result.detectedSkills,
        qualityMetrics: result.qualityMetrics,
        codeScore: result.codeScore,
        analyzedAt: new Date().toISOString(),
      });

      await recalculateAndPersist(student);
      res.json({ message: `Re-analyzed ${result.fileName}.`, analysis: result });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update code submission.' });
    }
  });

  app.delete('/api/evidence/code/:analysisId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const student = await dbStore.findStudentByUserId(req.authUser!.id);
      if (!student) return res.status(403).json({ error: 'Student profile required.' });
      const deleted = await dbStore.deleteCodeAnalysis(student.id, String(req.params.analysisId));
      if (!deleted) return res.status(404).json({ error: 'Code analysis not found.' });
      await recalculateAndPersist(student);
      res.json({ message: 'Code submission removed.' });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to remove code submission.' });
    }
  });

  // Verification & Reports Endpoints
  app.post('/api/verification/recalculate', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const student = await dbStore.findStudentByUserId(req.authUser!.id);
      if (!student) return res.status(403).json({ error: 'Student profile required.' });
      const { verifications, report } = await recalculateAndPersist(student);
      res.json(formatReportPayload(req.authUser!, student, report, verifications));
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Recalculation failed.' });
    }
  });

  app.get('/api/reports/me', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const student = await dbStore.findStudentByUserId(req.authUser!.id);
      if (!student) return res.status(403).json({ error: 'Student profile required.' });
      const bundle = await dbStore.getStudentBundle(student.id);
      if (!bundle.latestReport) {
        const { verifications, report } = await recalculateAndPersist(student);
        return res.json(formatReportPayload(req.authUser!, student, report, verifications));
      }
      res.json(formatReportPayload(req.authUser!, student, bundle.latestReport, bundle.verifications));
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load report.' });
    }
  });

  app.get('/api/reports/me/pdf', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const student = await dbStore.findStudentByUserId(req.authUser!.id);
      if (!student) return res.status(403).json({ error: 'Student profile required.' });
      let bundle = await dbStore.getStudentBundle(student.id);
      if (!bundle.latestReport) {
        await recalculateAndPersist(student);
        bundle = await dbStore.getStudentBundle(student.id);
      }
      const pdfBuffer = await generateVerificationReportPdf({
        user: req.authUser!,
        student,
        report: bundle.latestReport!,
        skills: bundle.verifications,
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="verification_report_${student.rollNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf"`
      );
      res.send(pdfBuffer);
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate PDF report.' });
    }
  });

  // Admin Placement Officer Endpoints
  app.get('/api/admin/students', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const rows = await dbStore.listAllStudents();
      const students = await Promise.all(
        rows.map(async ({ student, user }) => {
          const bundle = await dbStore.getStudentBundle(student.id);
          const rep = bundle.latestReport;
          return {
            student_id: student.id,
            full_name: user.fullName,
            email: user.email,
            roll_number: student.rollNumber,
            department: student.department,
            graduation_year: student.graduationYear,
            cgpa: student.cgpa,
            github_username: student.githubUsername,
            overall_score: rep ? rep.overallScore : 0,
            overall_status: rep ? rep.overallStatus : 'INSUFFICIENT_EVIDENCE',
            total_skills_claimed: rep ? rep.totalSkillsClaimed : 0,
            verified_count: rep ? rep.verifiedCount : 0,
            partially_verified_count: rep ? rep.partiallyVerifiedCount : 0,
            unverified_count: rep ? rep.unverifiedCount : 0,
            insufficient_evidence_count: rep ? rep.insufficientEvidenceCount : 0,
            last_updated: rep ? rep.generatedAt : student.updatedAt,
          };
        })
      );
      res.json({ students });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch student directory.' });
    }
  });

  app.get('/api/admin/students/:studentId/report', requireAuth, requireAdmin, async (req, res) => {
    try {
      const student = await dbStore.findStudentById(String(req.params.studentId));
      if (!student) return res.status(404).json({ error: 'Student not found.' });
      const user = await dbStore.findUserById(student.userId);
      if (!user) return res.status(404).json({ error: 'Student user record not found.' });
      let bundle = await dbStore.getStudentBundle(student.id);
      if (!bundle.latestReport) {
        await recalculateAndPersist(student);
        bundle = await dbStore.getStudentBundle(student.id);
      }
      res.json(formatReportPayload(user, student, bundle.latestReport!, bundle.verifications));
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch student report.' });
    }
  });

  app.get('/api/admin/students/:studentId/pdf', requireAuth, requireAdmin, async (req, res) => {
    try {
      const student = await dbStore.findStudentById(String(req.params.studentId));
      if (!student) return res.status(404).json({ error: 'Student not found.' });
      const user = await dbStore.findUserById(student.userId);
      if (!user) return res.status(404).json({ error: 'Student user record not found.' });
      let bundle = await dbStore.getStudentBundle(student.id);
      if (!bundle.latestReport) {
        await recalculateAndPersist(student);
        bundle = await dbStore.getStudentBundle(student.id);
      }
      const pdfBuffer = await generateVerificationReportPdf({
        user,
        student,
        report: bundle.latestReport!,
        skills: bundle.verifications,
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="verification_report_${student.rollNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf"`
      );
      res.send(pdfBuffer);
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate PDF report.' });
    }
  });

  // Recruiter Talent Verification Endpoints
  app.get('/api/recruiter/candidates', requireAuth, requireRecruiterOrAdmin, async (_req, res) => {
    try {
      const rows = await dbStore.listAllStudents();
      const candidates = await Promise.all(
        rows.map(async ({ student, user }) => {
          const bundle = await dbStore.getStudentBundle(student.id);
          const rep = bundle.latestReport;
          return {
            student_id: student.id,
            full_name: user.fullName,
            email: 'Contact via Placement Cell',
            roll_number: student.rollNumber,
            department: student.department,
            graduation_year: student.graduationYear,
            cgpa: student.cgpa,
            github_username: student.githubUsername,
            overall_score: rep ? rep.overallScore : 0,
            overall_status: rep ? rep.overallStatus : 'INSUFFICIENT_EVIDENCE',
            total_skills_claimed: rep ? rep.totalSkillsClaimed : 0,
            verified_count: rep ? rep.verifiedCount : 0,
            partially_verified_count: rep ? rep.partiallyVerifiedCount : 0,
            unverified_count: rep ? rep.unverifiedCount : 0,
            insufficient_evidence_count: rep ? rep.insufficientEvidenceCount : 0,
            evidence_summary: rep
              ? rep.evidenceSummary
              : {
                  resumes_uploaded: bundle.resumes.length,
                  certificates_uploaded: bundle.certificates.length,
                  github_repos_analyzed: bundle.repos.length,
                  code_files_analyzed: bundle.codeAnalyses.length,
                },
            skills: bundle.verifications.map((s) => ({
              skill_name: s.skillName,
              normalized_skill: s.normalizedSkill,
              category: s.category,
              final_score: s.finalScore,
              status: s.status,
              evidence_sources: s.evidenceSources,
            })),
            last_updated: rep ? rep.generatedAt : student.updatedAt,
          };
        })
      );
      candidates.sort((a, b) => b.overall_score - a.overall_score);
      res.json({ candidates });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch verified candidates.' });
    }
  });

  app.get('/api/recruiter/candidates/:studentId/report', requireAuth, requireRecruiterOrAdmin, async (req, res) => {
    try {
      const student = await dbStore.findStudentById(String(req.params.studentId));
      if (!student) return res.status(404).json({ error: 'Candidate not found.' });
      const user = await dbStore.findUserById(student.userId);
      if (!user) return res.status(404).json({ error: 'Candidate user record not found.' });
      let bundle = await dbStore.getStudentBundle(student.id);
      if (!bundle.latestReport) {
        await recalculateAndPersist(student);
        bundle = await dbStore.getStudentBundle(student.id);
      }
      const payload = formatReportPayload(user, student, bundle.latestReport!, bundle.verifications);
      payload.student.email = 'Contact via Placement Cell';
      res.json(payload);
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch candidate report.' });
    }
  });

  app.get('/api/recruiter/candidates/:studentId/pdf', requireAuth, requireRecruiterOrAdmin, async (req, res) => {
    try {
      const student = await dbStore.findStudentById(String(req.params.studentId));
      if (!student) return res.status(404).json({ error: 'Candidate not found.' });
      const user = await dbStore.findUserById(student.userId);
      if (!user) return res.status(404).json({ error: 'Candidate user record not found.' });
      let bundle = await dbStore.getStudentBundle(student.id);
      if (!bundle.latestReport) {
        await recalculateAndPersist(student);
        bundle = await dbStore.getStudentBundle(student.id);
      }
      const pdfBuffer = await generateVerificationReportPdf({
        user,
        student,
        report: bundle.latestReport!,
        skills: bundle.verifications,
        hideEmail: true,
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="verification_report_${student.rollNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf"`
      );
      res.send(pdfBuffer);
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate candidate PDF report.' });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) {
      return next(err);
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ error: 'Uploaded PDF exceeds the 10 MB file size limit.' });
      }
      return res.status(400).json({ error: err.message || 'Invalid multipart file upload.' });
    }
    const msg = err instanceof Error ? err.message : 'Unexpected server error.';
    return res.status(500).json({ error: msg });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Skill Evidence Verification System running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
