import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  HelpCircle,
  Loader2,
  LogIn,
  Mail,
  MessageCircle,
  Plus,
  Send,
  Share2,
  Trash2,
} from 'lucide-react';
import { openCommandPalette } from '../lib/commandPalette';
import ProductImage from '../components/ProductImage';
import { useAuth } from '../contexts/AuthContext';
import {
  deleteAlert,
  extractApiError,
  fetchAlertChannels,
  fetchAlerts,
  fetchMultiStoreSavings,
  fetchPriceDrops,
  fetchProducts,
  sendTestNotification,
  updateAlertChannels,
  updateAlertPreferences,
  updateTelegramChannel,
  updateWhatsAppChannel,
} from '../lib/api';
import type { AlertChannelsConfig } from '../types/trackedProduct';

function formatInr(amount: number) {
  return `₹${Math.round(Number(amount || 0)).toLocaleString('en-IN')}`;
}

export default function Alerts() {
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();

  const [selectedAlertId, setSelectedAlertId] = useState<string>('');
  const [previewTab, setPreviewTab] = useState<'telegram' | 'whatsapp' | 'email'>('whatsapp');

  const [telegramChatInput, setTelegramChatInput] = useState('');
  const [editingTelegram, setEditingTelegram] = useState(false);

  const [waPhoneInput, setWaPhoneInput] = useState('');
  const [waKeyInput, setWaKeyInput] = useState('');
  const [editingWhatsApp, setEditingWhatsApp] = useState(false);
  const [showWaHelp, setShowWaHelp] = useState(false);

  const [channelFeedback, setChannelFeedback] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
    waMeUrl?: string;
  } | null>(null);
  const [copiedDeal, setCopiedDeal] = useState(false);

  const { data: alerts = [], isLoading: alertsLoading } = useQuery({
    queryKey: ['alerts'],
    queryFn: fetchAlerts,
    enabled: Boolean(user),
  });

  const { data: channels } = useQuery({
    queryKey: ['alert-channels'],
    queryFn: fetchAlertChannels,
    enabled: Boolean(user),
  });

  const { data: recentDrops = [] } = useQuery({
    queryKey: ['alerts-drops-fallback'],
    queryFn: () => fetchPriceDrops(4),
  });

  const { data: multiStoreSavings = [] } = useQuery({
    queryKey: ['alerts-savings-fallback'],
    queryFn: () => fetchMultiStoreSavings(4),
    enabled: recentDrops.length === 0,
  });

  const { data: popularData } = useQuery({
    queryKey: ['alerts-popular-fallback'],
    queryFn: () => fetchProducts({ limit: 4, sort: 'popular' }),
    enabled: recentDrops.length === 0 && multiStoreSavings.length === 0,
  });

  const deleteMutation = useMutation({
    mutationFn: (alertId: string) => deleteAlert(alertId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['alerts'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const alertChannelsMutation = useMutation({
    mutationFn: ({ alertId, next }: { alertId: string; next: AlertChannelsConfig }) =>
      updateAlertChannels(alertId, next),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['alerts'] });
    },
  });

  const prefsMutation = useMutation({
    mutationFn: (prefs: Partial<AlertChannelsConfig>) => updateAlertPreferences(prefs),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['alert-channels'] });
    },
  });

  const whatsappMutation = useMutation({
    mutationFn: ({ phone, apiKey }: { phone: string; apiKey?: string }) =>
      updateWhatsAppChannel(phone, apiKey),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['alert-channels'] });
      setEditingWhatsApp(false);
      setWaKeyInput('');
      setChannelFeedback({
        type: res.whatsapp.connected ? 'success' : 'info',
        text: res.whatsapp.phone
          ? res.whatsapp.connected
            ? `WhatsApp alerts active for +${res.whatsapp.phone} (${res.whatsapp.provider}).`
            : `Saved WhatsApp number +${res.whatsapp.phone}. Add your free CallMeBot API key or server WhatsApp Cloud/Twilio token for automatic background delivery.`
          : 'WhatsApp alert number removed.',
      });
    },
    onError: (err) => {
      setChannelFeedback({
        type: 'error',
        text: extractApiError(err, 'Failed to save WhatsApp settings.').message,
      });
    },
  });

  const telegramMutation = useMutation({
    mutationFn: (chatId: string) => updateTelegramChannel(chatId),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['alert-channels'] });
      setEditingTelegram(false);
      setChannelFeedback({
        type: res.telegram.connected ? 'success' : 'info',
        text: res.telegram.chatId
          ? res.telegram.botConfigured
            ? `Telegram Chat ID ${res.telegram.chatId} connected to @${res.telegram.botUsername}.`
            : `Saved Telegram Chat ID ${res.telegram.chatId}. Configure TELEGRAM_BOT_TOKEN in server/.env for automatic bot delivery.`
          : 'Telegram chat channel disconnected.',
      });
    },
    onError: (err) => {
      setChannelFeedback({
        type: 'error',
        text: extractApiError(err, 'Failed to update Telegram channel.').message,
      });
    },
  });

  const testNotifyMutation = useMutation({
    mutationFn: (productId?: string) => sendTestNotification(productId),
    onSuccess: (res) => {
      const parts: string[] = [];
      if (res.email.sent) parts.push(`Email sent to ${channels?.email.address || user?.email}`);
      else if (res.email.simulated) parts.push('Email logged in server dev console');

      if (res.whatsapp?.sent) parts.push(`WhatsApp delivered (${res.whatsapp.provider})`);
      else if (channels?.whatsapp.phone && res.whatsapp?.simulated) {
        parts.push('WhatsApp payload prepared');
      }

      if (res.telegram?.sent) parts.push('Telegram bot message sent');
      else if (channels?.telegram.chatId && res.telegram?.simulated) {
        parts.push('Telegram payload prepared');
      }

      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        new Notification(`Compario Alert Preview: ${res.productTitle}`, {
          body: 'Multi-channel alert delivery test succeeded.',
        });
      }

      setChannelFeedback({
        type: 'success',
        text: `Test notification for "${res.productTitle}": ${parts.join(' • ') || 'done'}.`,
        waMeUrl: !res.whatsapp?.sent ? res.whatsapp?.waMeUrl : undefined,
      });
    },
    onError: (err) => {
      setChannelFeedback({
        type: 'error',
        text: extractApiError(err, 'Could not send test notification.').message,
      });
    },
  });

  const fallbackProducts =
    recentDrops.length > 0
      ? recentDrops
      : multiStoreSavings.length > 0
        ? multiStoreSavings
        : popularData?.products || [];

  const activeAlert =
    alerts.find((a) => a.id === selectedAlertId) || alerts.find((a) => a.product) || alerts[0] || null;
  const fallbackProduct = fallbackProducts[0] || null;

  const previewData = activeAlert?.product
    ? {
        id: activeAlert.product.id,
        slug: activeAlert.product.slug,
        title: activeAlert.product.title,
        image: activeAlert.product.image,
        currentPrice: activeAlert.product.currentBestPrice,
        targetPrice: activeAlert.targetPrice,
        avgPrice90D: activeAlert.product.avgPrice90D,
        store: activeAlert.product.currentBestStore || 'Online Store',
        dealUrl: `${typeof window !== 'undefined' ? window.location.origin : ''}/product/${
          activeAlert.product.slug || activeAlert.product.id
        }`,
      }
    : fallbackProduct
      ? {
          id: fallbackProduct.id,
          slug: fallbackProduct.slug,
          title: fallbackProduct.title,
          image: fallbackProduct.image,
          currentPrice: fallbackProduct.currentBestPrice,
          targetPrice: 0,
          avgPrice90D: fallbackProduct.avgPrice90D,
          store: fallbackProduct.currentBestStore || 'Online Store',
          dealUrl:
            fallbackProduct.listings?.[0]?.affiliateUrl ||
            fallbackProduct.listings?.[0]?.url ||
            `${typeof window !== 'undefined' ? window.location.origin : ''}/product/${
              fallbackProduct.slug || fallbackProduct.id
            }`,
        }
      : null;

  const originUrl = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173';
  const comparionPath = previewData ? `/product/${previewData.slug || previewData.id}` : '/drops';
  const shareUrl = `${originUrl}${comparionPath}`;

  const avgSavingsAmount =
    previewData && previewData.avgPrice90D > previewData.currentPrice
      ? Math.round(previewData.avgPrice90D - previewData.currentPrice)
      : 0;
  const targetDiffAmount =
    previewData && previewData.targetPrice > 0 && previewData.targetPrice > previewData.currentPrice
      ? Math.round(previewData.targetPrice - previewData.currentPrice)
      : 0;

  const whatsappMessage = previewData
    ? [
        `🔥 PRICE DROP ALERT!`,
        `${previewData.title} is at ${formatInr(previewData.currentPrice)} on ${previewData.store}${
          avgSavingsAmount > 0 ? ` (Dropped by ${formatInr(avgSavingsAmount)}!)` : '.'
        }`,
        `View live on Compario: ${shareUrl}`,
      ].join('\n')
    : `Check live Indian store prices on Compario: ${originUrl}/drops`;

  const whatsappShareHref = `https://wa.me/?text=${encodeURIComponent(whatsappMessage)}`;

  const handleCopyDeal = async () => {
    try {
      await navigator.clipboard.writeText(whatsappMessage);
      setCopiedDeal(true);
      setTimeout(() => setCopiedDeal(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const whatsapp = channels?.whatsapp;
  const telegram = channels?.telegram;
  const showWhatsAppForm = editingWhatsApp || !whatsapp?.phone;
  const showTelegramForm = editingTelegram || !telegram?.chatId;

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
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-surface border border-border rounded-2xl p-5 shadow-sm space-y-3.5">
            <h2 className="text-base font-bold text-text-primary">Alert Notification Channels</h2>

            {/* 1. Email Channel */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/50 px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-9 w-9 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <Mail className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-semibold text-text-primary">Email Alerts</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        user
                          ? channels?.email.configured
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {user ? (channels?.email.configured ? 'Active' : 'Dev Log') : 'Sign In'}
                    </span>
                  </div>
                  <div className="text-xs text-text-secondary truncate">
                    {user ? user.email : 'Sign in to enable email alerts'}
                  </div>
                </div>
              </div>
              {user && (
                <input
                  type="checkbox"
                  checked={channels?.email.enabled !== false}
                  onChange={(e) => prefsMutation.mutate({ email: e.target.checked })}
                  title="Enable Email alerts by default"
                  className="h-4 w-4 accent-emerald-700 cursor-pointer shrink-0"
                />
              )}
            </div>

            {/* 2. WhatsApp Alerts Channel */}
            <div className="rounded-xl border border-border bg-background/50 p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-9 w-9 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                    <MessageCircle className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-semibold text-text-primary">
                        WhatsApp Alerts
                      </span>
                      {whatsapp?.connected ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          Connected
                        </span>
                      ) : whatsapp?.phone ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          Number Saved
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          Setup
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-text-secondary mt-0.5 truncate">
                      {whatsapp?.phone
                        ? `+${whatsapp.phone}${whatsapp.hasApiKey ? ' • CallMeBot key saved' : whatsapp.serverProvider ? ` • ${whatsapp.serverProvider}` : ''}`
                        : 'Link +91 mobile number for price drops'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {user && whatsapp?.phone && !editingWhatsApp && (
                    <button
                      type="button"
                      onClick={() => {
                        setWaPhoneInput(whatsapp.phone);
                        setEditingWhatsApp(true);
                      }}
                      className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                  )}
                  {user && (
                    <input
                      type="checkbox"
                      checked={whatsapp?.enabled !== false}
                      onChange={(e) => prefsMutation.mutate({ whatsapp: e.target.checked })}
                      title="Enable WhatsApp alerts by default"
                      className="h-4 w-4 accent-emerald-700 cursor-pointer"
                    />
                  )}
                </div>
              </div>

              {user && showWhatsAppForm && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    whatsappMutation.mutate({
                      phone: waPhoneInput.trim(),
                      ...(waKeyInput.trim() ? { apiKey: waKeyInput.trim() } : {}),
                    });
                  }}
                  className="space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="tel"
                      value={waPhoneInput}
                      onChange={(e) => setWaPhoneInput(e.target.value)}
                      placeholder="WhatsApp No. (e.g. +91 98765 43210)"
                      className="flex-1 min-w-0 rounded-lg border border-border bg-white px-3 py-1.5 text-xs text-text-primary outline-none focus:border-emerald-600"
                    />
                    <button
                      type="submit"
                      disabled={whatsappMutation.isPending}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      {whatsappMutation.isPending ? 'Saving...' : 'Save'}
                    </button>
                  </div>

                  {!whatsapp?.serverProvider && (
                    <div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={waKeyInput}
                          onChange={(e) => setWaKeyInput(e.target.value)}
                          placeholder="Optional CallMeBot API Key (for free auto messages)"
                          className="flex-1 min-w-0 rounded-lg border border-border bg-white px-3 py-1.5 text-xs text-text-primary outline-none focus:border-emerald-600"
                        />
                        <button
                          type="button"
                          onClick={() => setShowWaHelp((v) => !v)}
                          className="p-1.5 text-text-secondary hover:text-emerald-700 cursor-pointer"
                          title="How to get a free CallMeBot WhatsApp API key"
                        >
                          <HelpCircle className="w-4 h-4" />
                        </button>
                      </div>
                      {showWaHelp && (
                        <p className="mt-1.5 text-[11px] text-text-secondary leading-relaxed bg-white border border-border rounded-lg p-2">
                          Free instant WhatsApp alerts: add <strong>+34 644 71 81 99</strong> to
                          contacts, message{' '}
                          <code className="bg-slate-100 px-1 rounded">
                            I allow callmebot to send me messages
                          </code>{' '}
                          on WhatsApp, then paste the returned API key here (or set WhatsApp Cloud
                          / Twilio keys in <code className="bg-slate-100 px-1 rounded">server/.env</code>).
                        </p>
                      )}
                    </div>
                  )}

                  {editingWhatsApp && (
                    <div className="flex items-center justify-between text-[11px]">
                      <button
                        type="button"
                        onClick={() => whatsappMutation.mutate({ phone: '', apiKey: '' })}
                        className="text-rose-600 hover:underline cursor-pointer"
                      >
                        Disconnect number
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingWhatsApp(false)}
                        className="text-text-secondary hover:text-text-primary cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </form>
              )}
            </div>

            {/* 3. Telegram Bot Channel */}
            <div className="rounded-xl border border-border bg-background/50 p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-9 w-9 rounded-full bg-sky-100 text-sky-600 flex items-center justify-center shrink-0">
                    <Send className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-semibold text-text-primary">
                        Telegram Price Bot
                      </span>
                      {telegram?.connected ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          Connected
                        </span>
                      ) : telegram?.chatId ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          Chat Saved
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          Setup
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-text-secondary mt-0.5 truncate">
                      {telegram?.chatId
                        ? `Bot: @${telegram.botUsername} • Chat ID ${telegram.chatId}`
                        : `Message @userinfobot for ID, then start @${telegram?.botUsername || 'ComparioPriceBot'}`}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {user && telegram?.chatId && !editingTelegram && (
                    <button
                      type="button"
                      onClick={() => {
                        setTelegramChatInput(telegram.chatId);
                        setEditingTelegram(true);
                      }}
                      className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                  )}
                  {user && (
                    <input
                      type="checkbox"
                      checked={telegram?.enabled !== false}
                      onChange={(e) => prefsMutation.mutate({ telegram: e.target.checked })}
                      title="Enable Telegram alerts by default"
                      className="h-4 w-4 accent-emerald-700 cursor-pointer"
                    />
                  )}
                </div>
              </div>

              {user && showTelegramForm && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    telegramMutation.mutate(telegramChatInput.trim());
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={telegramChatInput}
                    onChange={(e) => setTelegramChatInput(e.target.value)}
                    placeholder="Telegram Chat ID (from @userinfobot)"
                    className="flex-1 min-w-0 rounded-lg border border-border bg-white px-3 py-1.5 text-xs text-text-primary outline-none focus:border-emerald-600"
                  />
                  <button
                    type="submit"
                    disabled={telegramMutation.isPending}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    {telegramMutation.isPending ? 'Saving...' : 'Save'}
                  </button>
                  {editingTelegram && (
                    <button
                      type="button"
                      onClick={() => setEditingTelegram(false)}
                      className="text-xs text-text-secondary hover:text-text-primary cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                </form>
              )}
            </div>

            {channelFeedback && (
              <div
                className={`rounded-xl border px-3 py-2 text-xs font-medium space-y-1.5 ${
                  channelFeedback.type === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : channelFeedback.type === 'error'
                      ? 'border-rose-200 bg-rose-50 text-rose-700'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                }`}
              >
                <div>{channelFeedback.text}</div>
                {channelFeedback.waMeUrl && (
                  <a
                    href={channelFeedback.waMeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-emerald-700 underline"
                  >
                    <span>Send preview via WhatsApp Web/App</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}

            {user ? (
              <button
                type="button"
                disabled={testNotifyMutation.isPending}
                onClick={() => testNotifyMutation.mutate(previewData?.id)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {testNotifyMutation.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Sending Multi-Channel Test...</span>
                  </>
                ) : (
                  <>
                    <Bell className="w-4 h-4" />
                    <span>Send Test Notification</span>
                  </>
                )}
              </button>
            ) : (
              <Link
                to="/login"
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800 transition-colors"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign in to Send Alerts</span>
              </Link>
            )}
          </div>

          {/* Instant WhatsApp Sharing */}
          <div className="bg-surface border border-border rounded-2xl p-5 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-text-primary">Share Smart Deals</h2>
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <Share2 className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-semibold text-text-primary">
                  Instant WhatsApp Deal Card
                </div>
                <div className="text-xs text-text-secondary">
                  Share live price drops with friends &amp; family in one click
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-background/60 p-3.5 text-xs leading-relaxed text-text-primary whitespace-pre-line">
              {whatsappMessage}
            </div>

            <div className="flex items-center gap-2">
              <a
                href={whatsappShareHref}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Share on WhatsApp</span>
              </a>
              <button
                type="button"
                onClick={handleCopyDeal}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-white px-3.5 py-2.5 text-xs font-semibold text-text-primary hover:bg-slate-50 transition-colors cursor-pointer"
                title="Copy deal text"
              >
                {copiedDeal ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-700" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Middle: Active Price Alerts Table */}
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

        {/* Right: Multi-Channel Live Phone Notification Preview */}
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
                        ? `@${telegram?.botUsername || 'ComparioPriceBot'}`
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
      </div>
    </div>
  );
}
