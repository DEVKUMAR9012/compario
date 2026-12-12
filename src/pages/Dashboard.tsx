import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Package,
  Bell,
  TrendingDown,
  IndianRupee,
  Trash2,
  ArrowRight,
  Heart,
  Loader2,
  LogIn,
  CheckCircle2,
  BellRing,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import ProductImage from '../components/ProductImage';
import { dedupeTrackedPriceDrops } from '../lib/catalogUtils';
import {
  deleteAlert,
  fetchMultiStoreSavings,
  fetchDashboardSummary,
  fetchPriceDrops,
} from '../lib/api';

export default function Dashboard() {
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();

  const { data: summary, isLoading: summaryLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: fetchDashboardSummary,
    enabled: Boolean(user),
  });

  const { data: publicDrops = [], isLoading: publicDropsLoading } = useQuery({
    queryKey: ['price-drops-preview'],
    queryFn: () => fetchPriceDrops(4),
    enabled: !user,
  });

  const { data: multiStoreSavings = [] } = useQuery({
    queryKey: ['multi-store-savings'],
    queryFn: () => fetchMultiStoreSavings(4),
    enabled: user
      ? !summaryLoading && (summary?.recentDrops.length || 0) === 0
      : !publicDropsLoading && publicDrops.length === 0,
  });

  const deleteMutation = useMutation({
    mutationFn: (alertId: string) => deleteAlert(alertId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['alerts'] });
    },
  });

  const rawDrops = user ? summary?.recentDrops || [] : publicDrops;
  const recentDrops = dedupeTrackedPriceDrops(rawDrops, 4);
  const dashboardPriceProducts = recentDrops.length > 0 ? recentDrops : multiStoreSavings;
  const alerts = summary?.alerts || [];
  const wishlistItems = summary?.wishlist || [];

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
                <Link to="/search" className="text-sm font-medium text-emerald-700 hover:underline">
                  Add New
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
                          <div className="text-xs text-text-secondary mb-1">
                            Current:{' '}
                            <span className="font-bold text-text-primary">
                              ₹{(p?.currentBestPrice || 0).toLocaleString('en-IN')}
                            </span>{' '}
                            • Target:{' '}
                            <span className="font-bold text-emerald-700">
                              ₹{item.targetPrice.toLocaleString('en-IN')}
                            </span>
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
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Recent Price Drops */}
            <div className="bg-surface border border-border rounded-2xl p-6 shadow-sm">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-lg font-bold text-text-primary">
                  {recentDrops.length > 0 ? 'Recent Price Drops' : 'Top Multi-Store Savings'}
                </h2>
                <Link
                  to={recentDrops.length > 0 ? '/drops' : '/search'}
                  className="text-sm font-medium text-emerald-700 hover:underline flex items-center gap-1"
                >
                  <span>{recentDrops.length > 0 ? 'View All' : 'Compare Prices'}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
              {dashboardPriceProducts.length === 0 ? (
                <div className="py-8 text-center text-sm text-text-secondary">
                  No verified multi-store savings are available yet.{' '}
                  <Link to="/search" className="text-emerald-700 font-medium hover:underline">
                    Search for a product
                  </Link>{' '}
                  to compare current store prices.
                </div>
              ) : (
                <div className="space-y-4">
                  {dashboardPriceProducts.map((product) => (
                    <Link
                      key={product.id}
                      to={`/product/${product.slug || product.id}`}
                      className="flex items-center gap-4 p-3 hover:bg-background rounded-xl transition-colors group"
                    >
                      <div className="w-16 h-16 bg-white border border-border rounded-lg p-2 flex items-center justify-center mix-blend-multiply flex-shrink-0">
                        <ProductImage
                          src={product.image}
                          alt={product.title}
                          className="w-full h-full object-contain"
                          iconClassName="w-6 h-6 text-text-secondary/40"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <span className="text-xs font-semibold text-text-secondary uppercase">
                          {product.brand || product.currentBestStore}
                        </span>
                        <h4 className="font-semibold text-text-primary text-sm line-clamp-1 group-hover:text-emerald-700 transition-colors">
                          {product.title}
                        </h4>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="font-bold text-text-primary">
                            ₹{product.currentBestPrice.toLocaleString('en-IN')}
                          </span>
                          {product.multiStoreSavings ? (
                            <span className="text-xs text-emerald-700">
                              ₹{product.multiStoreSavings.amount.toLocaleString('en-IN')} less than{' '}
                              {product.multiStoreSavings.comparedStore}
                            </span>
                          ) : product.avgPrice90D > product.currentBestPrice ? (
                            <span className="text-xs text-text-secondary line-through">
                              ₹{product.avgPrice90D.toLocaleString('en-IN')}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex flex-col items-end flex-shrink-0">
                        {product.multiStoreSavings ? (
                          <span className="flex items-center gap-0.5 text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded mb-1">
                            Save {product.multiStoreSavings.percentage}%
                          </span>
                        ) : product.priceDropPercentage > 0 ? (
                          <span className="flex items-center gap-0.5 text-xs font-bold text-success bg-success/10 px-2 py-0.5 rounded mb-1">
                            <TrendingDown className="w-3 h-3 stroke-[3]" /> {product.priceDropPercentage}%
                          </span>
                        ) : null}
                        <span className="text-xs text-text-secondary">
                          {product.multiStoreSavings
                            ? `Best at ${product.currentBestStore}`
                            : product.currentBestStore || 'Best'}
                        </span>
                      </div>
                    </Link>
                  ))}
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
