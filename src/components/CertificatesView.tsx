import React, { useRef, useState } from 'react';
import { Award, Pencil, Trash2, Upload } from 'lucide-react';
import { apiClient } from '../api';
import type { CertificateItem, EvidenceOverview } from '../types';
import { VerificationStatusLabel } from './StatusBadge';

interface CertificatesViewProps {
  token: string;
  overview: EvidenceOverview | null;
  onUpdated: () => Promise<void>;
}

export function CertificatesView({ token, overview, onUpdated }: CertificatesViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [title, setTitle] = useState('');
  const [issuer, setIssuer] = useState('');
  const [credentialId, setCredentialId] = useState('');
  const [issuedDate, setIssuedDate] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [editingCertId, setEditingCertId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSubmitting(true);
    try {
      if (editingCertId) {
        const res = await apiClient.updateCertificate(token, editingCertId, {
          title,
          issuer,
          credential_id: credentialId,
          issued_date: issuedDate,
        });
        setMessage(`${res?.message || 'Certificate updated.'} Status: ${(res?.status || 'pending').replace(/_/g, ' ')}.`);
        setEditingCertId(null);
      } else {
        const res = await apiClient.uploadCertificate(token, {
          title,
          issuer,
          credential_id: credentialId,
          issued_date: issuedDate,
          file,
        });
        setMessage(`${res?.message || 'Certificate recorded.'} Evaluated status: ${(res?.status || 'pending').replace(/_/g, ' ')}.`);
      }
      setTitle('');
      setIssuer('');
      setCredentialId('');
      setIssuedDate('');
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await onUpdated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Certificate submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditCert = (cert: CertificateItem) => {
    setEditingCertId(cert.id);
    setTitle(cert.title);
    setIssuer(cert.issuer);
    setCredentialId(cert.credential_id || '');
    setIssuedDate(cert.issued_date || '');
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDeleteCert = async (certId: string) => {
    setError(null);
    setMessage(null);
    try {
      const res = await apiClient.deleteCertificate(token, certId);
      if (editingCertId === certId) {
        setEditingCertId(null);
        setTitle('');
        setIssuer('');
        setCredentialId('');
        setIssuedDate('');
        setFile(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
      setMessage(res?.message || 'Certificate removed.');
      await onUpdated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not delete certificate.');
    }
  };

  const certificates = overview?.certificates || [];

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
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-lg font-bold text-slate-900">Submit Certificate Evidence</h2>
          <p className="text-xs text-slate-500 mt-1 mb-4">
            Evaluates issuing authority, credential ID format, issue date, and attached PDF text alignment.
          </p>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Certificate Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="AWS Certified Cloud Practitioner / Python for Data Science"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Issuing Organization</label>
                <input
                  type="text"
                  required
                  value={issuer}
                  onChange={(e) => setIssuer(e.target.value)}
                  placeholder="Coursera / AWS / NPTEL"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Issue Date</label>
                <input
                  type="date"
                  value={issuedDate}
                  onChange={(e) => setIssuedDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Credential ID</label>
              <input
                type="text"
                value={credentialId}
                onChange={(e) => setCredentialId(e.target.value)}
                placeholder="CERT-2026-94821A"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 font-mono"
              />
            </div>

            <label className="flex items-center gap-3 px-3.5 py-2.5 border border-dashed border-slate-300 hover:border-blue-500 rounded-lg cursor-pointer bg-slate-50">
              <Upload className="w-4 h-4 text-blue-700 shrink-0" />
              <span className="text-xs font-medium text-slate-700 truncate">
                {file ? file.name : 'Attach Certificate PDF (optional)'}
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,application/pdf"
                className="hidden"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </label>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 py-2.5 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                {submitting
                  ? 'Saving Certificate...'
                  : editingCertId
                  ? 'Update & Re-Verify'
                  : 'Verify & Save Certificate'}
              </button>
              {editingCertId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCertId(null);
                    setTitle('');
                    setIssuer('');
                    setCredentialId('');
                    setIssuedDate('');
                    setFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">Evaluated Certificates</h2>
              <p className="text-xs text-slate-500">Trust score and skill alignment audit trail</p>
            </div>
            <Award className="w-5 h-5 text-slate-400" />
          </div>

          <div className="divide-y divide-slate-100 flex-1">
            {certificates.length === 0 ? (
              <div className="py-12 px-6 text-center text-sm text-slate-500">
                No certificates submitted yet. Add a credential on the left to evaluate it.
              </div>
            ) : (
              certificates.map((cert) => (
                <div key={cert.id} className="p-5 space-y-2 hover:bg-slate-50 transition-colors">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{cert.title}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {cert.issuer}
                        {cert.credential_id ? ` · ID: ${cert.credential_id}` : ''}
                        {cert.issued_date ? ` · Issued ${cert.issued_date}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
                        Trust: {cert.trust_score.toFixed(0)}/100
                      </span>
                      <VerificationStatusLabel status={cert.verification_status} />
                      <button
                        type="button"
                        onClick={() => handleEditCert(cert)}
                        className="p-1 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded"
                        aria-label="Edit certificate"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCert(cert.id)}
                        className="p-1 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded"
                        aria-label="Delete certificate"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600">{cert.verification_notes}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                    <span className="text-slate-500">
                      Matched skills:{' '}
                      <span className="font-medium text-slate-800">
                        {cert.claimed_skills.length > 0 ? cert.claimed_skills.join(', ') : 'None detected'}
                      </span>
                    </span>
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
