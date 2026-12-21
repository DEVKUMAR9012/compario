import { useState } from 'react';
import type { useFoodComparison } from './useFoodComparison';
import type { useNearbyFoodSearch } from './useNearbyFoodSearch';
import {
  Sparkles,
  MapPin,
  Building2,
  UtensilsCrossed,
  Star,
  Heart,
  ExternalLink,
} from 'lucide-react';
import { formatInr, PLATFORM_META } from './foodDisplay';
import { CountUp } from '../../components/FoodMotion';

export function RestaurantComparisonCard({
  savedVenueIds, toggleSaveVenue, activeRestaurant, compareNearbyQuery, restaurants,
  lowestVerifiedOffer, handleOpenBreakdown, rest, compared, cardIdx,
}: Pick<ReturnType<typeof useFoodComparison>,
  'savedVenueIds' | 'toggleSaveVenue' | 'activeRestaurant' | 'restaurants' | 'compareNearbyQuery' | 'lowestVerifiedOffer' | 'handleOpenBreakdown'
> & ReturnType<typeof useNearbyFoodSearch>['sortedCards'][number] & { cardIdx: number }) {
  const cc = compared?.cardComparison;
  const isOverallCheapest =
    Boolean(lowestVerifiedOffer) &&
    cc?.cheapestPrice === lowestVerifiedOffer?.price &&
    rest.id === lowestVerifiedOffer?.id;
  const [failedPhoto, setFailedPhoto] = useState('');
  const photo = rest.photoUrl && rest.photoUrl !== failedPhoto ? rest.photoUrl : null;
  const mapUrl = rest.cid && /^\d+$/.test(rest.cid)
    ? 'https://www.google.com/maps?cid=' + rest.cid
    : 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(rest.name + ' ' + rest.address);
  const distance = rest.distanceKm == null ? '' : rest.distanceKm < 0.1
    ? '<100 m' : rest.distanceKm < 1 ? Math.round(rest.distanceKm * 1000) + ' m' : rest.distanceKm.toFixed(1) + ' km';
  const isSaved = savedVenueIds.includes(rest.id);
  const isActive = activeRestaurant?.id === rest.id;
  const hasComparedRow = Boolean(compared);
  const isScanningThisCard = compareNearbyQuery.isLoading && !compared && restaurants.slice(0, 8).some(r => r.id === rest.id);

  return (
    <article
      style={{ '--i': Math.min(cardIdx, 10) } as React.CSSProperties}
      className={`fm-card group/venue relative flex min-w-0 flex-col rounded-3xl border bg-white p-3 shadow-sm transition-shadow sm:p-4 ${isActive
        ? 'border-emerald-500 ring-2 ring-emerald-500/15 shadow-md'
        : 'border-slate-200 hover:border-emerald-300 hover:shadow-md'
        }`}
    >
      <div className={`relative isolate overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-50 to-slate-100 ${photo ? 'aspect-[2.25/1] sm:aspect-[2.65/1]' : 'h-20'}`}>
        {photo ? (
          <img src={photo} alt={rest.name + ' listing'} loading={cardIdx < 2 ? 'eager' : 'lazy'}
            decoding="async" referrerPolicy="no-referrer" onError={() => setFailedPhoto(photo)}
            className="absolute inset-0 h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover/venue:scale-[1.035]" />
        ) : (
          <div className="absolute inset-0 grid place-items-center text-emerald-700/60" aria-hidden="true">
            {rest.venueKind === 'Hotel' ? <Building2 size={32} /> : <UtensilsCrossed size={32} />}
          </div>
        )}
        {photo && <div className="absolute inset-0 bg-gradient-to-t from-slate-950/45 via-transparent to-transparent" />}
        <button type="button" onClick={() => toggleSaveVenue(rest.id)} aria-pressed={isSaved}
          aria-label={(isSaved ? 'Unsave ' : 'Save ') + rest.name}
          className="absolute right-2 top-2 grid size-10 place-items-center rounded-full bg-white/95 text-slate-700 shadow-sm hover:text-rose-600">
          <Heart className={`size-5 ${isSaved ? 'fm-pop fill-rose-500 text-rose-500' : ''}`} />
        </button>
        <div className="absolute bottom-2.5 left-2.5 flex max-w-[80%] flex-wrap items-center gap-1.5">
          {rest.rating !== null && (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-950/90 px-2.5 py-1.5 text-xs font-bold tabular-nums text-white shadow-sm backdrop-blur-sm">
              <Star className="size-3.5 fill-amber-400 text-amber-400" /> {rest.rating.toFixed(1)}
              {rest.ratingCount != null && <span className="font-medium text-slate-200">({rest.ratingCount.toLocaleString('en-IN')} reviews)</span>}
            </span>
          )}
          {distance && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1.5 text-xs font-semibold tabular-nums text-slate-900 shadow-sm">
              <MapPin size={13} className="text-emerald-700" />{distance}
            </span>
          )}
        </div>
      </div>

      <div className="mb-auto px-1 pt-3">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 break-words text-lg font-bold leading-snug tracking-tight text-slate-950">{rest.name}</h3>
          <a href={mapUrl} target="_blank" rel="noopener noreferrer" aria-label={'View ' + rest.name + ' on Google Maps'}
            className="inline-flex shrink-0 items-center gap-1 py-1 text-xs font-semibold text-emerald-700 hover:underline">
            Map <ExternalLink size={13} />
          </a>
        </div>
        <p className="mt-1 text-xs font-medium text-slate-600">
          {rest.category}{rest.priceLevel && ' · ' + rest.priceLevel}
          {rest.rating == null && ' · Not yet rated'}
        </p>
        {rest.address && <p className="mt-1 truncate text-xs text-slate-500" title={rest.address}>{rest.address}</p>}
        {(cc?.featuredDish || isOverallCheapest) && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold text-emerald-800">
            {isOverallCheapest && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1"><Sparkles size={13} /> Lowest indexed price</span>}
            {cc?.featuredDish && <span className="truncate">{cc.featuredDish}</span>}
          </div>
        )}
      </div>

      {/* 3 Side-by-Side Platform Tiles Inside Card */}
      <div className="mt-4 grid grid-cols-3 gap-1.5 sm:gap-2.5">
        {(['Swiggy', 'Zomato', 'Magicpin'] as const).map((platName) => {
          const slot = cc?.prices?.[platName];
          const meta = PLATFORM_META[platName];
          const matched = slot?.urlType === 'verified_listing' && Boolean(slot.url);
          const targetUrl = matched ? slot.url : slot?.url || rest.platformSearchUrls?.[platName];
          const action = matched ? 'Open outlet' : 'Search';
          const isCheapestSlot =
            Boolean(slot?.price) &&
            cc?.cheapestPlatform === platName &&
            (cc?.savingsAmount || 0) > 0;

          return (
            <a
              key={platName}
              href={isScanningThisCard ? undefined : targetUrl}
              aria-disabled={isScanningThisCard || !targetUrl}
              aria-label={`${isScanningThisCard ? 'Checking' : action} on ${platName} for ${rest.name}, ${rest.address}`}
              title={matched ? rest.name + ' · ' + rest.address : 'Outlet unconfirmed. Search by restaurant and check the address.'}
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
                <ExternalLink className="hidden size-2.5 text-slate-400 group-hover:text-emerald-700 sm:block" />
              </div>

              {isScanningThisCard ? (
                <div className="mt-2 h-4 w-12 mx-auto rounded bg-slate-200 animate-pulse" />
              ) : !matched ? (
                <div className="mt-1">
                  <p className="text-xs font-bold text-emerald-700">Search ↗</p>
                  <p className="mt-0.5 text-[10px] text-slate-500">Check outlet</p>
                </div>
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
                    Open outlet ↗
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
            <span className="text-slate-500 font-medium">Compare your final bill</span>
          )}
        </div>

        <button
          type="button"
          onClick={() => handleOpenBreakdown(rest)}
          className="rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer shrink-0"
        >
          Compare breakdown
        </button>
      </div>
    </article>
  );
}
