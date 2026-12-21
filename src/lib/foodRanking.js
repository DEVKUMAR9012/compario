// Use review volume as a confidence signal, never as a replacement display rating.
function score(place) {
  if (!place.rating) return -Infinity;
  const confidence = Math.min(1, Math.log10(1 + (place.ratingCount || 0)) / 3);
  const proximity = place.distanceKm == null ? 0 : 0.8 / (1 + place.distanceKm / 2);
  return place.rating + 0.6 * confidence + proximity;
}

export function compareFoodVenues(a, b, mode = 'recommended') {
  const distance = (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity);
  const rating = (b.rating || 0) - (a.rating || 0);
  const reviews = (b.ratingCount || 0) - (a.ratingCount || 0);
  if (mode === 'nearby') return distance || rating || reviews;
  if (mode === 'top-rated') return rating || reviews || distance || 0;
  return score(b) - score(a) || distance || reviews;
}
