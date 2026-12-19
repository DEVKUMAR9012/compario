const NAMED_HTML_ENTITIES = {
  amp: '&',
  apos: "'",
  copy: '©',
  euro: '€',
  gt: '>',
  hellip: '…',
  ldquo: '“',
  lsquo: '‘',
  lt: '<',
  mdash: '—',
  middot: '·',
  nbsp: ' ',
  ndash: '–',
  quot: '"',
  reg: '®',
  rdquo: '”',
  rsquo: '’',
  trade: '™',
};

/** Decode common HTML entities and repair scraper text that arrived as UTF-8 decoded as Latin-1. */
export function sanitizeScrapedText(value) {
  let text = String(value ?? '');

  for (let pass = 0; pass < 2; pass += 1) {
    text = text.replace(/&(#(?:x[\da-f]+|\d+)|[a-z][a-z\d]+);/gi, (entity, code) => {
      if (code[0] === '#') {
        const isHex = code[1]?.toLowerCase() === 'x';
        const point = Number.parseInt(code.slice(isHex ? 2 : 1), isHex ? 16 : 10);
        if (Number.isInteger(point) && point > 0 && point <= 0x10ffff) {
          try {
            return String.fromCodePoint(point);
          } catch {
            return entity;
          }
        }
        return entity;
      }
      return NAMED_HTML_ENTITIES[code.toLowerCase()] ?? entity;
    });
  }

  for (let pass = 0; pass < 2 && /[ÃÂâ€]/.test(text); pass += 1) {
    const repaired = text.replace(/[\u0020-\u00ff]+/g, (segment) => {
      if (!/[ÃÂâ€]/.test(segment)) return segment;
      const candidate = Buffer.from(segment, 'latin1').toString('utf8');
      const markerCount = (value) => (value.match(/[ÃÂâ€]/g) || []).length;
      return candidate.includes('\uFFFD') || markerCount(candidate) >= markerCount(segment)
        ? segment
        : candidate;
    });
    if (repaired === text) break;
    text = repaired;
  }

  return text
    .replace(/\u00c2(?=\s|$)/g, '')
    .replace(/[\u00a0\u200b-\u200d\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .normalize('NFC');
}

// ─── PARSING HELPERS ─────────────────────────────────────────────────────────
function parseScaledIndianNumber(rawNumber, scaleWord) {
  const numeric = Number(String(rawNumber || '').replace(/,/g, ''));
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  const scale = String(scaleWord || '').trim().toLowerCase();
  const isCompactLakh = scale === 'l';
  const multiplier = scale.startsWith('c')
    ? 10_000_000
    : scale.startsWith('l') && (!isCompactLakh || numeric < 500)
      ? 100_000
      : 1;
  const total = Math.round(numeric * multiplier);
  return Number.isFinite(total) && total > 0 ? total : null;
}

/**
 * Strict INR price parser for free-text web snippets: requires explicit currency symbol (₹/Rs/INR)
 * or Indian scale word (Lakh/Crore) so years/specs ("2026", "350cc") are never treated as prices.
 */
export function parseCurrencyAmount(raw) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : null;
  }
  const text = String(raw || '').trim();
  if (!text) return null;

  // Match scaled ranges first (e.g. "Rs. 7.85 - 9.15 Lakh", "₹6.46 to 9.45 Lakh", "₹1.37L")
  const scaledRange =
    text.match(
      /(?:₹|rs\.?|inr)\s*(\d[\d,]*(?:\.\d{1,3})?)\s*(?:(?:[-–—]|\bto\b)\s*(?:₹|rs\.?|inr)?\s*\d[\d,]*(?:\.\d{1,3})?\s*)?(crores?|cr\b|lakhs?|lacs?|l(?![a-z/]))/i
    ) ||
    text.match(
      /\b(\d[\d,]*(?:\.\d{1,3})?)\s*(?:(?:[-–—]|\bto\b)\s*\d[\d,]*(?:\.\d{1,3})?\s*)?(crores?|lakhs?|lacs?)\b/i
    );
  if (scaledRange) {
    return parseScaledIndianNumber(scaledRange[1], scaledRange[2]);
  }

  const currencyFirst = text.match(/(?:₹|rs\.?|inr)\s*(\d[\d,]*(?:\.\d{1,3})?)/i);
  if (currencyFirst) {
    return parseScaledIndianNumber(currencyFirst[1], '');
  }

  return null;
}

export function parsePrice(raw) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : null;
  }
  const text = String(raw || '').trim();
  if (!text) return null;

  const strictScaled =
    text.match(
      /(?:₹|rs\.?|inr)\s*(\d[\d,]*(?:\.\d{1,3})?)\s*(?:(?:[-–—]|\bto\b)\s*(?:₹|rs\.?|inr)?\s*\d[\d,]*(?:\.\d{1,3})?\s*)?(crores?|cr\b|lakhs?|lacs?|l(?![a-z/]))/i
    ) ||
    text.match(
      /\b(\d[\d,]*(?:\.\d{1,3})?)\s*(?:(?:[-–—]|\bto\b)\s*\d[\d,]*(?:\.\d{1,3})?\s*)?(crores?|lakhs?|lacs?)\b/i
    );
  if (strictScaled) {
    return parseScaledIndianNumber(strictScaled[1], strictScaled[2]);
  }

  const match = text.match(/(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d{1,2})?)/i);
  if (!match) return null;

  return parseScaledIndianNumber(match[1], '');
}

export function cleanText(text) {
  return sanitizeScrapedText(text);
}
