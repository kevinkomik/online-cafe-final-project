import { useRef } from 'react'
import type { KeyboardEvent } from 'react'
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

/** Сколько звёзд в оценке. */
const MAX_RATING = 5

/**
 * Выбор оценки звёздами (модуль М1).
 *
 * Работает с клавиатуры по образцу радиогруппы:
 * - в группе только одна звезда доступна через Tab (roving tabIndex),
 *   остальные — через стрелки. Иначе до кнопки «Отправить» пришлось бы
 *   нажимать Tab шесть раз;
 * - стрелки влево/вправо меняют оценку на единицу, Home/End — на первую
 *   и последнюю;
 * - выбранная звезда получает фокус, чтобы было видно, что изменилось.
 *
 * Фокус управляется вручную, а не через autoFocus: React не переставляет
 * фокус при изменении tabIndex, и без явного вызова он остался бы на
 * прежней звезде.
 */
export function StarsInput({ value = 0, onChange, size = 26 }: StarsInputProps) {
  const buttonsRef = useRef<(HTMLButtonElement | null)[]>([])

  /** Текущая позиция в группе: выбранная звезда или первая. */
  const activeIndex = value >= 1 && value <= MAX_RATING ? value - 1 : 0

  const select = (next: number) => {
    const clamped = Math.min(MAX_RATING, Math.max(1, next))
    onChange(clamped)
    // Фокус переносим после применения оценки — на ту звезду, что выбрана.
    buttonsRef.current[clamped - 1]?.focus()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        event.preventDefault()
        select(index + 2)
        break
      case 'ArrowLeft':
      case 'ArrowDown':
        event.preventDefault()
        select(index)
        break
      case 'Home':
        event.preventDefault()
        select(1)
        break
      case 'End':
        event.preventDefault()
        select(MAX_RATING)
        break
      default:
        break
    }
  }

  return (
    <div className="flex items-center gap-1" role="radiogroup" aria-label="Оценка блюда">
      {Array.from({ length: MAX_RATING }).map((_, index) => {
        const ratingValue = index + 1
        const checked = value === ratingValue
        return (
          <button
            key={ratingValue}
            ref={(element) => {
              buttonsRef.current[index] = element
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={`${ratingValue} из ${MAX_RATING}`}
            // Только одна звезда в порядке обхода Tab — выбранная, иначе первая.
            tabIndex={index === activeIndex ? 0 : -1}
            onClick={() => select(ratingValue)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className="rounded-md p-0.5 transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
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
