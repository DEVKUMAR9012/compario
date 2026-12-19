// Content script injected on the Compario site.
// Content scripts run in an isolated JS world, so window.__X__ and CustomEvent.detail objects
// are not reliably visible to the page. window.postMessage (structured clone) does cross the boundary.
const ext = globalThis.chrome;
const CARTS_STORAGE_KEY = 'compario_food_carts';
let latestCarts = [];

function publishCarts(carts) {
  latestCarts = Array.isArray(carts) ? carts : [];
  try {
    const targetOrigin =
      window.location.origin && window.location.origin !== 'null'
        ? window.location.origin
        : '*';
    window.postMessage(
      { source: 'compario-extension', type: 'carts', carts: latestCarts },
      targetOrigin
    );
  } catch {
    // Ignore isolated window access issues
  }
}

// The page asks for carts when it mounts (the bridge may have loaded first).
window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  const data = event.data;
  if (data?.source === 'compario-page' && data.type === 'request-carts') {
    publishCarts(latestCarts);
  }
});

if (ext?.storage?.local) {
  ext.storage.local.get([CARTS_STORAGE_KEY], (res) => {
    publishCarts(res?.[CARTS_STORAGE_KEY] || []);
  });

  ext.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && changes[CARTS_STORAGE_KEY]) {
      publishCarts(changes[CARTS_STORAGE_KEY].newValue || []);
    }
  });
}
