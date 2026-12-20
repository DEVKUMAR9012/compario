(() => {
  const ext = globalThis.chrome;
  const HOST_ID = 'compario-shopping-extension-root';

  const { list, text, hasType, readGraph, rupees, offerPrice, isAvailableInr, field } = globalThis.comparioStructuredData;

  function safeUrl(url) {
    try {
      const u = new URL(String(url || ''));
      return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : '#';
    } catch {
      return '#';
    }
  }

  function detectStoreFromHost() {
    const h = window.location.hostname.toLowerCase();
    if (h.includes('amazon.')) return 'Amazon';
    if (h.includes('flipkart.')) return 'Flipkart';
    if (h.includes('croma.')) return 'Croma';
    if (h.includes('reliancedigital.')) return 'Reliance Digital';
    if (h.includes('myntra.')) return 'Myntra';
    if (h.includes('ajio.')) return 'Ajio';
    if (h.includes('tatacliq.')) return 'Tata Cliq';
    if (h.includes('nykaa.')) return 'Nykaa';
    return h.replace(/^www\./, '');
  }

  function looksLikeProductPage() {
    const { hostname, pathname } = window.location;
    const h = hostname.toLowerCase();
    if (h.includes('amazon.')) return /\/dp\/|\/gp\/product\//.test(pathname);
    if (h.includes('flipkart.')) return /\/p\//.test(pathname);
    if (h.includes('croma.')) return /\/p\/\d+/.test(pathname);
    if (h.includes('reliancedigital.')) return /\/p\/\d+|\/product\//.test(pathname);
    if (h.includes('myntra.')) return /\/buy$|\/\d+\/buy/.test(pathname);
    if (h.includes('ajio.')) return /\/p\//.test(pathname);
    if (h.includes('tatacliq.')) return /\/p-mp/.test(pathname);
    if (h.includes('nykaa.')) return /\/p\/\d+/.test(pathname);
    return false;
  }

  function productId(url) {
    if (url.hostname.endsWith('amazon.in')) return url.pathname.match(/\/(?:dp|gp\/product)\/([a-z0-9]{10})/i)?.[1]?.toUpperCase();
    if (url.hostname.endsWith('flipkart.com')) return url.searchParams.get('pid');
    return null;
  }

  function extractVisibleProduct() {
    const { nodes, resolve } = readGraph();
    const products = nodes.filter(node => hasType(node, 'Product'));
    const current = new URL(window.location.href);
    const id = productId(current);
    const matchesPage = (raw, allowUnspecified = false) => {
      if (!raw) return true;
      try {
        const url = new URL(raw, current);
        const candidate = productId(url);
        if (id && candidate) return id === candidate;
        return allowUnspecified || (url.origin === current.origin && url.pathname === current.pathname);
      } catch {
        return false;
      }
    };
    const product = products.find(node => node.url && matchesPage(node.url)) ||
      (products.length === 1 && matchesPage(products[0].url, true) ? products[0] : null);
    if (id && !product && products.length === 1 && products[0].url) return null;

    const allOffers = list(product?.offers).map(resolve);
    const offers = allOffers.filter(offer => !id || matchesPage(offer?.url, true));
    if (allOffers.length && !offers.length) return null;
    const prices = offers.map(offerPrice).filter(price => price >= 20 && price <= 2000000);
    let price = prices.length ? Math.min(...prices) : 0;
    if (!price) {
      // Never revive a sold-out or foreign listing from an old price in the DOM.
      if (offers.length && !offers.some(isAvailableInr)) return null;
      const currency = field(document, ['[itemprop="priceCurrency"]', 'meta[property="product:price:currency"]']);
      const availability = document.querySelector('[itemprop="availability"]')?.getAttribute('href') ||
        field(document, ['[itemprop="availability"]', 'meta[property="product:availability"]']);
      if ((currency && !/^INR$/i.test(currency)) || !isAvailableInr({ availability })) return null;
      for (const selector of [
        '[itemprop="price"]', 'meta[property="product:price:amount"]', 'meta[property="og:price:amount"]',
        '[data-testid="selling-price"]', '[data-testid="price"]', '[data-price]',
        '.priceToPay .a-offscreen', '#corePriceDisplay_desktop_feature_div .a-offscreen',
        '.Nx9bqj.CxhGGd', '.Nx9bqj', '._30jeq3._16Jk6d', '.pdp-price strong',
        '[class*="pdp-price"]', '[class*="ProductPrice"]',
      ]) {
        const value = rupees(field(document, [selector]));
        if (value >= 20 && value <= 2000000) {
          price = value;
          break;
        }
      }
    }
    const title = text(product?.name) || field(document, [
      '[itemtype$="/Product"] [itemprop="name"]', '[data-testid="product-title"]', '#productTitle',
      'meta[property="og:title"]', 'span.VU-ZEz, h1.yhB1nd, h1.pdp-title, h1[class*="title"], h1',
    ]);
    if (!title || !price) return null;
    const image = resolve(list(product?.image)[0]);
    const src = text(image?.url || image?.contentUrl || image) ||
      field(document, ['meta[property="og:image"]']) ||
      document.querySelector('#landingImage, img[itemprop="image"]')?.getAttribute('src');
    return {
      url: current.href,
      title,
      price,
      store: detectStoreFromHost(),
      image: src && safeUrl(src) !== '#' ? src : '',
    };
  }

  function ensureWidgetRoot() {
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
        .dot { width: 9px; height: 9px; border-radius: 50%; background: #10b981; flex-shrink: 0; }
        .panel { width: 356px; max-width: calc(100vw - 36px); background: #ffffff; border: 1px solid #e2e8f0; border-radius: 18px; box-shadow: 0 20px 44px rgba(15,23,42,.22); overflow: hidden; color: #0f172a; }
        .hdr { display: flex; align-items: center; justify-content: space-between; padding: 12px 15px; background: #0f172a; color: #ffffff; }
        .brand { font-weight: 800; font-size: 13px; letter-spacing: 0.04em; color: #6ee7b7; }
        .close { background: transparent; border: none; color: #cbd5e1; font-size: 18px; cursor: pointer; line-height: 1; padding: 2px 6px; }
        .body { padding: 14px 15px; max-height: min(410px, 70vh); overflow-wrap: anywhere; overflow-y: auto; }
        .verdict { padding: 10px 12px; border-radius: 12px; background: #ecfdf5; border: 1px solid #a7f3d0; font-size: 12px; font-weight: 600; color: #065f46; margin-bottom: 10px; }
        .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-bottom: 12px; }
        .stat { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 7px 8px; }
        .stat-lbl { font-size: 10px; color: #64748b; text-transform: uppercase; }
        .stat-val { font-size: 13px; font-weight: 700; color: #0f172a; margin-top: 2px; }
        .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; border: 1px solid #e2e8f0; border-radius: 10px; margin-bottom: 7px; font-size: 12px; }
        .row.best { background: #ecfdf5; border-color: #6ee7b7; }
        .store { font-weight: 600; color: #0f172a; }
        .price { font-weight: 700; color: #047857; margin-right: 6px; }
        .go { text-decoration: none; background: #047857; color: #ffffff; font-size: 11px; font-weight: 600; padding: 4px 9px; border-radius: 7px; }
        .cta { display: block; width: 100%; text-align: center; text-decoration: none; margin-top: 10px; padding: 10px 12px; border-radius: 11px; background: #047857; color: #ffffff; font-size: 12px; font-weight: 700; }
        .muted { font-size: 12px; color: #64748b; line-height: 1.4; }
      `;
      const container = document.createElement('div');
      container.className = 'wrap';
      shadow.appendChild(style);
      shadow.appendChild(container);
    }
    return host.shadowRoot.querySelector('.wrap');
  }

  function removeWidget() {
    document.getElementById(HOST_ID)?.remove();
  }

  function renderLoadingPill(label) {
    const wrap = ensureWidgetRoot();
    wrap.textContent = '';
    const btn = document.createElement('button');
    btn.className = 'pill';
    const dot = document.createElement('span');
    dot.className = 'dot';
    const txt = document.createElement('span');
    txt.textContent = label;
    btn.append(dot, txt);
    wrap.appendChild(btn);
    return btn;
  }

  function renderDataPanel(extracted, res, expanded = false) {
    const wrap = ensureWidgetRoot();
    const product = res?.product || null;
    const webBase = res?.webBase || 'https://compario-nine.vercel.app';
    // Search hits can be accessories or other variants. Only the tracked
    // product's matched offers can establish a saving over the open page.
    const similar = !product && Array.isArray(res?.liveResults);
    const candidates = similar ? res.liveResults : product?.listings;
    const listings = (Array.isArray(candidates) ? candidates : []).filter(offer => {
      if (typeof offer?.store !== 'string' || !offer.store.trim() || offer.inStock === false || !isAvailableInr(offer)) return false;
      const link = safeUrl(offer.canonicalUrl || offer.url || offer.affiliateUrl);
      if (link === '#' || !/^INR$/i.test(offer.currency || 'INR')) return false;
      const host = new URL(link).hostname.replace(/\.$/, '');
      if (/\b(?:desertcart|ubuy|mygsm|etoren)\b|\.(?:ae|sa)\b/i.test(host + ' ' + offer.store)) return false;
      const price = Number(offer.price);
      return Number.isFinite(price) && price > 0 &&
        (similar || (price >= extracted.price * 0.55 && price <= extracted.price * 1.55));
    }).map(offer => ({ ...offer, price: Math.round(offer.price) })).sort((a, b) => a.price - b.price);

    const stores = new Map([[extracted.store.toLowerCase(), extracted]]);
    if (!similar) {
      for (const listing of listings) {
        const key = listing.store.trim().toLowerCase();
        if (!stores.has(key)) stores.set(key, listing);
      }
    }
    const best = [...stores.values()].reduce((a, b) => a.price <= b.price ? a : b);
    const bestPrice = best.price;
    const bestStore = best.store;
    const saving = extracted.price - bestPrice;

    let pillLabel = 'Compario: Best Price Checked';
    if (!res?.ok) {
      pillLabel = 'Compario: Compare Live Prices';
    } else if (similar) {
      pillLabel = 'Compario: Similar products';
    } else if (stores.size === 1) {
      pillLabel = 'Compario: Track this price';
    } else if (saving > 0) {
      pillLabel = `Compario: Save ₹${saving.toLocaleString('en-IN')} on ${bestStore}`;
    } else if (stores.size > 1) {
      pillLabel = `Compario: Best across ${stores.size} stores (₹${bestPrice.toLocaleString('en-IN')})`;
    }

    if (!expanded) {
      const btn = renderLoadingPill(pillLabel);
      btn.addEventListener('click', () => renderDataPanel(extracted, res, true));
      return;
    }

    wrap.textContent = '';
    const panel = document.createElement('div');
    panel.className = 'panel';

    const hdr = document.createElement('div');
    hdr.className = 'hdr';
    const brand = document.createElement('span');
    brand.className = 'brand';
    brand.textContent = 'COMPARIO LIVE';
    const closeBtn = document.createElement('button');
    closeBtn.className = 'close';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => renderDataPanel(extracted, res, false));
    hdr.append(brand, closeBtn);

    const body = document.createElement('div');
    body.className = 'body';

    const verdict = document.createElement('div');
    verdict.className = 'verdict';
    if (!res?.ok) {
      verdict.textContent = res?.error || 'Click below to open full comparison on Compario.';
    } else if (similar) {
      verdict.textContent = 'Similar products · Check the model and variant before comparing.';
    } else if (stores.size === 1) {
      verdict.textContent = 'No other matching store offers found.';
    } else if (saving > 0) {
      verdict.textContent = `Cheaper deal found: ${bestStore} at ₹${bestPrice.toLocaleString('en-IN')} (Save ₹${saving.toLocaleString('en-IN')} vs current page)`;
    } else {
      verdict.textContent = `Lowest verified price: ₹${bestPrice.toLocaleString('en-IN')} at ${bestStore}`;
    }
    body.appendChild(verdict);

    if (product) {
      const stats = document.createElement('div');
      stats.className = 'stats';
      const items = [
        ['Best Now', `₹${bestPrice.toLocaleString('en-IN')}`],
        ['Tracked Avg', product.avgPrice90D > 0 ? `₹${Number(product.avgPrice90D).toLocaleString('en-IN')}` : 'New'],
        ['All-Time Low', product.lowestPrice > 0 ? `₹${Number(product.lowestPrice).toLocaleString('en-IN')}` : 'New'],
      ];
      for (const [k, v] of items) {
        const card = document.createElement('div');
        card.className = 'stat';
        const l = document.createElement('div');
        l.className = 'stat-lbl';
        l.textContent = k;
        const val = document.createElement('div');
        val.className = 'stat-val';
        val.textContent = v;
        card.append(l, val);
        stats.appendChild(card);
      }
      body.appendChild(stats);
    }

    if (listings.length > 0) {
      for (const offer of listings.slice(0, 6)) {
        const row = document.createElement('div');
        row.className = `row${!similar && offer.price === bestPrice ? ' best' : ''}`;
        const st = document.createElement('span');
        st.className = 'store';
        st.textContent = offer.store || 'Store';

        const right = document.createElement('div');
        const pr = document.createElement('span');
        pr.className = 'price';
        pr.textContent = `₹${Number(offer.price || 0).toLocaleString('en-IN')}`;
        const a = document.createElement('a');
        a.className = 'go';
        a.href = safeUrl(offer.affiliateUrl || offer.url);
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = 'View';
        right.append(pr, a);
        row.append(st, right);
        body.appendChild(row);
      }
    } else {
      const m = document.createElement('p');
      m.className = 'muted';
      m.textContent = 'Open Compario below to run full cross-store comparison and set target price alerts.';
      body.appendChild(m);
    }

    const cta = document.createElement('a');
    cta.className = 'cta';
    cta.href = product?.slug
      ? safeUrl(`${webBase}/product/${product.slug}`)
      : safeUrl(`${webBase}/search?q=${encodeURIComponent(extracted.title)}`);
    cta.target = '_blank';
    cta.rel = 'noopener noreferrer';
    cta.textContent = 'Open Price Graph & Alerts on Compario →';
    body.appendChild(cta);

    panel.append(hdr, body);
    wrap.appendChild(panel);
  }

  let lastAnalyzedUrl = '';

  function analyzeCurrentPage() {
    if (!looksLikeProductPage()) {
      removeWidget();
      lastAnalyzedUrl = '';
      return;
    }

    const href = window.location.href;
    if (href === lastAnalyzedUrl) return;

    if (lastAnalyzedUrl) {
      removeWidget();
      lastAnalyzedUrl = '';
    }
    const extracted = extractVisibleProduct();
    if (!extracted) return;
    lastAnalyzedUrl = href;

    renderLoadingPill('Compario: Checking Indian stores...');

    ext?.runtime?.sendMessage(
      {
        type: 'TRACK_OR_COMPARE_PRODUCT',
        payload: {
          url: extracted.url,
          fallbackProduct: extracted,
        },
      },
      (res) => {
        if (window.location.href !== href) return;
        if (ext.runtime?.lastError) {
          renderDataPanel(extracted, { ok: false, error: ext.runtime.lastError.message }, false);
          return;
        }
        renderDataPanel(extracted, res, false);
      }
    );
  }

  setTimeout(analyzeCurrentPage, 900);
  setInterval(() => {
    if (window.location.href !== lastAnalyzedUrl) {
      analyzeCurrentPage();
    }
  }, 1500);
})();
