import { useCompareProducts } from './compare/useCompareProducts';
import { Link } from 'react-router-dom';
import {
  ChevronRight,
  Plus,
  Loader2,
  GitCompareArrows,
  X,
  ExternalLink,
} from 'lucide-react';
import ProductImage from '../components/ProductImage';
import { formatInr } from './compare/comparisonMetrics';
import LogoBadge from '../components/LogoBadge';
import { getStoreLogo } from '../lib/logos';
import { StoreComparisonPanel } from './compare/StoreComparisonPanel';
import { ComparisonMatrix } from './compare/ComparisonMatrix';
import { ProductPicker } from './compare/ProductPicker';

export default function CompareProducts() {
  const model = useCompareProducts();
  const {
    highlightDiffs, setHighlightDiffs, pickerOpen, setPickerOpen, setPickerError, products,
    isEnrichingSpecs, focusedStoreProduct, similarPeers, handleRemoveProduct,
    handleAddTracked, lowestCurrentPrice, isLoading,
  } = model;
  return (
    <div className="flex flex-col space-y-8 pb-20">
      {/* Breadcrumb */}
      <nav className="flex items-center text-sm text-text-secondary gap-2 flex-wrap">
        <Link to="/" className="hover:text-text-primary transition-colors">
          Home
        </Link>
        <ChevronRight className="w-4 h-4" />
        <span className="text-text-secondary">Compare</span>
        <ChevronRight className="w-4 h-4" />
        <span className="font-medium text-text-primary">Side-by-Side</span>
      </nav>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-text-primary mb-1.5">
            Compare Products Side-by-Side
          </h1>
          <p className="text-text-secondary">
            Compare prices, deals, and specifications across online stores.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 self-start sm:self-auto">
          <label className="inline-flex items-center gap-2.5 text-sm font-medium text-text-primary cursor-pointer select-none">
            <button
              type="button"
              role="switch"
              aria-checked={highlightDiffs}
              onClick={() => setHighlightDiffs((v) => !v)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                highlightDiffs ? 'bg-emerald-700' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  highlightDiffs ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
            <span>Highlight Differences</span>
          </label>

          {products.length < 4 && (
            <button
              type="button"
              onClick={() => {
                setPickerError('');
                setPickerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Product</span>
            </button>
          )}
        </div>
      </div>

      {isEnrichingSpecs && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs font-medium text-emerald-800">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
          <span>Fetching verified specifications &amp; MRP details...</span>
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-24 text-text-secondary gap-2">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-700" />
          <span>Loading product comparison...</span>
        </div>
      ) : products.length === 0 ? (
        <div className="bg-surface border border-border rounded-2xl p-12 text-center">
          <GitCompareArrows className="w-12 h-12 text-emerald-700/40 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-text-primary mb-1">No products selected</h2>
          <p className="text-sm text-text-secondary mb-6">
            Add 2 or 3 tracked or live Indian store products to compare prices, averages, and specs side-by-side.
          </p>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Product to Compare</span>
          </button>
        </div>
      ) : (
        <>
          {/* Product Cards Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {products.map((p) => {
              const bestListing = p.listings.find(l => l.inStock !== false);
              const dealUrl = bestListing?.affiliateUrl || bestListing?.url || '';
              const bestStore = p.currentBestStore || bestListing?.store || 'Store';
              const isOverallCheapest =
                products.length > 1 &&
                lowestCurrentPrice > 0 &&
                p.currentBestPrice === lowestCurrentPrice;

              return (
                <div
                  key={p.id}
                  className={`relative bg-surface border rounded-2xl p-5 shadow-sm flex flex-col ${
                    isOverallCheapest ? 'border-emerald-300 ring-1 ring-emerald-200' : 'border-border'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleRemoveProduct(p)}
                    aria-label={`Remove ${p.title}`}
                    className="absolute top-3.5 right-3.5 p-1 text-text-secondary hover:text-text-primary hover:bg-background rounded-lg transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>

                  <div className="flex items-start gap-4 mb-4 pr-6">
                    <Link
                      to={`/product/${p.slug || p.id}`}
                      className="h-20 w-20 rounded-xl border border-border bg-background/50 p-2 flex items-center justify-center shrink-0"
                    >
                      <ProductImage
                        src={p.image}
                        alt={p.title}
                        className="h-full w-full object-contain mix-blend-multiply"
                        iconClassName="w-8 h-8 text-text-secondary/30"
                      />
                    </Link>

                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary mb-1 truncate">
                        {p.brand ? `${p.brand} • ` : ''}
                        {p.category}
                      </div>
                      <Link
                        to={`/product/${p.slug || p.id}`}
                        className="text-base font-bold text-text-primary hover:text-emerald-700 transition-colors line-clamp-2 leading-snug"
                      >
                        {p.title}
                      </Link>
                      <div className="mt-2 text-2xl font-bold text-text-primary">
                        {p.currentBestPrice ? formatInr(p.currentBestPrice) : 'Unavailable'}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {isOverallCheapest && (
                          <span className="rounded-full bg-emerald-700 px-2.5 py-0.5 text-[10px] font-semibold text-white">
                            Best Deal
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] font-medium text-text-secondary">
                          <LogoBadge
                            src={getStoreLogo(bestStore, bestListing?.url)}
                            alt={bestStore}
                            size="sm"
                            showFallbackIcon={false}
                          />
                          <span>
                            {bestStore} • {p.currentBestPrice ? formatInr(p.currentBestPrice) : 'Unavailable'}
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>

                  {dealUrl ? (
                    <a
                      href={dealUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-auto w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors"
                    >
                      <span>View Deal</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <Link
                      to={`/product/${p.slug || p.id}`}
                      className="mt-auto w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors"
                    >
                      <span>View Details</span>
                    </Link>
                  )}
                </div>
              );
            })}
          </div>

          {/* All-Store Price Comparison for Same Product */}
          {focusedStoreProduct && (
            <StoreComparisonPanel {...model} />
          )}

          {/* Quick Add Competing Models when only 1 product is selected via Compare VS */}
          {products.length === 1 && similarPeers.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-950">
                    Want to Compare Against Another {focusedStoreProduct?.category}?
                  </h3>
                  <p className="text-xs text-slate-500">
                    Add any competing model below for side-by-side spec &amp; store comparison
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPickerError('');
                    setPickerOpen(true);
                  }}
                  className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                >
                  Search all products →
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {similarPeers.map((peer) => (
                  <button
                    key={peer.id}
                    type="button"
                    onClick={() => handleAddTracked(peer)}
                    className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-left hover:border-emerald-400 hover:bg-emerald-50/30 transition-colors cursor-pointer"
                  >
                    <div className="h-11 w-11 rounded-lg border border-slate-200 bg-white p-1 flex items-center justify-center shrink-0">
                      <ProductImage
                        src={peer.image}
                        alt={peer.title}
                        className="h-full w-full object-contain mix-blend-multiply"
                        iconClassName="w-5 h-5 text-slate-300"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900 line-clamp-1">{peer.title}</p>
                      <p className="text-xs font-bold text-emerald-700 mt-0.5">
                        {formatInr(peer.currentBestPrice)} · + VS
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Comparison Matrix */}
          <ComparisonMatrix {...model} />
        </>
      )}

      {/* Add Product Picker Modal */}
      {pickerOpen && (
        <ProductPicker {...model} />
      )}
    </div>
  );
}
