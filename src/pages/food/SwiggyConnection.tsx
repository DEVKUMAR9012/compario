import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../../contexts/AuthContext'
import { channelName, connectSwiggy, swiggy, type SwiggyAddress, type SwiggyCart } from '../../lib/swiggy'

export function SwiggyConnection({ onTotal }: { onTotal: (total: number) => void }) {
  const { user, loading, openAuthModal } = useAuth()
  if (loading) return null
  if (!user) return (
    <button type="button" className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white" onClick={openAuthModal}>
      Sign in to Compario to manage connections
    </button>
  )
  return <SwiggyAccount key={user.id} userId={user.id} onTotal={onTotal} />
}

function SwiggyAccount({ userId, onTotal }: { userId: string; onTotal: (total: number) => void }) {
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const { data, error, refetch, isLoading } = useQuery({
    queryKey: ['swiggy-link', userId], queryFn: swiggy.status,
    retry: false, gcTime: 0, refetchOnWindowFocus: 'always',
    refetchInterval: query => query.state.data?.connected ? 60000 : false,
  })
  useEffect(() => {
    if (!('BroadcastChannel' in window)) return
    const channel = new BroadcastChannel(channelName)
    channel.onmessage = () => { setNotice(''); void refetch() }
    return () => channel.close()
  }, [refetch])
  if (isLoading) return <p role="status" className="text-sm">Checking Swiggy connection…</p>
  if (error || !data) return <p className="text-sm text-slate-600">Swiggy account linking is currently unavailable. You can still compare checkout bills below. <button type="button" onClick={() => void refetch()} className="font-semibold text-emerald-700">Retry</button></p>
  async function run(action: () => Promise<void>) {
    setBusy(true)
    setNotice('')
    try {
      await action()
    } catch {
      setNotice('Swiggy could not complete the request. Check access or use the manual calculator.')
      void refetch()
    } finally {
      setBusy(false)
    }
  }
  return <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 flex-1 basis-56">
        <strong className="text-slate-900">{data.connected ? 'Swiggy connected' : 'Connect Swiggy'}</strong>
        <p className="mt-1 text-slate-600">{data.connected
          ? 'Linked for this session. Choose a saved address to check your existing bill.'
          : 'Approve access on Swiggy’s secure screen. Compario reads address labels and your current cart only.'}</p>
      </div>
      {data.connected
        ? <button type="button" disabled={busy} onClick={() => void run(async () => {
            await swiggy.disconnect()
            await refetch()
          })} className="font-semibold text-slate-600">Disconnect</button>
        : <button type="button" disabled={busy} className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-60"
            onClick={() => void run(connectSwiggy)}>{busy ? 'Opening…' : 'Connect Swiggy'}</button>}
    </div>
    {data.connected && <CartReader key={data.expiresAt} busy={busy} run={run} onTotal={onTotal} />}
    {notice && <p role="status" className="text-amber-800">{notice}</p>}
  </div>
}

function CartReader({ busy, run, onTotal }: {
  busy: boolean
  run: (action: () => Promise<void>) => Promise<void>
  onTotal: (total: number) => void
}) {
  const [addresses, setAddresses] = useState<SwiggyAddress[]>()
  const [cart, setCart] = useState<SwiggyCart | null>()
  return <>
    <div className="flex flex-wrap items-center gap-2">
      {!addresses?.length && <button type="button" disabled={busy} className="font-semibold text-emerald-700"
        onClick={() => void run(async () => setAddresses(await swiggy.addresses()))}>Load saved addresses</button>}
      {addresses?.length === 0 && <span>No saved addresses found.</span>}
      {addresses?.map(({ id, label }, index) => <button key={id} type="button" disabled={busy}
        className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-medium hover:border-emerald-600"
        onClick={() => void run(async () => {
          setCart(undefined)
          setCart(await swiggy.cart(id))
        })}>Check bill · {label} ({index + 1})</button>)}
    </div>
    {busy && <p role="status">Checking Swiggy…</p>}
    {cart === null && <p role="status">No complete checkout for this address.</p>}
    {cart && <div className="space-y-2 rounded-xl bg-white p-3">
      <strong>{[cart.name, cart.area].filter(Boolean).join(' · ')}</strong>
      {cart.dishes.map((dish, i) => <p key={i}>{dish.qty} × {[dish.name, ...dish.extras].join(' · ')}</p>)}
      <button type="button" className="font-semibold text-emerald-700" onClick={() => onTotal(cart.total)}>
        Use ₹{cart.total.toLocaleString('en-IN')} in the bill comparison
      </button>
    </div>}
  </>
}
