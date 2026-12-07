import { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Briefcase,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  Search,
  X,
} from 'lucide-react';
import { apiClient } from '../api';
import type {
  RecruiterCandidateRow,
  VerificationReportPayload,
  VerificationStatus,
} from '../types';
import { HorizontalBarList } from './Charts';
import { ReportView } from './ReportView';
import { VerificationStatusLabel } from './StatusBadge';

interface RecruiterDashboardViewProps {
  token: string;
  organization?: string | null;
}

export function RecruiterDashboardView({ token, organization }: RecruiterDashboardViewProps) {
  const [candidates, setCandidates] = useState<RecruiterCandidateRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [requiredSkillQuery, setRequiredSkillQuery] = useState('');
  const [minScore, setMinScore] = useState<number>(0);
  const [statusFilter, setStatusFilter] = useState<'ALL' | VerificationStatus>('ALL');
  const [onlyShortlisted, setOnlyShortlisted] = useState(false);
  const [shortlistedIds, setShortlistedIds] = useState<string[]>([]);

  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(null);
  const [selectedReport, setSelectedReport] = useState<VerificationReportPayload | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiClient
      .recruiterListCandidates(token)
      .then((res) => setCandidates(res.candidates))
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Failed to load verified candidate directory.')
      )
      .finally(() => setLoading(false));
  }, [token]);

  const topCohortSkills = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of candidates) {
      for (const sk of c.skills) {
        if (sk.status === 'VERIFIED' || sk.status === 'PARTIALLY_VERIFIED') {
          counts.set(sk.skill_name, (counts.get(sk.skill_name) || 0) + 1);
        }
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, count]) => ({ name, count }));
  }, [candidates]);

  const requiredTokens = useMemo(
    () =>
      requiredSkillQuery
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean),
    [requiredSkillQuery]
  );

  const filteredCandidates = useMemo(() => {
    return candidates.filter((c) => {
      if (onlyShortlisted && !shortlistedIds.includes(c.student_id)) return false;
      if (c.overall_score < minScore) return false;
      if (statusFilter !== 'ALL' && c.overall_status !== statusFilter) return false;

      if (search.trim()) {
        const q = search.toLowerCase();
        const matchMeta =
          c.full_name.toLowerCase().includes(q) ||
          c.roll_number.toLowerCase().includes(q) ||
          c.department.toLowerCase().includes(q) ||
          (c.github_username && c.github_username.toLowerCase().includes(q));
        if (!matchMeta) return false;
      }

      if (requiredTokens.length > 0) {
        const candidateSkillText = c.skills.map((s) => `${s.skill_name} ${s.normalized_skill}`.toLowerCase());
        const matchesAll = requiredTokens.every((reqToken) =>
          candidateSkillText.some((sk) => sk.includes(reqToken))
        );
        if (!matchesAll) return false;
      }

      return true;
    });
  }, [candidates, onlyShortlisted, shortlistedIds, minScore, statusFilter, search, requiredTokens]);

  const toggleShortlist = (studentId: string) => {
    setShortlistedIds((prev) =>
      prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId]
    );
  };

  const inspectCandidate = async (studentId: string) => {
    setSelectedCandidateId(studentId);
    setLoadingReport(true);
    try {
      const report = await apiClient.recruiterGetCandidateReport(token, studentId);
      setSelectedReport(report);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load candidate verification report.');
    } finally {
      setLoadingReport(false);
    }
  };

  const handleDownloadPdf = async (studentId: string, rollNumber: string) => {
    setDownloadingId(studentId);
    try {
      await apiClient.downloadPdf(
        token,
        `/api/recruiter/candidates/${encodeURIComponent(studentId)}/pdf`,
        `verification_report_${rollNumber}.pdf`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to export candidate PDF.');
    } finally {
      setDownloadingId(null);
    }
  };

  const exportCsv = () => {
    const rowsToExport =
      shortlistedIds.length > 0
        ? filteredCandidates.filter((c) => shortlistedIds.includes(c.student_id))
        : filteredCandidates;

    const escapeCell = (val: string | number | null | undefined) => {
      const s = val == null ? '' : String(val);
      return `"${s.replace(/"/g, '""')}"`;
    };

    const header = [
      'Roll Number',
      'Full Name',
      'Contact Channel',
      'Department',
      'Grad Year',
      'CGPA',
      'GitHub',
      'Verification Score (%)',
      'Status',
      'Verified Skills Count',
      'Verified Skills',
    ];
    const lines = [
      header.map(escapeCell).join(','),
      ...rowsToExport.map((c) => {
        const verifiedSkillNames = c.skills
          .filter((s) => s.status === 'VERIFIED' || s.status === 'PARTIALLY_VERIFIED')
          .map((s) => `${s.skill_name} (${s.final_score.toFixed(0)}%)`)
          .join('; ');
        return [
          c.roll_number,
          c.full_name,
          'Placement Cell Mediated',
          c.department,
          c.graduation_year,
          c.cgpa ?? '',
          c.github_username ?? '',
          c.overall_score.toFixed(1),
          c.overall_status,
          c.verified_count,
          verifiedSkillNames,
        ]
          .map(escapeCell)
          .join(',');
      }),
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = shortlistedIds.length > 0 ? 'shortlisted_verified_candidates.csv' : 'verified_candidates.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const readyCount = candidates.filter((c) => c.overall_status === 'VERIFIED').length;
  const avgScore =
    candidates.length > 0
      ? candidates.reduce((acc, c) => acc + c.overall_score, 0) / candidates.length
      : 0;

  return (
    <div className="space-y-6">
      {error && (
        <div className="px-4 py-3 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Recruiter Banner */}
      <div className="bg-[#0F2744] text-white rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-blue-200">
            <Briefcase className="w-3.5 h-3.5" />
            <span>{organization || 'Campus Recruiting Partner'}</span>
          </div>
          <h2 className="font-display text-xl font-bold tracking-tight">
            Verified Talent Discovery &amp; Evidence Screening
          </h2>
          <p className="text-xs text-slate-300 max-w-2xl">
            Screen graduating students by corroborated technical skills backed by certificates, public GitHub
            repositories, and static code assessments rather than unverified resume keywords.
          </p>
        </div>

        <button
          type="button"
          onClick={exportCsv}
          disabled={filteredCandidates.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0F2744] bg-white hover:bg-slate-100 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>
            {shortlistedIds.length > 0
              ? `Export Shortlist CSV (${shortlistedIds.length})`
              : 'Export Filtered CSV'}
          </span>
        </button>
      </div>

      {/* Recruiter KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Available Candidates</p>
          <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">{candidates.length}</p>
          <p className="text-xs text-slate-500 mt-2">Students in placement pool</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Fully Verified Talent</p>
          <p className="font-mono text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{readyCount}</p>
          <p className="text-xs text-slate-500 mt-2">High multi-source corroboration</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Mean Readiness Score</p>
          <p className="font-mono text-2xl font-bold text-[#0F2744] mt-1 tabular-nums">{avgScore.toFixed(1)}%</p>
          <p className="text-xs text-slate-500 mt-2">Cohort verification average</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Shortlisted Candidates</p>
          <p className="font-mono text-2xl font-bold text-blue-700 mt-1 tabular-nums">{shortlistedIds.length}</p>
          <p className="text-xs text-slate-500 mt-2">Bookmarked for interviews</p>
        </div>
      </div>

      {/* Top Verified Cohort Skills + Filter Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display text-sm font-bold text-slate-900 mb-1">
            Most Corroborated Cohort Skills
          </h3>
          <p className="text-xs text-slate-500 mb-4">Click a skill below to filter candidates</p>
          {topCohortSkills.length === 0 ? (
            <p className="text-xs text-slate-500 py-6">
              No verified or partially verified skills recorded yet across registered students.
            </p>
          ) : (
            <div className="space-y-3">
              <HorizontalBarList
                items={topCohortSkills.map((sk) => ({
                  label: sk.name,
                  value: sk.count,
                  maxValue: Math.max(1, candidates.length),
                  displayValue: `${sk.count} student${sk.count === 1 ? '' : 's'}`,
                  colorClass: 'bg-[#1D4ED8]',
                }))}
              />
              <div className="pt-2 flex flex-wrap gap-1.5">
                {topCohortSkills.map((sk) => (
                  <button
                    key={sk.name}
                    type="button"
                    onClick={() => setRequiredSkillQuery(sk.name)}
                    className="px-2.5 py-1 text-[11px] font-semibold text-[#0F2744] bg-slate-100 hover:bg-blue-50 hover:text-blue-800 rounded border border-slate-200 transition-colors"
                  >
                    + {sk.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="font-display text-sm font-bold text-slate-900">Filter Talent Pool</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Search Name, Roll No, Department, GitHub
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="e.g. Computer Science, CS2026..."
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2744]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Required Skills (comma-separated)
              </label>
              <input
                type="text"
                value={requiredSkillQuery}
                onChange={(e) => setRequiredSkillQuery(e.target.value)}
                placeholder="e.g. Python, React, PostgreSQL"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2744]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Minimum Verification Score
              </label>
              <select
                value={minScore}
                onChange={(e) => setMinScore(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0F2744]"
              >
                <option value={0}>Any Score (0%+)</option>
                <option value={40}>40%+ Moderate Evidence</option>
                <option value={65}>65%+ Strong Evidence</option>
                <option value={80}>80%+ Top Verified</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Overall Verification Status
              </label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | VerificationStatus)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0F2744]"
              >
                <option value="ALL">All Statuses</option>
                <option value="VERIFIED">Verified</option>
                <option value="PARTIALLY_VERIFIED">Partially Verified</option>
                <option value="UNVERIFIED">Unverified</option>
                <option value="INSUFFICIENT_EVIDENCE">Insufficient Evidence</option>
              </select>
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyShortlisted}
                onChange={(e) => setOnlyShortlisted(e.target.checked)}
                className="rounded border-slate-300 text-[#0F2744] focus:ring-[#0F2744]"
              />
              <span>Show Shortlisted Candidates Only ({shortlistedIds.length})</span>
            </label>

            {(search || requiredSkillQuery || minScore > 0 || statusFilter !== 'ALL' || onlyShortlisted) && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setRequiredSkillQuery('');
                  setMinScore(0);
                  setStatusFilter('ALL');
                  setOnlyShortlisted(false);
                }}
                className="text-xs font-semibold text-blue-700 hover:underline"
              >
                Reset Filters
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Candidate Directory Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Candidate Verification Results ({filteredCandidates.length})
            </h3>
            <p className="text-xs text-slate-500">
              Ranked by overall multi-source skill verification score
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Candidate</th>
                <th className="py-3 px-4">Academics</th>
                <th className="py-3 px-4">Top Evaluated Skills</th>
                <th className="py-3 px-4 text-right">Evidence</th>
                <th className="py-3 px-4 text-right">Score</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 px-4 text-center text-slate-500">
                    Loading verified candidate pool...
                  </td>
                </tr>
              ) : filteredCandidates.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 px-4 text-center text-slate-500">
                    No candidates match your current skill or score criteria.
                  </td>
                </tr>
              ) : (
                filteredCandidates.map((c) => {
                  const isShortlisted = shortlistedIds.includes(c.student_id);
                  const activeSources =
                    (c.evidence_summary.resumes_uploaded > 0 ? 1 : 0) +
                    (c.evidence_summary.certificates_uploaded > 0 ? 1 : 0) +
                    (c.evidence_summary.github_repos_analyzed > 0 ? 1 : 0) +
                    (c.evidence_summary.code_files_analyzed > 0 ? 1 : 0);

                  return (
                    <tr key={c.student_id} className="hover:bg-slate-50 align-top">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{c.full_name}</p>
                        <p className="text-xs text-slate-500 font-mono">{c.roll_number}</p>
                        {c.github_username && (
                          <p className="text-[11px] text-blue-700 mt-0.5">@{c.github_username}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <p className="font-medium text-slate-800">{c.department}</p>
                        <p className="font-mono text-slate-500">
                          Batch {c.graduation_year}
                          {c.cgpa != null ? ` · ${c.cgpa.toFixed(2)} CGPA` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        {c.skills.length === 0 ? (
                          <span className="text-xs text-slate-400">No skills evaluated</span>
                        ) : (
                          <div className="space-y-1 max-w-xs">
                            {c.skills.slice(0, 3).map((sk) => (
                              <div key={sk.normalized_skill} className="flex items-center justify-between gap-2 text-xs">
                                <span className="inline-flex items-center gap-1 font-medium text-slate-800 truncate">
                                  {sk.status === 'VERIFIED' && (
                                    <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                                  )}
                                  <span className="truncate">{sk.skill_name}</span>
                                </span>
                                <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                                  {sk.final_score.toFixed(0)}%
                                </span>
                              </div>
                            ))}
                            {c.skills.length > 3 && (
                              <p className="text-[11px] text-slate-400">
                                +{c.skills.length - 3} more skill{c.skills.length - 3 === 1 ? '' : 's'}
                              </p>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {activeSources}/4 channels
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-bold text-slate-900 tabular-nums">
                        {c.overall_score.toFixed(1)}%
                      </td>
                      <td className="py-3 px-4">
                        <VerificationStatusLabel status={c.overall_status} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleShortlist(c.student_id)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap ${
                              isShortlisted
                                ? 'bg-[#0F2744] text-white border-[#0F2744]'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            <Bookmark className="w-3 h-3" />
                            <span>{isShortlisted ? 'Shortlisted' : 'Shortlist'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => inspectCandidate(c.student_id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#0F2744] bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Evidence</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadPdf(c.student_id, c.roll_number)}
                            disabled={downloadingId === c.student_id}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>PDF</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Candidate Evidence Inspection Modal */}
      {selectedCandidateId && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-slate-50 border border-slate-200 rounded-xl max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="bg-white px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">
                Candidate Skill Evidence Audit
              </h3>
              <button
                type="button"
                onClick={() => {
                  setSelectedCandidateId(null);
                  setSelectedReport(null);
                }}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto">
              {loadingReport ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  Loading verified candidate evidence...
                </div>
              ) : (
                <ReportView
                  reportData={selectedReport}
                  onDownloadPdf={async () => {
                    if (selectedReport) {
                      await handleDownloadPdf(
                        selectedReport.student.id,
                        selectedReport.student.roll_number
                      );
                    }
                  }}
                  downloadingPdf={downloadingId === selectedCandidateId}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
