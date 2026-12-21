// Only these two read operations are exposed. No arbitrary tool names,
// phone numbers, full addresses, order placement or payment payloads.
async function reply(response, id) {
  if (response.headers.get('content-type')?.includes('text/event-stream')) {
    let buffer = '';
    for await (const part of response.body.pipeThrough(new TextDecoderStream())) {
      buffer += part;
      if (buffer.length > 2_000_000) throw Error('Oversized Swiggy response');
      const events = buffer.split(/\r?\n\r?\n/);
      buffer = events.pop();
      for (const event of events) {
        const data = event.split(/\r?\n/).filter(line => line.startsWith('data:'))
          .map(line => line.slice(5).trimStart()).join('\n');
        if (!data) continue;
        const entry = JSON.parse(data);
        if (entry.id === id) return entry.result;
      }
    }
    throw Error('Missing Swiggy response');
  }
  const entry = await response.json();
  if (entry.id !== id || entry.error) throw Error('Invalid Swiggy response');
  return entry.result;
}

export async function readSwiggy(token, addressId, request = fetch) {
  const signal = AbortSignal.timeout(20000);
  const endpoint = 'https://mcp.swiggy.com/food';
  const headers = {
    Authorization: 'Bearer ' + token, 'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  async function send(method, params, id) {
    const res = await request(endpoint, {
      method: 'POST', headers: { ...headers }, signal, redirect: 'error',
      body: JSON.stringify({ jsonrpc: '2.0', method, params, id }),
    });
    if (!res.ok) throw Object.assign(Error('Swiggy error'), { code: res.status });
    const session = res.headers.get('mcp-session-id');
    if (session) headers['Mcp-Session-Id'] = session;
    if (id === undefined) return res.body?.cancel();
    return reply(res, id);
  }
  const info = await send('initialize', {
    protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Compario', version: '1.0.0' },
  }, 1);
  headers['MCP-Protocol-Version'] = info.protocolVersion;
  await send('notifications/initialized', {});
  const result = await send('tools/call', addressId
    ? { name: 'get_food_cart', arguments: { addressId } }
    : { name: 'get_addresses', arguments: {} }, 2);
  const envelope = result?.structuredContent;
  if (!envelope || result.isError || envelope.success === false) throw Error('Unavailable cart');
  const payload = envelope.success === true ? envelope.data : envelope;
  if (!addressId) {
    const addresses = payload.addresses || payload.data?.addresses;
    if (!Array.isArray(addresses)) throw Error('Unavailable addresses');
    return { addresses: addresses.map((address, i) => ({
      id: address.id, label: address.addressTag || address.addressCategory || 'Saved address ' + (i + 1),
    })) };
  }
  const cart = payload.data?.data || payload.data || payload;
  const total = cart.pricing?.to_pay;
  if (!cart.restaurant?.name || !cart.items?.length || !Number.isFinite(total) || total <= 0 ||
      cart.items.some(i => !i.name || i.in_stock === false || !Number.isSafeInteger(i.quantity) || i.quantity < 1)) {
    return { cart: null };
  }
  return { cart: {
    name: cart.restaurant.name, area: cart.restaurant.area, total,
    dishes: cart.items.map(item => ({
      name: item.name, qty: item.quantity,
      extras: [...(item.variants || []), ...(item.addons || [])]
        .map(extra => (extra.quantity > 1 ? extra.quantity + ' × ' : '') + (extra.name || 'Customisation')),
    })),
  } };
}
