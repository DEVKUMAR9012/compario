// Accept a copied share message or a bare retailer domain with a product path.
// Network validation is always performed again by the server.
export function productLink(input) {
  const text = String(input || '').trim();
  const link = text.match(/(?:^|[\s(<])((?:https?:\/\/|(?:[a-z0-9-]+\.)+[a-z]{2,}\/)[^\s<>"\u200b]+)/i)?.[1];
  if (!link) return '';
  let clean = link.replace(/&amp;/gi, '&').replace(/[.,!;]+$/, '');
  if (clean.endsWith(')') && !clean.includes('(')) clean = clean.slice(0, -1);
  return /^https?:\/\//i.test(clean) ? clean : 'https://' + clean;
}
