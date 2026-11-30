import type { Metadata } from 'next';
import Link from 'next/link';
import { GoogleButton } from '@/components/GoogleButton';
import { LEGAL_LINKS } from '@/components/LegalLayout';
import { HeroTimeline } from '@/components/landing/HeroTimeline';
import { LandingNav } from '@/components/landing/LandingNav';
import { LanguageDemo } from '@/components/landing/LanguageDemo';
import { PricingTable } from '@/components/landing/PricingTable';
import { Mark, Stars } from '@/components/Stars';

export const metadata: Metadata = {
  title: { absolute: 'Rating Badhao: more Google reviews, every one answered' },
};

const BUSINESSES = ['Dental clinics', 'Salons', 'Restaurants', 'Gyms', 'Coaching centres', 'Pharmacies', 'Car service'];

const STEPS = [
  {
    title: 'Send a request after the visit',
    body: 'Type the customer’s number, or let your front desk do it from their phone. They get a WhatsApp message, with SMS as a fallback.',
  },
  {
    title: 'Customers rate you in one tap',
    body: 'Happy customers go straight to your Google review page. Unhappy ones can tell you privately first, and anyone can still post on Google.',
  },
  {
    title: 'Every review gets a reply',
    body: 'New Google reviews show up in one inbox with a reply already drafted in your tone, in English, Hindi or Hinglish.',
  },
];

const MORE = [
  ['QR and NFC stands', 'Print a counter card for each branch. Customers scan or tap and land on your rating page.'],
  ['Staff links, no passwords', 'Each receptionist gets a private link to send requests from their own phone.'],
  ['Branch and staff leaderboard', 'See which branch and which person brings in the most reviews, week by week.'],
  ['GST invoices', 'Pay by UPI AutoPay or card. A GST invoice with your GSTIN lands in your account every month.'],
] as const;

const FAQ = [
  [
    'Is this allowed by Google?',
    'Yes. Asking customers for reviews is fine. Every customer, whatever they rate you, sees a link to post on Google. We never hide the option or post reviews for anyone.',
  ],
  [
    'Do I need the WhatsApp Business API?',
    'No. Messages go out from our verified WhatsApp sender with your business name in them, and fall back to SMS if WhatsApp fails.',
  ],
  [
    'Which Google account do I connect?',
    'The one that manages your Google Business Profile. We only ask for permission to read reviews and post replies.',
  ],
  [
    'Can I sign in with Gmail?',
    'Yes. Use “Continue with Google” on the sign-in page. If you already have an account with the same email, it opens that account.',
  ],
  ['What happens after the 14-day trial?', 'Pick a plan to keep sending requests and AI replies. If you don’t, your review page keeps working and nothing is deleted.'],
  ['Can I cancel any time?', 'Yes, from the billing page. Your plan stays active until the end of the period you paid for.'],
] as const;

