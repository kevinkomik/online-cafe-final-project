import { MinusIcon, PlusIcon } from './icons'

export interface QuantityStepperProps {
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  size?: 'sm' | 'md'
  label?: string
}

export default function QuantityStepper({
  value,
  onChange,
  min = 1,
  max = 99,
  size = 'md',
  label = 'Количество',
}: QuantityStepperProps) {
  const dimensions = size === 'sm' ? 'h-8 w-8' : 'h-9 w-9'
  const textSize = size === 'sm' ? 'text-sm min-w-7' : 'min-w-8 text-sm'

  const set = (next: number) => {
    const clamped = Math.min(max, Math.max(min, next))
    onChange(clamped)
  }

  return (
    <div
      className="inline-flex items-center rounded-xl border border-line bg-surface"
      role="group"
      aria-label={label}
    >
      <button
        type="button"
        onClick={() => set(value - 1)}
        disabled={value <= min}
        aria-label="Уменьшить количество"
        className={`flex ${dimensions} items-center justify-center rounded-l-xl text-muted transition-colors hover:bg-cream hover:text-ink disabled:cursor-not-allowed disabled:opacity-40`}
      >
        <MinusIcon className="h-4 w-4" />
      </button>
      <span className={`flex ${textSize} items-center justify-center px-1 text-center font-semibold tabular-nums`}>
        {value}
      </span>
      <button
        type="button"
        onClick={() => set(value + 1)}
        disabled={value >= max}
        aria-label="Увеличить количество"
        className={`flex ${dimensions} items-center justify-center rounded-r-xl text-muted transition-colors hover:bg-cream hover:text-ink disabled:cursor-not-allowed disabled:opacity-40`}
      >
        <PlusIcon className="h-4 w-4" />
      </button>
    </div>
  )
}
