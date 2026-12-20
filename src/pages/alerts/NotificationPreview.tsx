import type { useAlerts } from './useAlerts';
import ProductImage from '../../components/ProductImage';
import { formatInr } from './alertFormat';
import { ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';

export function NotificationPreview({
  user, previewTab, setPreviewTab, previewData, comparionPath, avgSavingsAmount,
  targetDiffAmount, whatsapp, telegram,
}: Pick<ReturnType<typeof useAlerts>,
  'user' | 'previewTab' | 'setPreviewTab' | 'previewData' | 'comparionPath' | 'avgSavingsAmount' | 'targetDiffAmount' | 'whatsapp' | 'telegram'
>) {
  return (
    <div className="lg:col-span-3 flex flex-col items-center gap-3">
      <div className="inline-flex rounded-full border border-border bg-white p-1 shadow-sm text-xs font-semibold">
        {(['whatsapp', 'telegram', 'email'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setPreviewTab(tab)}
            className={`rounded-full px-3 py-1 capitalize transition-colors cursor-pointer ${
              previewTab === tab
                ? 'bg-emerald-700 text-white'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="w-full max-w-[300px] rounded-[2.2rem] border-[6px] border-slate-900 bg-slate-100 shadow-2xl overflow-hidden">
        {/* Phone Header */}
        <div
          className={`border-b px-4 pt-3 pb-2.5 flex items-center justify-between ${
            previewTab === 'whatsapp'
              ? 'bg-emerald-800 border-emerald-900 text-white'
              : 'bg-white border-slate-200 text-slate-900'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div
              className={`h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold ${
                previewTab === 'whatsapp'
                  ? 'bg-white text-emerald-800'
                  : 'bg-slate-900 text-white'
              }`}
            >
              C
            </div>
            <div>
              <div className="text-xs font-bold leading-tight">
                {previewTab === 'whatsapp'
                  ? 'Compario WhatsApp'
                  : previewTab === 'telegram'
                    ? 'Compario Price Bot'
                    : 'Compario Alerts Mail'}
              </div>
              <div
                className={`text-[10px] font-medium ${
                  previewTab === 'whatsapp' ? 'text-emerald-200' : 'text-emerald-700'
                }`}
              >
                {previewTab === 'whatsapp'
                  ? whatsapp?.phone
                    ? `+${whatsapp.phone}`
                    : 'instant WhatsApp alert'
                  : previewTab === 'telegram'
                    ? (telegram?.botUsername ? `@${telegram.botUsername}` : 'Telegram bot')
                    : user?.email || 'email notification'}
              </div>
            </div>
          </div>
        </div>

        {/* Message Card */}
        <div className="p-3.5 space-y-2.5">
          {previewData ? (
            <div className="rounded-2xl bg-white border border-slate-200 p-3.5 shadow-sm space-y-2.5">
              <div className="text-xs font-bold text-amber-600">
                {previewTab === 'whatsapp'
                  ? '🔥 COMPARIO PRICE DROP!'
                  : previewTab === 'email'
                    ? '📉 SUBJECT: PRICE DROP ALERT'
                    : '⚡ PRICE DROP ALERT!'}
              </div>

              <div className="h-28 rounded-xl bg-slate-50 border border-slate-100 p-2 flex items-center justify-center">
                <ProductImage
                  src={previewData.image}
                  alt={previewData.title}
                  className="h-full w-full object-contain mix-blend-multiply"
                  iconClassName="h-8 w-8 text-slate-300"
                />
              </div>

              <div className="text-xs font-bold text-slate-900 leading-snug line-clamp-2">
                {previewData.title} is now {formatInr(previewData.currentPrice)} on{' '}
                {previewData.store}!
              </div>

              <div className="space-y-1 text-[11px] text-slate-600">
                {previewData.targetPrice > 0 && (
                  <div>
                    🎯 Target Price: {formatInr(previewData.targetPrice)}
                    {targetDiffAmount > 0 && (
                      <span className="text-emerald-700 font-medium">
                        {' '}
                        (Below target by {formatInr(targetDiffAmount)})
                      </span>
                    )}
                  </div>
                )}
                {avgSavingsAmount > 0 && (
                  <div>
                    📉 Drop: -{formatInr(avgSavingsAmount)} vs 90-day avg (
                    {formatInr(previewData.avgPrice90D)})
                  </div>
                )}
                <div>🏪 Store: {previewData.store} • Best Price</div>
              </div>

              <div className="pt-1 space-y-1.5">
                <a
                  href={previewData.dealUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors"
                >
                  <span>Open Deal</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <Link
                  to={comparionPath}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  <span>View Price History</span>
                </Link>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-white border border-slate-200 p-5 text-center text-xs text-slate-500">
              Track a product to preview real WhatsApp, Telegram &amp; Email alert cards here.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
