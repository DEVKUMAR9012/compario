import '../components/food-motion.css';
import { useFoodComparison } from './food/useFoodComparison';
import { FoodBowl } from './food/FoodBowl';
import {
  UtensilsCrossed,
  Puzzle,
  ChevronDown,
  Navigation,
  Loader2,
  Search,
  MapPin,
  CheckCircle2,
  TrendingDown,
  Star,
  Sparkles,
  Heart,
  ExternalLink,
} from 'lucide-react';
import { formatInr } from './food/foodDisplay';
import { extractApiError } from '../lib/api';
import { RestaurantComparisonCard } from './food/RestaurantComparisonCard';
import LogoBadge from '../components/LogoBadge';
import { getStoreLogo } from '../lib/logos';
import { FoodCartCalculatorPanel } from './food/FoodCartCalculatorPanel';

const QUICK_AREAS = [
  'Connaught Place, New Delhi',
  'Sector 18, Noida',
  'Indiranagar, Bengaluru',
  'Bandra West, Mumbai',
  'FC Road, Pune',
];

const QUICK_CRAVINGS = ['Biryani', 'Pizza', 'Burger', 'Dosa', 'Noodles', 'Dessert'];

export default function FoodCompare() {
  const model = useFoodComparison();
  const {
    dishInput, setDishInput, areaInput, setAreaInput, setVenueType, sortMode,
    setSortMode, showAllPlaces, setShowAllPlaces, savedVenueIds, rideKey, coords,
    setCoords, geoLoading, geoError,
    submittedSearch, setSubmittedSearch, setSelectedRestaurant, nearbyQuery, restaurants,
    activeRestaurant, compareNearbyQuery, platformsQuery, handleUseGps, handleSearchSubmit,
    sortedCards, lowestVerifiedOffer, extensionCarts, useExtensionCarts,
    setUseExtensionCarts, breakdownRef,
    prefillDishFromSnippet,
  } = model;
  const hasArea = Boolean(submittedSearch.area || submittedSearch.lat !== null);
  return (
    <div className="food-page mx-auto max-w-[1160px] space-y-5 pb-16">
      <section className="relative isolate rounded-3xl border border-emerald-100 bg-gradient-to-br from-[#f3fbf8] to-[#def8ed] p-4 sm:p-7 lg:p-9">
        <FoodBowl key={rideKey} />
        <div className="relative mb-5 sm:mb-7">
          <div className="mb-3 inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.15em] text-emerald-800">
            <UtensilsCrossed className="size-4" /> Compario Food
          </div>
          <h1 className="max-w-[70%] text-[clamp(1.7rem,5.2vw,3.3rem)] font-bold leading-[1.08] tracking-[-.05em] text-[#0b132b]">
            One craving. <span className="block text-emerald-700 lg:inline">Best price.</span>
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 min-[400px]:max-w-[65%] sm:text-base">
            Compare nearby restaurants on Swiggy, Zomato and Magicpin.
          </p>
        </div>
        <form onSubmit={handleSearchSubmit} className="relative grid gap-1.5 rounded-2xl border border-emerald-900/10 bg-white p-2 shadow-[0_8px_28px_-10px_#064e3b35] md:grid-cols-[1.1fr_1fr_auto]">
          <label className="flex min-w-0 items-center gap-2 rounded-xl px-3 focus-within:ring-2 focus-within:ring-emerald-600">
            <Search className="size-5 shrink-0 text-slate-400" />
            <input type="search" aria-label="Dish or restaurant" value={dishInput}
              onChange={e => setDishInput(e.target.value)} placeholder="Dish or restaurant"
              className="h-12 min-w-0 flex-1 bg-transparent text-base text-slate-900 outline-none" />
          </label>
          <div className="flex min-w-0 items-center gap-2 border-t border-slate-200 pl-3 pr-1 focus-within:rounded-xl focus-within:ring-2 focus-within:ring-emerald-600 md:border-l md:border-t-0">
            <MapPin className="size-5 shrink-0 text-emerald-700" />
            <input type="text" aria-label="Delivery area or city" required={!coords}
              value={areaInput} onChange={e => { setAreaInput(e.target.value); setCoords(null); }}
              placeholder={coords ? 'Current location' : 'Area or city'}
              className="h-12 min-w-0 flex-1 bg-transparent text-base text-slate-900 outline-none" />
            <button type="button" onClick={handleUseGps} disabled={geoLoading} aria-label="Use my location" title="Use my location"
              className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100">
              {geoLoading ? <Loader2 className="size-4 animate-spin" /> : <Navigation className="size-4" />}
            </button>
          </div>
          <button type="submit" disabled={nearbyQuery.isFetching || geoLoading}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-6 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-70">
            {nearbyQuery.isFetching ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
            {nearbyQuery.isFetching ? 'Searching…' : 'Find food'}
          </button>
        </form>
        {geoError && <p role="alert" className="mt-3 text-sm text-red-700">{geoError}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {['', ...QUICK_CRAVINGS].map(craving => (
            <button key={craving} type="button" aria-pressed={dishInput.toLowerCase() === craving.toLowerCase()}
              onClick={() => {
                setDishInput(craving);
                setSelectedRestaurant(null);
                setShowAllPlaces(false);
                if (areaInput.trim() || coords) setSubmittedSearch(prev => ({
                  ...prev, query: craving, area: coords ? '' : areaInput.trim(), lat: coords?.lat ?? null, lng: coords?.lng ?? null,
                }));
              }}
              className="fm-chip rounded-full border border-emerald-900/10 bg-white/80 px-3 py-2 text-xs font-medium text-slate-700 hover:border-emerald-400 aria-pressed:bg-slate-900 aria-pressed:text-white">
              {craving || 'All dishes'}
            </button>
          ))}
        </div>
        <details className="group mt-4">
          <summary className="flex w-fit cursor-pointer list-none items-center gap-1 text-xs font-semibold text-emerald-800">
            Areas &amp; venue types <ChevronDown className="size-4 group-open:rotate-180" />
          </summary>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
                Show:
              </span>
              {(
                [
                  ['all', 'All (Hotels & Restaurants)'],
                  ['restaurants', 'Restaurants & Cafes'],
                  ['hotels', 'Hotels & Dining'],
                ] as const
              ).map(([typeVal, label]) => (
                <button
                  key={typeVal}
                  type="button"
                  onClick={() => {
                    setVenueType(typeVal);
                    setSelectedRestaurant(null);
                    setSubmittedSearch((prev) => ({ ...prev, venueType: typeVal }));
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${submittedSearch.venueType === typeVal
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                    }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {QUICK_AREAS.map((area) => (
                <button
                  key={area}
                  type="button"
                  onClick={() => {
                    setCoords(null);
                    setAreaInput(area);
                    setSelectedRestaurant(null);
                    setSubmittedSearch((prev) => ({
                      ...prev,
                      area,
                      query: dishInput.trim(),
                      lat: null,
                      lng: null,
                    }));
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${submittedSearch.area === area && !coords
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300 font-semibold'
                    : 'bg-white text-slate-500 border-slate-200 hover:border-emerald-200 hover:text-slate-800'
                    }`}
                >
                  {area.split(',')[0]}
                </button>
              ))}
            </div>
          </div>
        </details>
      </section>
      <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-sm font-semibold text-emerald-700">
        <a href="#food-cart" className="hover:underline">Compare checkout totals ↓</a>
        <details className="group relative">
          <summary className="flex cursor-pointer list-none items-center gap-2">
            <Puzzle className="size-4" /> Sync browser carts <ChevronDown className="size-4 group-open:rotate-180" />
          </summary>
          <p className="mt-2 max-w-md text-sm font-normal leading-relaxed text-slate-600">
            <a href="/extension" className="font-semibold text-emerald-700 underline">Install the desktop extension</a>, then open the same order on each delivery site. Return here to compare captured bills.
          </p>
        </details>
      </div>

      {/* Extension Cart Sync Notice */}
      {extensionCarts.length > 0 && (
        <section className="rounded-2xl border border-emerald-300 bg-emerald-50/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              <span>Live Carts Synced from Extension ({extensionCarts.length} platforms)</span>
            </div>
            <p className="text-xs text-emerald-800 mt-0.5">
              {extensionCarts
                .map((c) => `${c.platform}: ${formatInr(c.finalTotal || c.itemSubtotal || 0)}`)
                .join(' · ')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setUseExtensionCarts((v) => !v)}
            className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 transition-colors cursor-pointer self-start sm:self-center"
          >
            {useExtensionCarts ? 'Using Synced Carts ✓' : 'Load Synced Carts'}
          </button>
        </section>
      )}

      {hasArea && <>
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-sm">
        <div className="text-xs sm:text-sm text-slate-700 font-medium">
          {nearbyQuery.isLoading ? (
            <span className="inline-flex items-center gap-2 text-slate-600">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
              Finding nearby hotels &amp; restaurants...
            </span>
          ) : (
            <span>
              <strong className="text-slate-950">{restaurants.length}</strong> places around{' '}
              <strong className="text-slate-950">
                {nearbyQuery.data?.area || submittedSearch.area || 'you'}
              </strong>
              {lowestVerifiedOffer ? (
                <>
                  {' · Lowest indexed: '}
                  <strong className="text-emerald-700">
                    {formatInr(lowestVerifiedOffer.price)}
                  </strong>{' '}
                  <span className="text-slate-500">({lowestVerifiedOffer.basisLabel})</span> on{' '}
                  <strong className="text-slate-900">{lowestVerifiedOffer.platform}</strong> at{' '}
                  <strong className="text-slate-900">{lowestVerifiedOffer.restaurant}</strong>
                </>
              ) : compareNearbyQuery.isLoading ? (
                <span className="text-emerald-700 font-medium">
                  {' · Scanning Swiggy, Zomato & Magicpin prices...'}
                </span>
              ) : (
                <span className="text-slate-500"> · Compare Swiggy, Zomato &amp; Magicpin below</span>
              )}
            </span>
          )}
        </div>

        <div className="flex max-w-full flex-wrap items-center gap-1 rounded-2xl bg-slate-100 p-1 self-start md:self-auto md:shrink-0">
          {(
            [
              ['best-price', 'Best price', TrendingDown],
              ['nearby', 'Nearby', MapPin],
              ['top-rated', 'Top rated', Star],
              ...(savedVenueIds.length > 0
                ? ([['saved', `Saved (${savedVenueIds.length})`, Heart]] as const)
                : []),
            ] as const
          ).map(([mode, label, Icon]) => {
            const active = sortMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => setSortMode(mode)}
                className={`inline-flex items-center gap-1 rounded-xl px-2 py-2 sm:px-3.5 text-xs font-semibold transition-all cursor-pointer ${active
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-950'
                  }`}
              >
                <Icon className="hidden size-3.5 sm:block" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2-Column Food Comparison Grid (Matching Screenshot Layout in Clean Light Emerald Theme) */}
      {nearbyQuery.isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="fm-shimmer h-56 rounded-2xl border border-slate-200 p-5"
            />
          ))}
        </div>
      ) : nearbyQuery.isError ? (
        <div className="rounded-2xl border border-red-200 bg-white p-6 text-sm text-red-700">
          {extractApiError(nearbyQuery.error, 'Could not fetch nearby hotels & restaurants.').message}
        </div>
      ) : sortedCards.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
          No matching hotels or restaurants found. Try another craving, city, or reset filters.
        </div>
      ) : (
        <section className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {sortedCards.map(({ rest, compared }, cardIdx) => (
              <RestaurantComparisonCard key={rest.id} {...model} rest={rest} compared={compared} cardIdx={cardIdx} />
            ))}
          </div>

          {restaurants.length > 8 && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setShowAllPlaces((v) => !v)}
                className="rounded-full border border-slate-200 bg-white px-5 py-2 text-xs font-semibold text-slate-700 hover:border-emerald-400 hover:text-emerald-800 transition-colors cursor-pointer shadow-sm"
              >
                {showAllPlaces
                  ? 'Show Top 8 Compared Places'
                  : `Show All ${restaurants.length} Nearby Places`}
              </button>
            </div>
          )}
        </section>
      )}

      </>}
      <section
        id="breakdown-panel"
        ref={breakdownRef}
        className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start pt-2 scroll-mt-24"
      >
        {/* Left: Live Platform Breakdown & BuyHatke Verdict */}
        {activeRestaurant && <div className="min-w-0 xl:col-span-5 bg-white border border-slate-200 rounded-3xl p-4 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                Selected Breakdown
              </span>
              <h2 className="text-lg font-bold text-slate-950">
                {activeRestaurant.name}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Live Swiggy, Zomato, Magicpin, EatSure &amp; direct site check
              </p>
            </div>
            {platformsQuery.data?.cached && (
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                Cached 30m
              </span>
            )}
          </div>

          {platformsQuery.isLoading ? (
            <div className="py-10 text-center">
              <Loader2 className="w-7 h-7 animate-spin text-emerald-700 mx-auto mb-2" />
              <p className="text-xs text-slate-500">
                Checking Swiggy, Zomato, Magicpin &amp; EatSure for {activeRestaurant.name}...
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {platformsQuery.data?.verdict && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs">
                  <div className="flex items-start gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-emerald-950">BuyHatke Verdict: </span>
                      <span className="text-emerald-900">{platformsQuery.data.verdict.summaryLine}</span>
                    </div>
                  </div>
                </div>
              )}

              {(platformsQuery.data?.platforms || []).map((offer) => (
                <div
                  key={offer.platform}
                  className={`rounded-2xl border p-3.5 flex flex-col gap-2.5 ${offer.urlType === 'verified_listing'
                    ? 'bg-slate-50/70 border-slate-200'
                    : 'bg-white border-dashed border-slate-200'
                    }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <LogoBadge
                        src={getStoreLogo(offer.platform, offer.url)}
                        alt={offer.platform}
                        size="sm"
                      />
                      <span className="font-bold text-sm text-slate-900">{offer.platform}</span>
                      {offer.rating !== null && (
                        <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-amber-700">
                          <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                          {offer.rating.toFixed(1)}
                        </span>
                      )}
                      {offer.costForTwo !== null && (
                        <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                          {formatInr(offer.costForTwo)} for 2
                        </span>
                      )}
                    </div>

                    <a
                      href={offer.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold transition-colors shrink-0"
                    >
                      <span>{offer.urlType === 'verified_listing' ? 'Open' : 'Search'}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  {offer.dishMentions && offer.dishMentions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {offer.dishMentions.map((dm, i) => (
                        <button
                          key={`${dm.dish}-${i}`}
                          type="button"
                          onClick={() => prefillDishFromSnippet(offer.platform, dm.dish, dm.price)}
                          title="Click to compare in checkout calculator"
                          className="inline-flex items-center gap-1 text-[11px] bg-white border border-slate-200 hover:border-emerald-400 rounded-md px-2 py-0.5 text-slate-800 cursor-pointer"
                        >
                          <span>{dm.dish}:</span>
                          <strong>{formatInr(dm.price)}</strong>
                          {(offer.platform === 'Zomato' || offer.platform === 'Swiggy' || offer.platform === 'Magicpin') && (
                            <span className="text-[10px] font-semibold text-emerald-700">+ Compare</span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>}

        {/* Right: Customer Result Card & Final Checkout Cart Calculator */}
        <FoodCartCalculatorPanel {...model} />
      </section>

      {/* Overall Area Platform Leaderboard (Below Breakdown) */}
      {compareNearbyQuery.data && compareNearbyQuery.data.checkedCount > 0 && (
        <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-950">
                Overall Platform Scorecard Around {nearbyQuery.data?.area || submittedSearch.area || 'You'}
              </h2>
              <p className="text-xs text-slate-500">
                {compareNearbyQuery.data.recommendedPlatform
                  ? `Winner: ${compareNearbyQuery.data.recommendedPlatform.platform} — ${compareNearbyQuery.data.recommendedPlatform.reason}`
                  : `Aggregated across top ${compareNearbyQuery.data.checkedCount} nearby venues`}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {compareNearbyQuery.data.overallPlatforms.slice(0, 4).map((plat, idx) => (
              <div
                key={plat.platform}
                className={`rounded-2xl border p-3.5 ${idx === 0 ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200 bg-slate-50/50'
                  }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <LogoBadge src={getStoreLogo(plat.platform)} alt={plat.platform} size="sm" />
                    <span className="font-bold text-xs text-slate-900 truncate">{plat.platform}</span>
                  </div>
                  {idx === 0 && (
                    <span className="rounded-full bg-emerald-700 text-white text-[9px] font-bold px-2 py-0.5 shrink-0">
                      TOP
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs font-semibold text-slate-800">
                  {plat.avgCostForTwo
                    ? `Avg ${formatInr(plat.avgCostForTwo)} for 2`
                    : `${plat.verifiedCount}/${plat.totalChecked} indexed`}
                  {plat.avgRating !== null ? ` · ${plat.avgRating.toFixed(1)}★` : ''}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
