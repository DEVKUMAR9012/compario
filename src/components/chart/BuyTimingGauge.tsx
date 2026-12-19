import { ChevronDown, ChevronUp } from 'lucide-react';
import { motion } from 'framer-motion';

export function BuyTimingGauge({
  score,
  statusLabel,
  volatility,
  actionLabel,
  actionTone,
  isMinimized,
  onToggleMinimize,
}: {
  score: number;
  statusLabel: string;
  volatility: 'Low' | 'Moderate' | 'High' | 'Baseline';
  actionLabel: string;
  actionTone: 'emerald' | 'amber' | 'rose';
  isMinimized: boolean;
  onToggleMinimize: () => void;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const radius = 84;
  const arcLength = Math.PI * radius;
  const dashOffset = arcLength * (1 - clamped / 100);
  const actionColor =
    actionTone === 'emerald'
      ? 'text-emerald-600'
      : actionTone === 'amber'
        ? 'text-amber-600'
        : 'text-rose-600';

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-sm font-bold text-slate-900">Smart Buy-Timing Score</h4>
          <p className="mt-0.5 text-xs text-slate-500">
            {isMinimized
              ? `Score ${clamped}/100 · ${actionLabel} (${volatility} volatility)`
              : 'Derived from historical price percentile & spread'}
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleMinimize}
          aria-expanded={!isMinimized}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100"
        >
          <span>{isMinimized ? 'Expand' : 'Minimize'}</span>
          {isMinimized ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
        </button>
      </div>

      {!isMinimized && (
        <>
          <div className="relative mx-auto mt-3 flex max-w-[230px] flex-col items-center">
            <svg viewBox="0 0 220 124" className="w-full overflow-visible" aria-label={`Buy timing score ${clamped} out of 100`}>
              <defs>
                <linearGradient id="comparioGaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#F59E0B" />
                  <stop offset="48%" stopColor="#10B981" />
                  <stop offset="100%" stopColor="#059669" />
                </linearGradient>
              </defs>
              <path
                d="M 26 108 A 84 84 0 0 1 194 108"
                fill="none"
                stroke="#EEF2F6"
                strokeWidth={14}
                strokeLinecap="round"
              />
              <motion.path
                d="M 26 108 A 84 84 0 0 1 194 108"
                fill="none"
                stroke="url(#comparioGaugeGrad)"
                strokeWidth={14}
                strokeLinecap="round"
                strokeDasharray={arcLength}
                initial={{ strokeDashoffset: arcLength }}
                animate={{ strokeDashoffset: dashOffset }}
                transition={{ duration: 0.75, ease: 'easeOut' }}
              />
            </svg>

            <div className="-mt-12 text-center">
              <p className="text-4xl font-extrabold tracking-tight tabular-nums text-slate-950">
                {clamped}
              </p>
              <p className={`mt-0.5 text-xs font-semibold ${actionColor}`}>{statusLabel}</p>
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/80 px-3.5 py-2.5 text-xs">
            <span className="text-slate-500">
              Volatility: <strong className="font-semibold text-slate-900">{volatility}</strong>
            </span>
            <span className="text-slate-500">
              Action: <strong className={`font-semibold ${actionColor}`}>{actionLabel}</strong>
            </span>
          </div>
        </>
      )}
    </div>
  );
}
