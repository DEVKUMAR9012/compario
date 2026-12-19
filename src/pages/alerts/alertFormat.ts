export function formatInr(amount: number) {
  return `₹${Math.round(Number(amount || 0)).toLocaleString('en-IN')}`;
}
