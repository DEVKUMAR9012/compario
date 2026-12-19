import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { FOOD_EMOJIS, prefersReducedMotion } from '../lib/foodMotionUtils';

// Deterministic layout so server and client render the same markup.
const SKY = Array.from({ length: 16 }, (_, k) => ({
  emoji: FOOD_EMOJIS[k % FOOD_EMOJIS.length],
  left: (k * 6.3 + ((k * 37) % 5)) % 96,
  size: 18 + ((k * 13) % 22),
  duration: 11 + ((k * 7) % 9),
  delay: -((k * 5) % 14),
}));

/** Food emojis drifting up behind the hero. Put inside a `relative isolate overflow-hidden` parent. */
export function FoodSky() {
  return (
    <div className="fm-sky" aria-hidden="true">
      {SKY.map((s, k) => (
        <i
          key={k}
          style={{
            left: `${s.left}%`,
            fontSize: s.size,
            animationDuration: `${s.duration}s`,
            animationDelay: `${s.delay}s`,
          }}
        >
          {s.emoji}
        </i>
      ))}
    </div>
  );
}

/** Headline whose words bounce in one after another. */
export function AnimatedWords({ text, className = '' }: { text: string; className?: string }) {
  return (
    <span className={className} aria-label={text}>
      {text.split(' ').map((word, k) => (
        <span key={`${word}-${k}`} aria-hidden="true" className="fm-word" style={{ '--k': k } as CSSProperties}>
          {word}
        </span>
      ))}
    </span>
  );
}

/**
 * Dashed road with a scooter. It idles across slowly, and rides fast
 * whenever `rideKey` changes (bump it on every search).
 */
export function ScooterRoad({ rideKey, className = '' }: { rideKey: number; className?: string }) {
  const [endedRideKey, setEndedRideKey] = useState(0);
  const fast = rideKey > 0 && endedRideKey !== rideKey;

  return (
    <div className={`fm-road ${className}`} aria-hidden="true">
      <div
        key={rideKey}
        className={fast ? 'fm-scoot fm-scoot-go' : 'fm-scoot'}
        onAnimationEnd={(e) => {
          if (e.animationName === 'fm-ride-fast') setEndedRideKey(rideKey);
        }}
      >
        <span>🛵</span>
      </div>
    </div>
  );
}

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
