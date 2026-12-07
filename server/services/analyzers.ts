import crypto from 'node:crypto';
import { extractPdfText } from './pdfParser.ts';
import { findSkillsInText, normalizeSkillName, SKILL_BY_NORMALIZED } from './skillTaxonomy.ts';
import type {
  CertificateRecord,
  CertificateStatus,
  CodeAnalysisRecord,
  ExtractedSkillRecord,
  GitHubRepoRecord,
  ResumeRecord,
  SkillVerificationRecord,
  StudentRecord,
  VerificationReportRecord,
  VerificationStatus,
} from '../types.ts';

const TRUSTED_ISSUER_DOMAINS: Record<string, string> = {
  'coursera.org': 'Coursera',
  'edx.org': 'edX',
  'udemy.com': 'Udemy',
  'credly.com': 'Credly',
  'aws.amazon.com': 'Amazon Web Services',
  'cloud.google.com': 'Google Cloud',
  'learn.microsoft.com': 'Microsoft Learn',
  'nptel.ac.in': 'NPTEL',
  'hackerrank.com': 'HackerRank',
  'kaggle.com': 'Kaggle',
  'oracle.com': 'Oracle',
  'cisco.com': 'Cisco Networking Academy',
  'freecodecamp.org': 'freeCodeCamp',
  'deeplearning.ai': 'DeepLearning.AI',
};

const RECOGNIZED_ISSUERS = [
  'coursera', 'edx', 'aws', 'amazon web services', 'google', 'microsoft', 'oracle',
  'ibm', 'meta', 'nptel', 'iit', 'mit', 'stanford', 'udemy', 'hackerrank',
  'cisco', 'freecodecamp', 'deeplearning.ai', 'mongodb', 'linux foundation', 'cncf',
];

const DEPENDENCY_TO_SKILL: Record<string, string> = {
  react: 'React',
  next: 'Next.js',
  '@angular/core': 'Angular',
  vue: 'Vue.js',
  tailwindcss: 'Tailwind CSS',
  express: 'Express.js',
  pg: 'PostgreSQL',
  mongoose: 'MongoDB',
  redis: 'Redis',
  graphql: 'GraphQL',
  jest: 'Unit Testing',
  vitest: 'Unit Testing',
  fastapi: 'FastAPI',
  django: 'Django',
  flask: 'Flask',
  sqlalchemy: 'SQLAlchemy',
  alembic: 'SQLAlchemy',
  psycopg: 'PostgreSQL',
  psycopg2: 'PostgreSQL',
  torch: 'PyTorch',
  tensorflow: 'TensorFlow',
  'scikit-learn': 'Machine Learning',
  pandas: 'Pandas',
  numpy: 'NumPy',
  pytest: 'Unit Testing',
};

const EXTENSION_LANGUAGE_MAP: Record<string, string> = {
  '.py': 'Python',
  '.ts': 'TypeScript',
  '.tsx': 'TypeScript',
  '.js': 'JavaScript',
  '.jsx': 'JavaScript',
  '.java': 'Java',
  '.cpp': 'C++',
  '.cc': 'C++',
  '.c': 'C',
  '.go': 'Go',
  '.rs': 'Rust',
  '.sql': 'SQL',
};

const IMPORT_SKILL_MAP: Record<string, string> = {
  fastapi: 'FastAPI',
  django: 'Django',
  flask: 'Flask',
  sqlalchemy: 'SQLAlchemy',
  psycopg: 'PostgreSQL',
  pg: 'PostgreSQL',
  react: 'React',
  next: 'Next.js',
  express: 'Express.js',
  torch: 'PyTorch',
  tensorflow: 'TensorFlow',
  sklearn: 'Machine Learning',
  pandas: 'Pandas',
  numpy: 'NumPy',
  pytest: 'Unit Testing',
  jest: 'Unit Testing',
  vitest: 'Unit Testing',
};