function AlertMock() {
  return (
    <div className="theme-light w-full max-w-sm rounded-[1.1rem] bg-[#e7ded3] p-4 shadow-xl shadow-black/10">
      <div className="rounded-[0.9rem] rounded-tl-sm bg-white p-3.5 text-[#15173a] shadow-sm">
        <p className="text-sm font-semibold text-chilli">New 1★ review at Sharma Dental, Kathgodam</p>
        <p className="mt-1 text-sm">“Waited 50 minutes past my appointment. Nobody told us anything.”</p>
        <p className="mt-2 text-sm">A calm reply is drafted. Open it: ratingbadhao.in/rv/8f2k</p>
        <p className="mt-1 text-right text-xs text-slate">2:14 pm</p>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <>
      <LandingNav />
      <main>
        {/* Hero */}
        <section className="relative overflow-hidden bg-night pt-28 pb-20 text-white sm:pt-32 lg:pb-28">
          <div className="hero-glow pointer-events-none absolute inset-0" aria-hidden="true" />
          <svg
            className="pointer-events-none absolute -right-40 -bottom-48 hidden w-[44rem] text-white/[0.035] lg:block"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path fill="currentColor" d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" />
          </svg>
          <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-4 sm:px-6 lg:grid-cols-[1.1fr_1fr]">
            <div>
              <Stars value={5} size={28} label="Five stars" />
              <h1 className="mt-6 max-w-[14ch] text-[clamp(2.6rem,6.2vw,4.75rem)] leading-[1.02] font-bold tracking-[-0.025em]">
                More Google reviews. Every one answered.
              </h1>
              <p className="mt-6 max-w-[46ch] text-lg text-white/75">
                Ask every customer for a review on WhatsApp, reply to each one with AI in your own voice, and hear about a bad review
                within minutes, not weeks.
              </p>
              <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-start">
                <Link href="/signup" data-track="hero_trial" className="btn whitespace-nowrap bg-marigold px-6 py-3 text-lg text-[#1a1206] shadow-[0_10px_30px_-10px_rgb(245_158_11/0.7)] hover:bg-[#fbbf24]">
                  Start 14-day free trial
                </Link>
                <GoogleButton label="Sign up with Google" className="px-6 py-3 text-lg" hideWhenDisabled />
              </div>
              <p className="mt-4 text-sm text-white/60">No card needed. Set up in about 10 minutes.</p>
            </div>
            <div className="flex justify-center lg:justify-end">
              <HeroTimeline />
            </div>
          </div>
        </section>

        <section className="border-b border-line bg-card" aria-label="Who it is for">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-2 px-4 sm:px-6 py-6 text-slate">
            <span className="font-semibold text-ink">Made for local businesses in India:</span>
            {BUSINESSES.map((b) => (
              <span key={b}>{b}</span>
            ))}
          </div>
        </section>

        {/* How it works: a real sequence, so it is numbered */}
        <section id="how" className="scroll-mt-20 py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="max-w-[22ch] text-[clamp(2rem,4vw,3rem)] tracking-[-0.02em]">From the front desk to a 5★ reply, in three steps</h2>
            <ol className="mt-14 grid gap-10 md:grid-cols-3 md:gap-8">
              {STEPS.map((s, i) => (
                <li key={s.title} className="border-t-2 border-brand pt-6">
                  <span className="text-5xl font-bold text-marigold tabular-nums" aria-hidden="true">
                    {i + 1}
                  </span>
                  <h3 className="mt-3 text-xl">{s.title}</h3>
                  <p className="mt-2 text-slate">{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-20 border-y border-line bg-card py-20 sm:py-28">
          <div className="mx-auto grid max-w-6xl gap-16 px-4 sm:px-6">
            <div className="grid items-center gap-10 lg:grid-cols-2">
              <div>
                <h2 className="text-[clamp(1.8rem,3.4vw,2.6rem)] tracking-[-0.02em]">Replies that sound like you, in the language your customer wrote in</h2>
                <p className="mt-4 max-w-[52ch] text-lg text-slate">
                  Tell us your tone once. Every new review gets a draft that thanks the customer by name, answers what they actually said,
                  and signs off as your business. Try switching the language.
                </p>
              </div>
              <LanguageDemo />
            </div>

            <div className="grid items-center gap-10 lg:grid-cols-2">
              <div className="order-2 flex justify-center lg:order-1 lg:justify-start">
                <AlertMock />
              </div>
              <div className="order-1 lg:order-2">
                <h2 className="text-[clamp(1.8rem,3.4vw,2.6rem)] tracking-[-0.02em]">Know about a bad review before the next customer reads it</h2>
                <p className="mt-4 max-w-[52ch] text-lg text-slate">
                  Anything 3★ or below lands on your WhatsApp with a reply ready. Private complaints from the rating page arrive the same
                  way, so you can call the customer back the same day.
                </p>
              </div>
            </div>

            <dl className="grid gap-x-10 gap-y-8 border-t border-line pt-12 sm:grid-cols-2 lg:grid-cols-4">
              {MORE.map(([t, d]) => (
                <div key={t}>
                  <dt className="font-semibold">{t}</dt>
                  <dd className="mt-1 text-slate">{d}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="scroll-mt-20 py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-[clamp(2rem,4vw,3rem)] tracking-[-0.02em]">Simple monthly pricing</h2>
            <p className="mt-3 max-w-[56ch] text-lg text-slate">Prices are before 18% GST. Change or cancel your plan any time.</p>
            <PricingTable />
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-20 border-t border-line bg-card py-20 sm:py-28">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[1fr_2fr]">
            <h2 className="text-[clamp(2rem,4vw,3rem)] tracking-[-0.02em]">Questions owners ask us</h2>
            <div className="divide-y divide-line border-y border-line">
              {FAQ.map(([q, a]) => (
                <details key={q} className="group py-5">
                  <summary className="flex list-none items-center justify-between gap-4 text-lg font-semibold [&::-webkit-details-marker]:hidden">
                    {q}
                    <span className="grid size-8 shrink-0 place-items-center rounded-full border border-line transition-transform duration-300 group-open:rotate-45" aria-hidden="true">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                        <path d="M12 5v14M5 12h14" />
                      </svg>
                    </span>
                  </summary>
                  <p className="mt-3 max-w-[62ch] text-slate">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Closing CTA */}
        <section className="bg-night py-20 text-white">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-8 px-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="max-w-[20ch] text-[clamp(2rem,4vw,3rem)] tracking-[-0.02em]">Your next happy customer could be a review by tonight</h2>
              <p className="mt-3 text-white/70">14 days free. No card. Cancel any time.</p>
            </div>
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-start">
              <Link href="/signup" data-track="footer_cta_trial" className="btn whitespace-nowrap bg-marigold px-6 py-3 text-lg text-[#1a1206] shadow-[0_10px_30px_-10px_rgb(245_158_11/0.7)] hover:bg-[#fbbf24]">
                Start free trial
              </Link>
              <GoogleButton label="Continue with Google" className="px-6 py-3 text-lg" hideWhenDisabled />
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-paper">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 sm:px-6 py-10 text-sm text-slate sm:flex-row sm:items-center sm:justify-between">
          <Mark />
          <nav className="flex flex-wrap gap-x-6 gap-y-2" aria-label="Footer">
            <a href="#pricing" className="hover:text-ink">
              Pricing
            </a>
            <a href="#faq" className="hover:text-ink">
              FAQ
            </a>
            <Link href="/login" data-track="footer_sign_in" className="hover:text-ink">
              Sign in
            </Link>
            <Link href="/signup" data-track="footer_link_trial" className="hover:text-ink">
              Start free trial
            </Link>
            {LEGAL_LINKS.map(([href, label]) => (
              <Link key={href} href={href} className="hover:text-ink">
                {label}
              </Link>
            ))}
          </nav>
          <p>© {new Date().getFullYear()} Rating Badhao</p>
        </div>
      </footer>
    </>
  );
}
