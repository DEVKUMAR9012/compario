import {
  Smartphone,
  Laptop,
  Headphones,
  Watch,
  Monitor,
  Gamepad2,
  Camera,
  Cable,
  Shirt,
  Home,
  Sparkles,
  Dumbbell,
  BookOpen,
  ShoppingBasket,
  Tablet,
  Tv,
  Speaker,
  Cpu,
  Router,
  Refrigerator,
  Car,
  Bike,
  Music,
  type LucideIcon,
} from 'lucide-react';

export type CategoryGroup = 'electronics' | 'lifestyle' | 'mobility';

export interface Category {
  id: string;
  name: string;
  icon: LucideIcon;
  description: string;
  bannerGradient: string;
  group: CategoryGroup;
}

export const ELECTRONICS_CATEGORY: Category = {
  id: 'electronics',
  name: 'Electronics',
  icon: Cpu,
  description:
    'Smartphones, laptops, audio, TVs, gaming, cameras, appliances & PC gear across Indian retailers',
  bannerGradient: 'from-emerald-600 to-slate-900',
  group: 'electronics',
};

export const CATEGORIES: Category[] = [
  {
    id: 'smartphones',
    name: 'Smartphones',
    icon: Smartphone,
    description: 'Compare latest 5G phones, flagships, foldables & budget champions',
    bannerGradient: 'from-emerald-600 to-emerald-800',
    group: 'electronics',
  },
  {
    id: 'laptops',
    name: 'Laptops',
    icon: Laptop,
    description: 'Find best prices for ultrabooks, gaming rigs, MacBooks & creator workstations',
    bannerGradient: 'from-emerald-700 to-slate-900',
    group: 'electronics',
  },
  {
    id: 'fashion',
    name: 'Fashion',
    icon: Shirt,
    description: 'Compare sneakers, running shoes, jackets, jeans & apparel across Myntra, Ajio, Amazon & Flipkart',
    bannerGradient: 'from-emerald-600 to-teal-700',
    group: 'lifestyle',
  },
  {
    id: 'home-kitchen',
    name: 'Home & Kitchen',
    icon: Home,
    description: 'Air fryers, washing machines, ACs, vacuum cleaners, cookware & furniture across Indian retailers',
    bannerGradient: 'from-amber-600 to-orange-700',
    group: 'lifestyle',
  },
  {
    id: 'beauty',
    name: 'Beauty',
    icon: Sparkles,
    description: 'Skincare serums, sunscreens, hair care, trimmers & fragrances across Nykaa, Tira, Amazon & Flipkart',
    bannerGradient: 'from-rose-500 to-pink-700',
    group: 'lifestyle',
  },
  {
    id: 'sports',
    name: 'Sports',
    icon: Dumbbell,
    description: 'Badminton rackets, dumbbells, cycles, yoga mats & whey protein across Decathlon, HealthKart & more',
    bannerGradient: 'from-emerald-700 to-slate-800',
    group: 'lifestyle',
  },
  {
    id: 'books',
    name: 'Books',
    icon: BookOpen,
    description: 'Bestsellers, UPSC/JEE exam guides, self-help books & stationery at the lowest prices',
    bannerGradient: 'from-sky-600 to-indigo-700',
    group: 'lifestyle',
  },
  {
    id: 'grocery',
    name: 'Grocery',
    icon: ShoppingBasket,
    description: 'Compare coffee, tea, dry fruits, cooking oils & household staples across BigBasket, JioMart & Amazon',
    bannerGradient: 'from-lime-600 to-emerald-700',
    group: 'lifestyle',
  },
  {
    id: 'headphones',
    name: 'Headphones',
    icon: Headphones,
    description: 'Active noise cancelling headphones, audiophile cans & wireless earbuds',
    bannerGradient: 'from-emerald-500 to-emerald-700',
    group: 'electronics',
  },
  {
    id: 'smartwatches',
    name: 'Smartwatches',
    icon: Watch,
    description: 'Smart fitness trackers, rugged GPS watches & everyday wearables',
    bannerGradient: 'from-slate-700 to-slate-900',
    group: 'electronics',
  },
  {
    id: 'monitors',
    name: 'Monitors',
    icon: Monitor,
    description: '4K displays, high refresh rate gaming monitors, OLED & ultrawides',
    bannerGradient: 'from-emerald-600 to-teal-600',
    group: 'electronics',
  },
  {
    id: 'gaming',
    name: 'Gaming',
    icon: Gamepad2,
    description: 'Next-gen consoles, graphics cards, handhelds, controllers & peripherals',
    bannerGradient: 'from-emerald-700 to-slate-900',
    group: 'electronics',
  },
  {
    id: 'cameras',
    name: 'Cameras',
    icon: Camera,
    description: 'Mirrorless cameras, action cams, vlogging cameras, drones & creator gear',
    bannerGradient: 'from-amber-600 to-orange-600',
    group: 'electronics',
  },
  {
    id: 'accessories',
    name: 'Accessories',
    icon: Cable,
    description: 'GaN fast chargers, portable SSDs, docks, mechanical keyboards & desk gear',
    bannerGradient: 'from-cyan-600 to-blue-700',
    group: 'electronics',
  },
  {
    id: 'tablets',
    name: 'Tablets',
    icon: Tablet,
    description: 'iPad Air & Pro, Samsung Galaxy Tab, Xiaomi Pad, Lenovo Tab & Kindle e-readers',
    bannerGradient: 'from-emerald-600 to-cyan-700',
    group: 'electronics',
  },
  {
    id: 'smart-tvs',
    name: 'Smart TVs',
    icon: Tv,
    description: '4K QLED, OLED & Google TVs from Sony Bravia, LG, Samsung, TCL & Xiaomi + projectors',
    bannerGradient: 'from-slate-800 to-emerald-800',
    group: 'electronics',
  },
  {
    id: 'speakers-audio',
    name: 'Speakers & Audio',
    icon: Speaker,
    description: 'Dolby Atmos soundbars, Bluetooth speakers, Marshall, JBL, Bose & smart speakers',
    bannerGradient: 'from-emerald-700 to-teal-800',
    group: 'electronics',
  },
  {
    id: 'appliances',
    name: 'Appliances',
    icon: Refrigerator,
    description: 'Inverter Split ACs, refrigerators, washing machines, RO & HEPA air purifiers',
    bannerGradient: 'from-sky-700 to-emerald-800',
    group: 'electronics',
  },
  {
    id: 'pc-components',
    name: 'PC Components',
    icon: Cpu,
    description: 'AMD Ryzen & Intel CPUs, motherboards, DDR5 RAM, NVMe SSDs, PSUs & cooling gear',
    bannerGradient: 'from-slate-800 to-slate-950',
    group: 'electronics',
  },
  {
    id: 'networking-printers',
    name: 'Networking & Printers',
    icon: Router,
    description: 'Wi-Fi 6/7 routers, mesh systems, EcoTank & laser printers, scanners & webcams',
    bannerGradient: 'from-teal-700 to-emerald-900',
    group: 'electronics',
  },
  {
    id: 'cars-vehicles',
    name: 'Cars & Vehicles',
    icon: Car,
    description: 'Compare ex-showroom & on-road prices across CarDekho, CarWale, ZigWheels & Cars24',
    bannerGradient: 'from-slate-800 to-emerald-900',
    group: 'mobility',
  },
  {
    id: 'bikes-scooters',
    name: 'Bikes & Scooters',
    icon: Bike,
    description: 'Royal Enfield, Yamaha, TVS, Bajaj, Honda & EV scooters across BikeWale, BikeDekho & Flipkart',
    bannerGradient: 'from-emerald-700 to-slate-900',
    group: 'mobility',
  },
  {
    id: 'musical-instruments',
    name: 'Musical Instruments',
    icon: Music,
    description: 'Acoustic & electric guitars, digital pianos, keyboards & audio gear across Bajaao, Amazon & more',
    bannerGradient: 'from-emerald-600 to-teal-800',
    group: 'mobility',
  },
];

export const ELECTRONICS_CATEGORIES = CATEGORIES.filter((c) => c.group === 'electronics');
export const OTHER_CATEGORIES = CATEGORIES.filter((c) => c.group === 'lifestyle');
export const MOBILITY_CATEGORIES = CATEGORIES.filter((c) => c.group === 'mobility');
export const ELECTRONICS_CATEGORY_IDS = new Set(ELECTRONICS_CATEGORIES.map((c) => c.id));
export const CATEGORY_MAP = new Map([
  [ELECTRONICS_CATEGORY.id, ELECTRONICS_CATEGORY],
  ...CATEGORIES.map((c) => [c.id, c] as const),
]);
