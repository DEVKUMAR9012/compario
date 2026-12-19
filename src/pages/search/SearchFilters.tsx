import type { useSearchResults } from './useSearchResults';
import { SlidersHorizontal, Check } from 'lucide-react';
import { ITEMS_PER_PAGE } from './searchConfig';

export function SearchFilters({
  selectedBrands, minPrice, setMinPrice, maxPrice, setMaxPrice, selectedStores,
  hasPriceDropOnly, setHasPriceDropOnly, setVisibleCount, hasActiveFilters,
  availableBrands, availableStores, handleBrandToggle, handleStoreToggle, clearAllFilters,
}: Pick<ReturnType<typeof useSearchResults>,
  'selectedBrands' | 'minPrice' | 'setMinPrice' | 'maxPrice' | 'setMaxPrice' | 'selectedStores' | 'hasPriceDropOnly' | 'setHasPriceDropOnly' | 'setVisibleCount' | 'hasActiveFilters' | 'availableBrands' | 'availableStores' | 'handleBrandToggle' | 'handleStoreToggle' | 'clearAllFilters'
>) {
  return (
    <aside className="w-full md:w-64 flex-shrink-0">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-bold text-text-primary flex items-center gap-2">
          <SlidersHorizontal className="w-5 h-5 text-emerald-700" /> Filters
        </h2>
        {hasActiveFilters && (
          <button
            onClick={clearAllFilters}
            className="text-xs text-emerald-700 font-medium hover:underline cursor-pointer"
          >
            Clear All
          </button>
        )}
      </div>

      <div className="bg-surface border border-border rounded-2xl p-5 space-y-6 shadow-sm">
        {/* Price Drop Only Filter */}
        <div className="border-b border-border pb-5">
          <label className="flex items-center justify-between cursor-pointer group">
            <span className="text-sm font-semibold text-text-primary">Price Drops Only</span>
            <input
              type="checkbox"
              checked={hasPriceDropOnly}
              onChange={(e) => {
                setHasPriceDropOnly(e.target.checked);
                setVisibleCount(ITEMS_PER_PAGE);
              }}
              className="w-4 h-4 rounded text-emerald-700 focus:ring-emerald-600 border-border cursor-pointer"
            />
          </label>
        </div>

        {/* Price Range */}
        <div className="border-b border-border pb-5">
          <h3 className="font-semibold text-text-primary text-sm mb-3">Price Range (₹)</h3>
          <div className="flex items-center gap-2">
            <input
              type="number"
              placeholder="Min"
              value={minPrice}
              onChange={(e) => {
                setMinPrice(e.target.value);
                setVisibleCount(ITEMS_PER_PAGE);
              }}
              className="w-full bg-background border border-border rounded-lg px-3 py-1.5 text-sm focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 outline-none"
            />
            <span className="text-text-secondary text-xs">to</span>
            <input
              type="number"
              placeholder="Max"
              value={maxPrice}
              onChange={(e) => {
                setMaxPrice(e.target.value);
                setVisibleCount(ITEMS_PER_PAGE);
              }}
              className="w-full bg-background border border-border rounded-lg px-3 py-1.5 text-sm focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 outline-none"
            />
          </div>
        </div>

        {/* Brand Filter */}
        <div className="border-b border-border pb-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-text-primary text-sm">Brands</h3>
            {selectedBrands.length > 0 && (
              <span className="text-[11px] text-emerald-700 font-medium">
                ({selectedBrands.length} selected)
              </span>
            )}
          </div>
          {availableBrands.length > 0 ? (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1 no-scrollbar">
              {availableBrands.map(({ brand, count }) => {
                const isChecked = selectedBrands.includes(brand);
                return (
                  <label
                    key={brand}
                    onClick={() => handleBrandToggle(brand)}
                    className="flex items-center justify-between cursor-pointer py-1 px-1.5 rounded-lg hover:bg-background transition-colors group"
                  >
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${isChecked
                          ? 'bg-emerald-700 border-emerald-700'
                          : 'border-border group-hover:border-emerald-400 bg-background'
                          }`}
                      >
                        {isChecked && <Check className="w-3 h-3 text-white stroke-[3]" />}
                      </div>
                      <span
                        className={`text-sm ${isChecked
                          ? 'font-medium text-text-primary'
                          : 'text-text-secondary group-hover:text-text-primary'
                          }`}
                      >
                        {brand}
                      </span>
                    </div>
                    <span className="text-[11px] text-text-secondary">{count}</span>
                  </label>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-text-secondary">Brands appear as products are tracked.</p>
          )}
        </div>

        {/* Store Filter */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-text-primary text-sm">Available Stores</h3>
          </div>
          <div className="space-y-2">
            {availableStores.map(({ store, count }) => {
              const isChecked = selectedStores.includes(store);
              return (
                <label
                  key={store}
                  onClick={() => handleStoreToggle(store)}
                  className="flex items-center gap-2.5 cursor-pointer py-1 px-1.5 rounded-lg hover:bg-background transition-colors group"
                >
                  <div
                    className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${isChecked
                      ? 'bg-emerald-700 border-emerald-700'
                      : 'border-border group-hover:border-emerald-400 bg-background'
                      }`}
                  >
                    {isChecked && <Check className="w-3 h-3 text-white stroke-[3]" />}
                  </div>
                  <span
                    className={`text-sm ${isChecked
                      ? 'font-medium text-text-primary'
                      : 'text-text-secondary group-hover:text-text-primary'
                      }`}
                  >
                    {store}
                  </span>
                  <span className="ml-auto text-[11px] text-text-secondary">{count}</span>
                </label>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
}
