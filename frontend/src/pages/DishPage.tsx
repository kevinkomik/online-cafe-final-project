import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query'
import { extractErrorMessage } from '../api/client'
import { favoriteQueries, menuQueries } from '../api/queries'
import { favoriteMutations, reviewMutations, withPageCallbacks } from '../api/mutations'
import type { Dish } from '../api/types'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { useToast } from '../context/ToastContext'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import DishImage from '../components/DishImage'
import Stars, { StarsInput } from '../components/Stars'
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

/** Безопасно разбирает :id из адреса — «abc» не должен уходить в API. */
function parseRouteId(value: string | undefined): number | null {
  const id = Number(value)
  return Number.isInteger(id) && id > 0 ? id : null
}

/**
 * Блок «оставить отзыв» (модуль М1).
 *
 * Показывается только при `can_review === true`. Причины отказа приходят
 * с сервера кодом, а не текстом: текст решает клиент, а правило — сервер.
 * Поэтому здесь только перевод кода в понятное объяснение.
 */
const REVIEW_BLOCK_TEXT: Record<string, { title: string; hint: string; login?: boolean }> = {
  guest: {
    title: 'Войдите, чтобы оставить отзыв',
    hint: 'Отзыв можно оставить только из своего аккаунта — так видно, что вы действительно заказывали это блюдо.',
    login: true,
  },
  no_completed_order: {
    title: 'Отзыв можно оставить после заказа',
    hint: 'Мы показываем форму тем, кто уже получил это блюдо: так отзывы остаются честными.',
  },
  already_reviewed: {
    title: 'Вы уже оставили отзыв об этом блюде',
    hint: 'Спасибо! Если закажете снова, сможете рассказать о новом впечатлении.',
  },
}

function ReviewSection({ dish }: { dish: Dish }) {
  const { success, error: toastError } = useToast()
  const [rating, setRating] = useState(0)
  const [text, setText] = useState('')

  const createReview = useMutation(
    withPageCallbacks(reviewMutations.create(), {
      onSuccess: () => {
        success('Спасибо! Отзыв отправлен на модерацию')
        setRating(0)
        setText('')
      },
      onError: (err: Error) => {
        toastError(extractErrorMessage(err, 'Не удалось отправить отзыв'))
      },
    }),
  )

  if (!dish.can_review) {
    const reason = REVIEW_BLOCK_TEXT[dish.review_block_reason ?? ''] ?? {
      title: 'Оставить отзыв пока нельзя',
      hint: 'Форма появится, когда условия будут выполнены.',
    }
    return (
      <div className="mt-8 rounded-2xl border border-line bg-surface/60 p-5">
        <p className="font-medium text-ink">{reason.title}</p>
        <p className="mt-1 text-sm text-muted">{reason.hint}</p>
        {reason.login && (
          <Link to={`/login?next=${encodeURIComponent(`/dish/${dish.id}`)}`} className="btn-secondary mt-4">
            Войти
          </Link>
        )}
      </div>
    )
  }

  const canSubmit = rating > 0 && !createReview.isPending

  return (
    <form
      className="mt-8 rounded-2xl border border-line bg-surface/60 p-5"
      onSubmit={(event) => {
        event.preventDefault()
        if (!canSubmit) return
        // order_id не передаём: сервер сам найдёт подходящий выполненный заказ
        // с этим блюдом. Клиент его не знает — на странице блюда заказа нет.
        createReview.mutate({ dish_id: dish.id, rating, text: text.trim() })
      }}
    >
      <p className="font-medium text-ink">Оставить отзыв</p>
      <p className="mt-1 text-sm text-muted">Оцените блюдо и расскажите, как оно вам.</p>

      <div className="mt-4">
        <span className="label">Оценка</span>
        <StarsInput value={rating} onChange={setRating} />
        {rating === 0 && <p className="mt-1 text-xs text-muted">Выберите оценку от 1 до 5</p>}
      </div>

      <div className="mt-4">
        <label htmlFor="review-text" className="label">
          Отзыв
        </label>
        <textarea
          id="review-text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={3}
          maxLength={1000}
          placeholder="Что понравилось, что можно улучшить"
          className="input resize-none"
        />
      </div>

      <button type="submit" disabled={!canSubmit} className="btn-primary mt-4">
        {createReview.isPending ? 'Отправляем…' : 'Отправить отзыв'}
      </button>
    </form>
  )
}

