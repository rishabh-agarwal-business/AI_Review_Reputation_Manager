'use client';

import { ElementType, ReactNode, useEffect, useRef, useState } from 'react';

/**
 * Plays its children's entrance once, when it first scrolls into view (CSS in globals.css: [data-reveal]).
 * Content is only hidden while JavaScript runs (html.js), so it is always visible to crawlers and without JS.
 */
export function Reveal({ as: Tag = 'div', className = '', children, threshold = 0.25 }: { as?: ElementType; className?: string; children: ReactNode; threshold?: number }) {
  const ref = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!('IntersectionObserver' in window)) {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true);
          io.disconnect();
        }
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return (
    <Tag ref={ref} data-reveal="" data-shown={shown ? '' : undefined} className={className}>
      {children}
    </Tag>
  );
}
