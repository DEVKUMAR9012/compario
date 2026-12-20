import PhoneVerification from '../components/PhoneVerification';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Package,
  Bell,
  IndianRupee,
  Trash2,
  ArrowRight,
  Heart,
  Loader2,
  LogIn,
  CheckCircle2,
  BellRing,
  Pencil,
  Check,
  X,
  Send,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import ProductImage from '../components/ProductImage';
import {
  createOrUpdateAlert,
  deleteAlert,
  fetchDashboardSummary,
  fetchAlertChannels,
} from '../lib/api';

export default function Dashboard() {
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const [editingAlertId, setEditingAlertId] = useState('');
  const [editedTargetPrice, setEditedTargetPrice] = useState('');

  const { data: summary, isLoading: summaryLoading } = useQuery({
    queryKey: ['dashboard', user?.id],
    queryFn: fetchDashboardSummary,
    enabled: Boolean(user),
  });

  const { data: alertChannels } = useQuery({
    queryKey: ['alert-channels', user?.id],
    queryFn: fetchAlertChannels,
    enabled: Boolean(user),
  });

  const deleteMutation = useMutation({
    mutationFn: (alertId: string) => deleteAlert(alertId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['alerts'] });
    },
  });

  const editTargetMutation = useMutation({
    mutationFn: ({
      productId,
      targetPrice,
      channels,
    }: {
      productId: string;
      targetPrice: number;
      channels?: { email: boolean; whatsapp: boolean; telegram: boolean };
    }) => createOrUpdateAlert(productId, targetPrice, channels),
    onSuccess: () => {
      setEditingAlertId('');
      setEditedTargetPrice('');
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['alerts'] });
    },
  });

  const alerts = summary?.alerts || [];
  const wishlistItems = summary?.wishlist || [];
  const topMultiStoreSavings = summary?.topMultiStoreSavings || [];

  const saveAlertTarget = (
    productId: string,
    channels?: { email: boolean; whatsapp: boolean; telegram: boolean }
  ) => {
    const targetPrice = Number(editedTargetPrice);
    if (!Number.isFinite(targetPrice) || targetPrice <= 0) return;
    editTargetMutation.mutate({ productId, targetPrice, channels });
  };

  const stats = [
    {
      label: 'Tracked Products',
      value: user ? String(summary?.trackedCount || 0) : '—',
      icon: Package,
      color: 'text-emerald-700',
      bg: 'bg-emerald-50',
    },
    {
      label: 'Active Alerts',
      value: user ? String(summary?.activeAlertsCount || 0) : '—',
      icon: Bell,
      color: 'text-amber-600',
      bg: 'bg-amber-50',
    },
    {
      label: 'Triggered Alerts',
      value: user ? String(summary?.triggeredAlertsCount || 0) : '—',
      icon: BellRing,
      color: 'text-emerald-700',
      bg: 'bg-emerald-50',
    },
    {
      label: 'Estimated Savings',
      value: user ? `₹${(summary?.estimatedSavings || 0).toLocaleString('en-IN')}` : '—',
      icon: IndianRupee,
      color: 'text-emerald-700',
      bg: 'bg-emerald-50',
    },
  ];

  const greetingName = user?.name ? `, ${user.name.split(' ')[0]}` : '';

  return (
    <div className="flex flex-col space-y-8 pb-20">
      <div className="mb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-text-primary mb-2">
            Welcome back{greetingName} 👋
          </h1>
          <p className="text-text-secondary">
            Manage your live price alerts, saved wishlist products, and recent drops across stores.
          </p>
        </div>
        {!authLoading && !user && (
          <Link
            to="/login"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 text-white font-semibold text-sm hover:bg-emerald-800 transition-colors self-start"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign in to Track Alerts</span>
          </Link>
        )}
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat, i) => (
          <div
            key={i}
            className="bg-surface border border-border rounded-xl p-6 shadow-sm flex items-center gap-4"
          >
            <div className={`w-12 h-12 rounded-full flex items-center justify-center ${stat.bg}`}>
              <stat.icon className={`w-6 h-6 ${stat.color}`} />
            </div>
            <div>
              <div className="text-sm font-semibold text-text-secondary">{stat.label}</div>
              <div className="text-2xl font-bold text-text-primary">{stat.value}</div>
            </div>
          </div>
        ))}
      </div>

      {user && <PhoneVerification key={user.id} userId={user.id} />}

      {user && summaryLoading ? (
        <div className="flex items-center justify-center py-16 text-text-secondary gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-700" />
          <span>Loading your dashboard...</span>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Your Price Alerts */}
            <div className="bg-surface border border-border rounded-2xl p-6 shadow-sm">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-lg font-bold text-text-primary">Your Price Alerts</h2>
                <Link to="/alerts" className="text-sm font-medium text-emerald-700 hover:underline">
                  Manage &amp; Telegram
                </Link>
              </div>
              {!user ? (
                <div className="py-8 text-center text-sm text-text-secondary">
                  <Link to="/login" className="text-emerald-700 font-semibold hover:underline">
                    Sign in
                  </Link>{' '}
                  to create email alerts for target prices.
                </div>
              ) : alerts.length === 0 ? (
                <div className="py-8 text-center text-sm text-text-secondary">
                  No alerts set yet. Open any tracked product and click{' '}
                  <strong className="text-text-primary">Set Price Alert</strong>.
                </div>
              ) : (
                <div className="space-y-4">
                  {alerts.map((item) => {
                    const p = item.product;
                    const detailUrl = `/product/${p?.slug || item.productId}`;
                    return (
                      <div
                        key={item.id}
                        className="flex items-center gap-4 p-3 hover:bg-background rounded-xl transition-colors"
                      >
                        <div className="w-16 h-16 bg-white border border-border rounded-lg p-2 flex items-center justify-center mix-blend-multiply flex-shrink-0">
                          <ProductImage
                            src={p?.image}
                            alt={p?.title || 'Tracked Product'}
                            className="w-full h-full object-contain"
                            iconClassName="w-6 h-6 text-text-secondary/40"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <Link
                            to={detailUrl}
                            className="font-semibold text-text-primary text-sm line-clamp-1 hover:text-emerald-700 transition-colors"
                          >
                            {p?.title || 'Tracked Product'}
                          </Link>
                          <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-text-secondary mb-1">
                            <span>Current: <strong className="text-text-primary">₹{(p?.currentBestPrice || 0).toLocaleString('en-IN')}</strong></span>
                            <span aria-hidden="true">•</span>
                            <span>Target:</span>
                            {editingAlertId === item.id ? (
                              <span className="inline-flex items-center gap-1">
                                <span className="text-emerald-700">₹</span>
                                <input
                                  type="number"
                                  min={1}
                                  value={editedTargetPrice}
                                  onChange={(event) => setEditedTargetPrice(event.target.value)}
                                  onKeyDown={(event) => {
                                    if (event.key === 'Enter') saveAlertTarget(item.productId, item.channels);
                                    if (event.key === 'Escape') {
                                      setEditingAlertId('');
                                      setEditedTargetPrice('');
                                    }
                                  }}
                                  aria-label={`Edit target price for ${p?.title || 'product'}`}
                                  className="w-24 rounded-md border border-emerald-200 bg-white px-2 py-1 font-semibold text-slate-900 outline-none focus:border-emerald-600"
                                />
                                <button
                                  type="button"
                                  onClick={() => saveAlertTarget(item.productId, item.channels)}
                                  disabled={editTargetMutation.isPending}
                                  title="Save target price"
                                  aria-label="Save target price"
                                  className="rounded-md p-1 text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                                >
                                  {editTargetMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingAlertId('');
                                    setEditedTargetPrice('');
                                  }}
                                  title="Cancel edit"
                                  aria-label="Cancel edit"
                                  className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1">
                                <strong className="font-bold text-emerald-700">₹{item.targetPrice.toLocaleString('en-IN')}</strong>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingAlertId(item.id);
                                    setEditedTargetPrice(String(item.targetPrice));
                                  }}
                                  title="Edit target price"
                                  aria-label="Edit target price"
                                  className="rounded-md p-1 text-slate-500 hover:bg-emerald-50 hover:text-emerald-700"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                              </span>
                            )}
                          </div>
                          {item.isActive ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                              Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-primary bg-primary/10 px-2 py-0.5 rounded-full">
                              <CheckCircle2 className="w-3 h-3" />
                              Triggered at ₹
                              {(item.lastNotifiedPrice || item.targetPrice).toLocaleString('en-IN')}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteMutation.mutate(item.id)}
                          disabled={deleteMutation.isPending}
                          className="p-2 text-text-secondary hover:text-danger hover:bg-danger/10 rounded-lg transition-colors cursor-pointer"
                          title="Delete alert"
                          aria-label="Delete alert"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {user && (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                      <Send className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900">Telegram Alerts</p>
                      <p className="text-[11px] text-slate-600">
                        {alertChannels?.telegram.connected
                          ? `Connected${alertChannels.telegram.username ? ` as @${alertChannels.telegram.username}` : ''}`
                          : alertChannels?.telegram.chatId
                            ? 'Chat saved · bot setup is still needed'
                            : 'Connect to receive price drop alerts'}
                      </p>
                    </div>
                  </div>
                  <Link
                    to="/alerts"
                    className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
                  >
                    {alertChannels?.telegram.connected ? 'Manage' : 'Connect'}
                  </Link>
                </div>
              )}
            </div>

            {/* Top Multi-Store Savings */}
            <div className="bg-surface border border-border rounded-2xl p-6 shadow-sm">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-lg font-bold text-text-primary">Top Multi-Store Savings</h2>
                <Link
                  to="/search"
                  className="text-sm font-medium text-emerald-700 hover:underline flex items-center gap-1"
                >
                  <span>Compare Prices</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
              {topMultiStoreSavings.length === 0 ? (
                <div className="py-8 text-center text-sm text-text-secondary">
                  No verified multi-store savings are available yet.{' '}
                  <Link to="/search" className="text-emerald-700 font-medium hover:underline">
                    Search for a product
                  </Link>{' '}
                  to compare current store prices.
                </div>
              ) : (
                <div className="space-y-4">
                  {topMultiStoreSavings.map((product) => {
                    const bestListing =
                      product.listings.find(
                        (listing) =>
                          listing.inStock &&
                          listing.store === product.currentBestStore &&
                          listing.price === product.currentBestPrice
                      ) ||
                      [...product.listings].filter((listing) => listing.inStock).sort((a, b) => a.price - b.price)[0];
                    const productDetailUrl = `/product/${product.slug || product.id}`;
                    return (
                      <div key={product.id} className="flex items-center gap-3 rounded-xl p-3 transition-colors hover:bg-slate-50">
                        <Link
                          to={productDetailUrl}
                          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5"
                        >
                          <ProductImage
                            src={product.image}
                            alt={product.title}
                            className="h-full w-full object-contain"
                            iconClassName="h-6 w-6 text-slate-300"
                          />
                        </Link>
                        <div className="min-w-0 flex-1">
                          <Link
                            to={productDetailUrl}
                            className="block truncate text-sm font-semibold text-slate-900 hover:text-emerald-700"
                          >
                            {product.title}
                          </Link>
                          <p className="mt-1 truncate text-xs text-slate-600">
                            {product.currentBestStore} ₹{product.currentBestPrice.toLocaleString('en-IN')}
                            {' vs '}
                            {product.multiStoreSavings.comparedStore} ₹{product.multiStoreSavings.comparedPrice.toLocaleString('en-IN')}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1.5">
                          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                            Save ₹{product.multiStoreSavings.amount.toLocaleString('en-IN')}
                          </span>
                          <a
                            href={bestListing?.affiliateUrl || bestListing?.url || productDetailUrl}
                            target={bestListing ? '_blank' : undefined}
                            rel={bestListing ? 'noopener noreferrer' : undefined}
                            className="text-xs font-semibold text-emerald-700 hover:underline"
                          >
                            View Deal
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Saved Wishlist Preview */}
          {user && (
            <div className="bg-surface border border-border rounded-2xl p-6 shadow-sm">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2">
                  <Heart className="w-5 h-5 text-emerald-700" />
                  <h2 className="text-lg font-bold text-text-primary">Saved Wishlist</h2>
                </div>
                <Link
                  to="/wishlist"
                  className="text-sm font-medium text-emerald-700 hover:underline flex items-center gap-1"
                >
                  <span>View All ({summary?.wishlistCount || 0})</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
              {wishlistItems.length === 0 ? (
                <p className="text-sm text-text-secondary text-center py-6">
                  No saved items yet. Tap the heart icon on any tracked product to save it here.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {wishlistItems.slice(0, 6).map((item) => (
                    <Link
                      key={item.id}
                      to={`/product/${item.slug || item.productId}`}
                      className="flex items-center gap-3 p-3 rounded-xl border border-border hover:border-emerald-300 hover:bg-background/50 transition-all group"
                    >
                      <div className="w-14 h-14 bg-white border border-border rounded-lg p-1.5 flex items-center justify-center mix-blend-multiply flex-shrink-0">
                        <ProductImage
                          src={item.image}
                          alt={item.title}
                          className="w-full h-full object-contain"
                          iconClassName="w-5 h-5 text-text-secondary/40"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-text-primary line-clamp-1 group-hover:text-emerald-700 transition-colors">
                          {item.title}
                        </p>
                        <p className="text-xs font-bold text-text-primary mt-0.5">
                          ₹{item.currentBestPrice.toLocaleString('en-IN')}
                          <span className="font-normal text-text-secondary ml-1.5">
                            on {item.currentBestStore || 'Store'}
                          </span>
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
