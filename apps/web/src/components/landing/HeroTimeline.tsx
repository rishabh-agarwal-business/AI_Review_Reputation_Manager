'use client';

import { useEffect, useState } from 'react';
import { Stars } from '@/components/Stars';

interface Event {
  time: string;
  title: string;
  body?: string;
  stars?: number;
  kind: 'whatsapp' | 'rating' | 'google' | 'ai';
}

const EVENTS: Event[] = [
  {
    time: '6:42 pm',
    kind: 'whatsapp',
    title: 'Request sent on WhatsApp',
    body: 'Hi Neha, thank you for visiting Sharma Dental today! How did it go? Tap to rate, it takes 10 seconds.',
  },
  { time: '6:44 pm', kind: 'rating', title: 'Neha rated her visit', stars: 5 },
  {
    time: '6:46 pm',
    kind: 'google',
    title: 'New review on Google',
    body: 'Dr. Sharma ne bahut aaram se root canal kiya. Bilkul dard nahi hua!',
    stars: 5,
  },
  {
    time: '6:46 pm',
    kind: 'ai',
    title: 'Reply drafted in Hinglish',
    body: 'Thank you Neha ji! Aapka bharosa hamare liye sab kuch hai. Next check-up pe milte hain. — Sharma Dental',
  },
];

const DOT: Record<Event['kind'], string> = {
  whatsapp: 'bg-leaf',
  rating: 'bg-marigold',
  google: 'bg-brand',
  ai: 'bg-brand',
};

const FINAL = EVENTS.length + 1; // last phase: reply posted

/** The hero's one moving part: a single review, from WhatsApp request to posted reply. Loops; static if reduced motion. */
export function HeroTimeline() {
  const [phase, setPhase] = useState(FINAL);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let p = 0;
    let t: number;
    const tick = () => {
      p = p >= FINAL ? 0 : p + 1;
      setPhase(p);
      t = window.setTimeout(tick, p === 0 ? 700 : p === FINAL ? 5200 : 1700);
    };
    t = window.setTimeout(tick, 400);
    return () => window.clearTimeout(t);
  }, []);

  const posted = phase >= FINAL;

  return (
    <figure className="relative w-full max-w-md rounded-[1.25rem] border border-transparent bg-card p-5 text-ink dark:border-white/10 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.55)] sm:p-6" aria-label="Example: one review, start to finish">
      <figcaption className="flex items-center justify-between border-b border-line pb-3">
        <span className="font-semibold">Sharma Dental, Haldwani</span>
        <span className="text-sm text-slate">Today</span>
      </figcaption>
      <ol className="relative mt-4 space-y-4">
        <span className="absolute top-2 bottom-2 left-[4.6rem] w-px bg-line" aria-hidden="true" />
        {EVENTS.map((e, i) => {
          const shown = phase > i;
          return (
            <li
              key={e.title}
              className={`grid grid-cols-[4rem_1.2rem_1fr] items-start gap-x-2 transition-all duration-500 ${
                shown ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'
              }`}
            >
              <time className="pt-0.5 text-right text-sm text-slate tabular-nums">{e.time}</time>
              <span className={`relative z-10 mt-1.5 size-2.5 justify-self-center rounded-full ring-4 ring-card ${DOT[e.kind]}`} aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm font-semibold">{e.title}</p>
                {e.kind === 'rating' && (
                  <div className="mt-1">
                    <Stars value={shown ? (e.stars ?? 0) : 0} size={22} />
                  </div>
                )}
                {e.kind === 'whatsapp' && (
                  <p className="mt-1 rounded-[0.9rem] rounded-tl-sm bg-leaf-soft px-3 py-2 text-sm leading-snug">{e.body}</p>
                )}
                {e.kind === 'google' && (
                  <div className="mt-1 rounded-[var(--radius-field)] border border-line px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">Neha Rawat</span>
                      <Stars value={e.stars ?? 5} size={14} />
                    </div>
                    <p className="mt-0.5 text-sm text-slate">{e.body}</p>
                  </div>
                )}
                {e.kind === 'ai' && (
                  <div className="mt-1 border-l-2 border-marigold pl-3">
                    <p className="text-sm leading-snug">{e.body}</p>
                    <span
                      className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors duration-300 ${
                        posted ? 'bg-leaf-soft text-leaf' : 'bg-brand text-on-brand shadow-sm'
                      }`}
                      aria-live="polite"
                    >
                      {posted ? (
                        <>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
                            <path d="M5 12l5 5L20 7" />
                          </svg>
                          Reply posted at 6:47 pm
                        </>
                      ) : (
                        'Post reply'
                      )}
                    </span>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}