export async function evaluateCertificate(params: {
  title: string;
  issuer: string;
  credentialId: string | null;
  verificationUrl: string | null;
  issuedDate: string | null;
  pdfBuffer?: Buffer | null;
}): Promise<{
  extractedText: string | null;
  claimedSkills: string[];
  verificationStatus: CertificateStatus;
  trustScore: number;
  verificationNotes: string;
}> {
  let extractedText = '';
  if (params.pdfBuffer && params.pdfBuffer.length > 0) {
    const parsed = await extractPdfText(params.pdfBuffer);
    extractedText = parsed.text;
  }

  const combinedText = `${params.title}\n${params.issuer}\n${extractedText}`;
  const claimedSkills = findSkillsInText(combinedText).map((s) => s.skillName);

  let score = 0;
  const reasons: string[] = [];
  const issuerLower = params.issuer.trim().toLowerCase();

  if (RECOGNIZED_ISSUERS.some((known) => issuerLower.includes(known))) {
    score += 30;
    reasons.push('Recognized issuing authority matched.');
  } else if (params.issuer.trim()) {
    score += 10;
    reasons.push('Issuer provided, not in standard accreditation registry.');
  }

  let urlValidDomain = false;
  if (params.verificationUrl && params.verificationUrl.trim()) {
    try {
      const parsedUrl = new URL(params.verificationUrl.trim());
      if (parsedUrl.protocol === 'https:' && parsedUrl.hostname) {
        const host = parsedUrl.hostname.toLowerCase();
        const isTrusted = Object.keys(TRUSTED_ISSUER_DOMAINS).some(
          (dom) => host === dom || host.endsWith(`.${dom}`)
        );
        if (isTrusted) {
          score += 35;
          urlValidDomain = true;
          reasons.push(`HTTPS verification link points to trusted issuer domain (${host}).`);
        } else {
          score += 15;
          reasons.push(`HTTPS verification URL provided (${host}), external domain requires manual officer audit.`);
        }
      } else {
        reasons.push('Verification URL must use HTTPS.');
      }
    } catch {
      reasons.push('Verification URL is malformed.');
    }
  }

  if (params.credentialId && /^[A-Za-z0-9_-]{5,80}$/.test(params.credentialId.trim())) {
    score += 20;
    reasons.push('Credential ID matches structured identifier format.');
  } else if (params.credentialId && params.credentialId.trim()) {
    score += 8;
    reasons.push('Credential ID provided with non-standard format.');
  } else {
    reasons.push('No credential ID supplied.');
  }

  if (extractedText) {
    const titleTokens = params.title.toLowerCase().match(/[a-z]{3,}/g) || [];
    const overlap = titleTokens.filter((tok) => extractedText.toLowerCase().includes(tok)).length;
    if (overlap >= Math.max(1, Math.floor(titleTokens.length / 2))) {
      score += 15;
      reasons.push('Uploaded certificate PDF text aligns with claimed title.');
    } else {
      reasons.push('Uploaded PDF text has limited overlap with certificate title.');
    }
  }

  const trustScore = Math.min(100, Number(score.toFixed(1)));
  let verificationStatus: CertificateStatus = 'UNVERIFIED';
  if (trustScore >= 70 && (urlValidDomain || (Boolean(params.credentialId) && Boolean(extractedText)))) {
    verificationStatus = 'VERIFIED';
  } else if (trustScore >= 40) {
    verificationStatus = 'PARTIALLY_VERIFIED';
  }

  return {
    extractedText: extractedText || null,
    claimedSkills,
    verificationStatus,
    trustScore,
    verificationNotes: reasons.join(' '),
  };
}

export class GitHubUsernameError extends Error {}
export class GitHubNotFoundError extends Error {}
export class GitHubRateLimitError extends Error {}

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

export interface PublicGitHubProfileData {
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

export interface GitHubProfileAnalysisResult {
  username: string;
  profile: PublicGitHubProfileData;
  scope_note: string;
  repositories: Array<Omit<GitHubRepoRecord, 'id' | 'studentId' | 'analyzedAt'>>;
}

const GITHUB_PROFILE_CACHE = new Map<string, { expiresAt: number; data: GitHubProfileAnalysisResult }>();
const GITHUB_CACHE_TTL_MS = 3 * 60 * 1000;

export function classifyGitHubToken(rawToken?: string): {
  status: 'missing' | 'placeholder' | 'candidate';
  token: string | null;
  matchesPatFormat: boolean;
} {
  let token = (rawToken || '').trim();
  // Strip accidental surrounding quotes or pasted "Bearer " / "GITHUB_TOKEN=" prefixes
  if ((token.startsWith('"') && token.endsWith('"')) || (token.startsWith("'") && token.endsWith("'"))) {
    token = token.slice(1, -1).trim();
  }
  if (/^GITHUB_TOKEN\s*=\s*/i.test(token)) {
    token = token.replace(/^GITHUB_TOKEN\s*=\s*/i, '').trim();
    if ((token.startsWith('"') && token.endsWith('"')) || (token.startsWith("'") && token.endsWith("'"))) {
      token = token.slice(1, -1).trim();
    }
  }
  if (/^(Bearer|token)\s+/i.test(token)) {
    token = token.replace(/^(Bearer|token)\s+/i, '').trim();
  }
  if (!token) {
    return { status: 'missing', token: null, matchesPatFormat: false };
  }
  const upper = token.toUpperCase();
  const lower = token.toLowerCase();
  if (
    upper.startsWith('MY_') ||
    upper.startsWith('YOUR_') ||
    lower.includes('placeholder') ||
    lower.includes('your_') ||
    lower.includes('example') ||
    lower.includes('changeme') ||
    lower === 'ghp_xxx' ||
    token.includes('<') ||
    token.includes('>') ||
    token.length < 10
  ) {
    return { status: 'placeholder', token: null, matchesPatFormat: false };
  }
  const matchesPatFormat = /^(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,}|[a-f0-9]{40})$/.test(token);
  return { status: 'candidate', token, matchesPatFormat };
}