export default function DishPage() {
  const { id: idParam } = useParams()
  const navigate = useNavigate()
  const { addItem } = useCart()
  const { success, error: toastError } = useToast()
  const { isAuthenticated } = useAuth()

  const dishId = parseRouteId(idParam)
  const [quantity, setQuantity] = useState(1)

  // Блюдо и отзывы — два отдельных запроса со своими ключами.
  //
  // Раньше здесь был один запрос с ключом menuQueries.dish(id), который
  // возвращал {dish, reviews}. Но тот же ключ использует загрузчик маршрута
  // (см. dishLoader в App.tsx), а он кладёт в кэш просто блюдо. Страница
  // читала данные загрузчика, data.dish оказывался пустым — и блюдо
  // показывалось как «не найдено», хотя API отвечал 200.
  const dishQuery = useQuery({
    ...menuQueries.dish(dishId ?? 0),
    enabled: dishId !== null,
  })
  // Отзывы грузим порциями (модуль М1): на странице есть «Показать ещё»,
  // и подгружать весь список сразу незачем — у популярного блюда отзывов
  // может быть много, а первая порция уже даёт представление о блюде.
  const reviewsQuery = useInfiniteQuery({
    ...menuQueries.dishReviewsInfinite(dishId ?? 0),
    // Отзывы — необязательный блок: их сбой не должен ломать страницу блюда.
    enabled: dishId !== null,
    retry: false,
  })

  const dish = dishQuery.data ?? null
  const reviews = useMemo(
    () => (reviewsQuery.data?.pages ?? []).flatMap((page) => page.items),
    [reviewsQuery.data],
  )

  // Отметка «в избранном» — из общего списка избранного: у Dish в API нет поля
  // is_favorite, поэтому правда одна, и её же правит оптимистичное обновление
  // (см. favoriteMutations.toggle). Гостю список недоступен, поэтому не спрашиваем.
  const favoritesQuery = useQuery({ ...favoriteQueries.list(), enabled: isAuthenticated })
  const isFavorite =
    dish !== null && (favoritesQuery.data ?? []).some((item) => item.id === dish.id)

  const toggleFavorite = useMutation(
    withPageCallbacks(favoriteMutations.toggle(), {
      onSuccess: (_data, variables) => {
        success(variables.next ? 'Добавлено в избранное' : 'Убрано из избранного')
      },
      onError: (err: Error) => {
        // Откат кэша уже сделан в onError самой мутации — здесь только сообщение.
        toastError(extractErrorMessage(err, 'Не удалось обновить избранное'))
      },
    }),
  )

  // Заголовок вкладки (Ф12) — до ранних return: имя блюда приходит запросом,
  // поэтому сначала показываем нейтральное «Блюдо», а затем название.
  useDocumentTitle(dish?.name ?? 'Блюдо')

  useEffect(() => {
    setQuantity(1)
  }, [dishId])

  const averageRating = useMemo(() => {
    const apiRating = Number(dish?.rating)
    if (Number.isFinite(apiRating) && apiRating > 0) return apiRating
    if (!reviews.length) return 0
    return reviews.reduce((sum, review) => sum + (Number(review.rating) || 0), 0) / reviews.length
  }, [dish, reviews])

  const handleAdd = () => {
    if (!dish) return
    addItem(dish, quantity)
    success(
      `«${dish.name}» — ${quantity} ${pluralRu(quantity, 'порция', 'порции', 'порций')} в корзине`,
    )
  }

  if (dishId !== null && dishQuery.isLoading) {
    return (
      <div className="container-page py-10">
        <div className="mb-6 h-5 w-32 animate-pulse rounded bg-[#eee3d6]" />
        <DishSkeleton />
      </div>
    )
  }

  if (dishQuery.isError || !dish) {
    const message = dishQuery.isError
      ? extractErrorMessage(
          dishQuery.error,
          'Не удалось загрузить блюдо. Возможно, оно пропало из меню.',
        )
      : 'Похоже, это блюдо убрали из меню.'
    return (
      <div className="container-page py-14">
        <ErrorState
          title="Блюдо не найдено"
          description={message}
          onRetry={() => void dishQuery.refetch()}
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
        onClick={() => (window.history.length > 1 ? void navigate(-1) : void navigate('/'))}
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

            {/*
              «В избранное» (М3). Гостю кнопки нет — избранное привязано к
              аккаунту; вместо неё ссылка на вход с возвратом на это же блюдо,
              как это сделано у остальных защищённых действий (ProtectedRoute
              тоже уводит на /login?next=...).
            */}
            <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-4">
              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={() => toggleFavorite.mutate({ dish, next: !isFavorite })}
                  aria-pressed={isFavorite}
                  aria-label={
                    isFavorite
                      ? `Убрать «${dish.name}» из избранного`
                      : `Добавить «${dish.name}» в избранное`
                  }
                  className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors ${
                    isFavorite
                      ? 'border-accent/40 bg-accent/10 text-accent-dark'
                      : 'border-line bg-surface/70 text-ink hover:border-accent/30 hover:text-accent'
                  }`}
                >
                  <StarIcon className="h-4 w-4" filled={isFavorite} />
                  {isFavorite ? 'В избранном' : 'В избранное'}
                </button>
              ) : (
                <Link
                  to={`/login?next=${encodeURIComponent(`/dish/${dish.id}`)}`}
                  className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface/70 px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:border-accent/30 hover:text-accent"
                >
                  <StarIcon className="h-4 w-4" filled={false} />
                  Войти, чтобы добавить в избранное
                </Link>
              )}
              {isAuthenticated && isFavorite && (
                <span className="text-xs text-muted">Блюдо отмечено в вашем избранном</span>
              )}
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

        {/*
          «Показать ещё» (модуль М1): список грузится порциями, кнопка
          добавляет следующую к уже показанным. Показывается только когда
          сервер сказал, что отзывов больше, чем загружено.
        */}
        {reviewsQuery.hasNextPage && (
          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={() => void reviewsQuery.fetchNextPage()}
              disabled={reviewsQuery.isFetchingNextPage}
              className="btn-secondary"
            >
              {reviewsQuery.isFetchingNextPage ? 'Загружаем…' : 'Показать ещё'}
            </button>
          </div>
        )}

        {/*
          Форма отзыва видна только тем, кому разрешает СЕРВЕР (can_review).
          Скрытие на клиенте — лишь удобство: настоящую проверку делает
          POST /api/reviews/, и подделать её из браузера нельзя.
        */}
        {dish && <ReviewSection dish={dish} />}
      </section>
    </div>
  )
}
