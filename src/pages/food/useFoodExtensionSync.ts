import { type FoodCartInput } from '../../types/food';
import { useState, useEffect } from 'react';

declare global {
  interface Window {
    __COMPARIO_EXTENSION_CARTS__?: FoodCartInput[];
  }
}

export function useFoodExtensionSync() {
  const [extensionCarts, setExtensionCarts] = useState<FoodCartInput[]>(() =>
    typeof window !== 'undefined' && Array.isArray(window.__COMPARIO_EXTENSION_CARTS__) ? window.__COMPARIO_EXTENSION_CARTS__ : []
  );
  const [useExtensionCarts, setUseExtensionCarts] = useState(extensionCarts.length > 0);

  useEffect(() => {
    const syncFromWindow = () => {
      if (Array.isArray(window.__COMPARIO_EXTENSION_CARTS__)) {
        setExtensionCarts(window.__COMPARIO_EXTENSION_CARTS__);
        if (window.__COMPARIO_EXTENSION_CARTS__.length > 0) {
          setUseExtensionCarts(true);
        }
      }
    };

    const handler = (event: Event) => {
      const custom = event as CustomEvent<{ carts?: FoodCartInput[] }>;
      const next = custom.detail?.carts;
      if (Array.isArray(next)) {
        window.__COMPARIO_EXTENSION_CARTS__ = next;
        setExtensionCarts(next);
        if (next.length > 0) setUseExtensionCarts(true);
      }
    };

    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const data = event.data as { source?: string; type?: string; carts?: FoodCartInput[] } | null;
      if (data?.source !== 'compario-extension' || data.type !== 'carts' || !Array.isArray(data.carts)) return;
      window.__COMPARIO_EXTENSION_CARTS__ = data.carts;
      setExtensionCarts(data.carts);
      if (data.carts.length > 0) setUseExtensionCarts(true);
    };

    syncFromWindow();
    window.addEventListener('compario-extension-carts', handler);
    window.addEventListener('message', onMessage);
    // Ask the extension bridge to re-send carts in case it loaded before this page mounted.
    const targetOrigin =
      window.location.origin && window.location.origin !== 'null'
        ? window.location.origin
        : '*';
    window.postMessage({ source: 'compario-page', type: 'request-carts' }, targetOrigin);
    return () => {
      window.removeEventListener('compario-extension-carts', handler);
      window.removeEventListener('message', onMessage);
    };
  }, []);

  return {
    extensionCarts, useExtensionCarts: useExtensionCarts && extensionCarts.length > 0, setUseExtensionCarts,
  };
}
