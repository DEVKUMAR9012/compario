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

  function parseRupee(raw) {
    const cleaned = String(raw || '').replace(/,/g, '');
    const m = cleaned.match(/₹\s*(\d+(?:\.\d{1,2})?)|Rs\.?\s*(\d+(?:\.\d{1,2})?)|(\d+(?:\.\d{1,2})?)/i);
    if (!m) return 0;
    const n = Number(m[1] || m[2] || m[3]);
    return Number.isFinite(n) && n >= 0 && n <= 50000 ? Math.round(n) : 0;
  }

  function extractRestaurantName() {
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

  function extractBillLine(patterns) {
    const candidates = document.querySelectorAll('div, p, span, li, tr');
    for (const el of candidates) {
      if (el.children.length > 4) continue;
      const text = String(el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text || text.length > 90) continue;
      if (patterns.some((p) => p.test(text))) {
        const priceMatches = text.match(/₹\s*[\d,]+(?:\.\d{1,2})?/g);
        if (priceMatches && priceMatches.length > 0) {
          return parseRupee(priceMatches[priceMatches.length - 1]);
        }
      }
    }
    return null;
  }

  function extractVisibleMenuDishes() {
    const items = [];
    const seen = new Set();
    const cards = document.querySelectorAll('[data-testid*="menu"], [data-testid*="dish"], [class*="item"], [class*="dish"], div');
    for (const el of cards) {
      if (items.length >= 18) break;
      if (el.children.length > 6 || el.children.length < 1) continue;
      const text = String(el.textContent || '').replace(/\s+/g, ' ').trim();
      if (text.length < 6 || text.length > 120) continue;
      const m = text.match(/^([A-Za-z][A-Za-z0-9\s&'()/-]{3,52}?)\s+(?:₹|Rs\.?\s*)([\d,]{2,4})\b/);
      if (!m) continue;
      const name = m[1].trim();
      const price = parseRupee(m[2]);
      if (!name || price < 25 || price > 5000) continue;
      if (/delivery|discount|coupon|free|off\b|item total|to pay|gst|fee/i.test(name)) continue;
      const key = `${name.toLowerCase()}::${price}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ name, qty: 1, price });
    }
    return items;
  }

  function extractLiveCartAndMenu() {
    const platform = detectPlatform();
    if (!platform) return null;

    const restaurantName = extractRestaurantName();
    const itemTotal = extractBillLine([/^item\s*total/i, /^subtotal/i]);
    const deliveryFee = extractBillLine([/delivery\s*(?:fee|partner\s*fee|charge)/i]) ?? 0;
    const packagingFee = extractBillLine([/packaging|restaurant\s*charges?/i]) ?? 0;
    const platformFee = extractBillLine([/platform\s*fee/i]) ?? 0;
    const gstAmount = extractBillLine([/gst|taxes/i]) ?? 0;
    const couponDiscount = extractBillLine([/coupon|item\s*discount|promo\s*discount|total\s*savings/i]) ?? 0;
    const finalTotal = extractBillLine([/^to\s*pay/i, /^grand\s*total/i, /^total\s*payable/i]);

    const menuItems = extractVisibleMenuDishes();
    const items =
      menuItems.length > 0
        ? menuItems.slice(0, 8)
        : itemTotal && itemTotal > 0
          ? [{ name: `${restaurantName || platform} Order Subtotal`, qty: 1, price: itemTotal }]
          : [];

    const hasUsefulData = Boolean(
      restaurantName && (items.length > 0 || (finalTotal && finalTotal > 0) || (itemTotal && itemTotal > 0))
    );

    return {
      platform,
      restaurantName,
      items,
      itemSubtotal: itemTotal || items.reduce((s, i) => s + i.price * i.qty, 0),
      deliveryFee,
      packagingFee,
      platformFee,
      gstAmount,
      couponDiscount,
      bankDiscount: 0,
      finalTotal: finalTotal || 0,
      pageUrl: window.location.href,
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
        .panel { width: 372px; max-width: calc(100vw - 24px); background: #ffffff; border: 1px solid #e2e8f0; border-radius: 18px; box-shadow: 0 20px 44px rgba(15,23,42,.24); overflow: hidden; color: #0f172a; }
        .hdr { display: flex; align-items: center; justify-content: space-between; padding: 12px 15px; background: #0f172a; color: #ffffff; }
        .brand { font-weight: 800; font-size: 13px; color: #6ee7b7; }
        .close { background: transparent; border: none; color: #cbd5e1; font-size: 18px; cursor: pointer; padding: 2px 6px; }
        .body { padding: 14px 15px; max-height: 440px; overflow-y: auto; font-size: 12px; }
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
    if (comparison?.cheapest && carts.length >= 2) {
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

    if (comparison?.cheapest && carts.length >= 2) {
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
      sub.textContent = cartPayload?.restaurantName
        ? `Restaurant: ${cartPayload.restaurantName}. Sync this cart, then open the same restaurant on ${platform === 'Zomato' ? 'Swiggy' : 'Zomato'} for instant rupee-exact diff!`
        : 'Open any restaurant or cart on Zomato, Swiggy, or Magicpin to capture live prices.';
      body.appendChild(sub);
    }

    const btnRow = document.createElement('div');
    btnRow.className = 'btnRow';

    const syncBtn = document.createElement('button');
    syncBtn.className = 'btn';
    syncBtn.textContent = `Sync ${platform} Cart/Menu`;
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
      findBtn.textContent = 'Searching...';
      ext?.runtime?.sendMessage(
        { type: 'LOOKUP_FOOD_PLATFORMS', payload: { restaurant: name } },
        (res) => {
          findBtn.textContent = 'Find on Swiggy/Zomato/Magicpin';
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
      const isBest = comparison?.cheapest?.platform === c.platform;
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

  function refreshFromDom() {
    const payload = extractLiveCartAndMenu();
    if (!payload) return;

    if (payload.hasUsefulData) {
      ext?.runtime?.sendMessage({ type: 'SAVE_FOOD_CART', cart: payload }, (res) => {
        if (!ext.runtime?.lastError && res?.ok) {
          renderFoodUi(payload, res);
        }
      });
    } else {
      ext?.runtime?.sendMessage({ type: 'GET_FOOD_CARTS' }, (res) => {
        renderFoodUi(payload, res || { carts: [] });
      });
    }
  }

  setTimeout(refreshFromDom, 1200);
  const observer = new MutationObserver(() => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(refreshFromDom, 1400);
  });
  observer.observe(document.body, { childList: true, subtree: true });
})();
