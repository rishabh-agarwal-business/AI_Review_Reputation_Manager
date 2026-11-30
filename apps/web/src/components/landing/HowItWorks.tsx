import { Reveal } from './Reveal';

const STAR = 'M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z';

/** Step 1 demo: the front desk types a number and the request goes out. */
function SendDemo() {
  return (
    <div className="rounded-[var(--radius-field)] border border-line bg-paper p-4" aria-hidden="true">
      <p className="text-xs font-semibold text-slate">Customer’s mobile</p>
      <p className="mt-1 flex items-center rounded-[var(--radius-field)] border border-line bg-card px-3 py-2 font-semibold tabular-nums">
        <span className="text-slate">+91&nbsp;</span>
        <span className="demo-type inline-block overflow-hidden whitespace-nowrap">98765 43210</span>
        <span className="demo-caret ml-0.5 inline-block h-5 w-[2px] bg-brand" />
      </p>
      <p className="demo-sent mt-3 inline-flex items-center gap-1.5 rounded-full bg-leaf-soft px-3 py-1 text-sm font-semibold text-leaf">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12l5 5L20 7" />
        </svg>
        Sent on WhatsApp
      </p>
    </div>
  );
}

/** Step 2 demo: the customer taps the stars, then gets the same two choices as everyone. */
function RateDemo() {
  return (
    <div className="rounded-[var(--radius-field)] border border-line bg-paper p-4" aria-hidden="true">
      <p className="text-sm font-semibold">How was your visit?</p>
      <div className="mt-2 flex gap-1.5">
        {[0, 1, 2, 3, 4].map((i) => (
          <svg key={i} width="28" height="28" viewBox="0 0 24 24" className="demo-star fill-marigold" style={{ animationDelay: `${600 + i * 170}ms` }}>
            <path d={STAR} />
          </svg>
        ))}
      </div>
      <div className="demo-choices mt-3 flex flex-wrap gap-2">
        <span className="rounded-full bg-brand px-3 py-1 text-sm font-semibold text-on-brand">Post on Google</span>
        <span className="rounded-full border border-line bg-card px-3 py-1 text-sm font-semibold text-slate">Message the owner</span>
      </div>
    </div>
  );
}

/** Step 3 demo: a review arrives and a reply writes itself. */
function ReplyDemo() {
  return (
    <div className="rounded-[var(--radius-field)] border border-line bg-paper p-4" aria-hidden="true">
      <p className="flex items-center justify-between text-sm font-semibold">
        Neha Rawat
        <span className="flex">
          {[0, 1, 2, 3, 4].map((i) => (
            <svg key={i} width="14" height="14" viewBox="0 0 24 24" className="fill-marigold">
              <path d={STAR} />
            </svg>
          ))}
        </span>
      </p>
      <p className="mt-1 text-sm text-slate">Bilkul dard nahi hua!</p>
      <div className="mt-3 border-l-2 border-brand pl-3">
        <p className="text-xs font-semibold text-brand-ink">Reply drafted</p>
        <span className="demo-line mt-1.5 block h-2 w-[92%] rounded-full bg-brand/25" />
        <span className="demo-line mt-1.5 block h-2 w-[78%] rounded-full bg-brand/25" style={{ animationDelay: '1.1s' }} />
        <span className="demo-line mt-1.5 block h-2 w-[54%] rounded-full bg-brand/25" style={{ animationDelay: '1.4s' }} />
      </div>
    </div>
  );
}

const STEPS = [
  {
    title: 'Send a request after the visit',
    body: 'Your front desk types the customer’s number on their own phone. The WhatsApp message goes out later, with SMS as backup.',
    demo: <SendDemo />,
  },
  {
    title: 'Customers rate you in one tap',
    body: 'Every customer can post on Google. Anyone with a problem can also tell you privately, so you can fix it the same day.',
    demo: <RateDemo />,
  },
  {
    title: 'Every review gets a reply',
    body: 'New reviews land in one inbox with a reply already drafted in your tone, in English, Hindi or Hinglish.',
    demo: <ReplyDemo />,
  },
];

export function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-20 py-20 sm:py-28" aria-labelledby="how-h">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <p className="font-semibold text-brand-ink">How it works</p>
        <h2 id="how-h" className="mt-2 max-w-[24ch] text-[clamp(2rem,4vw,3rem)] tracking-[-0.02em]">
          From the front desk to a 5★ reply, in three steps
        </h2>
        <Reveal as="ol" className="how-steps relative mt-14 grid gap-6 md:grid-cols-3">
          <span className="how-line pointer-events-none absolute top-[27px] right-[16%] left-[16%] hidden h-[3px] rounded-full bg-gradient-to-r from-brand to-marigold md:block" aria-hidden="true" />
          {STEPS.map((s, i) => (
            <li key={s.title} className="rv relative flex flex-col" style={{ ['--i' as string]: i }}>
              <span className="relative z-[1] grid size-14 place-items-center self-start rounded-full bg-brand text-2xl font-bold text-on-brand shadow-[0_0_0_6px_var(--color-paper)] md:self-center" aria-hidden="true">
                {i + 1}
              </span>
              <div className="panel mt-5 flex flex-1 flex-col p-5">
                <h3 className="text-xl">{s.title}</h3>
                <p className="mt-2 text-slate">{s.body}</p>
                <div className="mt-auto pt-5">{s.demo}</div>
              </div>
            </li>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
