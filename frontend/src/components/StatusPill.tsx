import { statusMeta } from '../lib/status'
import type { StatusTone } from '../lib/status'

const TONES: Record<StatusTone, string> = {
  accent: 'bg-accent/10 text-accent-dark border-accent/20',
  gold: 'bg-[#fdf3e2] text-[#9a6d25] border-gold/40',
  success: 'bg-success/10 text-success border-success/25',
  danger: 'bg-danger/10 text-danger border-danger/25',
  muted: 'bg-ink/5 text-muted border-line',
}

export interface StatusPillProps {
  status?: string | null
  label?: string | null
  tone?: StatusTone
  className?: string
}

export default function StatusPill({ status, label, tone, className = '' }: StatusPillProps) {
  const meta = statusMeta(status)
  const resolvedTone: StatusTone = tone ?? meta?.tone ?? 'muted'
  const resolvedLabel = label ?? meta?.label ?? status ?? '—'
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${TONES[resolvedTone]} ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" aria-hidden="true" />
      {resolvedLabel}
    </span>
  )
}
