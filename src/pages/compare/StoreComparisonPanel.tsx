import type { useCompareProducts } from './useCompareProducts';
import { Store, Loader2, Search, RefreshCw } from 'lucide-react';
import { formatInr } from './comparisonMetrics';
import { getVerifiedListings } from '../../lib/listingFilter';
import MarketplaceTable from '../../components/MarketplaceTable';

export function StoreComparisonPanel({
  setSelectedStoreProductId, storeScanBanner, setStoreScanBanner, products,
  focusedStoreProduct, focusedVerifiedListings, focusedCheapestOffer, focusedHighestOffer,
  focusedStoreSavings, scanStoresMutation, refreshStoresMutation,
}: Pick<ReturnType<typeof useCompareProducts>,
  'setSelectedStoreProductId' | 'storeScanBanner' | 'setStoreScanBanner' | 'products' | 'focusedStoreProduct' | 'focusedVerifiedListings' | 'focusedCheapestOffer' | 'focusedHighestOffer' | 'focusedStoreSavings' | 'scanStoresMutation' | 'refreshStoresMutation'
>) {
  if (!focusedStoreProduct) return null;
  return (
    <section className="bg-surface border border-border rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-800 mb-2">
            <Store className="w-3.5 h-3.5" />
            <span>All Store Price Comparison</span>
          </div>
          <h2 className="text-xl font-bold text-text-primary">
            {focusedStoreProduct.title} Across All Stores ({focusedVerifiedListings.length})
          </h2>
          <p className="text-xs sm:text-sm text-text-secondary mt-0.5">
            {focusedCheapestOffer && focusedHighestOffer && focusedStoreSavings > 0
              ? `Lowest on ${focusedCheapestOffer.store} (${formatInr(focusedCheapestOffer.price)}) vs ${focusedHighestOffer.store} (${formatInr(focusedHighestOffer.price)}) — Save ${formatInr(focusedStoreSavings)}`
              : focusedCheapestOffer
                ? `Best verified price: ${formatInr(focusedCheapestOffer.price)} on ${focusedCheapestOffer.store}`
                : 'Scan Indian retailers below to compare prices across stores'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setStoreScanBanner(null);
              scanStoresMutation.mutate(
                focusedStoreProduct.slug || focusedStoreProduct.id
              );
            }}
            disabled={scanStoresMutation.isPending}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-60"
          >
            {scanStoresMutation.isPending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Search className="w-3.5 h-3.5" />
            )}
            <span>
              {scanStoresMutation.isPending ? 'Scanning Stores...' : 'Scan All Stores Live'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setStoreScanBanner(null);
              refreshStoresMutation.mutate(
                focusedStoreProduct.slug || focusedStoreProduct.id
              );
            }}
            disabled={refreshStoresMutation.isPending}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:border-emerald-300 px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshStoresMutation.isPending ? 'animate-spin' : ''}`}
            />
            <span>Refresh Prices</span>
          </button>
        </div>
      </div>

      {products.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs font-medium text-text-secondary">
            Showing stores for:
          </span>
          {products.map((prod) => {
            const count = getVerifiedListings(
              prod.listings || [],
              prod.currentBestPrice
            ).length;
            const active = prod.id === focusedStoreProduct.id;
            return (
              <button
                key={prod.id}
                type="button"
                onClick={() => {
                  setStoreScanBanner(null);
                  setSelectedStoreProductId(prod.id);
                }}
                className={`rounded-full px-3 py-1 text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-background text-text-secondary border-border hover:border-emerald-300 hover:text-text-primary'
                }`}
              >
                {prod.brand ? `${prod.brand} ` : ''}
                {prod.title.slice(0, 28)}
                {prod.title.length > 28 ? '…' : ''} ({count})
              </button>
            );
          })}
        </div>
      )}

      {storeScanBanner && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            storeScanBanner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-amber-200 bg-amber-50 text-amber-800'
          }`}
        >
          {storeScanBanner.text}
        </div>
      )}

      <MarketplaceTable
        stores={focusedStoreProduct.listings || []}
        bestPrice={focusedStoreProduct.currentBestPrice}
        productTitle={focusedStoreProduct.title}
        productUrl={
          typeof window !== 'undefined'
            ? `${window.location.origin}/product/${focusedStoreProduct.slug || focusedStoreProduct.id}`
            : undefined
        }
      />
    </section>
  );
}
