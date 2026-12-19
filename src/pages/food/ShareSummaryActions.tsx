import type { useFoodComparison } from './useFoodComparison';
import { Sparkles, Check, Copy, MessageCircle } from 'lucide-react';

export function ShareSummaryActions({
  activeRestaurant, copiedSummary, customerSummaryText, whatsappShareUrl,
  copyCustomerSummary,
}: Pick<ReturnType<typeof useFoodComparison>,
  'activeRestaurant' | 'copiedSummary' | 'customerSummaryText' | 'whatsappShareUrl' | 'copyCustomerSummary'
>) {
  return (
    <div className="rounded-2xl border border-emerald-300 bg-gradient-to-br from-emerald-50 via-white to-emerald-50/40 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900">
          <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
          Customer-Ready Result{activeRestaurant ? ` — ${activeRestaurant.name}` : ''}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={copyCustomerSummary}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50 cursor-pointer"
          >
            {copiedSummary ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            <span>{copiedSummary ? 'Copied!' : 'Copy Result'}</span>
          </button>
          {whatsappShareUrl && (
            <a
              href={whatsappShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
            >
              <MessageCircle className="w-3 h-3" />
              <span>WhatsApp Customer</span>
            </a>
          )}
        </div>
      </div>
      <pre className="whitespace-pre-wrap font-sans text-xs font-medium text-slate-800 bg-white/90 rounded-xl border border-emerald-100 px-3.5 py-2.5">
        {customerSummaryText}
      </pre>
    </div>
  );
}
