import { useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import type { VerificationReportPayload, VerificationStatus } from '../types';
import { ScoreGauge, StatusDistributionBar } from './Charts';
import { VerificationStatusLabel } from './StatusBadge';

interface ReportViewProps {
  reportData: VerificationReportPayload | null;
  onRecalculate?: () => void;
  recalculating?: boolean;
  onDownloadPdf: () => Promise<void>;
  downloadingPdf?: boolean;
}

type StatusFilter = 'ALL' | VerificationStatus;

export function ReportView({
  reportData,
  onRecalculate,
  recalculating = false,
  onDownloadPdf,
  downloadingPdf = false,
}: ReportViewProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  if (!reportData) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
        Loading verification report...
      </div>
    );
  }

  const { student, report, skills } = reportData;
  const filteredSkills =
    statusFilter === 'ALL' ? skills : skills.filter((s) => s.status === statusFilter);

  return (
    <div className="space-y-6">
      {/* Report Header & Student Info */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              Comprehensive Skill Verification Report
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {student.full_name} · Roll {student.roll_number} · {student.department} · Class of {student.graduation_year}
              {student.github_username ? ` · GitHub @${student.github_username}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            {onRecalculate && (
              <button
                type="button"
                onClick={onRecalculate}
                disabled={recalculating}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${recalculating ? 'animate-spin' : ''}`} />
                <span>{recalculating ? 'Recalculating...' : 'Recalculate'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onDownloadPdf}
              disabled={downloadingPdf}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloadingPdf ? 'Generating PDF...' : 'Download PDF Report'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-5 items-center">
          <div className="lg:col-span-3 flex flex-col items-center gap-2">
            <ScoreGauge score={report.overall_score} label="Overall" />
            <VerificationStatusLabel status={report.overall_status} />
          </div>
          <div className="lg:col-span-9 space-y-4">
            <StatusDistributionBar
              verified={report.verified_count}
              partial={report.partially_verified_count}
              unverified={report.unverified_count}
              insufficient={report.insufficient_evidence_count}
            />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs text-slate-600 pt-1">
              <div>
                <span className="text-slate-400 block">Resumes Parsed</span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {report.evidence_summary.resumes_uploaded}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Certificates</span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {report.evidence_summary.certificates_uploaded}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">GitHub Repos</span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {report.evidence_summary.github_repos_analyzed}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Code Files</span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {report.evidence_summary.code_files_analyzed}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Skill-Wise Verification Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Skill-Wise Evidence &amp; Verification Scores
            </h3>
            <p className="text-xs text-slate-500">
              Weights: GitHub 40% · Source Code 35% · Certificates 25% (minimum 2 corroborating pillars required for Verified)
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(
              [
                ['ALL', 'All'],
                ['VERIFIED', 'Verified'],
                ['PARTIALLY_VERIFIED', 'Partial'],
                ['UNVERIFIED', 'Unverified'],
                ['INSUFFICIENT_EVIDENCE', 'Insufficient'],
              ] as Array<[StatusFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Skill</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Evidence Sources</th>
                <th className="py-3 px-4 text-right">Cert</th>
                <th className="py-3 px-4 text-right">GitHub</th>
                <th className="py-3 px-4 text-right">Code</th>
                <th className="py-3 px-4 text-right">Final</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredSkills.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 px-4 text-center text-slate-500">
                    No skills match this filter.
                  </td>
                </tr>
              ) : (
                filteredSkills.map((sk) => (
                  <tr key={sk.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {sk.skill_name}
                      {!sk.claimed_in_resume && (
                        <span className="block text-[11px] font-normal text-blue-700">
                          Discovered in external evidence
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">{sk.category}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      <p className="font-medium text-slate-700">
                        {sk.evidence_sources.length > 0 ? sk.evidence_sources.join(' · ') : 'None'}
                      </p>
                      {(sk.evidence_details.github.length > 0 ||
                        sk.evidence_details.certificates.length > 0 ||
                        sk.evidence_details.code.length > 0) && (
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {[
                            ...sk.evidence_details.github.map((g) => g.repo),
                            ...sk.evidence_details.certificates.map((c) => c.title),
                            ...sk.evidence_details.code.map((f) => f.file_name),
                          ]
                            .slice(0, 3)
                            .join(', ')}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{sk.certificate_score.toFixed(0)}</td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{sk.github_score.toFixed(0)}</td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{sk.code_score.toFixed(0)}</td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-bold text-slate-900 tabular-nums">
                      {sk.final_score.toFixed(1)}%
                    </td>
                    <td className="py-3 px-4">
                      <VerificationStatusLabel status={sk.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recommendations */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h3 className="font-display text-base font-bold text-slate-900 mb-3">
          Recommendations &amp; Next Verification Steps
        </h3>
        <ul className="space-y-2 text-sm text-slate-700">
          {report.recommendations.map((rec, idx) => (
            <li key={idx} className="flex items-start gap-2.5">
              <span className="text-blue-700 font-bold">·</span>
              <span>{rec}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
