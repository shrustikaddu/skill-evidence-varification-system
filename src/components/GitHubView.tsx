import React, { useState } from 'react';
import { Compass, ExternalLink, GitBranch, Info, Search, ShieldCheck, Trash2, Users } from 'lucide-react';
import { apiClient } from '../api';
import type { EvidenceOverview, GitHubExploreResponse, PublicGitHubRepo } from '../types';
import { HorizontalBarList } from './Charts';

interface GitHubViewProps {
  token: string;
  defaultUsername?: string | null;
  overview?: EvidenceOverview | null;
  onUpdated?: () => Promise<void>;
  explorerOnly?: boolean;
}

type GitHubTabMode = 'personal' | 'explorer';

function buildLanguageFootprint(repos: Array<Pick<PublicGitHubRepo, 'languages_breakdown'>>) {
  const langTotals: Record<string, number> = {};
  for (const repo of repos) {
    for (const [lang, bytes] of Object.entries(repo.languages_breakdown || {})) {
      langTotals[lang] = (langTotals[lang] || 0) + bytes;
    }
  }
  const totalBytes = Object.values(langTotals).reduce((acc, v) => acc + v, 0);
  return Object.entries(langTotals)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 7)
    .map(([lang, bytes]) => ({
      label: lang,
      value: bytes,
      maxValue: totalBytes || 1,
      displayValue: totalBytes ? `${((bytes / totalBytes) * 100).toFixed(1)}%` : '0%',
      colorClass: 'bg-blue-600',
    }));
}

