import { AlertTriangle, CheckCircle2, HelpCircle, XCircle } from 'lucide-react';
import type { CertificateStatus, VerificationStatus } from '../types';

export function VerificationStatusLabel({ status }: { status: VerificationStatus | CertificateStatus }) {
  switch (status) {
    case 'VERIFIED':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>Verified</span>
        </span>
      );
    case 'PARTIALLY_VERIFIED':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap shrink-0">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span>Partially Verified</span>
        </span>
      );
    case 'UNVERIFIED':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap shrink-0">
          <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
          <span>Unverified</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 whitespace-nowrap shrink-0">
          <HelpCircle className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span>Insufficient Evidence</span>
        </span>
      );
  }
}
