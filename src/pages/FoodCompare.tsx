import '../components/food-motion.css';
import { useFoodComparison } from './food/useFoodComparison';
import { FoodSky, AnimatedWords, ScooterRoad } from '../components/FoodMotion';
import {
  UtensilsCrossed,
  Puzzle,
  ChevronUp,
  ChevronDown,
  Navigation,
  Loader2,
  Sparkles,
  Search,
  MapPin,
  CheckCircle2,
  TrendingDown,
  Star,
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
    setCoords, geoLoading, geoError, locationBannerDismissed, setLocationBannerDismissed,
    submittedSearch, setSubmittedSearch, setSelectedRestaurant, nearbyQuery, restaurants,
    activeRestaurant, compareNearbyQuery, platformsQuery, handleUseGps, handleSearchSubmit,
    sortedCards, lowestVerifiedOffer, extensionCarts, useExtensionCarts,
    setUseExtensionCarts, breakdownRef, showExtensionGuide, setShowExtensionGuide,
    prefillDishFromSnippet,
  } = model;
  return (
    <div className="space-y-6 pb-20">
      {/* Top Hero: Location + Craving Search */}
      <section className="relative isolate overflow-hidden rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 shadow-sm">
        <FoodSky />
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
          <div>
            <div className="fm-pop inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold mb-2.5">
              <UtensilsCrossed className="w-3.5 h-3.5" />
              <span>Compario Food Price Intelligence</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 tracking-tight">
              <AnimatedWords text="Compare Nearby Hotels & Restaurants Across Swiggy, Zomato & Magicpin" />
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-1 max-w-3xl">
              Side-by-side platform prices, cheapest deal highlights, and shareable customer checkout breakdown.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowExtensionGuide((v) => !v)}
            className="inline-flex items-center gap-2 self-start lg:self-center rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors cursor-pointer shrink-0"
          >
            <Puzzle className="w-4 h-4" />
            <span>Auto-Sync Swiggy / Zomato Carts</span>
            {showExtensionGuide ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Location Permission Banner */}
        {!coords && !locationBannerDismissed && (
          <div className="mb-4 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-white to-emerald-50/70 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-emerald-100 p-2 text-emerald-700 shrink-0">
                <Navigation className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs sm:text-sm font-bold text-slate-900">
                  Allow Location for Exact Nearby Restaurants &amp; Hotels
                </p>
                <p className="text-xs text-slate-600">
                  Auto-detect your street, sort by distance (km), and find the cheapest platform around you.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleUseGps}
                disabled={geoLoading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-60"
              >
                {geoLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Navigation className="w-3.5 h-3.5" />}
                <span>Use My Location</span>
              </button>
              <button
                type="button"
                onClick={() => setLocationBannerDismissed(true)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Skip
              </button>
            </div>
          </div>
        )}

        {showExtensionGuide && (
          <div className="mb-5 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs text-slate-700 space-y-2">
            <p className="font-bold text-emerald-900 text-sm flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-700" />
              Auto-Read Live Swiggy &amp; Zomato Carts (Just Like BuyHatke)
            </p>
            <p>
              Install the included Chrome Extension (<a href="/downloads/compario-extension.zip" download="compario-extension.zip" className="font-semibold text-emerald-800 underline">Download compario-extension.zip</a> or load unpacked <code className="bg-white px-1.5 py-0.5 rounded border border-emerald-200">C:\Compario\extension</code> in <code className="bg-white px-1.5 py-0.5 rounded border border-emerald-200">chrome://extensions</code>) to auto-read dish prices, GST &amp; delivery fees from your open Zomato/Swiggy tabs right here.
            </p>
          </div>
        )}

        <form onSubmit={handleSearchSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={dishInput}
              onChange={(e) => setDishInput(e.target.value)}
              placeholder="Search dish or restaurant (e.g. Biryani, Pizza, Dosa)..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm text-slate-900 focus:bg-white focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 outline-none"
            />
          </div>

          <div className="md:col-span-4 relative">
            <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={areaInput}
              onChange={(e) => {
                setAreaInput(e.target.value);
                if (e.target.value.trim()) setCoords(null);
              }}
              placeholder="Area or city (e.g. Sector 18 Noida)"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm text-slate-900 focus:bg-white focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 outline-none"
            />
          </div>

          <div className="md:col-span-3 flex gap-2">
            <button
              type="button"
              onClick={handleUseGps}
              disabled={geoLoading}
              title="Detect GPS location"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:border-emerald-400 text-xs font-semibold text-slate-700 transition-colors cursor-pointer shrink-0 disabled:opacity-60"
            >
              {geoLoading ? <Loader2 className="w-4 h-4 animate-spin text-emerald-700" /> : <Navigation className="w-4 h-4 text-emerald-700" />}
              <span>GPS</span>
            </button>

            <button
              type="submit"
              disabled={nearbyQuery.isFetching}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-60"
            >
              {nearbyQuery.isFetching ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Searching…</span>
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  <span>Find Deals</span>
                </>
              )}
            </button>
          </div>
        </form>

        {geoError && <p className="mt-2 text-xs text-red-600 font-medium">{geoError}</p>}

        {/* Quick Craving Pills + Venue Type + Areas */}
        <div className="mt-4 flex flex-col gap-2.5 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
              Cravings:
            </span>
            <button
              type="button"
              onClick={() => {
                setDishInput('');
                setSelectedRestaurant(null);
                setSubmittedSearch((prev) => ({ ...prev, query: '' }));
              }}
              className={`fm-chip px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${submittedSearch.query === ''
                ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm'
                : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300'
                }`}
            >
              Everything Nearby
            </button>
            {QUICK_CRAVINGS.map((craving) => (
              <button
                key={craving}
                type="button"
                onClick={() => {
                  setDishInput(craving);
                  setSelectedRestaurant(null);
                  setSubmittedSearch((prev) => ({ ...prev, query: craving }));
                }}
                className={`fm-chip px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${submittedSearch.query.toLowerCase() === craving.toLowerCase()
                  ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300 hover:text-emerald-800'
                  }`}
              >
                {craving}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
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
        </div>
        <ScooterRoad rideKey={rideKey} />
      </section>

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

      {/* Summary + Sort Bar (Screenshot Top Strip) */}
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

        <div className="flex flex-wrap items-center gap-1 rounded-full border border-slate-200 bg-slate-100/80 p-1 self-start md:self-auto shrink-0">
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
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${active
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-950'
                  }`}
              >
                <Icon className="w-3.5 h-3.5" />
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

      {/* Detailed Breakdown + Customer Deal Card + Exact Cart Comparator */}
      <section
        id="breakdown-panel"
        ref={breakdownRef}
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pt-2"
      >
        {/* Left: Live Platform Breakdown & BuyHatke Verdict */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-3xl p-6 shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                Selected Breakdown
              </span>
              <h2 className="text-lg font-bold text-slate-950">
                {activeRestaurant ? activeRestaurant.name : 'Select a Restaurant Above'}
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

          {!activeRestaurant ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Click <strong>Compare breakdown</strong> on any restaurant card above to inspect its full platform breakdown.
            </p>
          ) : platformsQuery.isLoading ? (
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
        </div>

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
