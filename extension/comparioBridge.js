const ext = globalThis.chrome;
const CARTS_STORAGE_KEY = 'compario_food_carts';

function publishCarts(carts) {
  const safeCarts = Array.isArray(carts) ? carts : [];
  try {
    window.__COMPARIO_EXTENSION_CARTS__ = safeCarts;
    window.dispatchEvent(
      new CustomEvent('compario-extension-carts', {
        detail: { carts: safeCarts },
      })
    );
  } catch {
    // Ignore isolated window access issues
  }
}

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
