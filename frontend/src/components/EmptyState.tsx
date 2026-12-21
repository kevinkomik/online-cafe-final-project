import type { ReactNode } from 'react'
import { Link } from 'react-router'

export interface EmptyStateProps {
  icon?: ReactNode
  title?: string
  description?: ReactNode
  actionLabel?: string
  actionTo?: string
  onAction?: () => void
  className?: string
}

export default function EmptyState({
  icon,
  title = 'Пока ничего нет',
  description,
  actionLabel,
  actionTo,
  onAction,
  className = '',
}: EmptyStateProps) {
  const action = actionLabel ? (
    actionTo ? (
      <Link to={actionTo} className="btn-primary mt-5">
        {actionLabel}
      </Link>
    ) : (
      <button type="button" onClick={onAction} className="btn-primary mt-5">
        {actionLabel}
      </button>
    )
  ) : null

  return (
    <div
      className={`flex flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-surface/60 px-6 py-14 text-center ${className}`}
    >
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-cream text-accent">
        {icon ?? (
          <svg viewBox="0 0 24 24" fill="none" className="h-7 w-7" aria-hidden="true">
            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
            <path d="M8.5 12h7" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
          </svg>
        )}
      </div>
      <h3 className="font-serif text-xl text-ink">{title}</h3>
      {description && <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">{description}</p>}
      {action}
    </div>
  )
}
