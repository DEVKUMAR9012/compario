import { useRef, useState } from 'react';
import { SwiggyConnection } from './SwiggyConnection';
import { useAuth } from '../../contexts/AuthContext';
import { ExternalLink } from 'lucide-react';
import type { useFoodComparison } from './useFoodComparison';
import LogoBadge from '../../components/LogoBadge';
import { getStoreLogo } from '../../lib/logos';

const apps = [
  ['Swiggy', 'https://www.swiggy.com/'],
  ['Zomato', 'https://www.zomato.com/'],
  ['Magicpin', 'https://magicpin.in/'],
] as const;
const money = (n: number) => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });

type Props = Pick<ReturnType<typeof useFoodComparison>,
  'extensionReady' | 'extensionCarts' | 'useExtensionCarts' | 'setUseExtensionCarts' | 'comparisonResult'>

export function CheckoutSync(props: Props) {
  const { user } = useAuth();
  return <CheckoutBills key={user?.id || 'guest'} {...props} />;
}

function CheckoutBills({ extensionReady, extensionCarts, useExtensionCarts, setUseExtensionCarts, comparisonResult }: Props) {
  const [totals, setTotals] = useState<Record<string, string>>({});
  const [confirmed, setConfirmed] = useState(false);
  const manual = useRef<HTMLDetailsElement>(null);
  const bills = apps.map(([name]) => ({ name, amount: Number(totals[name]) }))
    .filter(b => Number.isFinite(b.amount) && b.amount > 0).sort((a,b) => a.amount - b.amount);
  const { cheapest, savings } = comparisonResult;
  return (
    <section id="checkout-sync" className="scroll-mt-28 rounded-3xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-slate-900">Compare checkout bills</h2>
        {extensionReady ? <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">Extension connected</span>
          : <a className="text-sm font-semibold text-emerald-700" href="/extension">Get the desktop extension</a>}
      </div>
      <SwiggyConnection onTotal={total => {
        setTotals(prev => ({ ...prev, Swiggy: String(total) }));
        setConfirmed(false);
        if (manual.current) {
          manual.current.open = true;
          manual.current.scrollIntoView({ block: 'center' });
        }
      }} />
      <p className="text-sm text-slate-600">
        Zomato and Magicpin use their own sign-in. Match the branch, dishes, extras and address.
        {extensionReady ? ' Open checkouts below to sync readable bills for 30 minutes.' : ' You can also enter totals below without signing in.'}
      </p>
      <div className="grid gap-3 md:grid-cols-3">
        {apps.map(([name,url]) => {
          const cart = extensionCarts.find(c => c.platform === name);
          return <a key={name} href={url} target="_blank" rel="noopener noreferrer"
            onClick={event => {
              if (!extensionReady || event.ctrlKey || event.metaKey || event.shiftKey) return;
              const popup = window.open('about:blank', '_blank', 'popup,width=540,height=760');
              if (!popup) return;
              popup.opener = null;
              popup.location.replace(url);
              event.preventDefault();
            }}
            className="flex min-w-0 items-center gap-3 rounded-2xl border border-slate-200 p-3 hover:border-emerald-500">
            <LogoBadge src={getStoreLogo(name)} alt="" size="sm" />
            <div className="min-w-0 flex-1">
              <strong className="text-sm">{name}</strong>
              <div className="truncate text-xs text-slate-600">{cart ? [cart.restaurantName, cart.outletArea].filter(Boolean).join(' · ') : 'Open official site'}</div>
            </div>
            {cart && <span className="text-sm font-bold text-emerald-700">{cart.finalTotal ? money(cart.finalTotal) : 'Partial'}</span>}
            <ExternalLink className="size-4 shrink-0 text-slate-500" />
          </a>;
        })}
      </div>
      {extensionCarts.length > 0 && <div aria-live="polite" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
        {!useExtensionCarts ? <button type="button" onClick={() => setUseExtensionCarts(true)}>Use synced bills</button>
          : extensionCarts.length < 2 ? 'Open one more matching checkout.'
          : !cheapest ? 'Check outlet, items, sizes, quantities and payable totals. Clear unrelated carts in the extension.'
          : savings > 0 ? <strong>{cheapest.platform} · {money(cheapest.finalTotal)} · Save {money(savings)} vs the highest bill</strong>
          : 'Matching bills have the same total.'}
      </div>}
      <details ref={manual} className="text-sm">
        <summary className="cursor-pointer font-semibold text-emerald-700">Compare final totals</summary>
        <div className="my-3 grid gap-3 sm:grid-cols-3">
          {apps.map(([name]) => <label key={name}>{name} (₹)
            <input type="number" inputMode="decimal" min="0.01" step="0.01" placeholder="To pay" value={totals[name] ?? ''}
              className="mt-1 block w-full rounded-lg border border-slate-200 p-2 text-base"
              onChange={e => { setTotals({ ...totals, [name]: e.target.value }); setConfirmed(false); }} />
          </label>)}
        </div>
        <label className="flex items-center gap-2"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
          Same outlet, items, quantities and address</label>
        {confirmed && bills.length >= 2 && <p className="mt-3 font-semibold text-emerald-700" role="status">
          {bills[0].amount === bills[bills.length-1].amount ? 'Equal totals' :
            bills.filter(b => b.amount === bills[0].amount).map(b => b.name).join(' / ') + ' · Save ' + money(bills[bills.length-1].amount - bills[0].amount)}
        </p>}
      </details>
      <a className="inline-block text-sm font-semibold text-emerald-700" href="#food-cart">View item and fee breakdown ↓</a>
    </section>
  );
}
