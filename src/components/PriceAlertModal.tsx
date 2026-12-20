import { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  X,
  CheckCircle2,
  Loader2,
  LogIn,
  Mail,
  MessageCircle,
  Send,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../contexts/AuthContext';
import { createOrUpdateAlert, extractApiError, fetchAlertChannels } from '../lib/api';

interface PriceAlertModalProps {
  isOpen: boolean;
  onClose: () => void;
  productId: string;
  productName: string;
  currentPrice: number;
  lowestPrice?: number;
  initialTargetPrice?: number;
}

export default function PriceAlertModal({
  isOpen,
  onClose,
  productId,
  productName,
  currentPrice,
  lowestPrice = 0,
  initialTargetPrice,
}: PriceAlertModalProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const suggested5Pct = Math.max(1, Math.round(currentPrice * 0.95));
  const suggested10Pct = Math.max(1, Math.round(currentPrice * 0.9));

  const [targetPrice, setTargetPrice] = useState(suggested5Pct);
  const [alreadyBelowTarget, setAlreadyBelowTarget] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  const [emailChoice, setNotifyEmail] = useState(true);
  const [whatsappChoice, setNotifyWhatsApp] = useState(true);
  const [telegramChoice, setNotifyTelegram] = useState(true);
  const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearCloseTimeout = useCallback(() => {
    if (closeTimeoutRef.current !== null) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
  }, []);

  const handleClose = useCallback(() => {
    clearCloseTimeout();
    onClose();
  }, [clearCloseTimeout, onClose]);

  const { data: channels } = useQuery({
    queryKey: ['alert-channels', user?.id],
    queryFn: fetchAlertChannels,
    enabled: Boolean(user && isOpen),
    staleTime: 30_000,
  });

  const emailReady = channels?.email.enabled && channels.email.configured;
  const whatsappReady = channels?.whatsapp.enabled && channels.whatsapp.connected;
  const telegramReady = channels?.telegram.enabled && channels.telegram.connected;
  const notifyEmail = Boolean(emailReady && emailChoice);
  const notifyWhatsApp = Boolean(whatsappReady && whatsappChoice);
  const notifyTelegram = Boolean(telegramReady && telegramChoice);

  useEffect(() => {
    if (isOpen) {
      clearCloseTimeout();
      setTargetPrice(
        initialTargetPrice && initialTargetPrice > 0
          ? Math.round(initialTargetPrice)
          : Math.max(1, Math.round(currentPrice * 0.95))
      );
      setNotifyEmail(true);
      setNotifyTelegram(true);
      setNotifyWhatsApp(true);
      setSuccess(false);
      setError('');
      setAlreadyBelowTarget(false);
    }
  }, [isOpen, currentPrice, initialTargetPrice, clearCloseTimeout]);

  useEffect(() => {
    if (!isOpen) {
      clearCloseTimeout();
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleClose, clearCloseTimeout]);

  useEffect(() => () => {
    if (closeTimeoutRef.current !== null) clearTimeout(closeTimeoutRef.current);
  }, []);

  const mutation = useMutation({
    mutationFn: () =>
      createOrUpdateAlert(productId, Number(targetPrice), {
        email: notifyEmail,
        whatsapp: notifyWhatsApp,
        telegram: notifyTelegram,
      }),
    onSuccess: (res) => {
      setAlreadyBelowTarget(res.alreadyBelowTarget);
      setSuccess(true);
      queryClient.invalidateQueries({ queryKey: ['alerts'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      clearCloseTimeout();
      closeTimeoutRef.current = setTimeout(() => {
        closeTimeoutRef.current = null;
        onClose();
      }, 2000);
    },
    onError: (err) => {
      setError(extractApiError(err, 'Failed to save price alert.').message);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifyEmail && !notifyWhatsApp && !notifyTelegram) {
      setError('Select at least one alert channel.');
      return;
    }
    if (!Number.isFinite(targetPrice) || targetPrice <= 0) {
      setError('Please enter a target price greater than ₹0.');
      return;
    }
    setError('');
    mutation.mutate();
  };

  const selectedChannels = [
    notifyEmail ? 'Email' : '',
    notifyWhatsApp ? 'WhatsApp' : '',
    notifyTelegram ? 'Telegram' : '',
  ].filter(Boolean).join(', ');

  const quickTargets = [
    { label: '-5%', price: suggested5Pct },
    { label: '-10%', price: suggested10Pct },
    ...(lowestPrice > 0 && lowestPrice < currentPrice
      ? [{ label: 'All-time Low', price: Math.round(lowestPrice) }]
      : []),
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-text-primary/40 backdrop-blur-sm"
            onClick={handleClose}
          />

          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 20 }}
            className="relative w-full max-w-md bg-surface rounded-2xl shadow-xl border border-border overflow-hidden"
          >
            <div className="flex items-center justify-between p-5 border-b border-border">
              <h2 className="text-lg font-bold text-text-primary">Set Price Alert</h2>
              <button
                type="button"
                onClick={handleClose}
                className="p-1.5 text-text-secondary hover:text-text-primary hover:bg-background rounded-full transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6">
              {!user ? (
                <div className="flex flex-col items-center text-center py-4">
                  <p className="text-sm text-text-secondary mb-5">
                    Sign in to get instant email alerts when{' '}
                    <strong className="text-text-primary">{productName}</strong> drops below your
                    target price.
                  </p>
                  <Link
                    to="/login"
                    onClick={handleClose}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-700 text-white font-semibold text-sm hover:bg-emerald-800 transition-colors"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>Log in / Sign up</span>
                  </Link>
                </div>
              ) : success ? (
                <div className="flex flex-col items-center justify-center py-6 text-center">
                  <div className="w-12 h-12 bg-success/10 text-success rounded-full flex items-center justify-center mb-4">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-bold text-text-primary mb-1">Alert Active</h3>
                  <p className="text-sm text-text-secondary">
                    {alreadyBelowTarget
                      ? `Good news! Current price is already at or below your target. Notifications are enabled via ${selectedChannels}.`
                      : `We'll notify you via ${selectedChannels} when the price drops to ₹${targetPrice.toLocaleString('en-IN')} or lower.`}
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="flex flex-col gap-5">
                  {error && (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                      {error}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">
                      Product
                    </label>
                    <div className="text-sm font-medium text-text-primary">{productName}</div>
                    <div className="text-sm text-text-secondary mt-1">
                      Current Best Price:{' '}
                      <span className="font-bold text-text-primary">
                        ₹{currentPrice.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">
                      Target Price
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary font-medium">
                        ₹
                      </span>
                      <input
                        type="number"
                        min={1}
                        value={targetPrice}
                        onChange={(e) => setTargetPrice(Number(e.target.value))}
                        className="w-full bg-background border border-border rounded-xl pl-8 pr-4 py-3 text-text-primary font-bold focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all"
                        required
                      />
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {quickTargets.map((pill) => {
                        const selected = targetPrice === pill.price;
                        return (
                          <button
                            key={pill.label}
                            type="button"
                            onClick={() => setTargetPrice(pill.price)}
                            className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                              selected
                                ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                                : 'border-border bg-background text-text-secondary hover:border-emerald-300 hover:text-text-primary'
                            }`}
                          >
                            {pill.label} (₹{pill.price.toLocaleString('en-IN')})
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="block text-xs font-semibold text-text-secondary uppercase tracking-wider">
                        Notify Me Via
                      </label>
                      <Link
                        to="/alerts"
                        onClick={handleClose}
                        className="text-[11px] font-semibold text-emerald-700 hover:underline"
                      >
                        Manage Channels →
                      </Link>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <label
                        className={`flex flex-col gap-1 rounded-xl border p-2.5 text-xs cursor-pointer transition-colors ${
                          notifyEmail
                            ? 'border-emerald-300 bg-emerald-50/70'
                            : 'border-border bg-background/50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <Mail className="w-3.5 h-3.5 text-emerald-700" />
                          <input
                            type="checkbox"
                            disabled={!emailReady}
                            checked={notifyEmail}
                            onChange={(e) => setNotifyEmail(e.target.checked)}
                            className="accent-emerald-700 cursor-pointer"
                          />
                        </div>
                        <span className="font-semibold text-text-primary">Email</span>
                        <span className="text-[10px] text-text-secondary truncate">{emailReady ? user.email : 'Unavailable'}</span>
                      </label>

                      <label
                        className={`flex flex-col gap-1 rounded-xl border p-2.5 text-xs cursor-pointer transition-colors ${
                          notifyWhatsApp
                            ? 'border-emerald-300 bg-emerald-50/70'
                            : 'border-border bg-background/50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <MessageCircle className="w-3.5 h-3.5 text-emerald-700" />
                          <input
                            type="checkbox"
                            disabled={!whatsappReady}
                            checked={notifyWhatsApp}
                            onChange={(e) => setNotifyWhatsApp(e.target.checked)}
                            className="accent-emerald-700 cursor-pointer"
                          />
                        </div>
                        <span className="font-semibold text-text-primary">WhatsApp</span>
                        <span className="text-[10px] text-text-secondary truncate">
                          {whatsappReady && channels?.whatsapp.phone
                            ? `+${channels.whatsapp.phone}`
                            : 'Setup in Alerts'}
                        </span>
                      </label>

                      <label
                        className={`flex flex-col gap-1 rounded-xl border p-2.5 text-xs cursor-pointer transition-colors ${
                          notifyTelegram
                            ? 'border-emerald-300 bg-emerald-50/70'
                            : 'border-border bg-background/50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <Send className="w-3.5 h-3.5 text-sky-600" />
                          <input
                            type="checkbox"
                            disabled={!telegramReady}
                            checked={notifyTelegram}
                            onChange={(e) => setNotifyTelegram(e.target.checked)}
                            className="accent-emerald-700 cursor-pointer"
                          />
                        </div>
                        <span className="font-semibold text-text-primary">Telegram</span>
                        <span className="text-[10px] text-text-secondary truncate">
                          {telegramReady && channels?.telegram.chatId
                            ? `Chat ${channels.telegram.chatId}`
                            : 'Setup in Alerts'}
                        </span>
                      </label>
                    </div>
                  </div>

                  {(!telegramReady || !emailReady || !whatsappReady) && (
                    <Link to="/alerts" onClick={handleClose} className="block text-sm font-semibold text-emerald-700 hover:underline">
                      Manage notification channels
                    </Link>
                  )}
                  <button
                    type="submit"
                    disabled={mutation.isPending}
                    className="w-full flex items-center justify-center gap-2 bg-emerald-700 text-white font-semibold py-3.5 rounded-xl hover:bg-emerald-800 transition-colors shadow-sm disabled:opacity-60 cursor-pointer"
                  >
                    {mutation.isPending ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Saving Alert...</span>
                      </>
                    ) : (
                      'Create Alert'
                    )}
                  </button>
                </form>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
