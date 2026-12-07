import { useEffect, useState } from 'react';
import { Download, Eye, Search, X } from 'lucide-react';
import { apiClient } from '../api';
import type { AdminStudentRow, VerificationReportPayload, VerificationStatus } from '../types';
import { HorizontalBarList } from './Charts';
import { ReportView } from './ReportView';
import { VerificationStatusLabel } from './StatusBadge';

interface AdminDashboardViewProps {
  token: string;
}

export function AdminDashboardView({ token }: AdminDashboardViewProps) {
  const [students, setStudents] = useState<AdminStudentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | VerificationStatus>('ALL');

  const [selectedReport, setSelectedReport] = useState<VerificationReportPayload | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiClient
      .adminListStudents(token)
      .then((res) => setStudents(res.students))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Failed to load students.'))
      .finally(() => setLoading(false));
  }, [token]);

  const openReport = async (studentId: string) => {
    setSelectedStudentId(studentId);
    setLoadingReport(true);
    try {
      const report = await apiClient.adminGetStudentReport(token, studentId);
      setSelectedReport(report);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not load student report.');
    } finally {
      setLoadingReport(false);
    }
  };

  const handleDownloadPdf = async (studentId: string, rollNumber: string) => {
    setDownloadingId(studentId);
    try {
      await apiClient.downloadPdf(
        token,
        `/api/admin/students/${encodeURIComponent(studentId)}/pdf`,
        `verification_report_${rollNumber}.pdf`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to download PDF.');
    } finally {
      setDownloadingId(null);
    }
  };

  const filtered = students.filter((s) => {
    const matchesSearch =
      !search.trim() ||
      s.full_name.toLowerCase().includes(search.toLowerCase()) ||
      s.roll_number.toLowerCase().includes(search.toLowerCase()) ||
      s.department.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'ALL' || s.overall_status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const totalStudents = students.length;
  const avgScore =
    totalStudents > 0
      ? students.reduce((acc, s) => acc + s.overall_score, 0) / totalStudents
      : 0;
  const verifiedStudents = students.filter((s) => s.overall_status === 'VERIFIED').length;
  const totalVerifiedSkills = students.reduce((acc, s) => acc + s.verified_count, 0);

  const statusCounts = [
    {
      label: 'Verified',
      value: students.filter((s) => s.overall_status === 'VERIFIED').length,
      maxValue: Math.max(1, totalStudents),
      displayValue: String(students.filter((s) => s.overall_status === 'VERIFIED').length),
      colorClass: 'bg-emerald-600',
    },
    {
      label: 'Partially Verified',
      value: students.filter((s) => s.overall_status === 'PARTIALLY_VERIFIED').length,
      maxValue: Math.max(1, totalStudents),
      displayValue: String(students.filter((s) => s.overall_status === 'PARTIALLY_VERIFIED').length),
      colorClass: 'bg-amber-500',
    },
    {
      label: 'Unverified',
      value: students.filter((s) => s.overall_status === 'UNVERIFIED').length,
      maxValue: Math.max(1, totalStudents),
      displayValue: String(students.filter((s) => s.overall_status === 'UNVERIFIED').length),
      colorClass: 'bg-red-600',
    },
    {
      label: 'Insufficient Evidence',
      value: students.filter((s) => s.overall_status === 'INSUFFICIENT_EVIDENCE').length,
      maxValue: Math.max(1, totalStudents),
      displayValue: String(students.filter((s) => s.overall_status === 'INSUFFICIENT_EVIDENCE').length),
      colorClass: 'bg-slate-400',
    },
  ];

  return (
    <div className="space-y-6">
      {error && (
        <div className="px-4 py-3 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Admin KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Registered Candidates</p>
          <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">{totalStudents}</p>
          <p className="text-xs text-slate-500 mt-2">Active placement cohort</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Cohort Average Score</p>
          <p className="font-mono text-2xl font-bold text-blue-700 mt-1 tabular-nums">{avgScore.toFixed(1)}%</p>
          <p className="text-xs text-slate-500 mt-2">Across all claimed skills</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Verified Profiles</p>
          <p className="font-mono text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{verifiedStudents}</p>
          <p className="text-xs text-slate-500 mt-2">Meets multi-source criteria</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Verified Skills</p>
          <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">{totalVerifiedSkills}</p>
          <p className="text-xs text-slate-500 mt-2">Corroborated across cohort</p>
        </div>
      </div>

      {/* Distribution & Filter Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-display text-base font-bold text-slate-900 mb-4">Cohort Verification Distribution</h2>
        <HorizontalBarList items={statusCounts} />
      </div>

      {/* Student Verification Directory */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">Placement Cell Candidate Directory</h2>
            <p className="text-xs text-slate-500">Inspect skill evidence reports and export official PDFs</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, roll, dept..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | VerificationStatus)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="ALL">All Statuses</option>
              <option value="VERIFIED">Verified</option>
              <option value="PARTIALLY_VERIFIED">Partially Verified</option>
              <option value="UNVERIFIED">Unverified</option>
              <option value="INSUFFICIENT_EVIDENCE">Insufficient Evidence</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Student</th>
                <th className="py-3 px-4">Roll No.</th>
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-4 text-right">Claimed</th>
                <th className="py-3 px-4 text-right">Verified</th>
                <th className="py-3 px-4 text-right">Score</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 px-4 text-center text-slate-500">
                    Loading candidates...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 px-4 text-center text-slate-500">
                    No student records found matching the current filter.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => (
                  <tr key={row.student_id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{row.full_name}</p>
                      <p className="text-xs text-slate-500">{row.email}</p>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">{row.roll_number}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {row.department} ({row.graduation_year})
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{row.total_skills_claimed}</td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-emerald-700 font-semibold tabular-nums">
                      {row.verified_count}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-bold text-slate-900 tabular-nums">
                      {row.overall_score.toFixed(1)}%
                    </td>
                    <td className="py-3 px-4">
                      <VerificationStatusLabel status={row.overall_status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openReport(row.student_id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Inspect</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadPdf(row.student_id, row.roll_number)}
                          disabled={downloadingId === row.student_id}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inspect Student Report Modal */}
      {selectedStudentId && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-slate-50 border border-slate-200 rounded-xl max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="bg-white px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">
                Candidate Verification Inspection
              </h3>
              <button
                type="button"
                onClick={() => {
                  setSelectedStudentId(null);
                  setSelectedReport(null);
                }}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto">
              {loadingReport ? (
                <div className="py-12 text-center text-sm text-slate-500">Loading student report...</div>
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
                  downloadingPdf={downloadingId === selectedStudentId}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
