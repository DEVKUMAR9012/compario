export const PLATFORM_META: Record<
  'Swiggy' | 'Zomato' | 'Magicpin',
  { dotClass: string; badgeText: string }
> = {
  Swiggy: { dotClass: 'bg-orange-500', badgeText: 'Swiggy' },
  Zomato: { dotClass: 'bg-rose-600', badgeText: 'Zomato' },
  Magicpin: { dotClass: 'bg-emerald-600', badgeText: 'Magicpin' },
};

export function formatInr(val: number) {
  return `₹${Math.round(Number(val || 0)).toLocaleString('en-IN')}`;
}
