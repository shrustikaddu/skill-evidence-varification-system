import React, { useState } from 'react';
import { Code2, Pencil, Trash2, Upload } from 'lucide-react';
import { apiClient } from '../api';
import type { CodeAnalysisItem, EvidenceOverview } from '../types';

interface CodeViewProps {
  token: string;
  overview: EvidenceOverview | null;
  onUpdated: () => Promise<void>;
}

export function CodeView({ token, overview, onUpdated }: CodeViewProps) {
  const [fileName, setFileName] = useState('solution.py');
  const [language, setLanguage] = useState('Python');
  const [sourceCode, setSourceCode] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleLoadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    if (file.name.endsWith('.py')) setLanguage('Python');
    else if (file.name.endsWith('.ts') || file.name.endsWith('.tsx')) setLanguage('TypeScript');
    else if (file.name.endsWith('.js') || file.name.endsWith('.jsx')) setLanguage('JavaScript');
    else if (file.name.endsWith('.java')) setLanguage('Java');
    else if (file.name.endsWith('.cpp') || file.name.endsWith('.cc')) setLanguage('C++');
    else if (file.name.endsWith('.go')) setLanguage('Go');
    else if (file.name.endsWith('.sql')) setLanguage('SQL');

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSourceCode(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setAnalyzing(true);
    try {
      if (editingId) {
        const res = await apiClient.updateCodeAnalysis(token, editingId, {
          file_name: fileName,
          language,
          source_code: sourceCode,
        });
        setMessage(res?.message || 'Code submission updated.');
        setEditingId(null);
      } else {
        const res = await apiClient.analyzeCode(token, {
          file_name: fileName,
          language,
          source_code: sourceCode,
        });
        setMessage(res?.message || 'Code analysis completed.');
      }
      setSourceCode('');
      await onUpdated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Code analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleEditCode = (item: CodeAnalysisItem) => {
    setEditingId(item.id);
    setFileName(item.file_name);
    setLanguage(item.language);
    setMessage(`Loaded ${item.file_name} metadata for update — paste updated source code and submit.`);
  };

  const handleDeleteCode = async (analysisId: string) => {
    setError(null);
    setMessage(null);
    try {
      const res = await apiClient.deleteCodeAnalysis(token, analysisId);
      if (editingId === analysisId) setEditingId(null);
      setMessage(res?.message || 'Code submission removed.');
      await onUpdated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to remove code submission.');
    }
  };

  const analyses = overview?.code_analyses || [];

  return (
    <div className="space-y-6">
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
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">Programming Code Analysis</h2>
              <p className="text-xs text-slate-500 mt-1">
                Performs static structural inspection of functions, classes, imports, type annotations, async usage,
                and error handling. Note: static metrics do not test runtime correctness or guarantee production security.
              </p>
            </div>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer whitespace-nowrap shrink-0">
              <Upload className="w-3.5 h-3.5" />
              <span>Load File</span>
              <input
                type="file"
                accept=".py,.ts,.tsx,.js,.jsx,.java,.cpp,.c,.go,.rs,.sql,.txt"
                className="hidden"
                onChange={handleLoadFile}
              />
            </label>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">File Name</label>
                <input
                  type="text"
                  required
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Language</label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="Python">Python</option>
                  <option value="TypeScript">TypeScript</option>
                  <option value="JavaScript">JavaScript</option>
                  <option value="Java">Java</option>
                  <option value="C++">C++</option>
                  <option value="Go">Go</option>
                  <option value="SQL">SQL</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Source Code</label>
              <textarea
                required
                rows={11}
                value={sourceCode}
                onChange={(e) => setSourceCode(e.target.value)}
                placeholder="Paste your production code, API handler, or algorithm implementation here..."
                className="w-full px-3.5 py-2.5 text-xs font-mono border border-slate-300 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={analyzing || sourceCode.trim().length < 10}
                className="flex-1 py-2.5 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                {analyzing ? 'Analyzing Source Code...' : editingId ? 'Update & Re-Analyze' : 'Run Static Code Analysis'}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setSourceCode('');
                  }}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">Analyzed Code Submissions</h2>
              <p className="text-xs text-slate-500">Structural complexity &amp; detected engineering practices</p>
            </div>
            <Code2 className="w-5 h-5 text-slate-400" />
          </div>

          <div className="divide-y divide-slate-100 flex-1 overflow-y-auto">
            {analyses.length === 0 ? (
              <div className="py-12 px-6 text-center text-sm text-slate-500">
                No source code analyzed yet. Paste or load a code file on the left.
              </div>
            ) : (
              analyses.map((item) => (
                <div key={item.id} className="p-5 space-y-2.5 hover:bg-slate-50">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="font-mono text-sm font-bold text-slate-900">{item.file_name}</p>
                      <p className="text-xs text-slate-500">
                        {item.language} · <span className="font-mono tabular-nums">{item.lines_of_code}</span> LOC ·{' '}
                        <span className="font-mono tabular-nums">{item.function_count}</span> fn ·{' '}
                        <span className="font-mono tabular-nums">{item.class_count}</span> classes
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <span className="font-mono text-base font-bold text-blue-700 tabular-nums">
                          {item.code_score.toFixed(1)}
                        </span>
                        <p className="text-[11px] text-slate-500">Code Score</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleEditCode(item)}
                        className="p-1 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded"
                        aria-label="Edit code submission"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCode(item.id)}
                        className="p-1 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded"
                        aria-label="Delete code submission"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="text-xs text-slate-600">
                    <span className="font-semibold text-slate-700">Verified skills:</span>{' '}
                    {item.detected_skills.join(', ')}
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 pt-1">
                    <span>Error handling: {item.quality_metrics.has_error_handling ? 'Yes' : 'No'}</span>
                    <span>Types: {item.quality_metrics.has_type_annotations ? 'Yes' : 'No'}</span>
                    <span>Docs/Comments: {item.quality_metrics.has_documentation ? 'Yes' : 'No'}</span>
                    <span>Async: {item.quality_metrics.uses_async ? 'Yes' : 'No'}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
