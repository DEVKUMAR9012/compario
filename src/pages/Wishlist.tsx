import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Heart, Loader2, LogIn, Package, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { fetchWishlist, toggleWishlist } from '../lib/api';

export default function Wishlist() {
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['wishlist'],
    queryFn: fetchWishlist,
    enabled: Boolean(user),
  });

  const removeMutation = useMutation({
    mutationFn: (productId: string) => toggleWishlist(productId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wishlist'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  if (authLoading) {
    return (
      <div className="flex items-center justify-center py-24 text-text-secondary gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-emerald-700" />
        <span>Loading...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="bg-surface border border-border rounded-2xl p-12 text-center flex flex-col items-center max-w-lg mx-auto my-12">
        <Heart className="w-12 h-12 text-emerald-700/40 mb-4" />
        <h1 className="text-2xl font-bold text-text-primary mb-2">Sign in to view your Wishlist</h1>
        <p className="text-sm text-text-secondary mb-6">
          Save products you are watching and compare their lowest prices across stores anytime.
        </p>
        <Link
          to="/login"
          className="inline-flex items-center gap-2 px-6 py-3 bg-emerald-700 text-white font-semibold rounded-xl text-sm hover:bg-emerald-800 transition-colors"
        >
          <LogIn className="w-4 h-4" />
          <span>Sign in</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col space-y-8 pb-20">
      <div className="mb-2">
        <h1 className="text-3xl font-bold text-text-primary mb-2">Wishlist</h1>
        <p className="text-text-secondary">
          Track your saved products and monitor live prices across stores.
        </p>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-20 text-text-secondary gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-700" />
          <span>Loading your saved products...</span>
        </div>
      ) : items.length === 0 ? (
        <div className="bg-surface border border-border rounded-2xl p-12 text-center flex flex-col items-center">
          <Heart className="w-12 h-12 text-text-secondary/40 mb-4" />
          <h2 className="text-lg font-bold text-text-primary mb-2">Your wishlist is empty</h2>
          <p className="text-sm text-text-secondary max-w-md mb-6">
            Click the heart icon on any tracked product to keep it here for quick price monitoring.
          </p>
          <Link
            to="/search"
            className="px-6 py-2.5 bg-emerald-700 text-white font-semibold rounded-xl text-sm hover:bg-emerald-800 transition-colors"
          >
            Explore Products
          </Link>
        </div>
      ) : (
        <div className="w-full bg-surface border border-border rounded-2xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-background text-text-secondary uppercase text-xs font-semibold">
                <tr>
                  <th className="px-6 py-4 rounded-tl-2xl">Product</th>
                  <th className="px-6 py-4">Best Price</th>
                  <th className="px-6 py-4 hidden sm:table-cell">90D Avg</th>
                  <th className="px-6 py-4 hidden md:table-cell">Best Store</th>
                  <th className="px-6 py-4 text-right rounded-tr-2xl">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((item) => {
                  const detailUrl = `/product/${item.slug || item.productId}`;
                  return (
                    <tr key={item.id} className="hover:bg-background/50 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-4">
                          <div className="h-12 w-12 flex-shrink-0 bg-white border border-border rounded-lg p-1 flex items-center justify-center mix-blend-multiply">
                            {item.image ? (
                              <img
                                src={item.image}
                                alt={item.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-contain"
                              />
                            ) : (
                              <Package className="w-5 h-5 text-text-secondary/50" />
                            )}
                          </div>
                          <Link
                            to={detailUrl}
                            className="font-semibold text-text-primary hover:text-emerald-700 transition-colors line-clamp-2"
                          >
                            {item.title || 'Tracked Product'}
                          </Link>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className="font-bold text-text-primary text-base">
                          ₹{item.currentBestPrice.toLocaleString('en-IN')}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap hidden sm:table-cell text-text-secondary">
                        ₹{item.avgPrice90D.toLocaleString('en-IN')}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap hidden md:table-cell">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-800">
                          {item.currentBestStore || 'Store'} ({item.listingsCount})
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Link
                            to={detailUrl}
                            className="p-2 text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors"
                            title="Compare Prices"
                          >
                            <ExternalLink className="w-5 h-5" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => removeMutation.mutate(item.productId)}
                            disabled={removeMutation.isPending}
                            className="p-2 text-text-secondary hover:text-danger hover:bg-danger/10 rounded-lg transition-colors cursor-pointer"
                            title="Remove from Wishlist"
                          >
                            <Trash2 className="w-5 h-5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
