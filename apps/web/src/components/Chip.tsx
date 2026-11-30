const TONES = {
  muted: 'bg-paper text-slate border-line',
  info: 'bg-white text-ink border-ink/20',
  good: 'bg-leaf-soft text-leaf border-leaf/20',
  bad: 'bg-chilli-soft text-chilli border-chilli/20',
} as const;

export function Chip({ tone, children }: { tone: keyof typeof TONES; children: React.ReactNode }) {
  return <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-semibold ${TONES[tone]}`}>{children}</span>;
}
