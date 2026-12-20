import type { useAlerts } from './useAlerts';
import {
  Mail,
  MessageCircle,
  HelpCircle,
  Send,
  ExternalLink,
  Loader2,
  Bell,
  LogIn,
  Share2,
  Check,
  Copy,
} from 'lucide-react';
import { Link } from 'react-router-dom';

export function AlertChannels({
  user, telegramChatInput, setTelegramChatInput, editingTelegram, setEditingTelegram,
  waPhoneInput, setWaPhoneInput, waKeyInput, setWaKeyInput, editingWhatsApp,
  setEditingWhatsApp, showWaHelp, setShowWaHelp, channelFeedback, copiedDeal,
  channels, prefsMutation, whatsappMutation, telegramMutation, testNotifyMutation,
  previewData, whatsappMessage, whatsappShareHref, handleCopyDeal, whatsapp, telegram,
  showWhatsAppForm, showTelegramForm,
}: Pick<ReturnType<typeof useAlerts>,
  'user' | 'telegramChatInput' | 'setTelegramChatInput' | 'editingTelegram' | 'setEditingTelegram' | 'waPhoneInput' | 'setWaPhoneInput' | 'waKeyInput' | 'setWaKeyInput' | 'editingWhatsApp' | 'setEditingWhatsApp' | 'showWaHelp' | 'setShowWaHelp' | 'channelFeedback' | 'copiedDeal' | 'channels' | 'prefsMutation' | 'whatsappMutation' | 'telegramMutation' | 'testNotifyMutation' | 'previewData' | 'whatsappMessage' | 'whatsappShareHref' | 'handleCopyDeal' | 'whatsapp' | 'telegram' | 'showWhatsAppForm' | 'showTelegramForm'
>) {
  return (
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

        <details className="space-y-2">
          <summary className="cursor-pointer text-sm font-semibold text-slate-700">Optional WhatsApp alert provider</summary>
          <p className="text-xs text-slate-600">Separate from sharing and manual phone verification. Provider charges may apply.</p>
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
                      type="password"
                      value={waKeyInput}
                      onChange={(e) => setWaKeyInput(e.target.value)}
                      placeholder="Optional CallMeBot API key"
                      className="flex-1 min-w-0 rounded-lg border border-border bg-white px-3 py-1.5 text-xs text-text-primary outline-none focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowWaHelp((v) => !v)}
                      className="p-1.5 text-text-secondary hover:text-emerald-700 cursor-pointer"
                      title="About automated WhatsApp alerts"
                    >
                      <HelpCircle className="w-4 h-4" />
                    </button>
                  </div>
                  {showWaHelp && (
                    <p className="mt-1.5 text-[11px] text-text-secondary leading-relaxed bg-white border border-border rounded-lg p-2">
                      Use your existing provider key only for automated notifications. For phone verification, go to Dashboard. You can share deals without a key.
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

        </details>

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
                <p className="text-xs text-text-secondary mt-0.5">
                  {!telegram?.botConfigured ? 'Bot delivery is unavailable.'
                    : telegram.chatId ? `Chat ID ${telegram.chatId}`
                    : 'Start the bot, then enter your Telegram chat ID.'}
                </p>
                {telegram?.botConfigured && telegram.botUsername && (
                  <a href={`https://t.me/${telegram.botUsername}`} target="_blank" rel="noopener noreferrer"
                    className="text-xs font-semibold text-emerald-700 hover:underline">
                    Open @{telegram.botUsername} and tap Start ↗
                  </a>
                )}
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
  );
}
