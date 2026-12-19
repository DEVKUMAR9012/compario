import type { useSearchResults } from './useSearchResults';
import { ELECTRONICS_CATEGORY, OTHER_CATEGORIES, MOBILITY_CATEGORIES, ELECTRONICS_CATEGORIES } from '../../data/categories';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export function SearchCategories({
  categoryParam, categoryScrollerRef, canScrollCategoriesLeft, canScrollCategoriesRight,
  catalogStats, handleCategorySelect, categoryCounts, electronicsCount, isElectronicsScope,
  scrollCategories,
}: Pick<ReturnType<typeof useSearchResults>,
  'categoryParam' | 'categoryScrollerRef' | 'canScrollCategoriesLeft' | 'canScrollCategoriesRight' | 'catalogStats' | 'handleCategorySelect' | 'categoryCounts' | 'electronicsCount' | 'isElectronicsScope' | 'scrollCategories'
>) {
  return (
    <div className="relative mb-6 space-y-2.5">
      <div className="relative">
        <div ref={categoryScrollerRef} className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
          <button
            onClick={() => handleCategorySelect('all')}
            className={`px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all cursor-pointer ${categoryParam === 'all'
              ? 'bg-emerald-700 text-white shadow-sm'
              : 'bg-surface border border-border text-text-secondary hover:text-text-primary hover:border-emerald-300'
              }`}
          >
            All Categories ({catalogStats.total})
          </button>
          <button
            onClick={() => handleCategorySelect('electronics')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all cursor-pointer ${isElectronicsScope
              ? 'bg-emerald-700 text-white shadow-sm'
              : 'bg-surface border border-border text-text-secondary hover:text-text-primary hover:border-emerald-300'
              }`}
          >
            <ELECTRONICS_CATEGORY.icon className="w-4 h-4" />
            <span>
              Electronics ({electronicsCount})
            </span>
          </button>
          {[...OTHER_CATEGORIES, ...MOBILITY_CATEGORIES].map((cat) => (
            <button
              key={cat.id}
              onClick={() => handleCategorySelect(cat.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all cursor-pointer ${categoryParam === cat.id
                ? 'bg-emerald-700 text-white shadow-sm'
                : 'bg-surface border border-border text-text-secondary hover:text-text-primary hover:border-emerald-300'
                }`}
            >
              <cat.icon className="w-4 h-4" />
              <span>
                {cat.name} ({categoryCounts[cat.id] || 0})
              </span>
            </button>
          ))}
        </div>
        {canScrollCategoriesLeft && (
          <button
            type="button"
            aria-label="Scroll categories left"
            onClick={() => scrollCategories(-1)}
            className="absolute left-0 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-white/95 text-slate-700 shadow-sm transition-colors hover:text-emerald-700"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        )}
        {canScrollCategoriesRight && (
          <button
            type="button"
            aria-label="Scroll categories right"
            onClick={() => scrollCategories(1)}
            className="absolute right-0 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-white/95 text-slate-700 shadow-sm transition-colors hover:text-emerald-700"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        )}
      </div>

      {isElectronicsScope && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-2.5">
          <button
            type="button"
            onClick={() => handleCategorySelect('electronics')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              categoryParam === 'electronics'
                ? 'bg-emerald-700 text-white shadow-sm'
                : 'bg-white border border-emerald-200 text-emerald-900 hover:bg-emerald-100'
            }`}
          >
            All Electronics ({electronicsCount})
          </button>
          {ELECTRONICS_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => handleCategorySelect(cat.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                categoryParam === cat.id
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-700 hover:border-emerald-300 hover:text-emerald-800'
              }`}
            >
              <cat.icon className="h-3.5 w-3.5" />
              <span>
                {cat.name} ({categoryCounts[cat.id] || 0})
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
