const TONES = {
  muted: 'bg-paper text-slate border-line',
  info: 'bg-brand-soft text-brand-ink border-brand/20',
  good: 'bg-leaf-soft text-leaf border-leaf/20',
  bad: 'bg-chilli-soft text-chilli border-chilli/20',
  warn: 'bg-marigold-soft text-[#92400e] border-marigold/30 dark:text-marigold',
} as const;

export function Chip({ tone, children }: { tone: keyof typeof TONES; children: React.ReactNode }) {
  return <span className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold ${TONES[tone]}`}>{children}</span>;
}
