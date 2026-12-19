import { useAlerts } from './alerts/useAlerts';
import { openCommandPalette } from '../lib/commandPalette';
import { Plus, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AlertChannels } from './alerts/AlertChannels';
import { AlertTable } from './alerts/AlertTable';
import { NotificationPreview } from './alerts/NotificationPreview';

export default function Alerts() {
  const model = useAlerts();
  return (
    <div className="flex flex-col space-y-8 pb-20">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-text-primary mb-1.5">
            Alerts &amp; Notifications
          </h1>
          <p className="text-text-secondary">
            Get automated price-drop alerts on WhatsApp, Telegram &amp; Email, or share smart deals in one click.
          </p>
        </div>
        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => openCommandPalette()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-text-primary hover:border-emerald-300 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4 text-emerald-700" />
            <span>Track Product Alert</span>
          </button>
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors"
          >
            <span>Dashboard</span>
            <ArrowUpRight className="w-4 h-4" />
          </Link>
        </div>
      </div>

      {/* Main 3-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Email, WhatsApp & Telegram Channels + Share Smart Deals */}
        <AlertChannels {...model} />

        {/* Middle: Active Price Alerts Table */}
        <AlertTable {...model} />

        {/* Right: Multi-Channel Live Phone Notification Preview */}
        <NotificationPreview {...model} />
      </div>
    </div>
  );
}