function buildRateLimitMessage(
  resetHeader: string | null,
  limitHeader: string | null,
  tokenState: GitHubTokenStatus
): string {
  const limit = limitHeader ? Number(limitHeader) : tokenState === 'active' ? 5000 : 60;
  let resetPart = 'shortly';
  if (resetHeader && /^\d+$/.test(resetHeader)) {
    const resetMs = Number(resetHeader) * 1000;
    const diffMin = Math.max(1, Math.ceil((resetMs - Date.now()) / 60000));
    const utcTime = new Date(resetMs).toISOString().slice(11, 16);
    resetPart = `in ~${diffMin} min (at ${utcTime} UTC)`;
  }

  const tokenHint =
    tokenState === 'active'
      ? 'Authenticated GitHub API hourly quota is exhausted.'
      : tokenState === 'invalid_or_expired'
        ? 'The configured GITHUB_TOKEN was rejected by GitHub (invalid or expired) and the unauthenticated fallback quota (60 req/hr) is exhausted. Replace GITHUB_TOKEN in server environment/Secrets.'
        : tokenState === 'placeholder'
          ? 'GITHUB_TOKEN is set to a placeholder value and the unauthenticated fallback quota (60 req/hr) is exhausted. Set a real GITHUB_TOKEN in server environment/Secrets.'
          : 'No server-side GITHUB_TOKEN is configured, so requests use the shared unauthenticated IP quota (60 req/hr). Set GITHUB_TOKEN in server environment/Secrets for 5,000 req/hr.';

  return `GitHub REST API rate limit exceeded (0/${limit} remaining; resets ${resetPart}). ${tokenHint}`;
}

async function isRateLimitedResponse(res: globalThis.Response): Promise<boolean> {
  if (res.status === 429) return true;
  if (res.status === 403) {
    const remaining = res.headers.get('x-ratelimit-remaining');
    if (remaining === '0') return true;
    const text = await res.clone().text().catch(() => '');
    if (text.toLowerCase().includes('rate limit')) return true;
  }
  return false;
}

export async function getGitHubApiStatus(): Promise<GitHubApiStatus> {
  const classified = classifyGitHubToken(process.env.GITHUB_TOKEN);
  const baseHeaders: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Skill-Evidence-Verification-System',
  };

  let tokenStatus: GitHubTokenStatus = classified.status === 'candidate' ? 'active' : classified.status;
  let authenticated = false;
  let githubAuthMessage: string | null = null;
  let res: globalThis.Response;

  if (classified.token) {
    res = await fetch('https://api.github.com/rate_limit', {
      headers: { ...baseHeaders, Authorization: `Bearer ${classified.token}` },
    });
    if (res.status === 401) {
      res = await fetch('https://api.github.com/rate_limit', {
        headers: { ...baseHeaders, Authorization: `token ${classified.token}` },
      });
    }
    if (res.status === 401) {
      const errJson = (await res.json().catch(() => ({}))) as { message?: string };
      githubAuthMessage = errJson.message ? String(errJson.message) : 'Bad credentials';
      tokenStatus = 'invalid_or_expired';
      res = await fetch('https://api.github.com/rate_limit', { headers: baseHeaders });
    } else if (res.ok) {
      authenticated = true;
      tokenStatus = 'active';
    }
  } else {
    res = await fetch('https://api.github.com/rate_limit', { headers: baseHeaders });
  }

  if (!res.ok) {
    return {
      token_configured: classified.status === 'candidate',
      token_status: tokenStatus,
      authenticated,
      rate_limit: authenticated ? 5000 : 60,
      remaining: 0,
      used: authenticated ? 5000 : 60,
      reset_at: null,
      matches_pat_format: classified.matchesPatFormat,
      github_auth_message: githubAuthMessage,
      message: 'Unable to query GitHub rate-limit status at this time.',
    };
  }

  const payload = (await res.json()) as {
    resources?: { core?: { limit?: number; remaining?: number; used?: number; reset?: number } };
  };
  const core = payload.resources?.core || {};
  const limit = Number(core.limit ?? (authenticated ? 5000 : 60));
  const remaining = Number(core.remaining ?? 0);
  const used = Number(core.used ?? Math.max(0, limit - remaining));
  const resetAt = core.reset ? new Date(Number(core.reset) * 1000).toISOString() : null;

  let message = `Authenticated GitHub API active (${remaining}/${limit} requests remaining this hour).`;
  if (tokenStatus === 'missing') {
    message = `Using unauthenticated public GitHub API (${remaining}/${limit} remaining). Add GITHUB_TOKEN in server Secrets for 5,000 req/hr.`;
  } else if (tokenStatus === 'placeholder') {
    message = `Placeholder GITHUB_TOKEN ignored; using unauthenticated public API (${remaining}/${limit} remaining).`;
  } else if (tokenStatus === 'invalid_or_expired') {
    const formatNote = classified.matchesPatFormat
      ? 'Token matches GitHub PAT format but GitHub returned 401 (revoked/expired or stale runtime secret).'
      : 'Configured value does not match standard GitHub PAT format (ghp_ or github_pat_).';
    message = `Configured GITHUB_TOKEN is invalid or expired (${githubAuthMessage || '401'}); ${formatNote} Fell back to unauthenticated public API (${remaining}/${limit} remaining).`;
  }

  return {
    token_configured: classified.status === 'candidate',
    token_status: tokenStatus,
    authenticated,
    rate_limit: limit,
    remaining,
    used,
    reset_at: resetAt,
    matches_pat_format: classified.matchesPatFormat,
    github_auth_message: githubAuthMessage,
    message,
  };
}

