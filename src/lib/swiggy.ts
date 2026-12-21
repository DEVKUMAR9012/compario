import { api } from './api'

const config = { headers: { 'X-Compario-Food': '1' }, timeout: 30000 }
const base = '/food/swiggy'
const stateKey = 'compario.swiggy.state'
export const callbackPath = base + '/callback'
export const channelName = 'compario.swiggy.status'
export type SwiggyAddress = { id: string; label: string }
export type SwiggyCart = {
  name: string
  area?: string
  total: number
  dishes: { name: string; qty: number; extras: string[] }[]
}

export const swiggy = {
  status: () => api.get<{ connected: boolean; expiresAt?: number }>(base + '/status', config).then(r => r.data),
  disconnect: () => api.delete(base + '/session', config),
  addresses: () => api.post<{ addresses: SwiggyAddress[] }>(base + '/checkout', {}, config).then(r => r.data.addresses),
  cart: (addressId: string) => api.post<{ cart: SwiggyCart | null }>(base + '/checkout', { addressId }, config).then(r => r.data.cart),
}

export async function connectSwiggy() {
  const popup = window.matchMedia('(min-width: 768px)').matches
    ? window.open('about:blank', '_blank', 'popup,width=480,height=720') : null
  try {
    if (popup) {
      popup.opener = null
      popup.document.body.textContent = 'Opening Swiggy approval…'
    }
    const { data } = await api.post<{ url: string; state: string }>(base + '/start', {}, config)
    const target = new URL(data.url)
    if (target.origin !== 'https://mcp.swiggy.com' || target.pathname !== '/auth/authorize' ||
        !data.state || target.searchParams.get('state') !== data.state) throw Error('Invalid sign-in URL')
    const tab = popup || window
    if (tab.closed) throw Error('Window closed')
    tab.sessionStorage.setItem(stateKey, data.state)
    tab.sessionStorage.setItem(stateKey + '.popup', popup ? 'yes' : 'no')
    tab.location.replace(target.href)
  } catch (error) {
    popup?.close()
    throw error
  }
}

export async function finishSwiggy(params: URLSearchParams) {
  const state = params.get('state')
  const code = params.get('code')
  const expected = sessionStorage.getItem(stateKey)
  const popup = sessionStorage.getItem(stateKey + '.popup') === 'yes'
  sessionStorage.removeItem(stateKey + '.popup')
  sessionStorage.removeItem(stateKey)
  if (!state || state !== expected || !code || params.has('error')) throw Error('Cancelled')
  await api.post(base + '/finish', { state, code }, config)
  if ('BroadcastChannel' in window) {
    const channel = new BroadcastChannel(channelName)
    channel.postMessage('refresh')
    channel.close()
  }
  return popup
}
