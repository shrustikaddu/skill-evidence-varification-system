export function ScoreGauge({ score, label }: { score: number; label: string }) {
  const clamped = Math.max(0, Math.min(100, score));
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    clamped >= 70 ? '#16a34a' : clamped >= 40 ? '#2563eb' : clamped > 0 ? '#d97706' : '#94a3b8';

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative w-32 h-32">
        <svg className="w-32 h-32 -rotate-90" viewBox="0 0 128 128">
          <circle
            cx="64"
            cy="64"
            r={radius}
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="10"
          />
          <circle
            cx="64"
            cy="64"
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className="transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {clamped.toFixed(0)}%
          </span>
          <span className="text-[11px] font-medium text-slate-500">{label}</span>
        </div>
      </div>
    </div>
  );
}

export function StatusDistributionBar({
  verified,
  partial,
  unverified,
  insufficient,
}: {
  verified: number;
  partial: number;
  unverified: number;
  insufficient: number;
}) {
  const total = verified + partial + unverified + insufficient;
  if (total === 0) {
    return (
      <div className="w-full h-3 rounded bg-slate-100 border border-slate-200" />
    );
  }

  const pct = (val: number) => `${((val / total) * 100).toFixed(2)}%`;

  return (
    <div className="space-y-3">
      <div className="w-full h-3 rounded overflow-hidden flex bg-slate-100 border border-slate-200">
        {verified > 0 && <div style={{ width: pct(verified) }} className="bg-emerald-600 h-full" title={`Verified: ${verified}`} />}
        {partial > 0 && <div style={{ width: pct(partial) }} className="bg-amber-500 h-full" title={`Partially Verified: ${partial}`} />}
        {unverified > 0 && <div style={{ width: pct(unverified) }} className="bg-red-600 h-full" title={`Unverified: ${unverified}`} />}
        {insufficient > 0 && <div style={{ width: pct(insufficient) }} className="bg-slate-400 h-full" title={`Insufficient Evidence: ${insufficient}`} />}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="flex items-center justify-between border border-slate-200 rounded-md px-2.5 py-1.5 bg-slate-50">
          <span className="text-emerald-700 font-medium">Verified</span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">{verified}</span>
        </div>
        <div className="flex items-center justify-between border border-slate-200 rounded-md px-2.5 py-1.5 bg-slate-50">
          <span className="text-amber-700 font-medium">Partial</span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">{partial}</span>
        </div>
        <div className="flex items-center justify-between border border-slate-200 rounded-md px-2.5 py-1.5 bg-slate-50">
          <span className="text-red-700 font-medium">Unverified</span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">{unverified}</span>
        </div>
        <div className="flex items-center justify-between border border-slate-200 rounded-md px-2.5 py-1.5 bg-slate-50">
          <span className="text-slate-600 font-medium">Insufficient</span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">{insufficient}</span>
        </div>
      </div>
    </div>
  );
}

export function HorizontalBarList({
  items,
}: {
  items: Array<{ label: string; value: number; maxValue?: number; displayValue: string; colorClass?: string }>;
}) {
  const max = Math.max(1, ...items.map((i) => i.maxValue ?? i.value));
  return (
    <div className="space-y-3">
      {items.map((item) => {
        const widthPct = Math.max(2, Math.min(100, (item.value / max) * 100));
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 truncate pr-2">{item.label}</span>
              <span className="font-mono text-slate-900 font-medium tabular-nums shrink-0">{item.displayValue}</span>
            </div>
            <div className="w-full h-2 rounded bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded ${item.colorClass || 'bg-blue-600'}`}
                style={{ width: `${widthPct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
