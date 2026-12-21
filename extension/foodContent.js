(() => {
  const ext = globalThis.chrome;
  const HOST_ID = 'compario-food-extension-root';

  function detectPlatform() {
    const h = window.location.hostname.toLowerCase();
    if (h.includes('zomato.')) return 'Zomato';
    if (h.includes('swiggy.')) return 'Swiggy';
    if (h.includes('magicpin.')) return 'Magicpin';
    if (h.includes('eatsure.')) return 'EatSure';
    return '';
  }

  function safeUrl(url) {
    try {
      const u = new URL(String(url || ''));
      return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : '#';
    } catch {
      return '#';
    }
  }

  const { readGraph, list, text, hasType, rupees, offerPrice, field } = globalThis.comparioStructuredData;

  function readFoodSchema() {
    const { nodes, resolve } = readGraph();
    const order = nodes.find(node => hasType(node, 'Order'));
    const restaurant = resolve(order?.seller) || nodes.find(node => hasType(node, 'Restaurant'));
    const menu = [];
    const cart = [];
    const seen = new Set();
    function visit(value) {
      for (const input of list(value)) {
        const node = resolve(input);
        if (!node || typeof node !== 'object' || seen.has(node) || menu.length >= 18) continue;
        seen.add(node);
        if (hasType(node, 'MenuItem')) {
          const name = text(node.name);
          const price = list(node.offers || node).map(resolve).map(offerPrice).find(n => n > 0 && n <= 50000);
          if (name && price) menu.push({ name, price, qty: 1 });
        }
        visit(node.hasMenu || node.menu);
        visit(node.hasMenuSection);
        visit(node.hasMenuItem);
      }
    }
    visit(restaurant);
    if (!menu.length) visit(nodes);
    for (const entry of list(order?.orderedItem).map(resolve)) {
      const item = resolve(entry?.orderedItem) || entry;
      const name = text(item?.name);
      const qty = Number(entry?.orderQuantity ?? 1);
      const offer = resolve(list(entry?.acceptedOffer || item?.offers || entry)[0]);
      const price = offerPrice(offer);
      if (name && Number.isSafeInteger(qty) && qty > 0 && price > 0 && price <= 50000) {
        cart.push({ name, price, qty });
      }
    }
    const location = resolve(restaurant?.address);
    const area = typeof location === 'string' ? location :
      [text(location?.streetAddress), text(location?.addressLocality)].filter(Boolean).join(', ');
    return { name: text(restaurant?.name), area, menu, cart, total: offerPrice(order) };
  }

  function extractRestaurantName() {
    const name = field(document, ['[itemtype$="/Restaurant"] [itemprop="name"]', '[data-testid="restaurant-name"]', '[data-cy="restaurant-name"]']);
    if (name) return name;
    const h1 = document.querySelector('h1');
    const h1Text = String(h1?.textContent || '').replace(/\s+/g, ' ').trim();
    if (h1Text && h1Text.length >= 2 && h1Text.length <= 80 && !/cart|checkout|order/i.test(h1Text)) {
      return h1Text;
    }

    const og = document.querySelector('meta[property="og:title"]')?.getAttribute('content') || '';
    const titleSource = og || document.title || '';
    const cleaned = titleSource
      .replace(/Order\s+Online\s+from\s+/i, '')
      .replace(/\s*[-|–].*?(Zomato|Swiggy|Magicpin|EatSure).*$/i, '')
      .replace(/,.*$/, '')
      .trim();
    return cleaned.slice(0, 70);
  }

  function readBill() {
    const lines = [];
    for (const el of document.querySelectorAll('div, p, span, li, tr, [data-testid], [data-cy]')) {
      if (el.children.length > 4) continue;
      const label = text(el.getAttribute('data-testid') || el.getAttribute('data-cy')).replace(/[-_]/g, ' ');
      const content = text(el.textContent);
      if (!content || content.length > 100) continue;
      const amounts = content.match(/(?:₹|\bRs\.?|\bINR)\s*[\d,]+(?:\.\d+)?/gi);
      if (amounts?.length !== 1) continue;
      const price = rupees(amounts[0]);
      if (price <= 50000) lines.push({ label, content, price });
    }
    return pattern => lines.find(line => pattern.test(line.label) || pattern.test(line.content))?.price;
  }

  function readDishes(selector) {
    const items = new Map();
    for (const el of document.querySelectorAll(selector)) {
      if (items.size >= 18) break;
      const content = text(el.textContent);
      if (content.length > 180 || el.children.length > 8) continue;
      const match = content.match(/^([A-Za-z][A-Za-z0-9\s&'()/-]{2,52}?)\s*(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d+)?)/i);
      const name = field(el, ['[itemprop="name"]', '[data-testid="item-name"]', '[data-testid="dish-name"]', 'h3', 'h4']) || match?.[1]?.trim();
      if (!name || /delivery|discount|coupon|free|off\b|item total|subtotal|to pay|gst|fee\b/i.test(name)) continue;
      const currency = field(el, ['[itemprop="priceCurrency"]']);
      if (currency && !/^INR$/i.test(currency)) continue;
      const price = rupees(field(el, ['[itemprop="price"]', '[data-testid="unit-price"]', '[data-testid="price"]', '[data-price]']) || match?.[2]);
      const qty = Number(field(el, ['[data-testid="quantity"]', '[itemprop="orderQuantity"]']) || 1);
      if (!price || price > 50000 || !Number.isSafeInteger(qty) || qty < 1) continue;
      const key = name.toLowerCase() + ':' + price;
      const previous = items.get(key);
      items.set(key, { name, qty: qty + (previous?.qty || 0), price });
    }
    return Array.from(items.values());
  }

  function extractLiveCartAndMenu() {
    const platform = detectPlatform();
    if (!platform) return null;

    const schema = readFoodSchema();
    const restaurantName = schema.name || extractRestaurantName();
    const bill = readBill();
    const itemTotal = bill(/^(?:item\s*total|subtotal)/i);
    const deliveryFee = bill(/delivery\s*(?:fee|partner\s*fee|charge)/i) ?? 0;
    const packagingFee = bill(/packaging|restaurant\s*charges?/i) ?? 0;
    const platformFee = bill(/platform\s*fee/i) ?? 0;
    const gstAmount = bill(/gst|taxes/i) ?? 0;
    const couponDiscount = bill(/coupon|item\s*discount|promo\s*discount|total\s*savings/i) ?? 0;
    const finalTotal = bill(/^(?:to\s*pay|grand\s*total|total\s*payable|final\s*total)/i) ?? schema.total;
    let items = schema.cart.length ? schema.cart : readDishes('[data-testid="cart-item"], [data-cy="cart-item"], [itemtype$="/OrderItem"]');
    // A checkout's own subtotal takes precedence over partial rows or a nearby menu.
    if (itemTotal != null && items.reduce((sum, i) => sum + i.price * i.qty, 0) !== itemTotal) items = [];
    const menuOnly = !items.length && itemTotal == null && !finalTotal;
    if (menuOnly) {
      items = schema.menu.length ? schema.menu : readDishes('[itemtype$="/MenuItem"], [data-testid*="menu"], [data-testid*="dish"], [data-cy="menu-item"]');
      if (!items.length) items = readDishes('[class*="item"], [class*="dish"], div');
      items = items.slice(0, 8);
    }

    const hasUsefulData = Boolean(
      restaurantName && (items.length > 0 || (finalTotal && finalTotal > 0) || (itemTotal && itemTotal > 0))
    );

    return {
      platform,
      restaurantName,
      items,
      menuOnly,
      itemSubtotal: menuOnly ? 0 : itemTotal ?? items.reduce((s, i) => s + i.price * i.qty, 0),
      deliveryFee,
      packagingFee,
      platformFee,
      gstAmount,
      couponDiscount,
      bankDiscount: 0,
      finalTotal: finalTotal || 0,
      outletArea: schema.area || field(document, ['[data-testid="restaurant-area"]', '[data-cy="restaurant-locality"]']),
      hasUsefulData,
    };
  }

  function ensureFoodRoot() {
    let host = document.getElementById(HOST_ID);
    if (!host) {
      host = document.createElement('div');
      host.id = HOST_ID;
      document.documentElement.appendChild(host);
    }
    if (!host.shadowRoot) {
      const shadow = host.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = `
        * { box-sizing: border-box; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
        .wrap { position: fixed; right: 18px; bottom: 18px; z-index: 2147483640; }
        .pill { display: inline-flex; align-items: center; gap: 8px; padding: 10px 15px; border-radius: 999px; border: 1px solid #047857; background: #0f172a; color: #ffffff; font-size: 13px; font-weight: 600; cursor: pointer; box-shadow: 0 10px 28px rgba(15,23,42,.26); }
        .pill:hover { background: #1e293b; }
        .dot { width: 9px; height: 9px; border-radius: 50%; background: #10b981; }
        .panel { width: 372px; max-width: calc(100vw - 36px); background: #ffffff; border: 1px solid #e2e8f0; border-radius: 18px; box-shadow: 0 20px 44px rgba(15,23,42,.24); overflow: hidden; color: #0f172a; }
        .hdr { display: flex; align-items: center; justify-content: space-between; padding: 12px 15px; background: #0f172a; color: #ffffff; }
        .brand { font-weight: 800; font-size: 13px; color: #6ee7b7; }
        .close { background: transparent; border: none; color: #cbd5e1; font-size: 18px; cursor: pointer; padding: 2px 6px; }
        .body { padding: 14px 15px; max-height: min(440px, 70vh); overflow-wrap: anywhere; overflow-y: auto; font-size: 12px; }
        .banner { padding: 10px 12px; border-radius: 12px; background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; font-weight: 700; margin-bottom: 10px; }
        .sub { font-size: 11px; color: #475569; margin-bottom: 10px; }
        .btnRow { display: flex; gap: 6px; margin-bottom: 10px; flex-wrap: wrap; }
        .btn { padding: 7px 11px; border-radius: 9px; border: 1px solid #047857; background: #047857; color: #ffffff; font-size: 11px; font-weight: 600; cursor: pointer; text-decoration: none; }
        .btn.alt { background: #ffffff; color: #047857; }
        .card { border: 1px solid #e2e8f0; border-radius: 11px; padding: 9px 10px; margin-bottom: 7px; background: #f8fafc; }
        .card.best { background: #ecfdf5; border-color: #6ee7b7; }
        .rowBetween { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
        .titleBold { font-weight: 700; color: #0f172a; }
        .linkBtn { font-size: 11px; font-weight: 600; color: #047857; text-decoration: none; }
      `;
      const container = document.createElement('div');
      container.className = 'wrap';
      shadow.appendChild(style);
      shadow.appendChild(container);
    }
    return host.shadowRoot.querySelector('.wrap');
  }

  let expanded = false;
  let lastPlatformsData = null;

  function renderFoodUi(cartPayload, storedState) {
    const wrap = ensureFoodRoot();
    const platform = detectPlatform();
    const comparison = storedState?.comparison;
    const carts = storedState?.carts || [];
    const webBase = storedState?.webBase || 'https://compario-nine.vercel.app';

    let pillText = `Compario Food (${platform})`;
    if (cartPayload?.menuOnly) {
      pillText = 'Compario Food · Preview menu';
    } else if (comparison?.cheapest && carts.length >= 2) {
      pillText =
        comparison.savings > 0
          ? `Compario: ${comparison.cheapest.platform} saves ₹${comparison.savings}`
          : `Compario: ${carts.length} platforms synced`;
    } else if (cartPayload?.finalTotal > 0) {
      pillText = `Compario: ${platform} ₹${cartPayload.finalTotal} captured`;
    }

    if (!expanded) {
      wrap.textContent = '';
      const btn = document.createElement('button');
      btn.className = 'pill';
      const dot = document.createElement('span');
      dot.className = 'dot';
      const span = document.createElement('span');
      span.textContent = pillText;
      btn.append(dot, span);
      btn.addEventListener('click', () => {
        expanded = true;
        renderFoodUi(cartPayload, storedState);
      });
      wrap.appendChild(btn);
      return;
    }

    wrap.textContent = '';
    const panel = document.createElement('div');
    panel.className = 'panel';

    const hdr = document.createElement('div');
    hdr.className = 'hdr';
    const brand = document.createElement('span');
    brand.className = 'brand';
    brand.textContent = 'COMPARIO FOOD COMPARE';
    const closeBtn = document.createElement('button');
    closeBtn.className = 'close';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => {
      expanded = false;
      renderFoodUi(cartPayload, storedState);
    });
    hdr.append(brand, closeBtn);

    const body = document.createElement('div');
    body.className = 'body';

    if (cartPayload?.menuOnly) {
      const note = document.createElement('p');
      note.textContent = 'Menu preview · Open checkout to sync your order.';
      body.appendChild(note);
      for (const item of cartPayload.items) {
        const line = document.createElement('p');
        line.textContent = item.name + ' · ₹' + item.price.toLocaleString('en-IN');
        body.appendChild(line);
      }
    } else if (comparison?.cheapest && carts.length >= 2) {
      const banner = document.createElement('div');
      banner.className = 'banner';
      banner.textContent =
        comparison.savings > 0
          ? `${comparison.cheapest.platform} is ₹${comparison.savings} (${comparison.savingsPercent}%) cheaper at ₹${comparison.cheapest.finalTotal}!`
          : `Compared ${carts.length} platforms — best total ₹${comparison.cheapest.finalTotal}`;
      body.appendChild(banner);
    } else {
      const sub = document.createElement('div');
      sub.className = 'sub';
      sub.textContent = carts.length > 1
        ? 'Sync matching dishes, quantities and payable totals from the same restaurant to verify savings.'
        : cartPayload?.restaurantName
        ? `Restaurant: ${cartPayload.restaurantName}. Sync this cart, then open the same restaurant on ${platform === 'Zomato' ? 'Swiggy' : 'Zomato'} for instant rupee-exact diff!`
        : 'Open any restaurant or cart on Zomato, Swiggy, or Magicpin to capture live prices.';
      body.appendChild(sub);
    }

    const btnRow = document.createElement('div');
    btnRow.className = 'btnRow';

    const syncBtn = document.createElement('button');
    syncBtn.className = 'btn';
    syncBtn.textContent = cartPayload?.menuOnly ? 'Refresh menu' : `Sync ${platform} checkout`;
    syncBtn.addEventListener('click', () => {
      const latest = extractLiveCartAndMenu();
      if (!latest) return;
      ext?.runtime?.sendMessage({ type: 'SAVE_FOOD_CART', cart: latest }, (res) => {
        if (res?.ok) renderFoodUi(latest, res);
      });
    });

    const findBtn = document.createElement('button');
    findBtn.className = 'btn alt';
    findBtn.textContent = 'Find on Swiggy/Zomato/Magicpin';
    findBtn.addEventListener('click', () => {
      const name = cartPayload?.restaurantName || extractRestaurantName();
      if (!name) return;
      const signature = lastCapture;
      const schema = readFoodSchema();
      const area = schema.name === name ? schema.area : '';
      findBtn.textContent = 'Searching...';
      ext?.runtime?.sendMessage(
        { type: 'LOOKUP_FOOD_PLATFORMS', payload: { restaurant: name, area } },
        (res) => {
          findBtn.textContent = 'Find on Swiggy/Zomato/Magicpin';
          if (signature !== lastCapture) return;
          if (res?.ok) {
            lastPlatformsData = res.data;
            renderFoodUi(cartPayload, storedState);
          }
        }
      );
    });

    const openWeb = document.createElement('a');
    openWeb.className = 'btn alt';
    openWeb.href = safeUrl(`${webBase}/food`);
    openWeb.target = '_blank';
    openWeb.rel = 'noopener noreferrer';
    openWeb.textContent = 'Open /food Page';

    btnRow.append(syncBtn, findBtn, openWeb);
    body.appendChild(btnRow);

    // Synced carts summary
    for (const c of carts) {
      const card = document.createElement('div');
      const isBest = carts.length > 1 && comparison?.savings > 0 && comparison.cheapest?.platform === c.platform;
      card.className = `card${isBest ? ' best' : ''}`;
      const r1 = document.createElement('div');
      r1.className = 'rowBetween';
      const pName = document.createElement('span');
      pName.className = 'titleBold';
      pName.textContent = `${c.platform}${c.restaurantName ? ` · ${c.restaurantName}` : ''}`;
      const tot = document.createElement('span');
      tot.className = 'titleBold';
      tot.textContent = `₹${Number(c.finalTotal || c.itemSubtotal || 0).toLocaleString('en-IN')}`;
      r1.append(pName, tot);

      const meta = document.createElement('div');
      meta.className = 'sub';
      meta.style.margin = '4px 0 0 0';
      meta.textContent = `${c.items?.length || 0} items · Delivery ₹${c.deliveryFee || 0} · Coupon -₹${c.couponDiscount || 0}`;
      card.append(r1, meta);
      body.appendChild(card);
    }

    // Dish-by-dish live matches if >=2 carts
    if (Array.isArray(comparison?.dishMatches) && comparison.dishMatches.length > 0 && carts.length >= 2) {
      for (const dm of comparison.dishMatches.slice(0, 6)) {
        const card = document.createElement('div');
        card.className = 'card';
        const r = document.createElement('div');
        r.className = 'rowBetween';
        const dn = document.createElement('span');
        dn.className = 'titleBold';
        dn.textContent = dm.dishName;
        const vals = document.createElement('span');
        vals.textContent = Object.entries(dm.perPlatform)
          .map(([p, v]) => `${p}: ₹${v.lineTotal}`)
          .join(' | ');
        r.append(dn, vals);
        card.appendChild(r);
        body.appendChild(card);
      }
    }

    // Cross-platform links discovered via Serper
    if (Array.isArray(lastPlatformsData?.platforms)) {
      for (const offer of lastPlatformsData.platforms) {
        const card = document.createElement('div');
        card.className = 'card';
        const r = document.createElement('div');
        r.className = 'rowBetween';
        const left = document.createElement('span');
        left.className = 'titleBold';
        left.textContent =
          offer.platform +
          (offer.rating ? ` (${offer.rating}★)` : '') +
          (offer.costForTwo ? ` · ~₹${offer.costForTwo}/2` : '');
        const a = document.createElement('a');
        a.className = 'linkBtn';
        a.href = safeUrl(offer.url);
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = offer.urlType === 'verified_listing' ? 'Open Page →' : 'Search →';
        r.append(left, a);
        card.appendChild(r);
        body.appendChild(card);
      }
    }

    if (carts.length > 0) {
      const clearBtn = document.createElement('button');
      clearBtn.className = 'btn alt';
      clearBtn.textContent = 'Clear Saved Carts';
      clearBtn.addEventListener('click', () => {
        ext?.runtime?.sendMessage({ type: 'CLEAR_FOOD_CARTS' }, (res) => {
          renderFoodUi(cartPayload, res);
        });
      });
      body.appendChild(clearBtn);
    }

    panel.append(hdr, body);
    wrap.appendChild(panel);
  }

  let debounceTimer = null;
  let lastCapture = '';

  function refreshFromDom() {
    const payload = extractLiveCartAndMenu();
    if (!payload) return;

    const signature = JSON.stringify(payload);
    if (signature === lastCapture) return;
    lastPlatformsData = null;
    lastCapture = signature;
    if (payload.hasUsefulData) {
      ext?.runtime?.sendMessage({ type: 'SAVE_FOOD_CART', cart: payload }, (res) => {
        if (signature !== lastCapture) return;
        if (ext.runtime?.lastError || !res?.ok) lastCapture = '';
        else {
          renderFoodUi(payload, res);
        }
      });
    } else {
      ext?.runtime?.sendMessage({ type: 'GET_FOOD_CARTS' }, (res) => {
        if (signature !== lastCapture) return;
        renderFoodUi(payload, res || { carts: [] });
      });
    }
  }

  ext?.storage?.onChanged?.addListener((changes, area) => {
    if (area === 'local' && changes.compario_food_carts) {
      const current = extractLiveCartAndMenu();
      ext.runtime.sendMessage({ type: 'GET_FOOD_CARTS' }, res => {
        if (res?.ok) renderFoodUi(current, res);
      });
    }
  });
  setTimeout(refreshFromDom, 1200);
  const observer = new MutationObserver(() => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(refreshFromDom, 1400);
  });
  observer.observe(document.body, { childList: true, characterData: true, subtree: true });
})();
