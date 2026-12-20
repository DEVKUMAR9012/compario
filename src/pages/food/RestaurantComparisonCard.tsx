import type { useFoodComparison } from './useFoodComparison';
import type { useNearbyFoodSearch } from './useNearbyFoodSearch';
import {
  Sparkles,
  Building2,
  UtensilsCrossed,
  Star,
  Heart,
  ExternalLink,
} from 'lucide-react';
import { formatInr, PLATFORM_META } from './foodDisplay';
import { CountUp } from '../../components/FoodMotion';

export function RestaurantComparisonCard({
  savedVenueIds, toggleSaveVenue, activeRestaurant, compareNearbyQuery,
  lowestVerifiedOffer, handleOpenBreakdown, rest, compared, cardIdx,
}: Pick<ReturnType<typeof useFoodComparison>,
  'savedVenueIds' | 'toggleSaveVenue' | 'activeRestaurant' | 'compareNearbyQuery' | 'lowestVerifiedOffer' | 'handleOpenBreakdown'
> & ReturnType<typeof useNearbyFoodSearch>['sortedCards'][number] & { cardIdx: number }) {
  const cc = compared?.cardComparison;
  const isOverallCheapest =
    Boolean(lowestVerifiedOffer) &&
    cc?.cheapestPrice === lowestVerifiedOffer?.price &&
    rest.name === lowestVerifiedOffer?.restaurant;
  const isSaved = savedVenueIds.includes(rest.id);
  const isActive = activeRestaurant?.id === rest.id;
  const hasComparedRow = Boolean(compared);
  const isScanningThisCard = compareNearbyQuery.isLoading && !compared && cardIdx < 8;

  return (
    <article
      style={{ '--i': Math.min(cardIdx, 10) } as React.CSSProperties}
      className={`fm-card relative flex flex-col justify-between rounded-2xl border bg-white p-3 sm:p-5 shadow-sm transition-all ${isActive
        ? 'border-emerald-500 ring-2 ring-emerald-500/15 shadow-md'
        : 'border-slate-200 hover:border-emerald-300 hover:shadow-md'
        }`}
    >
      {(isOverallCheapest || (cc?.savingsAmount || 0) > 0) && (
        <span className="fm-wob absolute -top-2.5 left-4 inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-sm">
          <Sparkles className="w-3 h-3" />
          {isOverallCheapest ? 'Cheapest Nearby' : `Save ${formatInr(cc!.savingsAmount)}`}
        </span>
      )}

      {/* Card Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${rest.venueKind === 'Hotel'
              ? 'bg-slate-50 border-slate-200 text-slate-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-700'
              }`}
          >
            {rest.venueKind === 'Hotel' ? (
              <Building2 className="w-6 h-6" />
            ) : (
              <UtensilsCrossed className="w-6 h-6" />
            )}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="font-bold text-base text-slate-950 truncate">{rest.name}</h3>
              {rest.venueKind === 'Hotel' && (
                <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-semibold text-indigo-800">
                  Hotel
                </span>
              )}
            </div>

            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
              {rest.rating !== null && (
                <span className="inline-flex items-center gap-1 font-bold text-amber-700">
                  <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                  {rest.rating.toFixed(1)}
                </span>
              )}
              {rest.distanceKm !== null && (
                <span>· {rest.distanceKm} km</span>
              )}
              {rest.category && (
                <span className="text-slate-500 truncate">· {rest.category}</span>
              )}
            </div>

            <p className="mt-1 text-xs font-medium text-emerald-800 truncate">
              {cc?.featuredDish
                ? `Indexed item: ${cc.featuredDish}`
                : rest.priceLevel
                  ? `Price range: ${rest.priceLevel}`
                  : rest.address}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => toggleSaveVenue(rest.id)}
          aria-label={isSaved ? 'Remove from saved' : 'Save restaurant'}
          className={`rounded-full p-2 transition-colors cursor-pointer shrink-0 ${isSaved
            ? 'fm-pop bg-rose-50 text-rose-600'
            : 'text-slate-400 hover:bg-slate-100 hover:text-rose-500'
            }`}
        >
          <Heart className={`w-4 h-4 ${isSaved ? 'fill-rose-500 text-rose-500' : ''}`} />
        </button>
      </div>

      {/* 3 Side-by-Side Platform Tiles Inside Card */}
      <div className="mt-4 grid grid-cols-3 gap-2.5">
        {(['Swiggy', 'Zomato', 'Magicpin'] as const).map((platName) => {
          const slot = cc?.prices?.[platName];
          const meta = PLATFORM_META[platName];
          const fallbackUrl = rest.platformSearchUrls?.[platName] || '#';
          const targetUrl = slot?.url || fallbackUrl;
          const isCheapestSlot =
            Boolean(slot?.price) &&
            cc?.cheapestPlatform === platName &&
            (cc?.savingsAmount || 0) > 0;

          return (
            <a
              key={platName}
              href={targetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`group rounded-xl border px-1 py-2.5 sm:px-2.5 text-center transition-all flex flex-col justify-between min-h-[76px] ${isCheapestSlot
                ? 'fm-glow border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500/20'
                : 'border-slate-200 bg-slate-50/60 hover:border-emerald-300 hover:bg-white'
                }`}
            >
              <div className="flex flex-wrap items-center justify-center gap-1">
                <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
                <span className="text-[11px] font-semibold text-slate-700">{meta.badgeText}</span>
                <ExternalLink className="w-2.5 h-2.5 text-slate-400 group-hover:text-emerald-700" />
              </div>

              {isScanningThisCard ? (
                <div className="mt-2 h-4 w-12 mx-auto rounded bg-slate-200 animate-pulse" />
              ) : slot?.price ? (
                <div className="mt-1">
                  <p
                    className={`text-base font-bold tabular-nums leading-tight ${isCheapestSlot ? 'text-emerald-800' : 'text-slate-950'
                      }`}
                  >
                    <CountUp value={slot.price} />
                  </p>
                  <p className="text-[9px] font-semibold uppercase tracking-wide mt-0.5 text-emerald-700">
                    {isCheapestSlot
                      ? 'CHEAPEST'
                      : slot.label || (cc?.basis === 'cost_for_two' ? 'for two' : 'indexed')}
                  </p>
                </div>
              ) : hasComparedRow && slot?.rating ? (
                <div className="mt-1">
                  <p className="text-xs font-bold text-amber-700">
                    {slot.rating.toFixed(1)}★
                  </p>
                  <p className="text-[10px] font-medium text-emerald-700">Check ₹ ↗</p>
                </div>
              ) : (
                <div className="mt-1.5">
                  <p className="text-[11px] font-semibold text-emerald-700 group-hover:underline">
                    Check live ↗
                  </p>
                </div>
              )}
            </a>
          );
        })}
      </div>

      {/* Card Footer */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="text-xs font-bold">
          {cc && cc.savingsAmount > 0 ? (
            <span className="text-emerald-700">
              Save {formatInr(cc.savingsAmount)} here
            </span>
          ) : cc?.cheapestPrice ? (
            <span className="text-slate-700">
              Lowest: {formatInr(cc.cheapestPrice)} on {cc.cheapestPlatform}
            </span>
          ) : (
            <span className="text-slate-500 font-medium">Open breakdown to calculate bill</span>
          )}
        </div>

        <button
          type="button"
          onClick={() => handleOpenBreakdown(rest)}
          className="rounded-xl border border-emerald-600 bg-white px-4 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-700 hover:text-white transition-colors cursor-pointer shrink-0"
        >
          Compare breakdown
        </button>
      </div>
    </article>
  );
}
