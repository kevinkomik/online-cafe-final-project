import type { ReactNode } from 'react'
import { RefreshIcon } from './icons'

export interface ErrorStateProps {
  title?: string
  description?: ReactNode
  onRetry?: () => void
  retryLabel?: string
  className?: string
}

export default function ErrorState({
  title = 'Не удалось загрузить данные',
  description = 'Похоже, сервер не ответил. Проверьте соединение и попробуйте ещё раз.',
  onRetry,
  retryLabel = 'Повторить',
  className = '',
}: ErrorStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-2xl border border-danger/20 bg-surface px-6 py-12 text-center ${className}`}
      role="alert"
    >
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-danger/10 text-danger">
        <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6" aria-hidden="true">
          <path d="M12 4 21 20H3L12 4Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
          <path d="M12 10v4.5M12 17.2h.01" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        </svg>
      </div>
      <h3 className="font-serif text-xl text-ink">{title}</h3>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">{description}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn-secondary mt-5">
          <RefreshIcon className="h-4 w-4" />
          {retryLabel}
        </button>
      )}
    </div>
  )
}
