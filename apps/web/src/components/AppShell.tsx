'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ReactNode, useState } from 'react';
import useSWR from 'swr';
import { Mark } from '@/components/Stars';
import { ThemeToggle } from '@/components/ThemeToggle';
import { api, fetcher } from '@/lib/api';
import { useSession } from '@/lib/session';
import { VerificationBanner } from '@/components/Verification';
import { clearClientCache } from '@/lib/fast';

const ICONS = {
  home: 'M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z',
  send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z',
  chat: 'M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z',
  pin: 'M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11zm0-8.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  people: 'M16 19v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1M9.5 10a3 3 0 100-6 3 3 0 000 6zM21 19v-1a4 4 0 00-3-3.9M16 4.1a3 3 0 010 5.8',
  gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z',
  star: 'M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z',
  card: 'M3 6h18v12H3zM3 10h18',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  report: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  shield: 'M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6zM9 12l2 2 4-4',
  inbox: 'M4 4h16v16H4zM4 13h4l2 3h4l2-3h4',
  bag: 'M6 7h12l1 13H5zM9 7V6a3 3 0 016 0v1',
  ledger: 'M5 3h12a2 2 0 012 2v16l-3-2-3 2-3-2-3 2V5a2 2 0 012-2zM9 8h6M9 12h6',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2',
  bot: 'M12 3v3M7 8h10a2 2 0 012 2v7a2 2 0 01-2 2H7a2 2 0 01-2-2v-7a2 2 0 012-2zM9.5 13h.01M14.5 13h.01',
  plus: 'M12 5v14M5 12h14',
  trophy: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0zM17 5h3v2a3 3 0 01-3 3M7 5H4v2a3 3 0 003 3',
};

export interface NavItem {
  href: string;
  label: string;
  icon: string;
  /** Shown in the mobile bottom bar; the rest live under "More". */
  mobile: boolean;
  /** Paid add-on this page belongs to: listed only once the business has bought it. */
  addon?: string;
  /** Items are grouped with a small gap between groups. */
  group: 'main' | 'addon' | 'manage' | 'account';
}

export const NAV: NavItem[] = [
  { href: '/dashboard', label: 'Home', icon: ICONS.home, mobile: true, group: 'main' },
  { href: '/dashboard/reviews', label: 'Reviews', icon: ICONS.star, mobile: true, group: 'main' },
  { href: '/dashboard/requests', label: 'Requests', icon: ICONS.send, mobile: true, group: 'main' },
  { href: '/dashboard/feedback', label: 'Feedback', icon: ICONS.chat, mobile: true, group: 'main' },
  { href: '/dashboard/chats', label: 'Chats', icon: ICONS.inbox, mobile: false, group: 'addon', addon: 'sales_agent' },
  { href: '/dashboard/orders', label: 'Orders', icon: ICONS.bag, mobile: false, group: 'addon', addon: 'sales_agent' },
  { href: '/dashboard/agent', label: 'Sales agent', icon: ICONS.bot, mobile: false, group: 'addon', addon: 'sales_agent' },
  { href: '/dashboard/accounts', label: 'Accounts', icon: ICONS.ledger, mobile: false, group: 'addon', addon: 'accounts' },
  { href: '/dashboard/receptionist', label: 'Receptionist', icon: ICONS.phone, mobile: false, group: 'addon', addon: 'voice' },
  { href: '/dashboard/competitors', label: 'Competitors', icon: ICONS.trophy, mobile: false, group: 'manage' },
  { href: '/dashboard/reports', label: 'Reports', icon: ICONS.report, mobile: false, group: 'manage' },
  { href: '/dashboard/branches', label: 'Branches & QR', icon: ICONS.pin, mobile: false, group: 'manage' },
  { href: '/dashboard/staff', label: 'Staff', icon: ICONS.people, mobile: false, group: 'manage' },
  { href: '/dashboard/addons', label: 'Add-ons', icon: ICONS.plus, mobile: false, group: 'account' },
  { href: '/dashboard/billing', label: 'Billing', icon: ICONS.card, mobile: false, group: 'account' },
  { href: '/dashboard/settings', label: 'Settings', icon: ICONS.gear, mobile: false, group: 'account' },
];

