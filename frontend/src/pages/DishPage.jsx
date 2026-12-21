import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { menuApi, extractErrorMessage } from '../api/client'
import { useCart } from '../context/CartContext'
import { useToast } from '../context/ToastContext'
import DishImage from '../components/DishImage'
import Stars from '../components/Stars'
import QuantityStepper from '../components/QuantityStepper'
import EmptyState from '../components/EmptyState'
import ErrorState from '../components/ErrorState'
import { Skeleton } from '../components/Skeleton'
import { formatDate, formatPrice, pluralRu } from '../lib/format'
import { ArrowLeftIcon, CartIcon, CheckCircleIcon, StarIcon } from '../components/icons'

function DishSkeleton() {
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <Skeleton className="aspect-[4/3] w-full" rounded="rounded-3xl" />
      <div className="space-y-4">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-10 w-3/4" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-12 w-full" />
      </div>
    </div>
  )
}

export default function DishPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { addItem } = useCart()
  const { success } = useToast()

  const [dish, setDish] = useState(null)
  const [reviews, setReviews] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryKey, setRetryKey] = useState(0)
  const [quantity, setQuantity] = useState(1)

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError('')
    Promise.all([menuApi.dish(id), menuApi.dishReviews(id).catch(() => [])])
      .then(([dishData, reviewData]) => {
        if (!alive) return
        setDish(dishData)
        setReviews(reviewData)
      })
      .catch((err) => {
        if (!alive) return
        setError(extractErrorMessage(err, 'Не удалось загрузить блюдо. Возможно, оно пропало из меню.'))
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [id, retryKey])

  useEffect(() => {
    setQuantity(1)
  }, [id])

  const averageRating = useMemo(() => {
    const apiRating = Number(dish?.rating)
    if (Number.isFinite(apiRating) && apiRating > 0) return apiRating
    if (!reviews.length) return 0
    return reviews.reduce((sum, review) => sum + (Number(review.rating) || 0), 0) / reviews.length
  }, [dish?.rating, reviews])

  const handleAdd = () => {
    addItem(dish, quantity)
    success(
      `«${dish.name}» — ${quantity} ${pluralRu(quantity, 'порция', 'порции', 'порций')} в корзине`,
    )
  }

  if (loading) {
    return (
      <div className="container-page py-10">
        <div className="mb-6 h-5 w-32 animate-pulse rounded bg-[#eee3d6]" />
        <DishSkeleton />
      </div>
    )
  }

  if (error || !dish) {
    return (
      <div className="container-page py-14">
        <ErrorState
          title="Блюдо не найдено"
          description={error || 'Похоже, это блюдо убрали из меню.'}
          onRetry={() => setRetryKey((key) => key + 1)}
        />
        <div className="mt-6 text-center">
          <Link to="/" className="btn-secondary">
            <ArrowLeftIcon className="h-4 w-4" />
            Назад в меню
          </Link>
        </div>
      </div>
    )
  }

  const available = dish.is_available !== false

  return (
    <div className="container-page py-8 sm:py-10">
      <button
        type="button"
        onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
        className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-muted transition-colors hover:text-accent"
      >
        <ArrowLeftIcon className="h-4 w-4" />
        Назад в меню
      </button>

      <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
        <div className="animate-fade-up">
          <DishImage
            dish={dish}
            className="aspect-[4/3] w-full rounded-3xl border border-line shadow-[0_24px_50px_-30px_rgba(36,28,22,0.5)]"
            imgClassName="transition-transform duration-700 hover:scale-105"
          />
        </div>

        <div className="animate-fade-up" style={{ animationDelay: '80ms' }}>
          <div className="flex flex-wrap items-center gap-2">
            {dish.category_name && (
              <span className="rounded-full border border-line bg-surface px-3 py-1 text-xs font-semibold text-muted">
                {dish.category_name}
              </span>
            )}
            {available ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-success/10 px-3 py-1 text-xs font-semibold text-success">
                <CheckCircleIcon className="h-3.5 w-3.5" />
                В наличии
              </span>
            ) : (
              <span className="rounded-full bg-ink/85 px-3 py-1 text-xs font-semibold text-cream">Нет в наличии</span>
            )}
          </div>

          <h1 className="mt-4 font-serif text-4xl font-semibold leading-tight text-ink sm:text-5xl">{dish.name}</h1>

          <div className="mt-3 flex flex-wrap items-center gap-4">
            <Stars value={averageRating} count={reviews.length || dish.reviews_count || 0} size={18} showValue={false} />
            <span className="text-sm text-muted">
              {averageRating > 0 ? averageRating.toFixed(1) : 'Пока без оценок'}
              {' · '}
              {reviews.length} {pluralRu(reviews.length, 'отзыв', 'отзыва', 'отзывов')}
            </span>
          </div>

          <p className="mt-5 whitespace-pre-line text-base leading-relaxed text-muted">
            {dish.description || 'Готовим это блюдо с любовью из свежих продуктов. Состав и аллергены уточняйте у официанта.'}
          </p>

          <div className="mt-7 rounded-2xl border border-line bg-surface p-5 shadow-sm">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Цена</p>
                <p className="mt-1 font-serif text-3xl font-semibold text-ink">{formatPrice(dish.price)}</p>
              </div>
              {available && (
                <div className="flex items-center gap-3">
                  <span className="text-xs font-medium text-muted">Кол-во</span>
                  <QuantityStepper value={quantity} onChange={setQuantity} max={20} />
                </div>
              )}
            </div>

            <div className="mt-5 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={handleAdd}
                disabled={!available}
                className="btn-primary flex-1 !py-3"
              >
                <CartIcon className="h-4 w-4" />
                {available ? `Добавить · ${formatPrice(Number(dish.price) * quantity)}` : 'Нет в наличии'}
              </button>
              <Link to="/cart" className="btn-secondary flex-1 !py-3">
                Перейти в корзину
              </Link>
            </div>
            <p className="mt-3 text-center text-xs text-muted">
              Доставка по центру — 199 ₽ · самовывоз бесплатно · 30–40 минут
            </p>
          </div>
        </div>
      </div>

      <section className="mt-14" aria-labelledby="reviews-title">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-accent">Отзывы</p>
            <h2 id="reviews-title" className="font-serif text-2xl text-ink sm:text-3xl">
              Что говорят гости
            </h2>
          </div>
          {reviews.length > 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3.5 py-2">
              <StarIcon className="h-5 w-5 text-gold" filled />
              <span className="font-serif text-lg font-semibold text-ink">{averageRating.toFixed(1)}</span>
              <span className="text-xs text-muted">средняя оценка</span>
            </div>
          )}
        </div>

        {reviews.length === 0 ? (
          <EmptyState
            icon={<StarIcon className="h-6 w-6" />}
            title="Отзывов пока нет"
            description="Станьте первым, кто расскажет об этом блюде. Отзыв можно оставить после получения заказа в разделе «Мои заказы»."
            actionLabel="Перейти в меню"
            actionTo="/"
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {reviews.map((review) => (
              <article key={review.id} className="card-soft p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-cream text-sm font-bold uppercase text-accent-dark">
                      {(review.user_name || 'Г').trim().charAt(0)}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-ink">{review.user_name || 'Гость кафе'}</p>
                      <p className="text-xs text-muted">{formatDate(review.created_at)}</p>
                    </div>
                  </div>
                  <Stars value={Number(review.rating) || 0} size={14} showValue={false} />
                </div>
                {review.text && <p className="mt-3 text-sm leading-relaxed text-ink/85">{review.text}</p>}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