export async function analyzeGitHubProfile(username: string): Promise<GitHubProfileAnalysisResult> {
  const cleanUsername = username.trim();
  if (!/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(cleanUsername)) {
    throw new GitHubUsernameError(
      'Invalid GitHub username format. Use 1-39 alphanumeric characters or single hyphens.'
    );
  }

  const cacheKey = cleanUsername.toLowerCase();
  const cached = GITHUB_PROFILE_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const classified = classifyGitHubToken(process.env.GITHUB_TOKEN);
  let tokenState: GitHubTokenStatus = classified.status === 'candidate' ? 'active' : classified.status;
  let activeToken = classified.token;

  const ghFetch = async (url: string, extraAccept?: string): Promise<globalThis.Response> => {
    const buildHeaders = (scheme?: 'Bearer' | 'token'): Record<string, string> => {
      const h: Record<string, string> = {
        Accept: extraAccept || 'application/vnd.github+json',
        'User-Agent': 'Skill-Evidence-Verification-System',
      };
      if (scheme && activeToken) {
        h.Authorization = `${scheme} ${activeToken}`;
      }
      return h;
    };

    let res = await fetch(url, { headers: buildHeaders(activeToken ? 'Bearer' : undefined) });
    if (res.status === 401 && activeToken) {
      res = await fetch(url, { headers: buildHeaders('token') });
    }
    if (res.status === 401 && activeToken) {
      // Token is invalid or expired; fall back once to unauthenticated public API without looping
      activeToken = null;
      tokenState = 'invalid_or_expired';
      res = await fetch(url, { headers: buildHeaders(undefined) });
    }
    if (await isRateLimitedResponse(res)) {
      throw new GitHubRateLimitError(
        buildRateLimitMessage(
          res.headers.get('x-ratelimit-reset'),
          res.headers.get('x-ratelimit-limit'),
          tokenState
        )
      );
    }
    return res;
  };

  const userRes = await ghFetch(`https://api.github.com/users/${encodeURIComponent(cleanUsername)}`);
  if (userRes.status === 404) {
    throw new GitHubNotFoundError(`GitHub user '${cleanUsername}' was not found.`);
  }
  if (!userRes.ok) {
    throw new Error(`GitHub API returned status ${userRes.status}.`);
  }
  const userJson = (await userRes.json()) as Record<string, unknown>;

  const reposRes = await ghFetch(
    `https://api.github.com/users/${encodeURIComponent(cleanUsername)}/repos?sort=updated&per_page=10&type=owner`
  );
  if (!reposRes.ok) {
    throw new Error(`Failed to fetch public repositories for ${cleanUsername}.`);
  }

  const remainingHeader = reposRes.headers.get('x-ratelimit-remaining');
  const remainingQuota = remainingHeader !== null ? Number(remainingHeader) : 60;
  // Conserve unauthenticated quota when remaining calls are low
  const maxDeepRepos = activeToken || remainingQuota >= 24 ? 6 : remainingQuota >= 12 ? 3 : 2;

  const rawRepos = (await reposRes.json()) as Array<Record<string, unknown>>;
  const ownedRepos = rawRepos.filter((r) => !r.fork && !r.private).slice(0, maxDeepRepos);
  const results: Array<Omit<GitHubRepoRecord, 'id' | 'studentId' | 'analyzedAt'>> = [];

  for (const repo of ownedRepos) {
    const fullName = String(repo.full_name || '');
    const repoName = String(repo.name || '');
    const repoSize = Number(repo.size || 0);

    let languagesBreakdown: Record<string, number> = {};
    let rootNames = new Set<string>();
    let commitsCount = 0;

    if (repoSize > 0) {
      const [langRes, contentsRes, commitsRes] = await Promise.all([
        ghFetch(`https://api.github.com/repos/${fullName}/languages`),
        ghFetch(`https://api.github.com/repos/${fullName}/contents`),
        ghFetch(`https://api.github.com/repos/${fullName}/commits?per_page=30`),
      ]);

      languagesBreakdown = langRes.ok ? ((await langRes.json()) as Record<string, number>) : {};
      const rootItems = contentsRes.ok ? ((await contentsRes.json()) as Array<{ name?: string }>) : [];
      rootNames = new Set(
        Array.isArray(rootItems) ? rootItems.map((i) => String(i.name || '').toLowerCase()) : []
      );
      const commitsData = commitsRes.ok ? await commitsRes.json() : [];
      commitsCount = Array.isArray(commitsData) ? commitsData.length : 0;
    }

    const hasReadme = Array.from(rootNames).some((name) => name.startsWith('readme'));
    const hasTests = ['tests', 'test', '__tests__', 'spec'].some((dir) => rootNames.has(dir));
    const detectedFrameworks: string[] = [];

    if (rootNames.has('dockerfile')) detectedFrameworks.push('Docker');
    if (rootNames.has('.github')) detectedFrameworks.push('CI/CD');
    if (rootNames.has('go.mod') && !detectedFrameworks.includes('Go')) detectedFrameworks.push('Go');

    if (rootNames.has('package.json')) {
      try {
        const pkgRes = await ghFetch(
          `https://api.github.com/repos/${fullName}/contents/package.json`,
          'application/vnd.github.raw+json'
        );
        if (pkgRes.ok) {
          const pkgJson = (await pkgRes.json()) as {
            dependencies?: Record<string, string>;
            devDependencies?: Record<string, string>;
          };
          const deps = { ...(pkgJson.dependencies || {}), ...(pkgJson.devDependencies || {}) };
          detectedFrameworks.push('Node.js');
          for (const [dep, skill] of Object.entries(DEPENDENCY_TO_SKILL)) {
            if (dep in deps && !detectedFrameworks.includes(skill)) {
              detectedFrameworks.push(skill);
            }
          }
        }
      } catch (err) {
        if (err instanceof GitHubRateLimitError) throw err;
      }
    }

    for (const pyManifest of ['requirements.txt', 'pyproject.toml']) {
      if (rootNames.has(pyManifest)) {
        try {
          const reqRes = await ghFetch(
            `https://api.github.com/repos/${fullName}/contents/${pyManifest}`,
            'application/vnd.github.raw+json'
          );
          if (reqRes.ok) {
            const reqText = (await reqRes.text()).toLowerCase();
            for (const [dep, skill] of Object.entries(DEPENDENCY_TO_SKILL)) {
              const re = new RegExp(`\\b${dep.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')}\\b`);
              if (re.test(reqText) && !detectedFrameworks.includes(skill)) {
                detectedFrameworks.push(skill);
              }
            }
          }
        } catch (err) {
          if (err instanceof GitHubRateLimitError) throw err;
        }
      }
    }

    results.push({
      githubUsername: String(userJson.login || cleanUsername),
      repoName,
      repoFullName: fullName,
      repoUrl: String(repo.html_url || `https://github.com/${fullName}`),
      description: repo.description ? String(repo.description) : null,
      primaryLanguage: repo.language ? String(repo.language) : null,
      languagesBreakdown,
      detectedFrameworks,
      starsCount: Number(repo.stargazers_count || 0),
      forksCount: Number(repo.forks_count || 0),
      commitsCount,
      hasReadme,
      hasTests,
      lastPushedAt: repo.pushed_at ? String(repo.pushed_at) : null,
    });
  }

  const profile: PublicGitHubProfileData = {
    login: String(userJson.login || cleanUsername),
    name: userJson.name ? String(userJson.name) : null,
    avatar_url: userJson.avatar_url ? String(userJson.avatar_url) : null,
    bio: userJson.bio ? String(userJson.bio) : null,
    company: userJson.company ? String(userJson.company) : null,
    location: userJson.location ? String(userJson.location) : null,
    html_url: String(userJson.html_url || `https://github.com/${cleanUsername}`),
    public_repos: Number(userJson.public_repos || results.length),
    followers: Number(userJson.followers || 0),
    following: Number(userJson.following || 0),
  };

  const payload: GitHubProfileAnalysisResult = {
    username: profile.login,
    profile,
    scope_note: 'Analyzed public non-forked repositories only via GitHub REST API. Private repositories are excluded.',
    repositories: results,
  };

  GITHUB_PROFILE_CACHE.set(cacheKey, { expiresAt: Date.now() + GITHUB_CACHE_TTL_MS, data: payload });
  return payload;
}