export function GitHubView({
  token,
  defaultUsername,
  overview = null,
  onUpdated,
  explorerOnly = false,
}: GitHubViewProps) {
  const [mode, setMode] = useState<GitHubTabMode>(explorerOnly ? 'explorer' : 'personal');

  // Personal student evidence state
  const [username, setUsername] = useState(defaultUsername || '');
  const [analyzing, setAnalyzing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Separate public GitHub profile explorer state (read-only, never alters student score)
  const [exploreUsername, setExploreUsername] = useState('');
  const [exploring, setExploring] = useState(false);
  const [exploreResult, setExploreResult] = useState<GitHubExploreResponse | null>(null);
  const [exploreError, setExploreError] = useState<string | null>(null);

  const handleAnalyzePersonal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) return;
    setError(null);
    setMessage(null);
    setAnalyzing(true);
    try {
      const res = await apiClient.analyzeGitHub(token, username.trim());
      setMessage(res?.message || `Analyzed GitHub profile @${username.trim()}.`);
      if (onUpdated) {
        await onUpdated();
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'GitHub analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDeleteRepo = async (repoId: string) => {
    setError(null);
    setMessage(null);
    try {
      const res = await apiClient.deleteGitHubRepo(token, repoId);
      setMessage(res?.message || 'Repository removed.');
      if (onUpdated) {
        await onUpdated();
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to remove repository.');
    }
  };

  const runExplore = async (targetUser: string) => {
    const trimmed = targetUser.trim();
    if (!trimmed) return;
    setExploreError(null);
    setExploring(true);
    try {
      const res = await apiClient.exploreGitHub(token, trimmed);
      setExploreResult(res);
      setExploreUsername(res.username);
    } catch (err: unknown) {
      setExploreError(err instanceof Error ? err.message : 'Failed to explore public GitHub profile.');
    } finally {
      setExploring(false);
    }
  };

  const handleExploreSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runExplore(exploreUsername);
  };

  const repos = overview?.github_repositories || [];
  const personalLanguages = buildLanguageFootprint(repos);
  const exploredRepos = exploreResult?.repositories || [];
  const exploredLanguages = buildLanguageFootprint(exploredRepos);

  return (
    <div className="space-y-6">
      {/* Mode Switcher when student has both Personal Evidence + Public Explorer */}
      {!explorerOnly && (
        <div className="bg-white border border-slate-200 rounded-xl p-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('personal')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                mode === 'personal'
                  ? 'bg-[#0B1F3A] text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span>My Personal GitHub Evidence</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('explorer')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                mode === 'explorer'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Compass className="w-4 h-4" />
              <span>Public GitHub Profile Explorer</span>
            </button>
          </div>
          <p className="text-xs text-slate-500 px-2">
            Public non-forked repositories only · Private repositories are excluded
          </p>
        </div>
      )}

      {mode === 'personal' && !explorerOnly ? (
        <>
          {message && (
            <div className="px-4 py-3 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-800">
              {message}
            </div>
          )}
          {error && (
            <div className="px-4 py-3 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Personal GitHub Evidence Sync
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Links your GitHub username to your student verification record, inspects public non-forked
                  repositories via the GitHub REST API, and recalculates your skill verification scores.
                </p>
              </div>
              <form onSubmit={handleAnalyzePersonal} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Your GitHub Username
                  </label>
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="e.g., octocat"
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 font-mono"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={analyzing || !username.trim()}
                  className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
                >
                  {analyzing ? 'Syncing & Scoring Repositories...' : 'Save & Analyze My GitHub'}
                </button>
              </form>
              <div className="pt-2 border-t border-slate-100 flex items-start gap-2 text-[11px] text-slate-500">
                <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <span>
                  Want to inspect someone else&apos;s public GitHub without overwriting your saved evidence? Switch to{' '}
                  <button
                    type="button"
                    onClick={() => setMode('explorer')}
                    className="font-semibold text-blue-700 hover:underline"
                  >
                    Public GitHub Profile Explorer
                  </button>
                  .
                </span>
              </div>
            </div>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Your Verified Language Footprint
                  </h2>
                  <p className="text-xs text-slate-500">
                    Code byte share across your saved public repositories
                  </p>
                </div>
                <GitBranch className="w-5 h-5 text-slate-400" />
              </div>
              {personalLanguages.length > 0 ? (
                <HorizontalBarList items={personalLanguages} />
              ) : (
                <div className="py-10 text-center text-sm text-slate-500 border border-slate-200 rounded-lg bg-slate-50">
                  Enter your GitHub username to save public repository evidence and compute verification scores.
                </div>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Saved Personal Repositories
                </h2>
                <p className="text-xs text-slate-500">
                  Non-forked public repositories persisted to your verification profile
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                {repos.length} repositories
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Repository</th>
                    <th className="py-3 px-4">Primary Language</th>
                    <th className="py-3 px-4">Detected Stack</th>
                    <th className="py-3 px-4 text-right">Commits</th>
                    <th className="py-3 px-4 text-right">Stars</th>
                    <th className="py-3 px-4">Signals</th>
                    <th className="py-3 px-4 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {repos.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 px-4 text-center text-slate-500">
                        No personal GitHub repositories saved yet.
                      </td>
                    </tr>
                  ) : (
                    repos.map((repo) => (
                      <tr key={repo.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <a
                            href={repo.repo_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 font-semibold text-blue-700 hover:underline"
                          >
                            <span>{repo.repo_name}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                          {repo.description && (
                            <p className="text-xs text-slate-500 truncate max-w-xs mt-0.5">{repo.description}</p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-slate-700">
                          {repo.primary_language || 'Unspecified'}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {repo.detected_frameworks.length > 0
                            ? repo.detected_frameworks.join(', ')
                            : 'Core language only'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{repo.commits_count}</td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{repo.stars_count}</td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {repo.has_readme ? 'README' : 'No README'} · {repo.has_tests ? 'Tests' : 'No tests'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteRepo(repo.id)}
                            className="p-1 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded"
                            aria-label="Remove repository"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="px-4 py-3 rounded-lg border border-blue-200 bg-blue-50 text-xs text-blue-900 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Read-Only Public GitHub Explorer:</span> Look up any valid public
              GitHub username via the GitHub REST API. Exploration results are never saved to student evidence and do
              not alter verification scores. Private repositories are excluded.
            </div>
          </div>

          {exploreResult && (
            <div className="px-4 py-3 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-800">
              {exploreResult.message}
            </div>
          )}
          {exploreError && (
            <div className="px-4 py-3 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-700">
              {exploreError}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Explore Public GitHub Profile
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Inspect any public developer&apos;s repositories, primary languages, dependency stacks, READMEs,
                  and test directories without modifying saved database records.
                </p>
              </div>
              <form onSubmit={handleExploreSubmit} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Public GitHub Username
                  </label>
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={exploreUsername}
                      onChange={(e) => setExploreUsername(e.target.value)}
                      placeholder="e.g., torvalds, gaearon, octocat"
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 font-mono"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={exploring || !exploreUsername.trim()}
                  className="w-full py-2.5 px-4 bg-[#0B1F3A] hover:bg-[#143058] disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
                >
                  {exploring ? 'Exploring Public GitHub...' : 'Explore Public Profile'}
                </button>
              </form>
            </div>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
              {exploreResult ? (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
                    <div className="flex items-center gap-3 min-w-0">
                      {exploreResult.profile.avatar_url && (
                        <img
                          src={exploreResult.profile.avatar_url}
                          alt={exploreResult.profile.login}
                          className="w-11 h-11 rounded-full border border-slate-200 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <a
                          href={exploreResult.profile.html_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 font-display text-base font-bold text-slate-900 hover:text-blue-700"
                        >
                          <span>{exploreResult.profile.name || exploreResult.profile.login}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <p className="text-xs font-mono text-slate-500">@{exploreResult.profile.login}</p>
                        {exploreResult.profile.bio && (
                          <p className="text-xs text-slate-600 mt-1 line-clamp-2">{exploreResult.profile.bio}</p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-4 text-xs font-mono text-slate-700 shrink-0">
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-slate-400" />
                        {exploreResult.profile.followers} followers
                      </span>
                      <span>{exploreResult.profile.public_repos} public repos</span>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-slate-700 mb-3">
                      Public Language Distribution
                    </h3>
                    {exploredLanguages.length > 0 ? (
                      <HorizontalBarList items={exploredLanguages} />
                    ) : (
                      <p className="text-xs text-slate-500 py-4">
                        No language byte statistics reported across non-forked public repositories.
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="h-full flex flex-col items-center justify-center py-10 text-center text-sm text-slate-500 border border-slate-200 rounded-lg bg-slate-50 px-6">
                  <Compass className="w-6 h-6 text-slate-400 mb-2" />
                  <p className="font-medium text-slate-700">Public GitHub Profile Preview</p>
                  <p className="text-xs text-slate-500 mt-1 max-w-md">
                    Enter any public GitHub username on the left to inspect live repositories, detected frameworks,
                    and language distributions.
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  {exploreResult
                    ? `Public Repositories for @${exploreResult.username}`
                    : 'Explored Public Repositories'}
                </h2>
                <p className="text-xs text-slate-500">
                  {exploreResult?.scope_note || 'Public non-forked repositories only; private repositories are excluded.'}
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                {exploredRepos.length} repositories
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Repository</th>
                    <th className="py-3 px-4">Primary Language</th>
                    <th className="py-3 px-4">Detected Stack</th>
                    <th className="py-3 px-4 text-right">Commits</th>
                    <th className="py-3 px-4 text-right">Stars</th>
                    <th className="py-3 px-4 text-right">Forks</th>
                    <th className="py-3 px-4">Signals</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {!exploreResult ? (
                    <tr>
                      <td colSpan={7} className="py-8 px-4 text-center text-slate-500">
                        Search a public GitHub username above to view repositories.
                      </td>
                    </tr>
                  ) : exploredRepos.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 px-4 text-center text-slate-500">
                        No public non-forked repositories found for @{exploreResult.username}.
                      </td>
                    </tr>
                  ) : (
                    exploredRepos.map((repo) => (
                      <tr key={repo.repo_full_name} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <a
                            href={repo.repo_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 font-semibold text-blue-700 hover:underline"
                          >
                            <span>{repo.repo_name}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                          {repo.description && (
                            <p className="text-xs text-slate-500 truncate max-w-xs mt-0.5">{repo.description}</p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-slate-700">
                          {repo.primary_language || 'Unspecified'}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {repo.detected_frameworks.length > 0
                            ? repo.detected_frameworks.join(', ')
                            : 'Core language only'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{repo.commits_count}</td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{repo.stars_count}</td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{repo.forks_count}</td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {repo.has_readme ? 'README' : 'No README'} · {repo.has_tests ? 'Tests' : 'No tests'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
