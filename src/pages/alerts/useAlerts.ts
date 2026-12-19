import { useAuth } from '../../contexts/AuthContext';
import { useQueryClient, useQuery, useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import {
  fetchAlerts,
  fetchAlertChannels,
  fetchPriceDrops,
  fetchMultiStoreSavings,
  fetchProducts,
  deleteAlert,
  updateAlertChannels,
  updateAlertPreferences,
  updateWhatsAppChannel,
  extractApiError,
  updateTelegramChannel,
  sendTestNotification,
} from '../../lib/api';
import { type AlertChannelsConfig } from '../../types/trackedProduct';
import { formatInr } from './alertFormat';

export function useAlerts() {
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

  return {
    user, authLoading, setSelectedAlertId, previewTab, setPreviewTab, telegramChatInput,
    setTelegramChatInput, editingTelegram, setEditingTelegram, waPhoneInput,
    setWaPhoneInput, waKeyInput, setWaKeyInput, editingWhatsApp, setEditingWhatsApp,
    showWaHelp, setShowWaHelp, channelFeedback, copiedDeal, alerts, alertsLoading,
    channels, deleteMutation, alertChannelsMutation, prefsMutation, whatsappMutation,
    telegramMutation, testNotifyMutation, activeAlert, previewData, comparionPath,
    avgSavingsAmount, targetDiffAmount, whatsappMessage, whatsappShareHref, handleCopyDeal,
    whatsapp, telegram, showWhatsAppForm, showTelegramForm,
  };
}
