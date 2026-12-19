import type { useCompareProducts } from './useCompareProducts';
import { formatInr, formatMonthYear, parseNumericMetric } from './comparisonMetrics';
import { getVerifiedListings } from '../../lib/listingFilter';
import { getPriceHistoryReadiness } from '../../lib/priceHistory';

export function ComparisonMatrix({
  highlightDiffs, products, lowestCurrentPrice, lowestAllTimePrice, specKeys,
}: Pick<ReturnType<typeof useCompareProducts>,
  'highlightDiffs' | 'products' | 'lowestCurrentPrice' | 'lowestAllTimePrice' | 'specKeys'
>) {
  return (
    <div className="bg-surface border border-border rounded-2xl overflow-hidden shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <tbody>
            {/* PRICE & DEAL INTELLIGENCE */}
            <tr className="bg-background/80 border-b border-border">
              <td
                colSpan={products.length + 1}
                className="px-5 py-3 text-xs font-bold uppercase tracking-wider text-text-secondary"
              >
                Price &amp; Deal Intelligence
              </td>
            </tr>

            <tr className="border-b border-border">
              <td className="px-5 py-3.5 font-semibold text-text-primary w-48">
                Best Store Price
              </td>
              {products.map((p) => {
                const isBest =
                  products.length > 1 &&
                  lowestCurrentPrice > 0 &&
                  p.currentBestPrice === lowestCurrentPrice;
                return (
                  <td key={p.id} className="px-5 py-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-text-primary">
                        {p.currentBestStore || 'Store'} • {p.currentBestPrice ? formatInr(p.currentBestPrice) : 'Unavailable'}
                      </span>
                      {isBest && (
                        <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-semibold text-white">
                          Best Price
                        </span>
                      )}
                    </div>
                  </td>
                );
              })}
            </tr>

            <tr className="border-b border-border">
              <td className="px-5 py-3.5 font-semibold text-text-primary align-top">
                All Store Prices
              </td>
              {products.map((p) => {
                const storeOffers = getVerifiedListings(
                  p.listings || [],
                  p.currentBestPrice
                ).sort(
                  (a, b) =>
                    Number(a.inStock === false) - Number(b.inStock === false) ||
                    a.price - b.price
                );
                const cheapestInStock =
                  storeOffers.find((l) => l.inStock !== false)?.price ?? 0;
                return (
                  <td key={p.id} className="px-5 py-3.5 align-top">
                    {storeOffers.length === 0 ? (
                      <span className="text-xs text-text-secondary">—</span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {storeOffers.map((offer, i) => {
                          const isCheapest =
                            offer.inStock !== false && offer.price === cheapestInStock;
                          return (
                            <a
                              key={offer.id || offer.url || `${offer.store}-${i}`}
                              href={offer.affiliateUrl || offer.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs transition-colors ${
                                isCheapest
                                  ? 'border-emerald-300 bg-emerald-50 font-semibold text-emerald-800'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300'
                              }`}
                            >
                              <span>{offer.store}:</span>
                              <span className="font-bold">{formatInr(offer.price)}</span>
                            </a>
                          );
                        })}
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>

            <tr className="border-b border-border">
              <td className="px-5 py-3.5 font-semibold text-text-primary">Listed MRP</td>
              {products.map((p) => {
                const hasMrp = p.currentBestPrice > 0 && Number(p.mrp || 0) > p.currentBestPrice;
                const pctOff = hasMrp
                  ? Math.round(((Number(p.mrp) - p.currentBestPrice) / Number(p.mrp)) * 100)
                  : 0;
                return (
                  <td key={p.id} className="px-5 py-3.5 text-text-secondary">
                    {hasMrp ? (
                      <span>
                        <span className="line-through mr-2">{formatInr(Number(p.mrp))}</span>
                        <span className="text-emerald-700 font-semibold text-xs">
                          ({pctOff}% off)
                        </span>
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                );
              })}
            </tr>

            <tr className="border-b border-border">
              <td className="px-5 py-3.5 font-semibold text-text-primary">All-Time Low</td>
              {products.map((p) => {
                const readiness = getPriceHistoryReadiness(p.priceHistory || []);
                const lowVal =
                  readiness.hasMultipleDays && p.lowestPrice > 0
                    ? p.lowestPrice
                    : p.currentBestPrice;
                const lowPoint = (p.priceHistory || []).find(
                  (pt) => Number(pt.price) === Number(lowVal)
                );
                const isLowest =
                  products.length > 1 &&
                  lowestAllTimePrice > 0 &&
                  lowVal === lowestAllTimePrice;
                return (
                  <td key={p.id} className="px-5 py-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-text-primary font-medium">
                        {lowVal ? formatInr(lowVal) : '—'}{' '}
                        <span className="text-text-secondary text-xs">
                          ({formatMonthYear(lowPoint?.recordedAt || p.createdAt)})
                        </span>
                      </span>
                      {isLowest && (
                        <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-semibold text-white">
                          Lowest
                        </span>
                      )}
                    </div>
                  </td>
                );
              })}
            </tr>

            <tr className="border-b border-border">
              <td className="px-5 py-3.5 font-semibold text-text-primary">90-Day Average</td>
              {products.map((p) => {
                const readiness = getPriceHistoryReadiness(p.priceHistory || []);
                const storePrices = (p.listings || [])
                  .filter((l) => l.inStock && l.price > 0)
                  .map((l) => l.price);
                const liveAvg =
                  storePrices.length >= 2
                    ? Math.round(storePrices.reduce((s, v) => s + v, 0) / storePrices.length)
                    : 0;
                return (
                  <td key={p.id} className="px-5 py-3.5 text-text-primary">
                    {readiness.hasMultipleDays && p.avgPrice90D > 0 ? (
                      formatInr(p.avgPrice90D)
                    ) : liveAvg > 0 ? (
                      <span>
                        {formatInr(liveAvg)}{' '}
                        <span className="text-[11px] text-text-secondary">(Store avg)</span>
                      </span>
                    ) : (
                      <span className="text-xs text-text-secondary">Day 1 baseline</span>
                    )}
                  </td>
                );
              })}
            </tr>

            <tr className="border-b border-border">
              <td className="px-5 py-3.5 font-semibold text-text-primary">Deal Verdict</td>
              {products.map((p) => {
                const readiness = getPriceHistoryReadiness(p.priceHistory || []);
                if (!p.currentBestPrice || !readiness.hasMultipleDays || !(p.avgPrice90D > 0)) {
                  return (
                    <td key={p.id} className="px-5 py-3.5">
                      <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                        Monitoring Active
                      </span>
                    </td>
                  );
                }
                const diff = Math.round(p.avgPrice90D - p.currentBestPrice);
                const isBestTime =
                  (p.lowestPrice > 0 && p.currentBestPrice <= p.lowestPrice * 1.03) ||
                  p.currentBestPrice <= p.avgPrice90D * 0.9;
                const isWait = !isBestTime && p.currentBestPrice > p.avgPrice90D * 1.1;
                return (
                  <td key={p.id} className="px-5 py-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          isBestTime
                            ? 'bg-emerald-700 text-white'
                            : isWait
                              ? 'bg-rose-600 text-white'
                              : 'bg-slate-200 text-slate-800'
                        }`}
                      >
                        {isBestTime
                          ? 'Best Time to Buy'
                          : isWait
                            ? 'Wait for Drop'
                            : 'Fair Price'}
                      </span>
                      {diff > 0 && (
                        <span className="text-xs text-text-secondary">
                          {formatInr(diff)} below average
                        </span>
                      )}
                    </div>
                  </td>
                );
              })}
            </tr>

            {/* SPECIFICATIONS */}
            <tr className="bg-background/80 border-b border-border">
              <td
                colSpan={products.length + 1}
                className="px-5 py-3 text-xs font-bold uppercase tracking-wider text-text-secondary"
              >
                Specifications
              </td>
            </tr>

            {specKeys.length === 0 ? (
              <tr>
                <td
                  colSpan={products.length + 1}
                  className="px-5 py-8 text-center text-sm text-text-secondary"
                >
                  No specification breakdown recorded for these items yet.
                </td>
              </tr>
            ) : (
              specKeys.map((specKey) => {
                const values = products.map((p) => String(p.specs?.[specKey] || '').trim());
                const nonEmpty = values.filter(Boolean);
                const differs = new Set(nonEmpty.map((v) => v.toLowerCase())).size > 1;

                // Determine objective numeric Winner (higher value strictly better for RAM, Storage, Battery, Hz, Rating)
                const numericScores = values.map((v) => parseNumericMetric(specKey, v));
                const validNums = numericScores.filter((n): n is number => n !== null);
                const maxNum = validNums.length >= 2 ? Math.max(...validNums) : null;
                const minNum = validNums.length >= 2 ? Math.min(...validNums) : null;
                const hasWinner =
                  maxNum !== null &&
                  minNum !== null &&
                  maxNum > minNum &&
                  numericScores.filter((n) => n === maxNum).length === 1;

                return (
                  <tr
                    key={specKey}
                    className={`border-b border-border last:border-b-0 transition-colors ${
                      highlightDiffs && differs ? 'bg-emerald-50/30' : ''
                    }`}
                  >
                    <td className="px-5 py-3.5 font-semibold text-text-primary">
                      {specKey}
                    </td>
                    {products.map((p, idx) => {
                      const val = values[idx];
                      const isWinner = hasWinner && numericScores[idx] === maxNum;
                      return (
                        <td key={p.id} className="px-5 py-3.5 text-text-primary">
                          {val ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <span>{val}</span>
                              {isWinner && (
                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                  Winner
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-text-secondary">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
