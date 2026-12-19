import type { useCompareProducts } from './useCompareProducts';
import { X, Search, Loader2, Sparkles } from 'lucide-react';
import ProductImage from '../../components/ProductImage';
import { formatInr } from './comparisonMetrics';

export function ProductPicker({
  setPickerOpen, pickerQuery, setPickerQuery, debouncedPickerQuery, addingId, pickerError,
  products, pickerTracked, pickerTrackedLoading, pickerLive, pickerLiveLoading,
  handleAddTracked, handleAddLive, pickerIsLink, handleAddLink,
}: Pick<ReturnType<typeof useCompareProducts>,
  'setPickerOpen' | 'pickerQuery' | 'setPickerQuery' | 'debouncedPickerQuery' | 'addingId' | 'pickerError' | 'products' | 'pickerTracked' | 'pickerTrackedLoading' | 'pickerLive' | 'pickerLiveLoading' | 'handleAddTracked' | 'handleAddLive' | 'pickerIsLink' | 'handleAddLink'
>) {
  return (
    <div
      className="fixed inset-0 z-[110] flex items-start justify-center bg-slate-950/35 backdrop-blur-sm px-4 pt-[10vh]"
      onClick={() => setPickerOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <h3 className="text-base font-bold text-slate-900">
            Add Product to Side-by-Side Comparison
          </h3>
          <button
            type="button"
            onClick={() => setPickerOpen(false)}
            className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-2.5 border-b border-slate-100 px-5 py-3">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={pickerQuery}
            onChange={(e) => setPickerQuery(e.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && pickerIsLink) void handleAddLink();
            }}
            placeholder="Search products or paste a store link..."
            className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 outline-none"
          />
          {(pickerTrackedLoading || pickerLiveLoading) && (
            <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
          )}
        </div>

        {pickerError && (
          <div className="mx-5 mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {pickerError}
          </div>
        )}

        {pickerIsLink ? (
          <button type="button" disabled={!!addingId} onClick={handleAddLink}
            className="m-4 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
            {addingId ? 'Checking store…' : 'Add from link'}
          </button>
        ) : (
        <div className="max-h-[360px] overflow-y-auto p-3 space-y-2">
          {(pickerTracked?.products || [])
            .filter((p) => !products.some((sel) => sel.id === p.id))
            .map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleAddTracked(p)}
                className="w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 hover:bg-slate-50 text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-10 w-10 rounded-lg border border-slate-200 bg-white p-1 flex items-center justify-center shrink-0">
                    <ProductImage
                      src={p.image}
                      alt={p.title}
                      className="h-full w-full object-contain mix-blend-multiply"
                      iconClassName="w-4 h-4 text-slate-300"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 line-clamp-1">
                      {p.title}
                    </div>
                    <div className="text-xs text-slate-500">
                      {p.currentBestStore} • {p.category}
                    </div>
                  </div>
                </div>
                <span className="text-sm font-bold text-emerald-700 shrink-0">
                  {formatInr(p.currentBestPrice)}
                </span>
              </button>
            ))}

          {debouncedPickerQuery.length >= 2 && (pickerLive?.results || []).length > 0 && (
            <div className="pt-2 border-t border-slate-100">
              <div className="px-3 pb-1.5 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                <Sparkles className="w-3 h-3" />
                <span>Live Indian Store Offers</span>
              </div>
              {pickerLive!.results.slice(0, 6).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={Boolean(addingId)}
                  onClick={() => handleAddLive(item)}
                  className="w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 hover:bg-emerald-50/50 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-10 w-10 rounded-lg border border-slate-200 bg-white p-1 flex items-center justify-center shrink-0">
                      <ProductImage
                        src={item.image}
                        alt={item.title}
                        className="h-full w-full object-contain mix-blend-multiply"
                        iconClassName="w-4 h-4 text-slate-300"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 line-clamp-1">
                        {item.title}
                      </div>
                      <div className="text-xs text-slate-500">
                        {item.store} • Track &amp; Compare
                      </div>
                    </div>
                  </div>
                  <span className="text-sm font-bold text-slate-900 shrink-0 flex items-center gap-1.5">
                    {addingId === item.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {formatInr(item.price)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
