import type { useFoodComparison } from './useFoodComparison';
import { ShareSummaryActions } from './ShareSummaryActions';
import { Trash2, Plus } from 'lucide-react';
import LogoBadge from '../../components/LogoBadge';
import { getStoreLogo } from '../../lib/logos';
import { CountUp } from '../../components/FoodMotion';
import { formatInr } from './foodDisplay';

export function FoodCartCalculatorPanel(props: Pick<ReturnType<typeof useFoodComparison>,
  'activeRestaurant' | 'extensionCarts' | 'useExtensionCarts' | 'setUseExtensionCarts' | 'copiedSummary' | 'dishRows' | 'fees' | 'comparisonResult' | 'customerSummaryText' | 'whatsappShareUrl' | 'copyCustomerSummary' | 'updateFeeField' | 'addDishRow' | 'updateDishRow' | 'removeDishRow'
>) {
  const {
    extensionCarts, useExtensionCarts, setUseExtensionCarts, dishRows, fees,
    comparisonResult, customerSummaryText, updateFeeField, addDishRow, updateDishRow,
    removeDishRow,
  } = props;
  return (
    <div className="lg:col-span-7 bg-white border border-slate-200 rounded-3xl p-6 shadow-sm space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-950">
            Customer Result Card &amp; Checkout Breakdown
          </h2>
          <p className="text-xs text-slate-500">
            Compare exact Swiggy, Zomato &amp; Magicpin totals (GST, packaging, delivery &amp; coupons) — ready to share with any customer
          </p>
        </div>
        {extensionCarts.length > 0 && (
          <button
            type="button"
            onClick={() => setUseExtensionCarts((v) => !v)}
            className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer self-start"
          >
            {useExtensionCarts ? 'Switch to Manual Calculator' : 'Use Synced Extension Carts'}
          </button>
        )}
      </div>

      {/* Shareable Customer Summary Box */}
      {customerSummaryText && (
        <ShareSummaryActions {...props} />
      )}

      {!useExtensionCarts && (
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="grid grid-cols-12 gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 px-1">
              <span className="col-span-4">Dish Name</span>
              <span className="col-span-1 text-center">Qty</span>
              <span className="col-span-2">Swiggy ₹</span>
              <span className="col-span-2">Zomato ₹</span>
              <span className="col-span-2">Magicpin ₹</span>
              <span className="col-span-1" />
            </div>
            {dishRows.map((row) => (
              <div key={row.id} className="grid grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  value={row.name}
                  onChange={(e) => updateDishRow(row.id, { name: e.target.value })}
                  placeholder="e.g. Masala Dosa"
                  className="col-span-4 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:bg-white focus:border-emerald-600 outline-none"
                />
                <input
                  type="number"
                  min={1}
                  value={row.qty}
                  onChange={(e) => updateDishRow(row.id, { qty: Math.max(1, Number(e.target.value) || 1) })}
                  className="col-span-1 px-2 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs text-center text-slate-900 focus:bg-white focus:border-emerald-600 outline-none"
                />
                <input
                  type="number"
                  min={0}
                  value={row.swiggyPrice}
                  onChange={(e) => updateDishRow(row.id, { swiggyPrice: e.target.value })}
                  placeholder="151"
                  className="col-span-2 px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:bg-white focus:border-emerald-600 outline-none"
                />
                <input
                  type="number"
                  min={0}
                  value={row.zomatoPrice}
                  onChange={(e) => updateDishRow(row.id, { zomatoPrice: e.target.value })}
                  placeholder="165"
                  className="col-span-2 px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:bg-white focus:border-emerald-600 outline-none"
                />
                <input
                  type="number"
                  min={0}
                  value={row.magicpinPrice}
                  onChange={(e) => updateDishRow(row.id, { magicpinPrice: e.target.value })}
                  placeholder="129"
                  className="col-span-2 px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:bg-white focus:border-emerald-600 outline-none"
                />
                <button
                  type="button"
                  onClick={() => removeDishRow(row.id)}
                  disabled={dishRows.length <= 1}
                  title="Remove dish"
                  className="col-span-1 flex justify-center text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={addDishRow}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 pt-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Another Dish</span>
            </button>
          </div>

          {/* Per-Platform Fees & Coupons */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-3 border-t border-slate-100">
            {(['Swiggy', 'Zomato', 'Magicpin'] as const).map((plat) => {
              const state = fees[plat];
              return (
                <div key={plat} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <LogoBadge src={getStoreLogo(plat)} alt={plat} size="sm" />
                      <span className="font-bold text-xs text-slate-900">{plat}</span>
                    </div>
                    <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={state.applyGst}
                        onChange={(e) => updateFeeField(plat, 'applyGst', e.target.checked)}
                        className="accent-emerald-700"
                      />
                      <span>5% GST</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-slate-500">Delivery ₹</span>
                      <input
                        type="number"
                        min={0}
                        value={state.deliveryFee}
                        onChange={(e) => updateFeeField(plat, 'deliveryFee', e.target.value)}
                        className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-slate-500">Packaging ₹</span>
                      <input
                        type="number"
                        min={0}
                        value={state.packagingFee}
                        onChange={(e) => updateFeeField(plat, 'packagingFee', e.target.value)}
                        className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-slate-500">Platform ₹</span>
                      <input
                        type="number"
                        min={0}
                        value={state.platformFee}
                        onChange={(e) => updateFeeField(plat, 'platformFee', e.target.value)}
                        className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-emerald-700 font-semibold">Coupon Off ₹</span>
                      <input
                        type="number"
                        min={0}
                        value={state.couponDiscount}
                        onChange={(e) => updateFeeField(plat, 'couponDiscount', e.target.value)}
                        className="w-full px-2 py-1 rounded-lg border border-emerald-200 bg-white text-xs font-semibold text-emerald-800"
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Live Final Checkout Winner + Full Fee Table */}
      {comparisonResult.carts.length > 0 ? (
        <div className="space-y-3 pt-2 border-t border-slate-100">
          {comparisonResult.cheapest && (
            <div className="rounded-2xl bg-emerald-700 text-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-emerald-100 font-semibold">
                  Lowest Total Checkout
                </p>
                <p className="text-lg font-bold">
                  {comparisonResult.cheapest.platform}: <CountUp value={comparisonResult.cheapest.finalTotal} />
                  {comparisonResult.savings > 0
                    ? ` (Save ${formatInr(comparisonResult.savings)} · ${comparisonResult.savingsPercent}% less)`
                    : ''}
                </p>
              </div>
            </div>
          )}

          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Platform</th>
                  <th className="px-4 py-2.5">Dishes</th>
                  <th className="px-4 py-2.5">Fees</th>
                  <th className="px-4 py-2.5">GST</th>
                  <th className="px-4 py-2.5">Discounts</th>
                  <th className="px-4 py-2.5 text-right">Final Bill</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {comparisonResult.carts.map((cart, idx) => {
                  const isBest = idx === 0;
                  const extraFees = cart.deliveryFee + cart.packagingFee + cart.platformFee;
                  const totalOff = cart.couponDiscount + cart.bankDiscount;
                  return (
                    <tr key={`${cart.platform}-${idx}`} className={isBest ? 'bg-emerald-50/40' : ''}>
                      <td className="px-4 py-2.5 font-bold text-slate-900 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <LogoBadge src={getStoreLogo(cart.platform)} alt={cart.platform} size="sm" />
                          <span>{cart.platform}</span>
                          {isBest && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                              CHEAPEST
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">{formatInr(cart.itemSubtotal)}</td>
                      <td className="px-4 py-2.5 text-slate-500">+{formatInr(extraFees)}</td>
                      <td className="px-4 py-2.5 text-slate-500">+{formatInr(cart.gstAmount)}</td>
                      <td className="px-4 py-2.5 text-emerald-700 font-semibold">
                        {totalOff > 0 ? `-${formatInr(totalOff)}` : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold text-sm text-slate-950">
                        <CountUp value={cart.finalTotal} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-4 text-center text-xs text-slate-500">
          Enter dish prices above (or click any indexed <strong>+ Compare</strong> dish price on the left) to compute exact Swiggy vs Zomato vs Magicpin final bills.
        </div>
      )}
    </div>
  );
}
