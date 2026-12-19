import type { useAlerts } from './useAlerts';
import {
  Loader2,
  Bell,
  LogIn,
  Plus,
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { openCommandPalette } from '../../lib/commandPalette';
import { type AlertChannelsConfig } from '../../types/trackedProduct';
import { formatInr } from './alertFormat';

export function AlertTable({
  user, authLoading, setSelectedAlertId, alerts, alertsLoading, deleteMutation,
  alertChannelsMutation, activeAlert, previewData,
}: Pick<ReturnType<typeof useAlerts>,
  'user' | 'authLoading' | 'setSelectedAlertId' | 'alerts' | 'alertsLoading' | 'deleteMutation' | 'alertChannelsMutation' | 'activeAlert' | 'previewData'
>) {
  return (
    <div className="lg:col-span-5 bg-surface border border-border rounded-2xl p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2 mb-4">
        <h2 className="text-base font-bold text-text-primary">
          Active Price Alerts ({user ? alerts.length : 0})
        </h2>
        {previewData && (
          <span className="text-xs text-text-secondary truncate max-w-[190px]">
            Previewing: {previewData.title}
          </span>
        )}
      </div>

      {authLoading || alertsLoading ? (
        <div className="flex items-center justify-center py-16 text-text-secondary gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-700" />
          <span>Loading your price alerts...</span>
        </div>
      ) : !user ? (
        <div className="rounded-xl border border-border bg-background/40 p-8 text-center">
          <Bell className="w-10 h-10 text-emerald-700/40 mx-auto mb-3" />
          <h3 className="text-base font-bold text-text-primary mb-1">
            Sign in to Manage Price Alerts
          </h3>
          <p className="text-xs text-text-secondary mb-5 max-w-sm mx-auto">
            Create target-price alerts delivered automatically via WhatsApp, Telegram, and Email.
          </p>
          <Link
            to="/login"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign in</span>
          </Link>
        </div>
      ) : alerts.length === 0 ? (
        <div className="rounded-xl border border-border bg-background/40 p-8 text-center">
          <Bell className="w-10 h-10 text-emerald-700/40 mx-auto mb-3" />
          <h3 className="text-base font-bold text-text-primary mb-1">No price alerts yet</h3>
          <p className="text-xs text-text-secondary mb-5 max-w-sm mx-auto">
            Open any tracked product and click <strong>Set Price Alert</strong> to watch for drops.
          </p>
          <button
            type="button"
            onClick={() => openCommandPalette()}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Find a Product to Watch</span>
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
                <th className="py-2.5 pr-3">Product</th>
                <th className="py-2.5 px-2">Current</th>
                <th className="py-2.5 px-2">Target</th>
                <th className="py-2.5 px-2">Channels</th>
                <th className="py-2.5 px-2">Status</th>
                <th className="py-2.5 pl-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {alerts.map((item) => {
                const p = item.product;
                const isSelected = activeAlert?.id === item.id;
                const ch: AlertChannelsConfig = item.channels || {
                  email: true,
                  whatsapp: true,
                  telegram: true,
                };
                return (
                  <tr
                    key={item.id}
                    onClick={() => setSelectedAlertId(item.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-emerald-50/70' : 'hover:bg-background/60'
                    }`}
                  >
                    <td className="py-3 pr-3">
                      <Link
                        to={`/product/${p?.slug || item.productId}`}
                        onClick={(e) => e.stopPropagation()}
                        className="font-semibold text-text-primary hover:text-emerald-700 line-clamp-2"
                      >
                        {p?.title || 'Tracked Product'}
                      </Link>
                      <div className="text-[10px] text-text-secondary mt-0.5">
                        {p?.currentBestStore || 'Store'}
                      </div>
                    </td>
                    <td className="py-3 px-2 font-bold text-text-primary whitespace-nowrap">
                      {p?.currentBestPrice ? formatInr(p.currentBestPrice) : '—'}
                    </td>
                    <td className="py-3 px-2 font-semibold text-emerald-700 whitespace-nowrap">
                      {formatInr(item.targetPrice)}
                    </td>
                    <td className="py-3 px-2 whitespace-nowrap">
                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {(['email', 'whatsapp', 'telegram'] as const).map((key) => {
                          const enabled = ch[key] !== false;
                          const label = key === 'email' ? 'Mail' : key === 'whatsapp' ? 'WA' : 'TG';
                          return (
                            <button
                              key={key}
                              type="button"
                              title={`Toggle ${key} notifications for this product`}
                              onClick={() =>
                                alertChannelsMutation.mutate({
                                  alertId: item.id,
                                  next: { ...ch, [key]: !enabled },
                                })
                              }
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold transition-colors cursor-pointer ${
                                enabled
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-slate-100 text-slate-400 line-through'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    </td>
                    <td className="py-3 px-2 whitespace-nowrap">
                      {item.isActive ? (
                        <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                          <CheckCircle2 className="w-3 h-3" />
                          Triggered
                        </span>
                      )}
                    </td>
                    <td className="py-3 pl-2 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteMutation.mutate(item.id);
                        }}
                        disabled={deleteMutation.isPending}
                        className="p-1.5 text-text-secondary hover:text-danger hover:bg-danger/10 rounded-lg transition-colors cursor-pointer"
                        title="Delete alert"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
