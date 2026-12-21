import { StarIcon } from './icons'

export interface StarsProps {
  value?: number | string | null
  count?: number | null
  size?: number
  showValue?: boolean
  className?: string
}

export default function Stars({ value = 0, count, size = 16, showValue = true, className = '' }: StarsProps) {
  const rating = Number(value) || 0
  return (
    <div className={`flex items-center gap-1.5 ${className}`} aria-label={`Рейтинг ${rating.toFixed(1)} из 5`}>
      <div className="flex items-center gap-0.5 text-gold">
        {Array.from({ length: 5 }).map((_, index) => {
          const filled = rating >= index + 0.5
          return (
            <StarIcon
              key={index}
              filled={filled}
              style={{ width: size, height: size }}
              className={filled ? 'text-gold' : 'text-line'}
            />
          )
        })}
      </div>
      {showValue && (
        <span className="text-xs font-semibold text-ink">
          {rating > 0 ? rating.toFixed(1) : '—'}
          {typeof count === 'number' && (
            <span className="ml-1 font-normal text-muted">({count})</span>
          )}
        </span>
      )}
    </div>
  )
}

export interface StarsInputProps {
  value?: number
  onChange: (value: number) => void
  size?: number
}

/** Interactive star picker for review form. */
export function StarsInput({ value = 0, onChange, size = 26 }: StarsInputProps) {
  return (
    <div className="flex items-center gap-1" role="radiogroup" aria-label="Оценка блюда">
      {Array.from({ length: 5 }).map((_, index) => {
        const ratingValue = index + 1
        return (
          <button
            key={ratingValue}
            type="button"
            role="radio"
            aria-checked={value === ratingValue}
            aria-label={`${ratingValue} из 5`}
            onClick={() => onChange(ratingValue)}
            className="rounded-md p-0.5 transition-transform hover:scale-110"
          >
            <StarIcon
              filled={ratingValue <= value}
              style={{ width: size, height: size }}
              className={ratingValue <= value ? 'text-gold' : 'text-line'}
            />
          </button>
        )
      })}
    </div>
  )
}
