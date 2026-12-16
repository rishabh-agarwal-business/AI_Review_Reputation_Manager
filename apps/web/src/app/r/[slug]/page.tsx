'use client';

import { use, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { api, ApiError } from '@/lib/api';
import { FullPageLoader } from '@/components/ui';
import { PhoneField } from '@/components/PhoneField';

interface PageData {
  visitId: string;
  businessName: string;
  locationName: string;
  logoUrl: string | null;
  googleReviewUrl: string | null;
  address: string | null;
  directionsUrl: string | null;
  customerName: string | null;
}

type Step = 'rate' | 'choose' | 'feedback' | 'done';

const PROMPTS = ['', 'Very bad', 'Bad', 'Okay', 'Good', 'Excellent'];

function Funnel({ slug }: { slug: string }) {
  const params = useSearchParams();
  const [data, setData] = useState<PageData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rating, setRating] = useState(0);
  const [step, setStep] = useState<Step>('rate');
  const [sending, setSending] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // one visit per page load, also under React strict mode
    started.current = true;
    const qs = new URLSearchParams();
    if (params.get('t')) qs.set('t', params.get('t')!);
    if (params.get('src')) qs.set('src', params.get('src')!);
    api<PageData>(`/public/funnel/${encodeURIComponent(slug)}/visits?${qs}`, { method: 'POST' })
      .then(setData)
      .catch((e) => setError(e instanceof ApiError && e.status === 404 ? e.message : 'Couldn’t load this page. Check your connection and try again.'));
  }, [slug, params]);

  async function rate(value: number) {
    if (!data) return;
    setRating(value);
    setError(null);
    try {
      await api(`/public/funnel/visits/${data.visitId}/rate`, { body: { rating: value } });
      // Every rating gets the same two choices (Google's review policy): post on Google, or tell the owner privately.
      setStep(data.googleReviewUrl ? 'choose' : 'feedback');
    } catch {
      setError('Couldn’t save your rating. Check your connection and tap a star again.');
    }
  }

  function openGoogle() {
    if (!data?.googleReviewUrl) return;
    void api(`/public/funnel/visits/${data.visitId}/google`, { method: 'POST' }).catch(() => undefined);
    window.location.href = data.googleReviewUrl;
  }

  async function sendFeedback(form: FormData) {
    if (!data) return;
    setSending(true);
    setError(null);
    try {
      await api(`/public/funnel/visits/${data.visitId}/feedback`, {
        body: Object.fromEntries([...form.entries()].filter(([, v]) => v !== '')),
      });
      setStep('done');
    } catch (e) {
      setError(e instanceof ApiError ? (e.issues?.[0]?.message ?? e.message) : 'Couldn’t send. Try again.');
    } finally {
      setSending(false);
    }
  }

  if (error && !data) return <Centered>{error}</Centered>;
  if (!data) return <FullPageLoader />;

  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col px-4 sm:px-6 py-8">
      <header className="flex items-center gap-3">
        {data.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={data.logoUrl} alt="" className="size-12 rounded-[var(--radius-field)] border border-line bg-white object-contain" />
        ) : (
          <span className="grid size-12 place-items-center rounded-[var(--radius-field)] bg-brand text-xl font-bold text-on-brand" aria-hidden="true">
            {data.businessName[0]}
          </span>
        )}
        <div className="min-w-0">
          <p className="font-bold leading-tight">{data.businessName}</p>
          {data.locationName !== data.businessName && <p className="text-sm text-slate">{data.locationName}</p>}
          {data.address && <p className="truncate text-sm text-slate">{data.address}</p>}
        </div>
        {data.directionsUrl && (
          <a
            href={data.directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1.5 text-sm font-semibold text-brand-ink hover:border-brand/50"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 11l18-8-8 18-2-8z" />
            </svg>
            Directions<span className="sr-only"> to {data.businessName} (opens Google Maps)</span>
          </a>
        )}
      </header>

      <section className="mt-14 flex-1 page-enter" aria-live="polite">
        {step === 'rate' && (
          <>
            <h1 className="text-3xl">
              {data.customerName ? `${data.customerName}, how` : 'How'} was your visit?
            </h1>
            <p lang="hi" className="mt-1 text-lg text-slate">
              आपका अनुभव कैसा रहा?
            </p>
            <div className="mt-10 flex justify-between" role="radiogroup" aria-label="Your rating">
              {[1, 2, 3, 4, 5].map((v) => (
                <button
                  key={v}
                  role="radio"
                  aria-checked={rating === v}
                  aria-label={`${v} star${v > 1 ? 's' : ''}: ${PROMPTS[v]}`}
                  onClick={() => rate(v)}
                  className="group grid size-16 place-items-center rounded-full transition-transform active:scale-90"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className={`size-14 ${v <= rating ? 'pop' : ''}`}
                    style={v <= rating ? { animationDelay: `${(v - 1) * 45}ms` } : undefined}
                    aria-hidden="true"
                  >
                    <path
                      d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z"
                      className={`transition-colors duration-200 ${v <= rating ? 'fill-marigold' : 'fill-line group-hover:fill-marigold/40'}`}
                    />
                  </svg>
                </button>
              ))}
            </div>
            <p className="mt-3 flex justify-between text-sm text-slate" aria-hidden="true">
              <span>Very bad</span>
              <span>Excellent</span>
            </p>
            {error && (
              <p role="alert" className="mt-4 text-sm text-chilli">
                {error}
              </p>
            )}
          </>
        )}

        {step === 'choose' && (
          <>
            <h1 className="text-3xl">{rating >= 4 ? 'Thank you! That made our day.' : 'Thank you for telling us.'}</h1>
            <p className="mt-2 text-lg text-slate">
              {rating >= 4
                ? 'Would you share it on Google? It helps other people find us.'
                : 'You can post a review on Google, or send a message to the owner. Or both.'}
            </p>
            <button onClick={openGoogle} className="btn-primary mt-8 w-full py-4 text-lg">
              Write a Google review
            </button>
            <button onClick={() => setStep('feedback')} className="btn-secondary mt-3 w-full py-3">
              Send a private message to the owner
            </button>
          </>
        )}

        {step === 'feedback' && (
          <>
            <h1 className="text-3xl">{rating <= 3 ? 'What went wrong?' : 'Tell us more'}</h1>
            <p className="mt-2 text-slate">This goes straight to the owner, not to the public. It doesn’t stop you posting on Google too.</p>
            <form
              className="mt-6 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void sendFeedback(new FormData(e.currentTarget));
              }}
            >
              <div>
                <label htmlFor="message" className="label">
                  Your message
                </label>
                <textarea id="message" name="message" rows={5} required className="field" />
              </div>
              {!data.customerName && (
                <>
                  <div>
                    <label htmlFor="customerName" className="label">
                      Name (optional)
                    </label>
                    <input id="customerName" name="customerName" className="field" autoComplete="name" />
                  </div>
                  <PhoneField label="Phone, if you’d like a call back (optional)" name="customerPhone" autoComplete="tel-national" />
                </>
              )}
              {error && (
                <p role="alert" className="text-sm text-chilli">
                  {error}
                </p>
              )}
              <button className="btn-primary w-full py-3" disabled={sending}>
                {sending ? 'Sending…' : 'Send to the owner'}
              </button>
            </form>
          </>
        )}

        {step === 'done' && (
          <>
            <h1 className="text-3xl">Thank you{data.customerName ? `, ${data.customerName}` : ''}.</h1>
            <p className="mt-2 text-lg text-slate">
              {rating <= 3 ? 'The owner has your message and will look into it.' : 'We’re glad you came in.'}
            </p>
          </>
        )}
      </section>

      {/* Google's policy: every customer, whatever their rating, can choose to post publicly, at every step. */}
      {data.googleReviewUrl && step !== 'choose' && (
        <footer className="mt-10 text-center text-sm text-slate">
          Prefer to post publicly?{' '}
          <button onClick={openGoogle} className="font-semibold text-ink underline underline-offset-4">
            Review us on Google
          </button>
        </footer>
      )}
    </main>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="grid min-h-dvh place-items-center px-6 text-center text-slate">{children}</div>;
}

export default function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return (
    <Suspense>
      <Funnel slug={slug} />
    </Suspense>
  );
}
