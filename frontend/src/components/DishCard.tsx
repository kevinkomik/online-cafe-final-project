import type { ReactNode } from 'react'
import { Link } from 'react-router'
import DishImage from './DishImage'
import type { DishImageSource } from './DishImage'
import Stars from './Stars'
import { CartIcon, PlusIcon } from './icons'
import { formatPrice } from '../lib/format'

/** Данные блюда, которые нужны карточке каталога. */
export interface DishCardDish extends DishImageSource {
  description?: string | null
  price?: number | string | null
  category_name?: string | null
  is_available?: boolean | null
  rating?: number | string | null
  reviews_count?: number | null
}

export interface DishCardProps {
  dish: DishCardDish
  onAdd?: (dish: DishCardDish) => void
  index?: number
}

export default function DishCard({ dish, onAdd, index = 0 }: DishCardProps) {
  const available = dish?.is_available !== false
  const rating = Number(dish?.rating) || 0

  return (
    <article
      className="animate-fade-up group card-soft flex h-full flex-col overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:border-accent/25 hover:shadow-[0_18px_40px_-18px_rgba(36,28,22,0.28)]"
      style={{ animationDelay: `${Math.min(index, 10) * 45}ms` }}
    >
      <Link
        to={`/dish/${dish.id}`}
        className="relative block overflow-hidden focus-visible:outline-offset-[-2px]"
        aria-label={`Открыть блюдо «${dish.name}»`}
      >
        <DishImage
          dish={dish}
          className="aspect-[4/3] w-full"
          imgClassName="transition-transform duration-500 group-hover:scale-[1.06]"
        />
        {!available && (
          <span className="absolute left-3 top-3 rounded-full bg-ink/85 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-cream backdrop-blur">
            Нет в наличии
          </span>
        )}
        {dish.category_name && (
          <span className="absolute right-3 top-3 rounded-full bg-surface/90 px-2.5 py-1 text-[11px] font-semibold text-ink backdrop-blur">
            {dish.category_name}
          </span>
        )}
      </Link>

      <div className="flex flex-1 flex-col p-5">
        <div className="mb-1 flex items-start justify-between gap-3">
          <Link to={`/dish/${dish.id}`} className="font-serif text-lg font-semibold leading-snug text-ink transition-colors hover:text-accent">
            {dish.name}
          </Link>
        </div>

        <p className="mb-3 line-clamp-2 min-h-[2.5rem] text-sm leading-relaxed text-muted">
          {dish.description || 'Готовим с любовью из свежих продуктов.'}
        </p>

        <div className="mb-4 flex items-center justify-between">
          <Stars value={rating} count={dish.reviews_count ?? 0} size={14} />
        </div>

        <div className="mt-auto flex items-center justify-between gap-3">
          <span className="font-serif text-xl font-semibold text-ink">{formatPrice(dish.price)}</span>
          {available ? (
            <button
              type="button"
              onClick={() => onAdd?.(dish)}
              className="btn-primary !px-3.5 !py-2 text-xs sm:text-sm"
              aria-label={`Добавить «${dish.name}» в корзину`}
            >
              <CartIcon className="h-4 w-4" />
              В корзину
            </button>
          ) : (
            <button type="button" disabled className="btn-secondary !px-3.5 !py-2 text-xs sm:text-sm">
              Нет в наличии
            </button>
          )}
        </div>
      </div>
    </article>
  )
}

export interface DishCompactRowProps {
  dish?: DishCardDish | null
  onClick?: () => void
  right?: ReactNode
}

export function DishCompactRow({ dish, onClick, right }: DishCompactRowProps) {
  return (
    <div className="flex items-center gap-3">
      <DishImage dish={dish} className="h-14 w-14 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-ink">{dish?.name}</p>
        <p className="truncate text-xs text-muted">{formatPrice(dish?.price)}</p>
      </div>
      {right ?? (
        <button type="button" onClick={onClick} className="rounded-lg p-2 text-muted hover:bg-cream hover:text-accent" aria-label="Добавить">
          <PlusIcon className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}