export function analyzeSourceCode(fileName: string, sourceCode: string, explicitLanguage?: string | null) {
  let language = explicitLanguage?.trim() || '';
  if (!language) {
    const lower = fileName.toLowerCase();
    const matched = Object.entries(EXTENSION_LANGUAGE_MAP).find(([ext]) => lower.endsWith(ext));
    language = matched ? matched[1] : 'Python';
  }

  const lines = sourceCode.split(/\r?\n/);
  const loc = lines.filter((l) => l.trim().length > 0).length;
  let functionCount = 0;
  let classCount = 0;
  const imports = new Set<string>();
  let hasErrorHandling = false;
  let hasTypeAnnotations = false;
  let hasDocumentation = false;
  let hasAsync = false;

  if (language === 'Python') {
    functionCount = (sourceCode.match(/^\s*(?:async\s+)?def\s+\w+/gm) || []).length;
    classCount = (sourceCode.match(/^\s*class\s+\w+/gm) || []).length;
    for (const match of sourceCode.matchAll(/^\s*(?:import|from)\s+([a-zA-Z0-9_]+)/gm)) {
      if (match[1]) imports.add(match[1]);
    }
    hasErrorHandling = /\btry\s*:/.test(sourceCode) && /\bexcept\b/.test(sourceCode);
    hasTypeAnnotations = /def\s+\w+\([^)]*:\s*[a-zA-Z_]|->\s*[a-zA-Z_\[]/.test(sourceCode);
    hasDocumentation = /"""[\s\S]*?"""|'''[\s\S]*?'''|^\s*#/m.test(sourceCode);
    hasAsync = /\basync\s+def\b|\bawait\b/.test(sourceCode);
  } else {
    functionCount = (
      sourceCode.match(
        /(?:\bfunction\s+\w+|\b(?:const|let)\s+\w+\s*=\s*(?:async\s*)?\([^)]*\)\s*=>|\b(?:public|private|protected)?\s*(?:static\s+)?[\w<>\[\]]+\s+\w+\s*\([^)]*\)\s*\{)/g
      ) || []
    ).length;
    classCount = (sourceCode.match(/\bclass\s+\w+/g) || []).length;
    for (const match of sourceCode.matchAll(/(?:import\s+[\s\S]*?\s+from\s+['"]([^'"]+)['"]|require\(['"]([^'"]+)['"]\))/g)) {
      const mod = match[1] || match[2];
      if (mod) imports.add(mod);
    }
    hasErrorHandling = /\btry\s*\{[\s\S]*?\bcatch\s*\(/.test(sourceCode);
    hasTypeAnnotations = ['TypeScript', 'Java', 'C++', 'C', 'Go', 'Rust'].includes(language);
    hasDocumentation = /\/\/|\/\*|\*/.test(sourceCode);
    hasAsync = /\basync\b|\bawait\b/.test(sourceCode);
  }

  const detectedSkills: string[] = [language];
  const uniqueImports = Array.from(imports).sort();
  for (const imp of uniqueImports) {
    const root = imp.toLowerCase().split('/')[0];
    const mapped = IMPORT_SKILL_MAP[root];
    if (mapped && !detectedSkills.includes(mapped)) {
      detectedSkills.push(mapped);
    }
  }
  if (classCount > 0 && !detectedSkills.includes('Object-Oriented Programming')) {
    detectedSkills.push('Object-Oriented Programming');
  }
  if (/\bSELECT\b[\s\S]*?\bFROM\b|\bCREATE\s+TABLE\b/i.test(sourceCode) && !detectedSkills.includes('SQL')) {
    detectedSkills.push('SQL');
  }

  let score = 25;
  score += Math.min(25, loc * 0.45);
  score += Math.min(15, functionCount * 4);
  score += Math.min(10, classCount * 5);
  if (hasErrorHandling) score += 10;
  if (hasTypeAnnotations) score += 7.5;
  if (hasDocumentation) score += 7.5;
  if (hasAsync) score += 5;

  return {
    fileName,
    language,
    linesOfCode: loc,
    functionCount,
    classCount,
    importStatements: uniqueImports,
    detectedSkills,
    qualityMetrics: {
      has_error_handling: hasErrorHandling,
      has_type_annotations: hasTypeAnnotations,
      has_documentation: hasDocumentation,
      uses_async: hasAsync,
    },
    codeScore: Math.min(100, Number(score.toFixed(1))),
  };
}

export function computeVerificationResults(params: {
  student: StudentRecord;
  resumes: ResumeRecord[];
  extractedSkills: ExtractedSkillRecord[];
  certificates: CertificateRecord[];
  repos: GitHubRepoRecord[];
  codeAnalyses: CodeAnalysisRecord[];
}): {
  verifications: SkillVerificationRecord[];
  report: VerificationReportRecord;
} {
  const { student, resumes, extractedSkills, certificates, repos, codeAnalyses } = params;
  const submittedPillars =
    (certificates.length > 0 ? 1 : 0) +
    (repos.length > 0 ? 1 : 0) +
    (codeAnalyses.length > 0 ? 1 : 0);

  const skillMap = new Map<
    string,
    {
      skillName: string;
      normalizedSkill: string;
      category: string;
      claimedInResume: boolean;
      resumeScore: number;
    }
  >();

  for (const sk of extractedSkills) {
    skillMap.set(sk.normalizedName, {
      skillName: sk.skillName,
      normalizedSkill: sk.normalizedName,
      category: sk.category,
      claimedInResume: true,
      resumeScore: Number((sk.confidence * 100).toFixed(1)),
    });
  }

  for (const repo of repos) {
    for (const lang of Object.keys(repo.languagesBreakdown || {})) {
      const norm = normalizeSkillName(lang);
      const spec = SKILL_BY_NORMALIZED.get(norm);
      if (!skillMap.has(norm) && spec) {
        skillMap.set(norm, {
          skillName: spec.canonical,
          normalizedSkill: norm,
          category: spec.category,
          claimedInResume: false,
          resumeScore: 0,
        });
      }
    }
    for (const fw of repo.detectedFrameworks || []) {
      const norm = normalizeSkillName(fw);
      const spec = SKILL_BY_NORMALIZED.get(norm);
      if (!skillMap.has(norm) && spec) {
        skillMap.set(norm, {
          skillName: spec.canonical,
          normalizedSkill: norm,
          category: spec.category,
          claimedInResume: false,
          resumeScore: 0,
        });
      }
    }
  }

  const now = new Date().toISOString();
  const verifications: SkillVerificationRecord[] = [];
  let verifiedCount = 0;
  let partialCount = 0;
  let unverifiedCount = 0;
  let insufficientCount = 0;
  let scoreSum = 0;
  let claimedCount = 0;

  for (const [normSkill, info] of skillMap.entries()) {
    const certMatches: Array<{ title: string; issuer: string; status: string }> = [];
    let certScore = 0;
    for (const cert of certificates) {
      const certNorms = new Set((cert.claimedSkills || []).map((s) => normalizeSkillName(s)));
      if (certNorms.has(normSkill)) {
        const mult =
          cert.verificationStatus === 'VERIFIED' ? 1.0 : cert.verificationStatus === 'PARTIALLY_VERIFIED' ? 0.65 : 0.2;
        certScore = Math.max(certScore, Math.min(100, cert.trustScore * mult));
        certMatches.push({ title: cert.title, issuer: cert.issuer, status: cert.verificationStatus });
      }
    }

    const ghMatches: Array<{ repo: string; commits: number; has_tests: boolean }> = [];
    let ghScore = 0;
    for (const repo of repos) {
      const langNorms = new Set(Object.keys(repo.languagesBreakdown || {}).map((l) => normalizeSkillName(l)));
      const fwNorms = new Set((repo.detectedFrameworks || []).map((f) => normalizeSkillName(f)));
      if (langNorms.has(normSkill) || fwNorms.has(normSkill)) {
        const strength =
          55 +
          Math.min(25, repo.commitsCount * 1.5) +
          (repo.hasReadme ? 10 : 0) +
          (repo.hasTests ? 10 : 0);
        ghScore = Math.max(ghScore, Math.min(100, Number(strength.toFixed(1))));
        ghMatches.push({ repo: repo.repoFullName, commits: repo.commitsCount, has_tests: repo.hasTests });
      }
    }

    const codeMatches: Array<{ file_name: string; language: string; code_score: number }> = [];
    let codeScore = 0;
    for (const item of codeAnalyses) {
      const detectedNorms = new Set((item.detectedSkills || []).map((s) => normalizeSkillName(s)));
      if (detectedNorms.has(normSkill)) {
        codeScore = Math.max(codeScore, item.codeScore);
        codeMatches.push({ file_name: item.fileName, language: item.language, code_score: item.codeScore });
      }
    }

    const evidenceSources: string[] = [];
    if (info.claimedInResume) evidenceSources.push('Resume');
    if (certMatches.length > 0) evidenceSources.push('Certificate');
    if (ghMatches.length > 0) evidenceSources.push('GitHub');
    if (codeMatches.length > 0) evidenceSources.push('Code Analysis');

    const corroborating =
      (certMatches.length > 0 ? 1 : 0) + (ghMatches.length > 0 ? 1 : 0) + (codeMatches.length > 0 ? 1 : 0);
    const weighted = Number((ghScore * 0.4 + codeScore * 0.35 + certScore * 0.25).toFixed(1));

    let status: VerificationStatus;
    let finalScore: number;

    if (submittedPillars === 0) {
      status = 'INSUFFICIENT_EVIDENCE';
      finalScore = 0;
    } else if (corroborating === 0) {
      status = submittedPillars < 2 ? 'INSUFFICIENT_EVIDENCE' : 'UNVERIFIED';
      finalScore = 0;
    } else if (corroborating >= 2 && weighted >= 55) {
      status = 'VERIFIED';
      finalScore = Math.min(100, Number(Math.max(weighted, 72).toFixed(1)));
    } else if (corroborating === 1 && Math.max(ghScore, codeScore, certScore) >= 75) {
      status = 'PARTIALLY_VERIFIED';
      finalScore = Number(Math.max(weighted, 55).toFixed(1));
    } else if (weighted >= 30) {
      status = 'PARTIALLY_VERIFIED';
      finalScore = weighted;
    } else {
      status = 'UNVERIFIED';
      finalScore = weighted;
    }

    if (status === 'VERIFIED') verifiedCount += 1;
    else if (status === 'PARTIALLY_VERIFIED') partialCount += 1;
    else if (status === 'UNVERIFIED') unverifiedCount += 1;
    else insufficientCount += 1;

    if (info.claimedInResume) {
      scoreSum += finalScore;
      claimedCount += 1;
    }

    verifications.push({
      id: crypto.randomUUID(),
      studentId: student.id,
      skillName: info.skillName,
      normalizedSkill: normSkill,
      category: info.category,
      claimedInResume: info.claimedInResume,
      resumeScore: info.resumeScore,
      certificateScore: Number(certScore.toFixed(1)),
      githubScore: Number(ghScore.toFixed(1)),
      codeScore: Number(codeScore.toFixed(1)),
      finalScore,
      status,
      evidenceSources,
      evidenceDetails: {
        certificates: certMatches,
        github: ghMatches,
        code: codeMatches,
      },
      calculatedAt: now,
    });
  }

  verifications.sort((a, b) => b.finalScore - a.finalScore);

  const overallScore = claimedCount > 0 ? Number((scoreSum / claimedCount).toFixed(1)) : 0;
  let overallStatus: VerificationStatus = 'INSUFFICIENT_EVIDENCE';
  if (submittedPillars === 0 || claimedCount === 0) {
    overallStatus = 'INSUFFICIENT_EVIDENCE';
  } else if (overallScore >= 70 && verifiedCount >= Math.max(1, Math.floor(claimedCount / 2))) {
    overallStatus = 'VERIFIED';
  } else if (overallScore >= 35 || verifiedCount + partialCount > 0) {
    overallStatus = 'PARTIALLY_VERIFIED';
  } else {
    overallStatus = 'UNVERIFIED';
  }

  const recommendations: string[] = [];
  if (repos.length === 0) {
    recommendations.push('Connect and analyze a public GitHub profile to corroborate claimed languages and frameworks.');
  }
  if (codeAnalyses.length === 0) {
    recommendations.push('Submit representative source code samples to verify coding quality, modularity, and language fluency.');
  }
  if (certificates.length === 0) {
    recommendations.push('Upload accredited certificates with verifiable credential IDs and HTTPS verification links.');
  }
  if (unverifiedCount > 0) {
    recommendations.push(`${unverifiedCount} claimed skill(s) currently lack external corroboration; submit projects or code samples demonstrating them.`);
  }
  if (recommendations.length === 0) {
    recommendations.push('All primary evidence channels are populated. Address skills scoring below 70% to strengthen placement readiness.');
  }

  const report: VerificationReportRecord = {
    id: crypto.randomUUID(),
    studentId: student.id,
    overallScore,
    overallStatus,
    totalSkillsClaimed: claimedCount,
    verifiedCount,
    partiallyVerifiedCount: partialCount,
    unverifiedCount,
    insufficientEvidenceCount: insufficientCount,
    evidenceSummary: {
      resumes_uploaded: resumes.length,
      certificates_uploaded: certificates.length,
      github_repos_analyzed: repos.length,
      code_files_analyzed: codeAnalyses.length,
    },
    recommendations,
    generatedAt: now,
  };

  return { verifications, report };
}
