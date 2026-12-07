import { useState, type FormEvent } from 'react';
import { ArrowRight, Check, Pencil, RefreshCw, UserCheck, X } from 'lucide-react';
import { apiClient } from '../api';
import type { AuthUser, EvidenceOverview, StudentProfile, VerificationReportPayload } from '../types';
import { ScoreGauge, StatusDistributionBar } from './Charts';
import { VerificationStatusLabel } from './StatusBadge';

interface OverviewViewProps {
  token: string;
  user: AuthUser;
  student: StudentProfile | null;
  overview: EvidenceOverview | null;
  reportData: VerificationReportPayload | null;
  onNavigate: (tab: 'resume' | 'certificates' | 'github' | 'code' | 'report') => void;
  onRecalculate: () => void;
  recalculating: boolean;
  onProfileUpdated: (payload: { user: AuthUser; student: StudentProfile }) => void;
}

export function OverviewView({
  token,
  user,
  student,
  overview,
  reportData,
  onNavigate,
  onRecalculate,
  recalculating,
  onProfileUpdated,
}: OverviewViewProps) {
  const [editingProfile, setEditingProfile] = useState(false);
  const [fullName, setFullName] = useState(user.full_name);
  const [department, setDepartment] = useState(student?.department || '');
  const [graduationYear, setGraduationYear] = useState(String(student?.graduation_year || new Date().getFullYear() + 1));
  const [cgpa, setCgpa] = useState(student?.cgpa != null ? String(student.cgpa) : '');
  const [githubUsername, setGithubUsername] = useState(student?.github_username || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);

  const openProfileEditor = () => {
    setFullName(user.full_name);
    setDepartment(student?.department || '');
    setGraduationYear(String(student?.graduation_year || new Date().getFullYear() + 1));
    setCgpa(student?.cgpa != null ? String(student.cgpa) : '');
    setGithubUsername(student?.github_username || '');
    setProfileError(null);
    setProfileMessage(null);
    setEditingProfile(true);
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileMessage(null);
    const parsedYear = Number(graduationYear);
    if (!Number.isInteger(parsedYear) || parsedYear < 2000 || parsedYear > 2040) {
      setProfileError('Graduation year must be between 2000 and 2040.');
      return;
    }
    const parsedCgpa = cgpa.trim() ? Number(cgpa) : null;
    if (parsedCgpa !== null && (Number.isNaN(parsedCgpa) || parsedCgpa < 0 || parsedCgpa > 10)) {
      setProfileError('CGPA must be between 0 and 10.');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await apiClient.updateStudentProfile(token, {
        full_name: fullName.trim(),
        department: department.trim(),
        graduation_year: parsedYear,
        cgpa: parsedCgpa,
        github_username: githubUsername.trim() || null,
      });
      onProfileUpdated({ user: res.user, student: res.student });
      setEditingProfile(false);
      setProfileMessage('Student profile updated.');
    } catch (err: unknown) {
      setProfileError(err instanceof Error ? err.message : 'Failed to update student profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const report = reportData?.report;
  const skills = reportData?.skills || [];
  const evidenceChannelsActive =
    (overview && overview.resumes.length > 0 ? 1 : 0) +
    (overview && overview.certificates.length > 0 ? 1 : 0) +
    (overview && overview.github_repositories.length > 0 ? 1 : 0) +
    (overview && overview.code_analyses.length > 0 ? 1 : 0);

  return (
    <div className="space-y-6">
      {/* Student Identity & Profile Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-slate-900 truncate">
                {user.full_name}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Roll No: <span className="font-mono text-slate-700">{student?.roll_number || '—'}</span>
                {' · '}
                {student?.department || 'Department'}
                {' · '}
                Batch {student?.graduation_year || '—'}
                {student?.cgpa != null ? ` · CGPA ${student.cgpa.toFixed(2)}` : ''}
                {student?.github_username ? ` · GitHub @${student.github_username}` : ''}
              </p>
            </div>
          </div>

          {!editingProfile && (
            <button
              type="button"
              onClick={openProfileEditor}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit Profile</span>
            </button>
          )}
        </div>

        {profileMessage && (
          <div className="mt-3 px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-700">
            {profileMessage}
          </div>
        )}

        {editingProfile && (
          <form onSubmit={handleSaveProfile} className="mt-4 pt-4 border-t border-slate-100 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Department</label>
                <input
                  type="text"
                  required
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Graduation Year</label>
                <input
                  type="number"
                  required
                  min={2000}
                  max={2040}
                  value={graduationYear}
                  onChange={(e) => setGraduationYear(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">CGPA (0–10)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={10}
                  value={cgpa}
                  onChange={(e) => setCgpa(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">GitHub Username</label>
                <input
                  type="text"
                  value={githubUsername}
                  onChange={(e) => setGithubUsername(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            {profileError && (
              <p className="text-xs font-medium text-red-600">{profileError}</p>
            )}

            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{savingProfile ? 'Saving...' : 'Save Profile'}</span>
              </button>
              <button
                type="button"
                onClick={() => setEditingProfile(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Overall Verification Score</p>
          <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {report ? `${report.overall_score.toFixed(1)}%` : '0.0%'}
          </p>
          <div className="mt-2">
            <VerificationStatusLabel status={report?.overall_status || 'INSUFFICIENT_EVIDENCE'} />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Claimed Technical Skills</p>
          <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {report?.total_skills_claimed ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-2">
            Extracted from resume &amp; manual claims
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Verified Skills</p>
          <p className="font-mono text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {report?.verified_count ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-2">
            Backed by 2+ independent sources
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Evidence Channels Active</p>
          <p className="font-mono text-2xl font-bold text-blue-700 mt-1 tabular-nums">
            {evidenceChannelsActive} / 4
          </p>
          <p className="text-xs text-slate-500 mt-2">
            Resume · Certs · GitHub · Code
          </p>
        </div>
      </div>

      {/* Main Split: Readiness Summary & Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">Verification Distribution</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Breakdown across Verified, Partially Verified, Unverified, and Insufficient Evidence skills
              </p>
            </div>
            <button
              type="button"
              onClick={onRecalculate}
              disabled={recalculating}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${recalculating ? 'animate-spin' : ''}`} />
              <span>{recalculating ? 'Recalculating...' : 'Recalculate Scores'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
            <div className="sm:col-span-4 flex justify-center">
              <ScoreGauge score={report?.overall_score ?? 0} label="Readiness" />
            </div>
            <div className="sm:col-span-8">
              <StatusDistributionBar
                verified={report?.verified_count ?? 0}
                partial={report?.partially_verified_count ?? 0}
                unverified={report?.unverified_count ?? 0}
                insufficient={report?.insufficient_evidence_count ?? 0}
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100">
            <h3 className="text-xs font-semibold text-slate-700 mb-2.5">System Recommendations</h3>
            {report && report.recommendations.length > 0 ? (
              <ul className="space-y-1.5 text-sm text-slate-600">
                {report.recommendations.map((rec, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="text-blue-600 font-bold mt-0.5">·</span>
                    <span>{rec}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">
                Upload a PDF resume and submit at least two external evidence sources to begin verification.
              </p>
            )}
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">Evidence Checklist</h2>
            <p className="text-xs text-slate-500 mt-0.5">Complete all pillars for accurate scoring</p>
            <div className="mt-4 divide-y divide-slate-100">
              {[
                {
                  key: 'resume' as const,
                  title: 'Resume PDF',
                  count: `${overview?.resumes.length ?? 0} uploaded`,
                  done: (overview?.resumes.length ?? 0) > 0,
                },
                {
                  key: 'certificates' as const,
                  title: 'Certificates',
                  count: `${overview?.certificates.length ?? 0} verified/logged`,
                  done: (overview?.certificates.length ?? 0) > 0,
                },
                {
                  key: 'github' as const,
                  title: 'GitHub Repositories',
                  count: `${overview?.github_repositories.length ?? 0} analyzed`,
                  done: (overview?.github_repositories.length ?? 0) > 0,
                },
                {
                  key: 'code' as const,
                  title: 'Code Submissions',
                  count: `${overview?.code_analyses.length ?? 0} analyzed`,
                  done: (overview?.code_analyses.length ?? 0) > 0,
                },
              ].map((step) => (
                <button
                  key={step.key}
                  type="button"
                  onClick={() => onNavigate(step.key)}
                  className="w-full py-3 flex items-center justify-between text-left hover:bg-slate-50 px-2 rounded-lg transition-colors"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{step.title}</p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">{step.count}</p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('report')}
            className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg transition-colors"
          >
            Open Full Verification Report
          </button>
        </div>
      </div>

      {/* Claim vs Evidence Table Preview */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">Recent Skill Verification Matrix</h2>
            <p className="text-xs text-slate-500">Top evaluated skills across resume, certificate, GitHub, and code evidence</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('report')}
            className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap"
          >
            View All Skills
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Skill</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4 text-right">Cert</th>
                <th className="py-3 px-4 text-right">GitHub</th>
                <th className="py-3 px-4 text-right">Code</th>
                <th className="py-3 px-4 text-right">Final</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {skills.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 px-4 text-center text-slate-500 text-sm">
                    No skills evaluated yet. Upload your resume PDF or add claimed skills to start.
                  </td>
                </tr>
              ) : (
                skills.slice(0, 8).map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{item.skill_name}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">{item.category}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">{item.certificate_score.toFixed(0)}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">{item.github_score.toFixed(0)}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">{item.code_score.toFixed(0)}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs font-bold text-slate-900 tabular-nums">{item.final_score.toFixed(1)}%</td>
                    <td className="py-2.5 px-4">
                      <VerificationStatusLabel status={item.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
