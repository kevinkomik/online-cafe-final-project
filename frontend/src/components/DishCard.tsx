import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useMutation, useQuery } from '@tanstack/react-query'
import DishImage from './DishImage'
import type { DishImageSource } from './DishImage'
import Stars from './Stars'
import { CartIcon, PlusIcon, StarIcon } from './icons'
import { formatPrice } from '../lib/format'
import { extractErrorMessage } from '../api/client'
import { favoriteQueries } from '../api/queries'
import { favoriteMutations, withPageCallbacks } from '../api/mutations'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import type { FavoriteDish } from '../api/types'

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

/**
 * Собирает запись блюда для списка избранного из данных карточки.
 *
 * Нужна для оптимистичной вставки в кэш: полного Dish на карточке каталога нет,
 * а притворяться им нельзя — тип FavoriteDish описывает ровно то, что карточка
 * действительно знает о блюде. null означает «у блюда нет корректного id» — без
 * него ни добавить, ни убрать не получится, и кнопка не показывается.
 */
function toFavoriteDish(dish: DishCardDish): FavoriteDish | null {
  const id = Number(dish.id)
  if (!Number.isInteger(id) || id <= 0 || !dish.name) return null
  return {
    id,
    name: dish.name,
    description: dish.description ?? null,
    price: dish.price ?? null,
    image: dish.image ?? null,
    category_name: dish.category_name ?? null,
    is_available: dish.is_available ?? null,
    rating: dish.rating ?? null,
    reviews_count: dish.reviews_count ?? null,
  }
}

export default function DishCard({ dish, onAdd, index = 0 }: DishCardProps) {
  const available = dish?.is_available !== false
  const rating = Number(dish?.rating) || 0

  const { isAuthenticated } = useAuth()
  const { success, error: toastError } = useToast()

  // Отметка «в избранном» выводится из списка избранного, а не из отдельного
  // поля: в API у блюда такого поля нет, и вторая правда об одном факте рано
  // или поздно разъехалась бы с первой.
  const favoritesQuery = useQuery({
    ...favoriteQueries.list(),
    // Гостю избранное недоступно — сервер отвечает 403, поэтому и не спрашиваем.
    enabled: isAuthenticated,
  })

  const favoriteDish = toFavoriteDish(dish)
  const isFavorite =
    favoriteDish !== null && (favoritesQuery.data ?? []).some((item) => item.id === favoriteDish.id)

  // Мутация — только через withPageCallbacks: иначе перекрытый onSuccess
  // «съел» бы инвалидацию кэша (см. комментарий в api/mutations.ts).
  const toggleFavorite = useMutation(
    withPageCallbacks(favoriteMutations.toggle(), {
      onSuccess: (_data, variables) => {
        success(variables.next ? 'Добавлено в избранное' : 'Убрано из избранного')
      },
      onError: (err: Error) => {
        toastError(extractErrorMessage(err, 'Не удалось обновить избранное'))
      },
    }),
  )

  const handleToggleFavorite = () => {
    if (!favoriteDish) return
    // Оптимистичное обновление и откат живут в самой мутации: кэш меняется
    // синхронно, ещё до ответа сервера.
    toggleFavorite.mutate({ dish: favoriteDish, next: !isFavorite })
  }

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
          {/*
            Кнопка «В избранное». Гостю не показывается: избранное привязано к
            аккаунту, и вместо кнопки-обманки на странице блюда стоит ссылка на
            вход. aria-pressed сообщает состояние скринридеру, а нажатие с
            клавиатуры работает штатно — это обычная <button type="button">.
          */}
          {isAuthenticated && favoriteDish && (
            <button
              type="button"
              onClick={handleToggleFavorite}
              aria-pressed={isFavorite}
              aria-label={
                isFavorite
                  ? `Убрать «${dish.name}» из избранного`
                  : `Добавить «${dish.name}» в избранное`
              }
              className={`-mr-1 -mt-1 shrink-0 rounded-lg p-1.5 transition-colors hover:bg-cream ${
                isFavorite ? 'text-accent' : 'text-muted hover:text-accent'
              }`}
            >
              <StarIcon className="h-4 w-4" filled={isFavorite} />
            </button>
          )}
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
