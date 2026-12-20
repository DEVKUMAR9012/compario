import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../lib/foodMotionUtils';

/** Rupee amount that counts up (or down) to its new value. */
export function CountUp({ value, duration = 800, className }: { value: number; duration?: number; className?: string }) {
  const safeTarget = Math.max(0, Math.round(Number(value) || 0));
  const reduced = prefersReducedMotion();
  const [shown, setShown] = useState(() => (reduced ? safeTarget : 0));
  const from = useRef(reduced ? safeTarget : 0);

  useEffect(() => {
    if (reduced) {
      from.current = safeTarget;
      return;
    }
    const start = from.current;
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / duration);
      const eased = 1 - Math.pow(1 - k, 3);
      const next = Math.round(start + (safeTarget - start) * eased);
      from.current = next;
      setShown(next);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [safeTarget, duration, reduced]);

  const displayValue = reduced ? safeTarget : shown;
  return <span className={className}>₹{displayValue.toLocaleString('en-IN')}</span>;
}
