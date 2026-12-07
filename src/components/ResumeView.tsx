import React, { useRef, useState } from 'react';
import { Check, FileText, Pencil, Plus, Trash2, Upload, X } from 'lucide-react';
import { apiClient } from '../api';
import type { EvidenceOverview, ExtractedSkillItem } from '../types';

interface ResumeViewProps {
  token: string;
  overview: EvidenceOverview | null;
  onUpdated: () => Promise<void>;
}

const MAX_RESUME_BYTES = 10 * 1024 * 1024;

export function ResumeView({ token, overview, onUpdated }: ResumeViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [manualSkill, setManualSkill] = useState('');
  const [addingSkill, setAddingSkill] = useState(false);
  const [editingSkillId, setEditingSkillId] = useState<string | null>(null);
  const [editSkillName, setEditSkillName] = useState('');
  const [editSkillSection, setEditSkillSection] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setMessage(null);
    const file = e.target.files?.[0] || null;
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const isPdf =
      file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
    if (!isPdf) {
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setError('Please select a valid PDF (.pdf) resume file.');
      return;
    }
    if (file.size === 0 || file.size > MAX_RESUME_BYTES) {
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setError('Resume PDF must be between 1 byte and 10 MB.');
      return;
    }
    setSelectedFile(file);
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    setError(null);
    setMessage(null);
    setUploading(true);
    try {
      const res = await apiClient.uploadResume(token, selectedFile);
      setMessage(res?.message || `Resume "${selectedFile.name}" analyzed successfully.`);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await onUpdated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Resume upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleAddManualSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualSkill.trim()) return;
    setError(null);
    setMessage(null);
    setAddingSkill(true);
    try {
      const res = await apiClient.addManualSkill(token, manualSkill.trim());
      setMessage(res?.message || 'Skill added to claimed skills.');
      setManualSkill('');
      await onUpdated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not add skill.');
    } finally {
      setAddingSkill(false);
    }
  };

  const handleDeleteResume = async (resumeId: string) => {
    setError(null);
    setMessage(null);
    try {
      const res = await apiClient.deleteResume(token, resumeId);
      setMessage(res?.message || 'Resume removed and verification recalculated.');
      await onUpdated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not delete resume.');
    }
  };

  const startEditSkill = (sk: ExtractedSkillItem) => {
    setEditingSkillId(sk.id);
    setEditSkillName(sk.skill_name);
    setEditSkillSection(sk.source_section);
  };

  const handleSaveSkill = async (skillId: string) => {
    if (!editSkillName.trim()) return;
    setError(null);
    setMessage(null);
    try {
      const res = await apiClient.updateSkill(token, skillId, {
        skill_name: editSkillName.trim(),
        source_section: editSkillSection.trim() || 'General',
      });
      setMessage(res?.message || 'Skill updated.');
      setEditingSkillId(null);
      await onUpdated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not update skill.');
    }
  };

  const handleDeleteSkill = async (skillId: string) => {
    setError(null);
    setMessage(null);
    try {
      const res = await apiClient.deleteSkill(token, skillId);
      setMessage(res?.message || 'Skill deleted.');
      await onUpdated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not delete skill.');
    }
  };

  const latestResume = overview?.resumes?.[0] || null;
  const extractedSkills = overview?.extracted_skills || [];
  const sectionsDetected = latestResume?.sections_detected || {};
  const textPreview = latestResume?.extracted_text_preview || '';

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
        {/* Upload Resume PDF */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">Upload Resume PDF</h2>
            <p className="text-xs text-slate-500 mt-1">
              Extracts full text, detects resume sections, and identifies technical skills automatically.
            </p>
          </div>

          <form onSubmit={handleUpload} className="space-y-4">
            <label className="block border border-dashed border-slate-300 hover:border-blue-500 rounded-xl p-6 text-center cursor-pointer bg-slate-50 transition-colors">
              <Upload className="w-6 h-6 text-blue-700 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-900">
                {selectedFile ? selectedFile.name : 'Choose a PDF resume file'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {selectedFile
                  ? `${(selectedFile.size / 1024).toFixed(1)} KB`
                  : 'Selectable text PDF up to 10 MB'}
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,application/pdf"
                className="hidden"
                onChange={handleFileChange}
              />
            </label>

            <button
              type="submit"
              disabled={!selectedFile || uploading}
              className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              {uploading ? 'Extracting Text & Skills...' : 'Upload & Extract Skills'}
            </button>
          </form>

          <div className="pt-4 border-t border-slate-100">
            <h3 className="text-xs font-semibold text-slate-700 mb-2">Add Claimed Skill Manually</h3>
            <form onSubmit={handleAddManualSkill} className="flex gap-2">
              <input
                type="text"
                value={manualSkill}
                onChange={(e) => setManualSkill(e.target.value)}
                placeholder="e.g., FastAPI, PostgreSQL, Docker"
                className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                disabled={addingSkill || !manualSkill.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </form>
          </div>
        </div>

        {/* Latest Parsed Resume Details */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">Extracted Resume Text</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {latestResume
                  ? `${latestResume.file_name} · ${latestResume.page_count} page(s) · ${(latestResume.file_size_bytes / 1024).toFixed(1)} KB`
                  : 'No resume uploaded yet'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {latestResume && (
                <button
                  type="button"
                  onClick={() => handleDeleteResume(latestResume.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Resume</span>
                </button>
              )}
              <FileText className="w-5 h-5 text-slate-400" />
            </div>
          </div>

          {latestResume ? (
            <>
              <div className="flex flex-wrap gap-4 text-xs text-slate-600 border-y border-slate-100 py-2.5">
                <span className="font-semibold text-slate-700">Sections detected:</span>
                {Object.keys(sectionsDetected).map((sec) => (
                  <span key={sec} className="font-mono">
                    {sec} ({sectionsDetected[sec]} chars)
                  </span>
                ))}
              </div>
              {latestResume.section_excerpts && Object.keys(latestResume.section_excerpts).length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {Object.entries(latestResume.section_excerpts).map(([secName, excerpt]) => (
                    <div key={secName} className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                      <p className="text-[11px] font-bold text-slate-800 uppercase tracking-wide mb-1">
                        {secName}
                      </p>
                      <p className="text-xs text-slate-600 whitespace-pre-line line-clamp-4">{excerpt}</p>
                    </div>
                  ))}
                </div>
              )}
              <pre className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 font-mono whitespace-pre-wrap max-h-56 overflow-y-auto leading-relaxed">
                {textPreview}
                {textPreview.length >= 1200 ? '...' : ''}
              </pre>
              <p className="text-[11px] text-slate-500">
                Only skills matched directly in your uploaded PDF text or explicitly added manually are recorded.
              </p>
            </>
          ) : (
            <div className="py-12 text-center border border-slate-200 rounded-lg bg-slate-50 text-sm text-slate-500">
              Upload a PDF resume to inspect extracted text and section boundaries.
            </div>
          )}
        </div>
      </div>

      {/* Extracted Skills Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">Identified Technical Skills</h2>
            <p className="text-xs text-slate-500">Canonicalized skill claims ready for evidence comparison</p>
          </div>
          <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
            {extractedSkills.length} total
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Skill</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Source Section</th>
                <th className="py-3 px-4 text-right">Mentions</th>
                <th className="py-3 px-4 text-right">Confidence</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {extractedSkills.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center text-slate-500">
                    No technical skills identified yet. Upload a resume PDF or add skills above.
                  </td>
                </tr>
              ) : (
                extractedSkills.map((sk) => {
                  const isEditing = editingSkillId === sk.id;
                  return (
                    <tr key={sk.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-semibold text-slate-900">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editSkillName}
                            onChange={(e) => setEditSkillName(e.target.value)}
                            className="px-2 py-1 text-xs border border-slate-300 rounded w-36"
                          />
                        ) : (
                          sk.skill_name
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">{sk.category}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editSkillSection}
                            onChange={(e) => setEditSkillSection(e.target.value)}
                            className="px-2 py-1 text-xs border border-slate-300 rounded w-32"
                          />
                        ) : (
                          sk.source_section
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">{sk.mention_count}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-blue-700 tabular-nums">
                        {(sk.confidence * 100).toFixed(0)}%
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleSaveSkill(sk.id)}
                                className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                                aria-label="Save skill"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingSkillId(null)}
                                className="p-1 text-slate-500 hover:bg-slate-100 rounded"
                                aria-label="Cancel edit"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => startEditSkill(sk)}
                                className="p-1 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded"
                                aria-label="Edit skill"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSkill(sk.id)}
                                className="p-1 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded"
                                aria-label="Delete skill"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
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
    </div>
  );
}
