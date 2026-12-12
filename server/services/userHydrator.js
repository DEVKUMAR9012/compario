export function buildProductSummary(product) {
  if (!product) return null;
  return {
    id: product.id,
    title: product.title || '',
    slug: product.slug || '',
    image: product.image || '',
    brand: product.brand || '',
    category: product.category || 'General',
    currentBestPrice: Number(product.currentBestPrice || 0),
    currentBestStore: product.currentBestStore || '',
    lowestPrice: Number(product.lowestPrice || 0),
    avgPrice90D: Number(product.avgPrice90D || 0),
    listingsCount: Array.isArray(product.listings) ? product.listings.length : 0,
  };
}

export function hydrateAlertRecord(alert, product) {
  return {
    ...alert,
    product: buildProductSummary(product),
  };
}

export function hydrateWishlistRecord(item, product) {
  const summary = buildProductSummary(product);
  return {
    id: item.id,
    userId: item.userId,
    productId: item.productId,
    createdAt: item.createdAt,
    title: summary?.title || '',
    slug: summary?.slug || '',
    image: summary?.image || '',
    brand: summary?.brand || '',
    category: summary?.category || 'General',
    currentBestPrice: summary?.currentBestPrice || 0,
    currentBestStore: summary?.currentBestStore || '',
    avgPrice90D: summary?.avgPrice90D || 0,
    lowestPrice: summary?.lowestPrice || 0,
    listingsCount: summary?.listingsCount || 0,
    product: summary,
  };
}

export async function loadProductMap(store) {
  const products = await store.getAllTrackedProducts();
  return new Map(products.map((p) => [p.id, p]));
}
