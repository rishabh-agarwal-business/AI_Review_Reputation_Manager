'use client';

import { useState } from 'react';
import { Stars } from '@/components/Stars';

const REPLIES = {
  English:
    'Thank you, Rohit! We’re sorry you had to wait. We’re looking at our evening schedule so it moves faster next time. — Sharma Dental',
  हिंदी: 'धन्यवाद रोहित जी! इंतज़ार के लिए हमें खेद है। हम शाम के समय को बेहतर कर रहे हैं ताकि अगली बार आपको कम रुकना पड़े। — शर्मा डेंटल',
  Hinglish: 'Thank you Rohit ji! Wait ke liye sorry. Hum evening slots better kar rahe hain taaki next time aapko kam rukna pade. — Sharma Dental',
} as const;
type Lang = keyof typeof REPLIES;

/** Same review, three reply languages. The visitor flips between them. */
export function LanguageDemo() {
  const [lang, setLang] = useState<Lang>('Hinglish');
  return (
    <div className="panel p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <span className="font-semibold">Rohit Bisht</span>
        <Stars value={4} size={16} />
      </div>
      <p className="mt-1 text-slate">Good treatment, but the waiting time in the evening was long.</p>
      <div className="mt-5 flex flex-wrap gap-2" role="tablist" aria-label="Reply language">
        {(Object.keys(REPLIES) as Lang[]).map((l) => (
          <button
            key={l}
            role="tab"
            aria-selected={lang === l}
            onClick={() => setLang(l)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors ${
              lang === l ? 'bg-brand text-on-brand shadow-sm' : 'border border-line text-slate hover:text-ink'
            }`}
          >
            {l}
          </button>
        ))}
      </div>
      <div className="mt-4 min-h-[6.5rem] border-l-2 border-marigold pl-4" role="tabpanel" aria-live="polite">
        <p className="text-sm font-semibold text-slate">Draft reply</p>
        <p key={lang} className="mt-1 animate-[fadein_.35s_ease]">
          {REPLIES[lang]}
        </p>
      </div>
      <p className="mt-4 text-sm text-slate">
        Drafts never invent offers, phone numbers or medical claims. Post them as they are, edit them, or let replies to 4–5★ reviews go out on their own.
      </p>
    </div>
  );
}
