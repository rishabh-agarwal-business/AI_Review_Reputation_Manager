import Link from 'next/link';

/** Shown in place of an add-on's pages when the business hasn't added it. */
export function AddonUpsell({ name, pitch, points }: { name: string; pitch: string; points: string[] }) {
  return (
    <div className="panel max-w-xl p-5">
      <p className="text-sm font-semibold text-brand-ink">Add-on</p>
      <h2 className="mt-1 text-2xl">{name}</h2>
      <p className="mt-2 text-slate">{pitch}</p>
      <ul className="mt-4 space-y-1 text-sm">
        {points.map((p) => (
          <li key={p} className="flex gap-2">
            <span className="text-leaf" aria-hidden="true">
              ✓
            </span>
            {p}
          </li>
        ))}
      </ul>
      <Link href="/dashboard/billing" className="btn-primary mt-5 inline-flex">
        Add it in Billing
      </Link>
    </div>
  );
}

export const SALES_AGENT_PITCH = {
  name: 'WhatsApp sales agent',
  pitch: 'Your customers message your WhatsApp number at all hours. The AI answers them in Hinglish from your price list, takes orders and bookings, and passes the chat to you when it should.',
  points: ['Replies 24×7 from your catalogue and prices', 'Takes orders and bookings', 'Hands over to you when needed', 'Shared inbox for your staff'],
};
