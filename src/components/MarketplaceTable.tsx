import { CheckCircle2, ExternalLink, MessageCircle } from 'lucide-react';
import LogoBadge from './LogoBadge';
import { getStoreLogo } from '../lib/logos';
import { getVerifiedListings } from '../lib/listingFilter';
import type { StoreListing } from '../types/trackedProduct';

function formatCheckedAt(iso: string | null) {
  if (!iso) return 'Recently';
  const checkedAt = new Date(iso);
  if (!Number.isFinite(checkedAt.getTime())) return 'Recently';
  return checkedAt.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

interface MarketplaceTableProps {
  stores: StoreListing[];
  bestPrice?: number;
  productTitle?: string;
  productUrl?: string;
}

export default function MarketplaceTable({
  stores,
  bestPrice,
  productTitle = 'This product',
  productUrl,
}: MarketplaceTableProps) {
  const sorted = getVerifiedListings(stores || [], bestPrice).sort(
    (a, b) => Number(a.inStock === false) - Number(b.inStock === false) || a.price - b.price
  );

  if (sorted.length === 0) {
    return (
      <div className="w-full bg-surface border border-border rounded-2xl p-8 text-center text-sm text-text-secondary">
        No store listings found yet. Use &ldquo;Compare Across Stores&rdquo; or add a store link below.
      </div>
    );
  }

  const verifiedOffers = sorted.filter((offer) => offer.inStock !== false);
  const lowestInStock = verifiedOffers[0]?.price ?? 0;
  const highestListingPrice = verifiedOffers.length
    ? Math.max(...verifiedOffers.map((offer) => offer.price))
    : 0;
  const bestOffer = verifiedOffers[0];
  const comparioUrl = productUrl || (typeof window !== 'undefined' ? window.location.href : '');

  return (
    <div className="w-full bg-surface border border-border rounded-2xl overflow-hidden shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-background text-text-secondary uppercase text-xs font-semibold">
            <tr>
              <th className="px-6 py-4 rounded-tl-2xl">Store</th>
              <th className="px-6 py-4">Price</th>
              <th className="px-6 py-4 hidden sm:table-cell">Savings</th>
              <th className="px-6 py-4 hidden md:table-cell">Seller</th>
              <th className="px-6 py-4 hidden md:table-cell">Availability</th>
              <th className="px-6 py-4 hidden lg:table-cell">Checked</th>
              <th className="px-6 py-4 text-right rounded-tr-2xl">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {sorted.map((offer, idx) => {
              const isBest = offer.inStock !== false && offer.price === lowestInStock;
              const savings =
                offer.inStock !== false
                  ? Math.max(0, Math.round(highestListingPrice - offer.price))
                  : 0;
              const logo = getStoreLogo(offer.store, offer.url);
              const dealLink = offer.affiliateUrl || offer.url;
              const shareMessage = [
                `${productTitle}: ₹${offer.price.toLocaleString('en-IN')} at ${offer.store}.`,
                offer.inStock === false
                  ? 'This listing is currently out of stock.'
                  : isBest
                    ? 'This is the best verified in-stock price.'
                    : bestOffer
                      ? `Best verified price is ₹${lowestInStock.toLocaleString('en-IN')} at ${bestOffer.store}; save ₹${Math.max(0, Math.round(offer.price - lowestInStock)).toLocaleString('en-IN')} there.`
                      : 'No other in-stock offer is currently verified.',
                comparioUrl ? `Compare on Compario: ${comparioUrl}` : 'Compare prices on Compario.',
              ].join(' ');
              const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareMessage)}`;
              return (
                <tr
                  key={offer.id || offer.canonicalUrl || offer.url || `${offer.store}-${idx}`}
                  className={`hover:bg-background/50 transition-colors ${
                    isBest ? 'bg-emerald-500/[0.04]' : ''
                  }`}
                >
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center gap-3">
                      <LogoBadge src={logo} alt={offer.store} size="uniform" />
                      <span className="font-medium text-text-primary text-sm">{offer.store}</span>
                      {isBest && (
                        <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 uppercase tracking-wide">
                          Best Price
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-baseline gap-2">
                      <span className="font-bold text-text-primary text-base">
                        ₹{offer.price.toLocaleString('en-IN')}
                      </span>
                      {offer.mrp && offer.mrp > offer.price && (
                        <span className="text-xs text-text-secondary line-through">
                          ₹{offer.mrp.toLocaleString('en-IN')}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap hidden sm:table-cell">
                    {savings > 0 ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-emerald-50 text-emerald-700">
                        Save ₹{savings.toLocaleString('en-IN')}
                      </span>
                    ) : (
                      <span className="text-xs text-text-secondary">—</span>
                    )}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-text-secondary hidden md:table-cell">
                    {offer.seller || offer.store}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap hidden md:table-cell">
                    {offer.inStock ? (
                      <div className="flex items-center gap-1.5 text-success">
                        <CheckCircle2 className="w-4 h-4" />
                        <span className="font-medium text-xs">In Stock</span>
                      </div>
                    ) : (
                      <span className="text-text-secondary text-xs">Out of stock</span>
                    )}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-text-secondary text-xs hidden lg:table-cell">
                    {formatCheckedAt(offer.lastCheckedAt)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right">
                    <div className="inline-flex items-center justify-end gap-2">
                      <a
                        href={whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Share ${productTitle} on WhatsApp`}
                        title="Share on WhatsApp"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-emerald-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50 cursor-pointer"
                      >
                        <MessageCircle className="h-4 w-4" />
                      </a>
                      <a
                        href={dealLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-50 text-emerald-800 hover:bg-emerald-700 hover:text-white font-medium rounded-lg transition-colors cursor-pointer"
                      >
                        <span>View Deal</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
