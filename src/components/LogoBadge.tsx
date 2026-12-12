import { useState } from 'react';
import { Store } from 'lucide-react';

interface LogoBadgeProps {
  src?: string | null;
  alt: string;
  size?: 'sm' | 'md';
  showFallbackIcon?: boolean;
}

/** Local store/brand icon with graceful fallback when an icon is missing or fails to load. */
export default function LogoBadge({
  src,
  alt,
  size = 'sm',
  showFallbackIcon = true,
}: LogoBadgeProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const cleanSrc = typeof src === 'string' ? src.trim() : '';

  const isWideWordmark =
    cleanSrc.endsWith('.svg') &&
    /(?:amazon|flipkart|reliance-digital|ebay|blinkit|zomato|swiggy|paytm|phonepe|ikea|aliexpress|target)\./i.test(
      cleanSrc
    );

  if (!cleanSrc || failedSrc === cleanSrc) {
    if (!showFallbackIcon) return null;
    return (
      <span
        className={`inline-flex items-center justify-center rounded-md bg-emerald-50 text-emerald-700 shrink-0 ${
          size === 'md' ? 'h-7 w-7' : 'h-4 w-4'
        }`}
      >
        <Store className={size === 'md' ? 'w-4 h-4' : 'w-3 h-3'} />
      </span>
    );
  }

  if (size === 'md') {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-md bg-white border border-slate-200/80 px-1.5 py-1 shrink-0 ${
          isWideWordmark ? 'h-7 w-20' : 'h-7 w-7'
        }`}
      >
        <img
          src={cleanSrc}
          alt={alt}
          loading="lazy"
          onError={() => setFailedSrc(cleanSrc)}
          className="max-h-full max-w-full object-contain"
        />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center justify-center rounded bg-white shrink-0 ${
        isWideWordmark ? 'h-4 max-w-[3.25rem] px-0.5' : 'h-4 w-4'
      }`}
    >
      <img
        src={cleanSrc}
        alt={alt}
        loading="lazy"
        onError={() => setFailedSrc(cleanSrc)}
        className="max-h-full max-w-full object-contain"
      />
    </span>
  );
}
