// Shared in the MV3 isolated world. Never execute embedded page scripts.
globalThis.comparioStructuredData = (() => {
  const list = value => Array.isArray(value) ? value : value == null ? [] : [value];
  const text = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  const hasType = (node, type) => list(node?.['@type']).some(
    value => text(value).split(/[/#]/).pop().toLowerCase() === type.toLowerCase()
  );

  function readGraph() {
    const roots = [];
    for (const script of document.querySelectorAll('script[type="application/ld+json" i]')) {
      try {
        roots.push(...list(JSON.parse(script.textContent)));
      } catch {
        // Malformed third-party markup must not hide the next valid block.
      }
    }
    const nodes = [];
    const byId = new Map();
    for (const node of roots) {
      if (!node || typeof node !== 'object') continue;
      if (node['@id'] && Object.keys(node).length > 1) byId.set(node['@id'], node);
      nodes.push(node);
      // Follow the page's main entity and graph, never a related-product carousel.
      roots.push(...list(node['@graph']), ...list(node.mainEntity));
    }
    const resolve = node => byId.get(node?.['@id']) || node;
    return { nodes, resolve };
  }

  // Prefer the explicit currency amount over quantities, discounts and MRP.
  function rupees(raw) {
    const value = String(raw ?? '').trim().replace(/,/g, '');
    const match = value.match(/(?:₹|Rs\.?|INR)\s*(\d+(?:\.\d+)?)/i) ||
      value.match(/^(\d+(?:\.\d+)?)\s*(?:INR)?$/i);
    return match ? Math.round(Number(match[1])) : 0;
  }

  function isAvailableInr(offer) {
    if (!offer || /out[\s_-]*of[\s_-]*stock|sold[\s_-]*out|discontinued/i.test(offer.availability)) return false;
    const currency = offer.priceCurrency || offer.priceSpecification?.priceCurrency;
    return !currency || text(currency).toUpperCase() === 'INR';
  }

  function offerPrice(offer) {
    if (!isAvailableInr(offer)) return 0;
    return rupees(offer.price ?? offer.lowPrice ?? offer.priceSpecification?.price);
  }

  function field(root, selectors) {
    for (const selector of selectors) {
      const el = root.querySelector(selector);
      if (!el) continue;
      const value = text(el.getAttribute('content') || el.getAttribute('data-price') ||
        el.textContent || el.getAttribute('aria-label'));
      if (value) return value;
    }
    return '';
  }

  return { list, text, hasType, readGraph, rupees, offerPrice, isAvailableInr, field };
})();