export interface BillingSummary {
  entitlements: { active: boolean; trial: boolean; trialEndsAt: string | null; addons: string[] };
  subscription: { addons: string[] | null } | null;
}

/**
 * The menu for this business: add-on pages appear only once that add-on is bought, so a new
 * business sees the review tools alone. Every add-on stays reachable from the Add-ons page.
 */
export function useNav(): NavItem[] {
  const { data } = useSWR<BillingSummary>('/billing', fetcher);
  const owned = data?.subscription?.addons ?? [];
  return NAV.filter((n) => !n.addon || owned.includes(n.addon));
}

const MOBILE_NAV: NavItem[] = [
  ...NAV.filter((n) => n.mobile),
  { href: '/dashboard/more', label: 'More', icon: ICONS.dots, mobile: true, group: 'main' },
];

function Icon({ d }: { d: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={d === ICONS.dots ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { me, logout } = useSession();
  const tenant = me.memberships.find((m) => m.tenantId === me.activeTenantId);
  const { data: billing } = useSWR<BillingSummary>('/billing', fetcher);
  const nav = useNav();
  const isActive = (href: string) => (href === '/dashboard' ? path === href : path.startsWith(href));

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[248px_1fr] print:block">
      <aside className="hidden print:!hidden border-r border-line bg-card md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:overflow-y-auto md:px-3 md:py-5">
        <Mark className="px-3" />
        <div className="mx-1 mt-5 rounded-[var(--radius-field)] bg-paper px-3 py-2.5">
          <p className="text-xs text-slate">Business</p>
          {me.memberships.filter((m) => !m.support).length > 1 ? (
            <BusinessSwitcher current={me.activeTenantId} options={me.memberships.filter((m) => !m.support || m.tenantId === me.activeTenantId)} />
          ) : (
            <p className="truncate font-semibold" title={tenant?.tenantName}>
              {tenant?.tenantName}
            </p>
          )}
        </div>
        <nav className="mt-4 flex flex-col gap-0.5" aria-label="Main">
          {nav.map((n, i) => {
            const active = isActive(n.href);
            const newGroup = i > 0 && nav[i - 1].group !== n.group;
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active ? 'page' : undefined}
                className={`${newGroup ? 'mt-3 ' : ''}relative flex items-center gap-3 rounded-[var(--radius-field)] px-3 py-2 transition-colors duration-150 ${
                  active ? 'bg-brand-soft font-semibold text-brand-ink' : 'text-slate hover:bg-paper hover:text-ink'
                }`}
              >
                {active && <span className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-brand" aria-hidden="true" />}
                <Icon d={n.icon} />
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto space-y-3 px-1 text-sm">
          {me.user.isPlatformAdmin && (
            <Link href="/admin" className="flex items-center gap-2 rounded-[var(--radius-field)] border border-brand/25 bg-brand-soft px-3 py-2 font-semibold text-brand-ink hover:border-brand/50">
              <Icon d={ICONS.shield} />
              Admin console
            </Link>
          )}
          <div className="flex items-center justify-between gap-2 px-2">
            <span className="text-slate">Theme</span>
            <ThemeToggle />
          </div>
          <div className="flex items-center gap-3 rounded-[var(--radius-field)] px-2 py-2">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-sm font-bold text-on-brand" aria-hidden="true">
              {me.user.name.trim().charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="truncate font-semibold">{me.user.name}</p>
              <button className="text-slate underline-offset-4 hover:text-ink hover:underline" onClick={logout}>
                Sign out
              </button>
            </div>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        {tenant?.support && <SupportBanner name={tenant.tenantName} />}
        <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-card/90 px-3.5 py-2.5 backdrop-blur md:hidden print:hidden">
          <Mark />
          <p className="min-w-0 truncate text-sm font-semibold text-slate" title={tenant?.tenantName}>
            {tenant?.tenantName}
          </p>
        </header>

        <main id="main" className="max-w-7xl px-3.5 pt-5 pb-28 sm:px-6 md:pt-8 md:pb-12 lg:px-10">
          <TrialBanner e={billing?.entitlements} />
          {tenant && !tenant.support && <VerificationBanner />}
          <div key={path} className="page-enter">
            {children}
          </div>
        </main>
      </div>

      <nav style={{ gridTemplateColumns: `repeat(${MOBILE_NAV.length}, 1fr)` }}
        className="fixed inset-x-0 bottom-0 z-20 grid print:hidden border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Main">
        {MOBILE_NAV.map((n) => {
          const active = isActive(n.href);
          return (
            <Link
              key={n.href}
              href={n.href}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-[11px] transition-colors ${active ? 'font-semibold text-brand-ink' : 'text-slate'}`}
            >
              <span
                className={`absolute top-0 h-[3px] w-8 rounded-b-full bg-brand transition-transform duration-300 ${active ? 'scale-x-100' : 'scale-x-0'}`}
                aria-hidden="true"
              />
              <span className={`grid h-7 w-12 place-items-center rounded-full transition-colors duration-200 ${active ? 'bg-brand-soft' : ''}`}>
                <Icon d={n.icon} />
              </span>
              {n.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

/** A platform admin is inside someone else's business: make that impossible to miss, with a way out. */
function SupportBanner({ name }: { name: string }) {
  const [busy, setBusy] = useState(false);
  async function leave() {
    setBusy(true);
    await api('/auth/leave-support', { method: 'POST' }).catch(() => undefined);
    clearClientCache();
    window.location.assign('/admin/businesses');
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 bg-marigold px-3.5 py-2 text-sm font-semibold text-[#1a1206] print:hidden sm:px-6" role="status">
      <span className="min-w-0">
        Support access: you are inside <span className="underline underline-offset-2">{name}</span> as platform admin. Everything you do is real.
      </span>
      <button className="rounded-full bg-[#1a1206] px-3 py-1 text-xs font-bold text-white" onClick={leave} disabled={busy}>
        {busy ? 'Leaving…' : 'Back to admin'}
      </button>
    </div>
  );
}

/** Shown when the trial is about to end or the subscription lapsed. */
function TrialBanner({ e }: { e?: { active: boolean; trial: boolean; trialEndsAt: string | null } }) {
  const path = usePathname();
  if (!e || path.startsWith('/dashboard/billing')) return null;
  const days = e.trialEndsAt ? Math.ceil((new Date(e.trialEndsAt).getTime() - Date.now()) / 86_400_000) : 0;
  if (e.active && !(e.trial && days <= 3)) return null;
  return (
    <div role="status" className={`mb-6 rounded-[var(--radius-field)] px-4 py-3 print:hidden ${e.active ? 'bg-marigold-soft' : 'bg-chilli-soft text-chilli'}`}>
      {e.active
        ? `Your free trial ends in ${days} day${days === 1 ? '' : 's'}. `
        : 'Review requests and AI replies are paused until you choose a plan. Your review page keeps working. '}
      <Link href="/dashboard/billing" className="font-semibold underline underline-offset-4">
        Choose a plan
      </Link>
    </div>
  );
}

/** For people in more than one business (e.g. an owner of two shops, or the admin with the test business). */
function BusinessSwitcher({ current, options }: { current: string | null; options: { tenantId: string; tenantName: string }[] }) {
  const [busy, setBusy] = useState(false);
  return (
    <select
      aria-label="Switch business"
      className="-ml-1 mt-0.5 w-full truncate rounded-md bg-transparent py-0.5 font-semibold focus:outline-none focus:ring-2 focus:ring-brand/30"
      value={current ?? ''}
      disabled={busy}
      onChange={async (e) => {
        setBusy(true);
        try {
          await api('/auth/switch-tenant', { body: { tenantId: e.target.value } });
          clearClientCache();
          window.location.assign('/dashboard');
        } catch {
          setBusy(false);
        }
      }}
    >
      {options.map((m) => (
        <option key={m.tenantId} value={m.tenantId}>
          {m.tenantName}
        </option>
      ))}
    </select>
  );
}
