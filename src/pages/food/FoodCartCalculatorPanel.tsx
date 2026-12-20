import type { useFoodComparison } from './useFoodComparison';
import { ShareSummaryActions } from './ShareSummaryActions';
import { Trash2, Plus } from 'lucide-react';
import LogoBadge from '../../components/LogoBadge';
import { getStoreLogo } from '../../lib/logos';
import { CountUp } from '../../components/FoodMotion';
import { formatInr } from './foodDisplay';

// Native number inputs change the bill when a focused field receives a wheel event.
function AmountInput({ value, onChange }: { value: string; onChange: (amount: string) => void }) {
  return (
    <input type="text" inputMode="decimal" value={value} placeholder="—" className="dish-field"
      onChange={event => {
        const amount = event.target.value.trim().replace(/^₹\s*/, '');
        if (/^\d{0,8}(?:\.\d{0,2})?$/.test(amount)) onChange(amount);
      }}
    />
  );
}

export function FoodCartCalculatorPanel(props: Pick<ReturnType<typeof useFoodComparison>,
  'activeRestaurant' | 'extensionCarts' | 'useExtensionCarts' | 'setUseExtensionCarts' | 'copiedSummary' | 'dishRows' | 'fees' | 'comparisonResult' | 'customerSummaryText' | 'whatsappShareUrl' | 'copyCustomerSummary' | 'updateFeeField' | 'addDishRow' | 'updateDishRow' | 'removeDishRow'
>) {
  const {
    extensionCarts, useExtensionCarts, setUseExtensionCarts, dishRows, fees,
    comparisonResult, customerSummaryText, updateFeeField, addDishRow, updateDishRow,
    removeDishRow,
  } = props;
  return (
    <div id="food-cart" className={`min-w-0 scroll-mt-24 bg-white border border-slate-200 rounded-3xl p-4 sm:p-6 shadow-sm space-y-5 ${props.activeRestaurant ? 'xl:col-span-7' : 'xl:col-span-full'}`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-950">
            Compare checkout totals
          </h2>
          <p className="text-xs text-slate-500">
            {useExtensionCarts ? 'Check that each cart has the same dishes and quantities.' : 'Enter each dish’s price on every app you want to compare. Add fees and discounts from checkout.'}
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
          <div className="space-y-3">
            {dishRows.map((row, index) => (
              <fieldset key={row.id} className="grid min-w-0 grid-cols-3 gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-[2fr_64px_1fr_1fr_1fr_36px] sm:items-end sm:border-0 sm:p-0">
                <legend className="sr-only">Dish {index + 1}</legend>
                <label className="col-span-2 min-w-0 text-xs font-medium text-slate-600 sm:col-span-1">
                  Dish name
                  <input type="text" value={row.name} onChange={e => updateDishRow(row.id, { name: e.target.value })}
                    placeholder="Masala dosa" className="dish-field" />
                </label>
                <label className="min-w-0 text-xs font-medium text-slate-600">
                  Qty
                  <input type="number" min={1} inputMode="numeric" onWheel={event => event.currentTarget.blur()} value={row.qty} onChange={e => updateDishRow(row.id, { qty: Math.max(1, Math.round(Number(e.target.value) || 1)) })}
                    className="dish-field" />
                </label>
                {([['Swiggy', 'swiggyPrice'], ['Zomato', 'zomatoPrice'], ['Magicpin', 'magicpinPrice']] as const).map(([platform, field]) => (
                  <label key={field} className="min-w-0 text-[11px] font-medium text-slate-600">
                    {platform} ₹
                    <AmountInput value={row[field]} onChange={value => updateDishRow(row.id, { [field]: value })} />
                  </label>
                ))}
                <button type="button" disabled={dishRows.length <= 1} onClick={() => removeDishRow(row.id)}
                  aria-label={'Remove dish ' + (index + 1)}
                  className="col-span-3 flex h-10 items-center justify-center gap-2 rounded-lg text-xs text-slate-500 hover:bg-rose-50 hover:text-rose-700 disabled:invisible max-sm:disabled:hidden sm:col-span-1">
                  <Trash2 className="size-4" /><span className="sm:hidden">Remove dish</span>
                </button>
              </fieldset>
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
          <details className="group border-t border-slate-100 pt-4">
            <summary className="cursor-pointer text-sm font-semibold text-slate-800">Delivery fees, GST &amp; discounts</summary>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-3">
            {(['Swiggy', 'Zomato', 'Magicpin'] as const).map((plat) => {
              const state = fees[plat];
              return (
                <div key={plat} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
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
                    {([
                      ['deliveryFee', 'Delivery'], ['packagingFee', 'Packaging'],
                      ['platformFee', 'Platform'], ['couponDiscount', 'Coupon off'],
                    ] as const).map(([field, label]) => (
                      <label key={field} className="min-w-0 text-[11px] text-slate-600">
                        {label} ₹
                        <AmountInput value={state[field]} onChange={value => updateFeeField(plat, field, value)} />
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          </details>
        </div>
      )}

      {/* Live Final Checkout Winner + Full Fee Table */}
      {comparisonResult.carts.length > 0 ? (
        <div className="space-y-3 pt-2 border-t border-slate-100">
          {!comparisonResult.cheapest && useExtensionCarts && (
            <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
              To verify savings, sync the same restaurant, dishes and quantities with a payable total on each app.
            </p>
          )}
          {comparisonResult.cheapest && (
            <div className="rounded-2xl bg-emerald-700 text-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-emerald-100 font-semibold">
                  {comparisonResult.carts.length > 1 ? 'Lowest checkout total' : 'One complete cart · Add another to compare'}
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

          <div className="food-bills rounded-2xl border border-slate-200">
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
                  const isBest = idx === 0 && comparisonResult.savings > 0;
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
                      <td data-label="Dishes" className="px-4 py-2.5 text-slate-700">{formatInr(cart.itemSubtotal)}</td>
                      <td data-label="Fees" className="px-4 py-2.5 text-slate-500">+{formatInr(extraFees)}</td>
                      <td data-label="GST" className="px-4 py-2.5 text-slate-500">+{formatInr(cart.gstAmount)}</td>
                      <td data-label="Discounts" className="px-4 py-2.5 text-emerald-700 font-semibold">
                        {totalOff > 0 ? `-${formatInr(totalOff)}` : '—'}
                      </td>
                      <td data-label="Final bill" className="px-4 py-2.5 text-right font-bold text-sm text-slate-950">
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
          Enter a price for every dish on at least two apps to see your potential savings.
        </div>
      )}
    </div>
  );
}
