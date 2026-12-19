export const FOOD_EMOJIS = ['🍕', '🍔', '🍟', '🌮', '🍩', '🍜', '🍣', '🧁', '🥐', '🍦', '🍉', '🥞'];

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/** One-shot burst of emojis flying out from a viewport point. */
export function burstEmojis(x: number, y: number, emojis: string[] = FOOD_EMOJIS) {
  if (typeof document === 'undefined' || prefersReducedMotion()) return;
  emojis.forEach((emoji, k) => {
    const el = document.createElement('span');
    el.textContent = emoji;
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = `position:fixed;left:${x}px;top:${y}px;font-size:26px;z-index:9999;pointer-events:none`;
    document.body.appendChild(el);
    const angle = (k / emojis.length) * Math.PI * 2;
    const dist = 80 + Math.random() * 90;
    const spin = Math.random() * 200 - 100;
    const cleanupTimer = window.setTimeout(() => el.remove(), 1100);
    el.animate(
      [
        { transform: 'translate(-50%,-50%) scale(.3)', opacity: 1 },
        {
          transform: `translate(calc(-50% + ${Math.cos(angle) * dist}px),calc(-50% + ${Math.sin(angle) * dist}px)) scale(1.2) rotate(${spin}deg)`,
          opacity: 0,
        },
      ],
      { duration: 900, easing: 'cubic-bezier(.2,.8,.3,1)' }
    ).onfinish = () => {
      window.clearTimeout(cleanupTimer);
      el.remove();
    };
  });
}

/**
 * Circle reveal from the click point while navigating (View Transitions API).
 * Falls back to a plain navigation where unsupported.
 */
export function revealNavigate(go: () => void, x: number, y: number) {
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => { ready: Promise<void> };
  };
  if (!doc.startViewTransition || prefersReducedMotion()) {
    go();
    return;
  }
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const transition = doc.startViewTransition(go);
  transition.ready
    .then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 750, easing: 'cubic-bezier(.7,0,.2,1)', pseudoElement: '::view-transition-new(root)' }
      );
    })
    .catch(() => {});
}
