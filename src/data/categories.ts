import { Smartphone, Laptop, Headphones, Watch, Monitor, Gamepad2, Camera, Cable, type LucideIcon } from 'lucide-react';

export interface Category {
  id: string;
  name: string;
  icon: LucideIcon;
  description: string;
  bannerGradient: string;
}

export const CATEGORIES: Category[] = [
  {
    id: 'smartphones',
    name: 'Smartphones',
    icon: Smartphone,
    description: 'Compare latest 5G phones, flagships, foldables & budget champions',
    bannerGradient: 'from-emerald-600 to-emerald-800',
  },
  {
    id: 'laptops',
    name: 'Laptops',
    icon: Laptop,
    description: 'Find best prices for ultrabooks, gaming rigs, MacBooks & creator workstations',
    bannerGradient: 'from-emerald-700 to-slate-900',
  },
  {
    id: 'headphones',
    name: 'Headphones',
    icon: Headphones,
    description: 'Active noise cancelling headphones, audiophile cans & wireless earbuds',
    bannerGradient: 'from-emerald-500 to-emerald-700',
  },
  {
    id: 'smartwatches',
    name: 'Smartwatches',
    icon: Watch,
    description: 'Smart fitness trackers, rugged GPS watches & everyday wearables',
    bannerGradient: 'from-slate-700 to-slate-900',
  },
  {
    id: 'monitors',
    name: 'Monitors',
    icon: Monitor,
    description: '4K displays, high refresh rate gaming monitors, OLED & ultrawides',
    bannerGradient: 'from-emerald-600 to-teal-600',
  },
  {
    id: 'gaming',
    name: 'Gaming',
    icon: Gamepad2,
    description: 'Next-gen consoles, graphics cards, handhelds, controllers & peripherals',
    bannerGradient: 'from-emerald-700 to-slate-900',
  },
  {
    id: 'cameras',
    name: 'Cameras',
    icon: Camera,
    description: 'Mirrorless cameras, action cams, vlogging cameras, drones & creator gear',
    bannerGradient: 'from-amber-600 to-orange-600',
  },
  {
    id: 'accessories',
    name: 'Accessories',
    icon: Cable,
    description: 'GaN fast chargers, portable SSDs, docks, mechanical keyboards & desk gear',
    bannerGradient: 'from-cyan-600 to-blue-700',
  },
];

export const CATEGORY_MAP = new Map(CATEGORIES.map(c => [c.id, c]));
