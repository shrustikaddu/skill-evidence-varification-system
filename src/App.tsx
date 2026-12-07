import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Briefcase,
  ClipboardCheck,
  Code2,
  FileText,
  GitBranch,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { apiClient } from './api';
import { AdminDashboardView } from './components/AdminDashboardView';
import { AuthPortal } from './components/AuthPortal';
import { CertificatesView } from './components/CertificatesView';
import { CodeView } from './components/CodeView';
import { GitHubView } from './components/GitHubView';
import { OverviewView } from './components/OverviewView';
import { RecruiterDashboardView } from './components/RecruiterDashboardView';
import { ReportView } from './components/ReportView';
import { ResumeView } from './components/ResumeView';
import type {
  AuthUser,
  EvidenceOverview,
  StudentProfile,
  VerificationReportPayload,
} from './types';

type NavTab =
  | 'overview'
  | 'resume'
  | 'certificates'
  | 'github'
  | 'code'
  | 'report'
  | 'admin'
  | 'recruiter';

export default function App() {
  // Keep JWT token strictly in React memory (never persisted to localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [student, setStudent] = useState<StudentProfile | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [overview, setOverview] = useState<EvidenceOverview | null>(null);
  const [reportData, setReportData] = useState<VerificationReportPayload | null>(null);
  const [recalculating, setRecalculating] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  const loadStudentWorkspace = useCallback(async (authToken: string) => {
    setWorkspaceError(null);
    try {
      const [ev, rep] = await Promise.all([
        apiClient.getEvidenceOverview(authToken),
        apiClient.getMyReport(authToken),
      ]);
      setOverview(ev);
      setReportData(rep);
    } catch (err: unknown) {
      setWorkspaceError(err instanceof Error ? err.message : 'Failed to load workspace data.');
    }
  }, []);

  useEffect(() => {
    if (!token || !user) return;
    if (user.role === 'student') {
      loadStudentWorkspace(token);
    }
  }, [token, user, loadStudentWorkspace]);

  const handleAuthenticated = (payload: {
    token: string;
    user: AuthUser;
    student: StudentProfile | null;
  }) => {
    setToken(payload.token);
    setUser(payload.user);
    setStudent(payload.student);
    if (payload.user.role === 'admin') {
      setActiveTab('admin');
    } else if (payload.user.role === 'recruiter') {
      setActiveTab('recruiter');
    } else {
      setActiveTab('overview');
    }
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    setStudent(null);
    setOverview(null);
    setReportData(null);
    setActiveTab('overview');
  };

  const handleRecalculate = async () => {
    if (!token) return;
    setRecalculating(true);
    try {
      const updated = await apiClient.recalculateVerification(token);
      setReportData(updated);
    } catch (err: unknown) {
      setWorkspaceError(err instanceof Error ? err.message : 'Failed to recalculate verification.');
    } finally {
      setRecalculating(false);
    }
  };

  const handleDownloadMyPdf = async () => {
    if (!token || !student) return;
    setDownloadingPdf(true);
    try {
      await apiClient.downloadPdf(
        token,
        '/api/reports/me/pdf',
        `verification_report_${student.roll_number}.pdf`
      );
    } catch (err: unknown) {
      setWorkspaceError(err instanceof Error ? err.message : 'Failed to download PDF report.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  if (!token || !user) {
    return <AuthPortal onAuthenticated={handleAuthenticated} />;
  }

  const navItems: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> =
    user.role === 'admin'
      ? [
          { id: 'admin', label: 'Placement Officer', icon: Users },
          { id: 'recruiter', label: 'Talent Discovery', icon: Briefcase },
          { id: 'github', label: 'GitHub Explorer', icon: GitBranch },
        ]
      : user.role === 'recruiter'
        ? [
            { id: 'recruiter', label: 'Recruiter Portal', icon: Briefcase },
            { id: 'github', label: 'GitHub Explorer', icon: GitBranch },
          ]
        : [
            { id: 'overview', label: 'Overview', icon: LayoutDashboard },
            { id: 'resume', label: 'Resume & Skills', icon: FileText },
            { id: 'certificates', label: 'Certificates', icon: Award },
            { id: 'github', label: 'GitHub Analysis', icon: GitBranch },
            { id: 'code', label: 'Code Analysis', icon: Code2 },
            { id: 'report', label: 'Verification Report', icon: ClipboardCheck },
          ];

  const activeLabel = navItems.find((item) => item.id === activeTab)?.label || 'Workspace';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Navy Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-[#0B1F3A] text-white shrink-0">
        <div className="h-16 px-5 border-b border-white/10 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <span className="font-display text-sm font-bold text-white truncate">
            Skill Evidence System
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white/15 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-300' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="text-xs">
            <p className="font-semibold text-white truncate">{user.full_name}</p>
            <p className="text-slate-300 truncate">{user.email}</p>
            <p className="text-[11px] font-medium text-blue-300 mt-0.5 capitalize">
              {user.role === 'admin'
                ? 'Placement Officer'
                : user.role === 'recruiter'
                  ? `Recruiter · ${user.organization || 'Partner'}`
                  : `Student · ${student?.roll_number || ''}`}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-white/10 hover:bg-white/20 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-64 bg-[#0B1F3A] text-white h-full flex flex-col z-10">
            <div className="h-16 px-5 border-b border-white/10 flex items-center justify-between">
              <span className="font-display text-sm font-bold text-white">Skill Evidence System</span>
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="p-1 text-slate-300">
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold ${
                      active ? 'bg-white/15 text-white' : 'text-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-white/10">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full py-2 px-3 text-xs font-semibold text-white bg-white/10 rounded-lg"
              >
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:bg-slate-100 rounded-lg"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline">Placement Verification</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-display font-bold text-slate-900 truncate">{activeLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {user.role === 'student' && (
              <button
                type="button"
                onClick={handleDownloadMyPdf}
                disabled={downloadingPdf}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {downloadingPdf ? 'Generating PDF...' : 'Download Report PDF'}
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {workspaceError && (
            <div className="mb-6 px-4 py-3 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-700">
              {workspaceError}
            </div>
          )}

          {activeTab === 'overview' && user.role === 'student' && (
            <OverviewView
              token={token}
              user={user}
              student={student}
              overview={overview}
              reportData={reportData}
              onNavigate={(tab) => setActiveTab(tab)}
              onRecalculate={handleRecalculate}
              recalculating={recalculating}
              onProfileUpdated={(updated) => {
                setUser(updated.user);
                setStudent(updated.student);
                loadStudentWorkspace(token);
              }}
            />
          )}

          {activeTab === 'resume' && user.role === 'student' && (
            <ResumeView
              token={token}
              overview={overview}
              onUpdated={() => loadStudentWorkspace(token)}
            />
          )}

          {activeTab === 'certificates' && user.role === 'student' && (
            <CertificatesView
              token={token}
              overview={overview}
              onUpdated={() => loadStudentWorkspace(token)}
            />
          )}

          {activeTab === 'github' && user.role === 'student' && (
            <GitHubView
              token={token}
              defaultUsername={student?.github_username}
              overview={overview}
              onUpdated={() => loadStudentWorkspace(token)}
            />
          )}

          {activeTab === 'github' && (user.role === 'admin' || user.role === 'recruiter') && (
            <GitHubView token={token} explorerOnly />
          )}

          {activeTab === 'code' && user.role === 'student' && (
            <CodeView
              token={token}
              overview={overview}
              onUpdated={() => loadStudentWorkspace(token)}
            />
          )}

          {activeTab === 'report' && user.role === 'student' && (
            <ReportView
              reportData={reportData}
              onRecalculate={handleRecalculate}
              recalculating={recalculating}
              onDownloadPdf={handleDownloadMyPdf}
              downloadingPdf={downloadingPdf}
            />
          )}

          {activeTab === 'admin' && user.role === 'admin' && (
            <AdminDashboardView token={token} />
          )}

          {activeTab === 'recruiter' && (user.role === 'recruiter' || user.role === 'admin') && (
            <RecruiterDashboardView token={token} organization={user.organization} />
          )}
        </main>
      </div>
    </div>
  );
}
