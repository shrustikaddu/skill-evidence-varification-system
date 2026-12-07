import React, { useEffect, useState } from 'react';
import { Award, Code2, FileCheck2, GitBranch, ShieldCheck } from 'lucide-react';
import { apiClient } from '../api';
import type { AuthUser, StudentProfile } from '../types';

interface AuthPortalProps {
  onAuthenticated: (payload: {
    token: string;
    user: AuthUser;
    student: StudentProfile | null;
  }) => void;
}

type AuthTab = 'login' | 'register' | 'recruiter' | 'admin';

export function AuthPortal({ onAuthenticated }: AuthPortalProps) {
  const [tab, setTab] = useState<AuthTab>('login');
  const [canClaimAdmin, setCanClaimAdmin] = useState(false);
  const [passcodeRequired, setPasscodeRequired] = useState(false);
  const [recruiterPasscodeRequired, setRecruiterPasscodeRequired] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Student register fields
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regRoll, setRegRoll] = useState('');
  const [regDept, setRegDept] = useState('Computer Science & Engineering');
  const [regYear, setRegYear] = useState('2026');
  const [regCgpa, setRegCgpa] = useState('');

  // Recruiter register fields
  const [recName, setRecName] = useState('');
  const [recOrg, setRecOrg] = useState('');
  const [recEmail, setRecEmail] = useState('');
  const [recPassword, setRecPassword] = useState('');
  const [recPasscode, setRecPasscode] = useState('');

  // Admin register fields
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminPasscode, setAdminPasscode] = useState('');

  useEffect(() => {
    apiClient
      .getAdminBootstrapStatus()
      .then((res) => {
        setCanClaimAdmin(res.can_claim_admin);
        setPasscodeRequired(res.passcode_required);
        setRecruiterPasscodeRequired(Boolean(res.recruiter_passcode_required));
      })
      .catch(() => {
        setCanClaimAdmin(false);
      });
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiClient.login({ email: loginEmail, password: loginPassword });
      onAuthenticated({ token: res.access_token, user: res.user, student: res.student });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleStudentRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiClient.registerStudent({
        full_name: regName,
        email: regEmail,
        password: regPassword,
        roll_number: regRoll,
        department: regDept,
        graduation_year: Number(regYear),
        cgpa: regCgpa ? Number(regCgpa) : null,
      });
      onAuthenticated({ token: res.access_token, user: res.user, student: res.student });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRecruiterRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiClient.registerRecruiter({
        full_name: recName,
        organization: recOrg,
        email: recEmail,
        password: recPassword,
        passcode: recPasscode || undefined,
      });
      onAuthenticated({ token: res.access_token, user: res.user, student: null });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Recruiter registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleAdminRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiClient.registerAdmin({
        full_name: adminName,
        email: adminEmail,
        password: adminPassword,
        passcode: adminPasscode || undefined,
      });
      onAuthenticated({ token: res.access_token, user: res.user, student: null });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Admin setup failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Institutional Context Panel */}
        <div className="lg:col-span-6 bg-[#0B1F3A] text-white border border-[#143058] rounded-xl p-8 flex flex-col justify-between">
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-blue-600 flex items-center justify-center text-white shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <span className="font-display text-lg font-bold text-white tracking-tight">
                Skill Evidence Verification System
              </span>
            </div>

            <div className="space-y-3">
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight text-balance">
                Evidence-backed technical skill verification for campus placements
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed">
                Cross-examine resume claims against verifiable artifacts across accredited certificates,
                public GitHub repositories, and static source code analysis. Every score reflects real
                corroboration without synthetic estimates.
              </p>
            </div>

            <div className="space-y-4 pt-4 border-t border-white/10">
              <div className="flex items-start gap-3">
                <FileCheck2 className="w-4 h-4 text-blue-300 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-white">Resume PDF Skill Extraction</p>
                  <p className="text-xs text-slate-300">Extracts sections and maps claimed technologies to a canonical taxonomy.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Award className="w-4 h-4 text-blue-300 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-white">Certificate Credential Checks</p>
                  <p className="text-xs text-slate-300">Validates issuer registries, HTTPS verification URLs, and credential IDs.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <GitBranch className="w-4 h-4 text-blue-300 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-white">Live GitHub Repository Analysis</p>
                  <p className="text-xs text-slate-300">Inspects real repository languages, dependency manifests, tests, and commits.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Code2 className="w-4 h-4 text-blue-300 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-white">Programming Code Inspection</p>
                  <p className="text-xs text-slate-300">Evaluates structure, imports, error handling, and type usage across languages.</p>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-white/10 text-xs text-slate-300 flex items-center justify-between">
            <span>Student · Placement Officer · Recruiter</span>
            <span>JWT &amp; Neon PostgreSQL</span>
          </div>
        </div>

        {/* Right Auth Card */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-8 flex flex-col justify-center">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg mb-6">
            <button
              type="button"
              onClick={() => { setTab('login'); setError(null); }}
              className={`flex-1 py-2 px-2.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === 'login' ? 'bg-white text-[#0F2744] shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setTab('register'); setError(null); }}
              className={`flex-1 py-2 px-2.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === 'register' ? 'bg-white text-[#0F2744] shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Student
            </button>
            <button
              type="button"
              onClick={() => { setTab('recruiter'); setError(null); }}
              className={`flex-1 py-2 px-2.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === 'recruiter' ? 'bg-white text-[#0F2744] shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Recruiter
            </button>
            {(canClaimAdmin || passcodeRequired) && (
              <button
                type="button"
                onClick={() => { setTab('admin'); setError(null); }}
                className={`flex-1 py-2 px-2.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  tab === 'admin' ? 'bg-white text-[#0F2744] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Officer
              </button>
            )}
          </div>

          {error && (
            <div className="mb-4 px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          {tab === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">Sign in to your account</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Students, Placement Officers, and Recruiters use the same sign-in portal.
                </p>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">Email Address</label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="name@college.edu"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2744] focus:border-[#0F2744]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">Password</label>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2744] focus:border-[#0F2744]"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-[#0F2744] hover:bg-[#173963] disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                {loading ? 'Signing in...' : 'Sign In'}
              </button>
              <p className="text-xs text-slate-500 pt-2">
                Register as a <button type="button" onClick={() => setTab('register')} className="text-blue-700 font-semibold hover:underline">Student</button> or{' '}
                <button type="button" onClick={() => setTab('recruiter')} className="text-blue-700 font-semibold hover:underline">Recruiter</button>
                {(canClaimAdmin || passcodeRequired) && (
                  <> · <button type="button" onClick={() => setTab('admin')} className="text-blue-700 font-semibold hover:underline">Placement Officer Setup</button></>
                )}
              </p>
            </form>
          )}

          {tab === 'register' && (
            <form onSubmit={handleStudentRegister} className="space-y-3.5">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">Student Registration</h2>
                <p className="text-xs text-slate-500 mt-1">Create your placement verification profile.</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Aarav Sharma"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Roll Number</label>
                  <input
                    type="text"
                    required
                    value={regRoll}
                    onChange={(e) => setRegRoll(e.target.value)}
                    placeholder="CS2026-042"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">College Email</label>
                <input
                  type="email"
                  required
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="aarav.sharma@college.edu"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Department</label>
                  <input
                    type="text"
                    required
                    value={regDept}
                    onChange={(e) => setRegDept(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Grad Year</label>
                  <input
                    type="number"
                    required
                    min={2020}
                    max={2035}
                    value={regYear}
                    onChange={(e) => setRegYear(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">CGPA (Optional)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={10}
                    value={regCgpa}
                    onChange={(e) => setRegCgpa(e.target.value)}
                    placeholder="8.75"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Password (min 6 chars)</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Create password"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-[#0F2744] hover:bg-[#173963] disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                {loading ? 'Creating profile...' : 'Create Student Account'}
              </button>
            </form>
          )}

          {tab === 'recruiter' && (
            <form onSubmit={handleRecruiterRegister} className="space-y-3.5">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">Recruiter Registration</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Access verified student portfolios, skill scores, and evidence PDFs.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={recName}
                    onChange={(e) => setRecName(e.target.value)}
                    placeholder="Priya Menon"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2744]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Company / Organization</label>
                  <input
                    type="text"
                    required
                    value={recOrg}
                    onChange={(e) => setRecOrg(e.target.value)}
                    placeholder="Acme Systems Pvt Ltd"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2744]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Work Email</label>
                <input
                  type="email"
                  required
                  value={recEmail}
                  onChange={(e) => setRecEmail(e.target.value)}
                  placeholder="hiring@company.com"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2744]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Password (min 8 chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={recPassword}
                  onChange={(e) => setRecPassword(e.target.value)}
                  placeholder="Strong recruiter password"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2744]"
                />
              </div>
              {recruiterPasscodeRequired && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Recruiter Access Code</label>
                  <input
                    type="password"
                    required
                    value={recPasscode}
                    onChange={(e) => setRecPasscode(e.target.value)}
                    placeholder="Configured RECRUITER_ACCESS_PASSCODE"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2744] font-mono"
                  />
                </div>
              )}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-[#0F2744] hover:bg-[#173963] disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                {loading ? 'Creating Recruiter Account...' : 'Create Recruiter Account'}
              </button>
            </form>
          )}

          {tab === 'admin' && (
            <form onSubmit={handleAdminRegister} className="space-y-3.5">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">Placement Officer Setup</h2>
                <p className="text-xs text-slate-500 mt-1">
                  {canClaimAdmin
                    ? 'No Placement Officer account exists yet. Claim the first officer admin seat.'
                    : 'Enter the configured placement officer passcode to create an admin account.'}
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Officer Name</label>
                <input
                  type="text"
                  required
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  placeholder="Dr. Meera Nair"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Official Email</label>
                <input
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="placement@college.edu"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Password (min 8 chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Strong officer password"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              {passcodeRequired && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Admin Bootstrap Passcode</label>
                  <input
                    type="password"
                    required
                    value={adminPasscode}
                    onChange={(e) => setAdminPasscode(e.target.value)}
                    placeholder="Configured ADMIN_BOOTSTRAP_PASSCODE"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 font-mono"
                  />
                </div>
              )}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                {loading ? 'Provisioning Officer...' : 'Create Placement Officer Account'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
