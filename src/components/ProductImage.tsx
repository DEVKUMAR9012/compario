import { useState } from 'react';
import { Package } from 'lucide-react';

interface ProductImageProps {
  src?: string | null;
  alt: string;
  fallbackLabel?: string;
  className?: string;
  iconClassName?: string;
  labelClassName?: string;
}

/** Product image with no-referrer loading and clean fallback placeholder on broken or missing URLs. */
export default function ProductImage({
  src,
  alt,
  fallbackLabel,
  className = 'w-full h-full object-contain',
  iconClassName = 'w-6 h-6 text-text-secondary/40',
  labelClassName = 'text-xs font-medium text-text-secondary mt-1 line-clamp-1',
}: ProductImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const cleanSrc = typeof src === 'string' ? src.trim() : '';

  if (!cleanSrc || failedSrc === cleanSrc) {
    return (
      <div className="flex flex-col items-center justify-center text-center text-text-secondary">
        <Package className={iconClassName} />
        {fallbackLabel && <span className={labelClassName}>{fallbackLabel}</span>}
      </div>
    );
  }

  return (
    <img
      src={cleanSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailedSrc(cleanSrc)}
      className={className}
    />
  );
}
