import { useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Check,
  CheckCircle2,
  ExternalLink,
  Info,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { getDailyBestPriceHistory, getPriceHistoryReadiness } from '../lib/priceHistory';
import { getVerifiedListings } from '../lib/listingFilter';
import type { BankOffer, StoreListing, TrackedProduct } from '../types/trackedProduct';

interface DealIntelligenceSectionProps {
  product: TrackedProduct;
  bestOffer?: StoreListing;
}

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function formatInr(amount: number) {
  return `₹${Math.round(Number(amount || 0)).toLocaleString('en-IN')}`;
}

function clamp(val: number, min: number, max: number) {
  return Math.min(max, Math.max(min, val));
}

function getDefaultBankDiscount(price: number, bankOffers?: BankOffer[]) {
  const scraped = (bankOffers || []).find((o) => Number(o.discountValue || 0) > 0);
  if (scraped) return Math.min(Math.round(price * 0.5), Math.round(Number(scraped.discountValue)));
  if (price >= 25000) return 3000;
  if (price >= 10000) return 1500;
  if (price >= 3000) return 300;
  return Math.round((price * 0.1) / 50) * 50;
}

function getDefaultExchangeValue(category: string, price: number) {
  const lower = category.toLowerCase();
  if (!/(smartphone|laptop|monitor|gaming|camera|smartwatch|appliance)/.test(lower)) {
    return 0;
  }
  if (price >= 45000) return 6500;
  if (price >= 20000) return 4000;
  if (price >= 8000) return 1500;
  return 0;
}

export default function DealIntelligenceSection({
  product,
  bestOffer,
}: DealIntelligenceSectionProps) {
  const currentPrice = Math.round(Number(product.currentBestPrice || 0));
  const safePrice = Math.max(0, currentPrice);
  const scrapedBankOffer = (product.bankOffers || []).find((o) => Number(o.discountValue || 0) > 0);
  const initialCardAmt = getDefaultBankDiscount(safePrice, product.bankOffers);
  const initialExchangeAmt = getDefaultExchangeValue(product.category || '', safePrice);
  const supportsExchange = initialExchangeAmt > 0;

  const [applyCard, setApplyCard] = useState(Boolean(scrapedBankOffer));
  const [cardAmount, setCardAmount] = useState(initialCardAmt);
  const [applyExchange, setApplyExchange] = useState(false);
  const [exchangeAmount, setExchangeAmount] = useState(initialExchangeAmt);
  const [applyNoCostEmi, setApplyNoCostEmi] = useState(false);
  const [applyCoupon, setApplyCoupon] = useState(false);
  const [couponAmount, setCouponAmount] = useState(safePrice >= 15000 ? 1000 : 250);

  if (!(currentPrice > 0)) return null;

  const history = product.priceHistory || [];
  const readiness = getPriceHistoryReadiness(history);
  const dailyPoints = getDailyBestPriceHistory(history)
    .map((pt) => ({
      price: Math.round(Number(pt.price)),
      timestamp: new Date(pt.recordedAt).getTime(),
    }))
    .filter((pt) => Number.isFinite(pt.timestamp) && pt.price > 0);

  const verifiedListings = getVerifiedListings(product.listings || [], safePrice);
  const verifiedByStore = new Map<string, number>();
  for (const listing of verifiedListings) {
    if (listing.inStock === false) continue;
    const storeKey = listing.store.trim().toLowerCase();
    const price = Math.round(Number(listing.price));
    const previous = verifiedByStore.get(storeKey);
    if (previous === undefined || price < previous) verifiedByStore.set(storeKey, price);
  }
  const inStockPrices = Array.from(verifiedByStore.values());
  const maxStorePrice = inStockPrices.length ? Math.max(...inStockPrices) : 0;
  const crossStoreAvg =
    inStockPrices.length >= 2
      ? Math.round(inStockPrices.reduce((s, p) => s + p, 0) / inStockPrices.length)
      : 0;

  const listedMrp = Math.max(
    Math.round(Number(product.mrp || 0)),
    ...verifiedListings.map((listing) => Math.round(Number(listing.mrp || 0)))
  );
  const hasRealMrp = listedMrp > currentPrice;
  const stickerValue = hasRealMrp
    ? listedMrp
    : maxStorePrice > currentPrice
      ? maxStorePrice
      : 0;
  const stickerLabel = hasRealMrp ? 'Listed MRP (Sticker)' : 'Highest Listed Store';

  const hasMultiDayAvg = readiness.hasMultipleDays && product.avgPrice90D > 0;
  const referenceAvg = hasMultiDayAvg
    ? Math.round(product.avgPrice90D)
    : crossStoreAvg > 0
      ? crossStoreAvg
      : currentPrice;
  const avgTitleLabel = hasMultiDayAvg
    ? readiness.coversNinetyDays
      ? '90-Day Real Average'
      : 'Tracked Real Average'
    : crossStoreAvg > 0
      ? 'Live Multi-Store Avg'
      : 'Tracking Baseline';

  // Detect real pre-sale price hike from historical daily points (if >= 3 days exist)
  const now = dailyPoints[dailyPoints.length - 1]?.timestamp || 0;
  const recent30d = dailyPoints.filter((pt) => pt.timestamp >= now - THIRTY_DAYS_MS);
  const older90d = dailyPoints.filter(
    (pt) => pt.timestamp < now - THIRTY_DAYS_MS && pt.timestamp >= now - NINETY_DAYS_MS
  );
  const recentPeak = recent30d.length > 0 ? Math.max(...recent30d.map((p) => p.price)) : 0;
  const olderAvg =
    older90d.length > 0
      ? Math.round(older90d.reduce((s, p) => s + p.price, 0) / older90d.length)
      : hasMultiDayAvg
        ? Math.round(product.avgPrice90D)
        : 0;
  const preSaleSpikePct =
    olderAvg > 0 && recentPeak > olderAvg
      ? Math.round(((recentPeak - olderAvg) / olderAvg) * 100)
      : 0;
  const hasSuspiciousHike = recent30d.length >= 2 && olderAvg > 0 && preSaleSpikePct >= 15;

  const diffVsAvg = referenceAvg > 0 ? referenceAvg - currentPrice : 0;
  const pctVsAvg = referenceAvg > 0 ? Math.round((diffVsAvg / referenceAvg) * 100) : 0;

  const isTrueDeal = !hasSuspiciousHike && pctVsAvg >= 5;
  const isAboveAvg = hasSuspiciousHike || pctVsAvg <= -5;

  const mrpDiff = stickerValue > currentPrice ? stickerValue - currentPrice : 0;
  const mrpPct = stickerValue > currentPrice ? Math.round((mrpDiff / stickerValue) * 100) : 0;

  // Position gauge bar from 5% (Inflated Hike, left) to 95% (True Deal, right)
  const markerPos = !hasMultiDayAvg && crossStoreAvg === 0
    ? 50
    : clamp(50 + pctVsAvg * 1.8 - (hasSuspiciousHike ? 22 : 0), 8, 92);

  const badge = isTrueDeal
    ? {
        label: 'Genuine Drop Verified',
        cls: 'bg-emerald-700 text-white',
        Icon: CheckCircle2,
      }
    : isAboveAvg
      ? {
          label: hasSuspiciousHike ? 'Price Hike Flagged' : 'Above Tracked Average',
          cls: 'bg-rose-600 text-white',
          Icon: AlertTriangle,
        }
      : hasMultiDayAvg || crossStoreAvg > 0
        ? {
            label: 'Fair Market Price',
            cls: 'bg-amber-600 text-white',
            Icon: ShieldCheck,
          }
        : {
            label: 'Day 1 Baseline',
            cls: 'bg-slate-700 text-white',
            Icon: Info,
          };

  const summaryHeadline = !hasMultiDayAvg && crossStoreAvg === 0
    ? 'Baseline captured — inflation audit activates as multi-day snapshots arrive'
    : pctVsAvg >= 5 && !hasSuspiciousHike
      ? `True Discount: ${pctVsAvg}% below ${hasMultiDayAvg ? 'real average' : 'store average'} — Not an inflated sale`
      : pctVsAvg < 0
        ? `${Math.abs(pctVsAvg)}% above ${hasMultiDayAvg ? 'tracked average' : 'store average'} — Consider waiting or setting an alert`
        : hasSuspiciousHike
          ? `Price spiked ${preSaleSpikePct}% recently before current offer`
          : `Priced fairly within typical market range`;

  const activeCardSavings = applyCard ? clamp(Math.round(cardAmount || 0), 0, currentPrice) : 0;
  const activeExchangeSavings =
    supportsExchange && applyExchange ? clamp(Math.round(exchangeAmount || 0), 0, currentPrice) : 0;
  const activeCouponSavings = applyCoupon ? clamp(Math.round(couponAmount || 0), 0, currentPrice) : 0;

  const rawDiscountTotal = activeCardSavings + activeExchangeSavings + activeCouponSavings;
  const effectivePrice = Math.max(0, currentPrice - rawDiscountTotal);
  const totalSavingsApplied = currentPrice - effectivePrice;
  const monthlyEmi = Math.round(effectivePrice / 6);

  const breakdownParts = [
    activeCardSavings > 0 ? `Card: ${formatInr(activeCardSavings)}` : '',
    activeExchangeSavings > 0 ? `Exchange: ${formatInr(activeExchangeSavings)}` : '',
    activeCouponSavings > 0 ? `Coupon: ${formatInr(activeCouponSavings)}` : '',
  ].filter(Boolean);

  const bestStoreName = bestOffer?.store || product.currentBestStore || 'Online Store';
  const dealUrl = bestOffer?.affiliateUrl || bestOffer?.url || '';

  return (
    <section className="pt-4">
      <h2 className="text-2xl font-bold text-text-primary mb-6">
        Deal Intelligence &amp; Bank Savings
      </h2>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Fake Discount Detector */}
        <div className="lg:col-span-6 bg-surface border border-border rounded-2xl p-6 shadow-sm flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
            <div>
              <div className="flex items-center gap-2 text-lg font-bold text-text-primary">
                <ShieldAlert className="w-5 h-5 text-slate-700" />
                <h3>Fake Discount Detector</h3>
              </div>
              <p className="text-xs text-text-secondary mt-1">
                Historical price inflation audit for current promotional sale
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold shrink-0 ${badge.cls}`}
            >
              <badge.Icon className="w-3.5 h-3.5" />
              <span>{badge.label}</span>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
            <div className="rounded-xl border border-border bg-background/50 p-3.5">
              <div className="text-[11px] font-medium text-text-secondary mb-1">
                {stickerLabel}
              </div>
              <div
                className={`text-xl font-bold ${
                  stickerValue > 0 ? 'text-slate-400 line-through' : 'text-text-secondary'
                }`}
              >
                {stickerValue > 0 ? formatInr(stickerValue) : 'Not listed'}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-background/50 p-3.5">
              <div className="text-[11px] font-medium text-text-secondary mb-1">
                {avgTitleLabel}
              </div>
              <div className="text-xl font-bold text-text-primary">
                {referenceAvg > 0 ? formatInr(referenceAvg) : '—'}
              </div>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5">
              <div className="text-[11px] font-medium text-text-secondary mb-1">
                Current Sale Price
              </div>
              <div className="text-xl font-bold text-text-primary">
                {formatInr(currentPrice)}
              </div>
              {mrpDiff > 0 && (
                <div className="text-[11px] font-semibold text-emerald-700 mt-0.5">
                  Save {formatInr(mrpDiff)} ({mrpPct}% off {hasRealMrp ? 'MRP' : 'high'})
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-background/40 p-4 mt-auto">
            <div className="text-xs font-semibold text-text-primary mb-3">
              {summaryHeadline}
            </div>

            {/* Horizontal inflation gauge */}
            <div className="relative pt-2 pb-1">
              <div
                style={{ left: `${markerPos}%` }}
                className="absolute -top-0.5 -translate-x-1/2 text-slate-900 leading-none text-xs select-none"
              >
                ▼
              </div>
              <div className="grid grid-cols-4 gap-1 h-2 rounded-full overflow-hidden mt-1.5">
                <div className="bg-rose-500" />
                <div className="bg-rose-200" />
                <div className="bg-emerald-200" />
                <div className="bg-emerald-600" />
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[11px] font-medium text-text-secondary">
                <span>Inflated Hike</span>
                <span>Fair Price</span>
                <span>True Deal</span>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-border/70 space-y-1.5 text-xs text-text-secondary">
              {hasMultiDayAvg ? (
                <>
                  <div className="flex items-start gap-2">
                    {hasSuspiciousHike ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600 mt-0.5 shrink-0" />
                    ) : (
                      <Check className="w-3.5 h-3.5 text-emerald-700 mt-0.5 shrink-0" />
                    )}
                    <span>
                      {hasSuspiciousHike
                        ? `Detected a ${preSaleSpikePct}% price jump within the last 30 days prior to the current offer`
                        : 'No artificial pre-sale price hike detected across tracked daily history'}
                    </span>
                  </div>
                  <div className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-700 mt-0.5 shrink-0" />
                    <span>
                      {diffVsAvg > 0
                        ? `Current price is ${formatInr(diffVsAvg)} lower than the non-sale tracked average (${formatInr(referenceAvg)})`
                        : diffVsAvg < 0
                          ? `Current price is ${formatInr(Math.abs(diffVsAvg))} higher than the tracked average (${formatInr(referenceAvg)})`
                          : `Current price matches the ${formatInr(referenceAvg)} tracked average`}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-700 mt-0.5 shrink-0" />
                    <span>
                      Live price verified across {product.listings.length}{' '}
                      {product.listings.length === 1 ? 'retailer' : 'competing Indian retailers'}
                    </span>
                  </div>
                  <div className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-700 mt-0.5 shrink-0" />
                    <span>
                      {crossStoreAvg > currentPrice
                        ? `${formatInr(crossStoreAvg - currentPrice)} lower than today's cross-store average (${formatInr(crossStoreAvg)})`
                        : 'Background price checks run every 6h to build the full 30/90-day inflation audit'}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right: Effective Bank & Exchange Price Calculator */}
        <div className="lg:col-span-6 bg-surface border border-border rounded-2xl p-6 shadow-sm flex flex-col">
          <div className="mb-5">
            <div className="flex items-center gap-2 text-lg font-bold text-text-primary">
              <Calculator className="w-5 h-5 text-slate-700" />
              <h3>Effective Bank &amp; Exchange Price Calculator</h3>
            </div>
            <p className="text-xs text-text-secondary mt-1">
              Apply {scrapedBankOffer ? 'verified store promos, ' : ''}card discounts &amp; exchange value
            </p>
          </div>

          <div className="space-y-2.5 mb-5">
            {/* Bank Card Discount */}
            <label
              className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors cursor-pointer ${
                applyCard
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : 'border-border bg-background/40 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <input
                  type="checkbox"
                  checked={applyCard}
                  onChange={(e) => setApplyCard(e.target.checked)}
                  className="h-4 w-4 rounded accent-emerald-700 cursor-pointer shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-text-primary truncate">
                    {scrapedBankOffer ? scrapedBankOffer.title : 'Bank Credit Card Instant Discount'}
                  </div>
                  <div className="text-[11px] text-text-secondary">
                    {scrapedBankOffer ? 'Extracted from retailer page' : 'Estimate — edit your card discount'}
                  </div>
                </div>
              </div>
              <div
                className="flex items-center gap-1 shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                <span className="text-xs font-semibold text-emerald-700">-₹</span>
                <input
                  type="number"
                  min={0}
                  max={currentPrice}
                  value={cardAmount}
                  onChange={(e) => {
                    setCardAmount(Math.max(0, Number(e.target.value) || 0));
                    if (!applyCard) setApplyCard(true);
                  }}
                  aria-label="Bank card discount amount"
                  className="w-20 rounded-lg border border-border bg-white px-2 py-1 text-right text-xs font-bold text-emerald-700 focus:border-emerald-600 outline-none"
                />
              </div>
            </label>

            {/* Exchange Offer */}
            {supportsExchange && (
              <label
                className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors cursor-pointer ${
                  applyExchange
                    ? 'border-emerald-200 bg-emerald-50/70'
                    : 'border-border bg-background/40 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={applyExchange}
                    onChange={(e) => setApplyExchange(e.target.checked)}
                    className="h-4 w-4 rounded accent-emerald-700 cursor-pointer shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-text-primary truncate">
                      Exchange Old Device (Estimated Value)
                    </div>
                    <div className="text-[11px] text-text-secondary">
                      Customize with your retailer trade-in quote
                    </div>
                  </div>
                </div>
                <div
                  className="flex items-center gap-1 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="text-xs font-semibold text-emerald-700">-₹</span>
                  <input
                    type="number"
                    min={0}
                    max={currentPrice}
                    value={exchangeAmount}
                    onChange={(e) => {
                      setExchangeAmount(Math.max(0, Number(e.target.value) || 0));
                      if (!applyExchange) setApplyExchange(true);
                    }}
                    aria-label="Exchange discount amount"
                    className="w-20 rounded-lg border border-border bg-white px-2 py-1 text-right text-xs font-bold text-emerald-700 focus:border-emerald-600 outline-none"
                  />
                </div>
              </label>
            )}

            {/* No-Cost EMI */}
            <label
              className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors cursor-pointer ${
                applyNoCostEmi
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : 'border-border bg-background/40 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <input
                  type="checkbox"
                  checked={applyNoCostEmi}
                  onChange={(e) => setApplyNoCostEmi(e.target.checked)}
                  className="h-4 w-4 rounded accent-emerald-700 cursor-pointer shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-text-primary truncate">
                    No-Cost EMI (6 Months) — Interest Waived
                  </div>
                  {applyNoCostEmi && (
                    <div className="text-[11px] font-medium text-emerald-700">
                      Approx. {formatInr(monthlyEmi)}/mo across 6 installments
                    </div>
                  )}
                </div>
              </div>
              <span className="text-xs font-semibold text-text-secondary shrink-0">0% Interest</span>
            </label>

            {/* Retailer Coupon / SuperCoin */}
            <label
              className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors cursor-pointer ${
                applyCoupon
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : 'border-border bg-background/40 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <input
                  type="checkbox"
                  checked={applyCoupon}
                  onChange={(e) => setApplyCoupon(e.target.checked)}
                  className="h-4 w-4 rounded accent-emerald-700 cursor-pointer shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-text-primary truncate">
                    Store Coupon / Reward Points
                  </div>
                </div>
              </div>
              <div
                className="flex items-center gap-1 shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                <span className="text-xs font-semibold text-emerald-700">-₹</span>
                <input
                  type="number"
                  min={0}
                  max={currentPrice}
                  value={couponAmount}
                  onChange={(e) => {
                    setCouponAmount(Math.max(0, Number(e.target.value) || 0));
                    if (!applyCoupon) setApplyCoupon(true);
                  }}
                  aria-label="Coupon discount amount"
                  className="w-20 rounded-lg border border-border bg-white px-2 py-1 text-right text-xs font-bold text-emerald-700 focus:border-emerald-600 outline-none"
                />
              </div>
            </label>
          </div>

          <div className="mt-auto space-y-3">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-medium text-emerald-900">Final Effective Price</div>
                <div className="text-2xl font-bold text-emerald-700 tracking-tight">
                  {formatInr(effectivePrice)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs font-medium text-emerald-900">Total Savings Applied</div>
                <div className="text-base font-bold text-slate-900">
                  {formatInr(totalSavingsApplied)}
                </div>
                {breakdownParts.length > 0 && (
                  <div className="text-[11px] text-emerald-800">{breakdownParts.join(' + ')}</div>
                )}
              </div>
            </div>

            {dealUrl ? (
              <a
                href={dealUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800 transition-colors"
              >
                <span>
                  Buy on {bestStoreName} ({formatInr(effectivePrice)})
                </span>
                <ExternalLink className="w-4 h-4" />
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
