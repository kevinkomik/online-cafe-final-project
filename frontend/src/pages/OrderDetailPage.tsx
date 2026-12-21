import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useForm } from 'react-hook-form'
import { useMutation, useQuery } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from '../lib/zod'
import { extractErrorMessage } from '../api/client'
import { orderMutations, reviewMutations, withPageCallbacks } from '../api/mutations'
import { orderQueries } from '../api/queries'
import type { Order, OrderItem, OrderStatus } from '../api/types'
import { useToast } from '../context/ToastContext'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import StatusPill from '../components/StatusPill'
import DishImage from '../components/DishImage'
import Modal from '../components/Modal'
import ConfirmDialog from '../components/ConfirmDialog'
import ErrorState from '../components/ErrorState'
import { StarsInput } from '../components/Stars'
import { Skeleton } from '../components/Skeleton'
import { formatDateTime, formatPrice, pluralRu } from '../lib/format'
import { SITE } from '../lib/site'
import { DELIVERY_META, ORDER_STATUS_META, ORDER_TIMELINE } from '../lib/status'
import {
  ArrowLeftIcon,
  CheckIcon,
  ClockIcon,
  MapPinIcon,
  PhoneIcon,
  ReceiptIcon,
  StarIcon,
} from '../components/icons'

const TERMINAL_STATUSES: readonly OrderStatus[] = ['completed', 'cancelled']
const POLL_INTERVAL = 5000

function OrderSkeleton() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-28 w-full" rounded="rounded-2xl" />
      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <Skeleton className="h-72 w-full" rounded="rounded-2xl" />
        <Skeleton className="h-72 w-full" rounded="rounded-2xl" />
      </div>
    </div>
  )
}

/** Безопасно разбирает :id из адреса — «abc» не должен уходить в API. */
function parseRouteId(value: string | undefined): number | null {
  const id = Number(value)
  return Number.isInteger(id) && id > 0 ? id : null
}

interface TimelineStep {
  status: OrderStatus
  label: string
  hint: string
}

function StatusTimeline({ order }: { order: Order }) {
  const currentStatus = order.status
  const isCancelled = currentStatus === 'cancelled'
  const currentIndex = ORDER_TIMELINE.indexOf(currentStatus)

  const steps: TimelineStep[] = ORDER_TIMELINE.map((status) => {
    if (status === 'completed') {
      return {
        status,
        label: order.delivery_type === 'delivery' ? 'Доставлен' : 'Выдан',
        hint:
          order.delivery_type === 'delivery'
            ? 'Курьер передал заказ получателю'
            : 'Заказ выдан в кафе',
      }
    }
    return { status, label: ORDER_STATUS_META[status].label, hint: ORDER_STATUS_META[status].hint }
  })

  if (isCancelled) {
    return (
      <div className="card-soft flex items-start gap-4 border-danger/20 bg-danger/[0.03] p-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-danger/10 text-danger">
          <ReceiptIcon className="h-5 w-5" />
        </span>
        <div>
          <p className="font-semibold text-ink">Заказ отменён</p>
          <p className="mt-1 text-sm text-muted">
            Если это произошло по ошибке, свяжитесь с нами по телефону{' '}
            <a href={`tel:${SITE.phoneHref}`} className="link">
              {SITE.phone}
            </a>
            .
          </p>
        </div>
      </div>
    )
  }

  return (
    <ol className="card-soft flex flex-col gap-0 p-5 sm:flex-row sm:items-start sm:justify-between sm:gap-2">
      {steps.map((step, index) => {
        const done = index < currentIndex
        const active = index === currentIndex
        return (
          <li key={step.status} className="relative flex flex-1 gap-3 sm:flex-col sm:items-center sm:gap-2 sm:text-center">
            <div className="flex flex-col items-center sm:w-full sm:flex-row sm:justify-center">
              <span
                className={`z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                  done
                    ? 'border-success bg-success text-white'
                    : active
                      ? 'border-accent bg-accent text-white shadow-[0_0_0_4px_rgba(210,85,43,0.12)]'
                      : 'border-line bg-surface text-muted'
                }`}
                aria-current={active ? 'step' : undefined}
              >
                {done ? <CheckIcon className="h-4 w-4" /> : <span className="text-xs font-semibold">{index + 1}</span>}
              </span>
            </div>
            {index < steps.length - 1 && (
              <span
                className={`absolute left-[1.05rem] top-9 h-[calc(100%-2rem)] w-0.5 sm:left-1/2 sm:top-[1.05rem] sm:h-0.5 sm:w-full sm:translate-x-[1.1rem] ${
                  index < currentIndex ? 'bg-success/50' : 'bg-line'
                }`}
                aria-hidden="true"
              />
            )}
            <div className="pb-5 sm:pb-0">
              <p className={`text-sm font-semibold ${active ? 'text-accent-dark' : done ? 'text-ink' : 'text-muted'}`}>
                {step.label}
              </p>
              <p className="mt-0.5 hidden max-w-[10rem] text-[11px] leading-snug text-muted sm:block">{step.hint}</p>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** Схема формы отзыва (Ф5). */
const reviewSchema = z.object({
  rating: z.number().min(1, 'Поставьте оценку от 1 до 5'),
  text: z.string().max(1000, 'Слишком длинный отзыв'),
})

type ReviewFormValues = z.input<typeof reviewSchema>

const RATING_LABELS = ['Ужасно', 'Не очень', 'Нормально', 'Хорошо', 'Отлично'] as const

interface ReviewModalProps {
  open: boolean
  onClose: () => void
  item: OrderItem | null
  orderId: number
  onSubmitted: (dishId: number) => void
}

function ReviewModal({ open, onClose, item, orderId, onSubmitted }: ReviewModalProps) {
  const { success, error: toastError } = useToast()

  const { handleSubmit, register, setValue, watch, reset, formState } = useForm<ReviewFormValues>({
    resolver: zodResolver(reviewSchema),
    defaultValues: { rating: 5, text: '' },
  })
  const rating = watch('rating')

  const reviewMutation = useMutation(
    withPageCallbacks(reviewMutations.create(), {
      onSuccess: () => {
        success('Спасибо за отзыв! Он появится после проверки модератором.')
        if (item) onSubmitted(item.dish)
        resetForm()
        onClose()
      },
      onError: (error: Error) => {
        const message = extractErrorMessage(error, 'Не удалось отправить отзыв')
        if (/уже/i.test(message)) toastError('Вы уже оставляли отзыв на это блюдо в этом заказе')
        else if (/получ|заверш|completed/i.test(message)) toastError('Отзыв можно оставить только после получения заказа')
        else toastError(message)
      },
    }),
  )

  const resetForm = () => reset({ rating: 5, text: '' })

  const onSubmit = handleSubmit((values) => {
    if (!item) return
    reviewMutation.mutate({
      order_id: orderId,
      dish_id: Number(item.dish),
      rating: values.rating,
      text: values.text.trim(),
    })
  })

  const submitting = reviewMutation.isPending

  return (
    <Modal
      open={open}
      onClose={submitting ? () => {} : onClose}
      title={item ? `Отзыв на «${item.dish_name}»` : 'Отзыв'}
      description="Расскажите, как всё прошло — это поможет нам готовить ещё лучше."
      footer={
        <>
          <button type="button" className="btn-secondary w-full sm:w-auto" onClick={onClose} disabled={submitting}>
            Отмена
          </button>
          <button
            type="submit"
            form="review-form"
            className="btn-primary w-full sm:w-auto"
            disabled={submitting}
          >
            {submitting ? 'Отправляем…' : 'Отправить отзыв'}
          </button>
        </>
      }
    >
      <form id="review-form" onSubmit={onSubmit} className="space-y-5" noValidate>
        <div>
          <span className="label">Ваша оценка</span>
          <StarsInput value={rating} onChange={(value) => setValue('rating', value, { shouldValidate: true })} />
          <p className="mt-1.5 text-xs text-muted">{RATING_LABELS[rating - 1] ?? ''}</p>
          {formState.errors.rating && (
            <p className="mt-1.5 text-xs font-medium text-danger" role="alert">
              {formState.errors.rating.message}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="review-text" className="label">
            Текст отзыва
          </label>
          <textarea
            id="review-text"
            rows={4}
            placeholder="Что понравилось, что можно улучшить…"
            maxLength={1000}
            className="input resize-none"
            {...register('text')}
          />
          <p className="mt-1 text-right text-xs text-muted">{(watch('text') ?? '').length}/1000</p>
        </div>
      </form>
    </Modal>
  )
}

export default function OrderDetailPage() {
  const { id: idParam } = useParams()
  const { success, error: toastError } = useToast()

  const orderId = parseRouteId(idParam)

  // Заголовок вкладки (Ф12) — до ранних return (загрузка, «заказ не найден»).
  useDocumentTitle(orderId !== null ? `Заказ №${orderId}` : 'Заказ')

  const [cancelOpen, setCancelOpen] = useState(false)
  const [reviewItem, setReviewItem] = useState<OrderItem | null>(null)
  const [reviewedDishes, setReviewedDishes] = useState<number[]>([])

  const orderQuery = useQuery({
    ...orderQueries.detail(orderId ?? 0),
    enabled: orderId !== null,
    // Статус обновляется опросом, пока заказ не в финальном статусе (Ф4).
    refetchInterval: (query) => {
      const status = query.state.data?.status
      return status && TERMINAL_STATUSES.includes(status) ? false : POLL_INTERVAL
    },
  })

  const order = orderQuery.data ?? null

  const cancelMutation = useMutation(
    withPageCallbacks(orderMutations.cancel(), {
      onSuccess: (updated) => {
        setCancelOpen(false)
        success(updated.status === 'cancelled' ? 'Заказ отменён' : 'Статус заказа обновлён')
      },
      onError: (error: Error) => {
        toastError(extractErrorMessage(error, 'Не удалось отменить заказ'))
        setCancelOpen(false)
      },
    }),
  )

  const items = useMemo<OrderItem[]>(() => (order && Array.isArray(order.items) ? order.items : []), [order])
  const totalQuantity = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0)
  const isCompleted = order?.status === 'completed'
  const currentStepIndex = order ? ORDER_TIMELINE.indexOf(order.status) : -1

  if (orderId !== null && orderQuery.isLoading) {
    return (
      <div className="container-page py-8 sm:py-12">
        <OrderSkeleton />
      </div>
    )
  }

  if (orderQuery.isError || !order) {
    const message = orderQuery.isError
      ? extractErrorMessage(orderQuery.error, 'Не удалось загрузить заказ. Возможно, он недоступен.')
      : 'Возможно, у вас нет доступа к этому заказу.'
    return (
      <div className="container-page py-14">
        <ErrorState
          title="Заказ не найден"
          description={message}
          onRetry={() => void orderQuery.refetch()}
        />
        <div className="mt-6 text-center">
          <Link to="/orders" className="btn-secondary">
            <ArrowLeftIcon className="h-4 w-4" />
            К моим заказам
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="container-page py-8 sm:py-12">
      <Link
        to="/orders"
        className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-muted transition-colors hover:text-accent"
      >
        <ArrowLeftIcon className="h-4 w-4" />
        Все заказы
      </Link>

      <div className="animate-fade-up mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-accent">
            Заказ №{order.id}
            <StatusPill status={order.status} label={order.status_display} />
          </p>
          <h1 className="font-serif text-3xl text-ink sm:text-4xl">
            {order.status === 'cancelled'
              ? 'Заказ отменён'
              : isCompleted
                ? order.delivery_type === 'delivery'
                  ? 'Заказ доставлен'
                  : 'Заказ выдан'
                : 'Следим за заказом'}
          </h1>
          <p className="mt-1.5 text-sm text-muted">Оформлен {formatDateTime(order.created_at)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {order.can_cancel && (
            <button
              type="button"
              onClick={() => setCancelOpen(true)}
              className="btn-secondary text-danger hover:border-danger/40 hover:bg-danger/5"
            >
              Отменить заказ
            </button>
          )}
          <Link to="/" className="btn-primary">
            Заказать ещё
          </Link>
        </div>
      </div>

      <div className="mb-6">
        <StatusTimeline order={order} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <section className="card-soft overflow-hidden" aria-labelledby="order-items-heading">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
            <h2 id="order-items-heading" className="font-serif text-xl text-ink">
              Состав заказа
            </h2>
            <span className="text-xs text-muted">
              {totalQuantity} {pluralRu(totalQuantity, 'позиция', 'позиции', 'позиций')}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-sm">
              <thead>
                <tr className="border-b border-line bg-cream/60 text-left text-xs uppercase tracking-wide text-muted">
                  <th scope="col" className="px-5 py-3 font-semibold">
                    Блюдо
                  </th>
                  <th scope="col" className="px-3 py-3 text-center font-semibold">
                    Кол-во
                  </th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">
                    Цена
                  </th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">
                    Сумма
                  </th>
                  {isCompleted && (
                    <th scope="col" className="px-5 py-3 text-right font-semibold">
                      Отзыв
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((item) => {
                  const reviewed = reviewedDishes.includes(item.dish)
                  return (
                    <tr key={item.id} className="transition-colors hover:bg-cream/40">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <DishImage
                            image={item.dish_image}
                            name={item.dish_name}
                            className="h-12 w-12 shrink-0 rounded-lg border border-line"
                          />
                          <div>
                            <p className="font-medium text-ink">{item.dish_name}</p>
                            <Link
                              to={`/dish/${item.dish}`}
                              className="text-xs text-muted transition-colors hover:text-accent"
                            >
                              Открыть блюдо
                            </Link>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-center text-muted">{item.quantity}</td>
                      <td className="px-3 py-3 text-right text-muted">{formatPrice(item.price_at_order)}</td>
                      <td className="px-5 py-3 text-right font-semibold text-ink">{formatPrice(item.sum)}</td>
                      {isCompleted && (
                        <td className="px-5 py-3 text-right">
                          {reviewed ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-success">
                              <CheckIcon className="h-3.5 w-3.5" />
                              Отзыв отправлен
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setReviewItem(item)}
                              className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:border-accent/40 hover:text-accent"
                            >
                              <StarIcon className="h-3.5 w-3.5 text-gold" filled />
                              Оставить отзыв
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="border-t border-line px-5 py-4">
            <dl className="ml-auto max-w-xs space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-muted">Блюда</dt>
                <dd className="font-medium text-ink">
                  {formatPrice(order.items_price ?? Number(order.total_price) - Number(order.delivery_price || 0))}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-muted">Доставка</dt>
                <dd className="font-medium text-ink">
                  {Number(order.delivery_price) > 0 ? formatPrice(order.delivery_price) : 'бесплатно'}
                </dd>
              </div>
              <div className="flex items-center justify-between border-t border-line pt-2">
                <dt className="font-semibold text-ink">Итого</dt>
                <dd className="font-serif text-2xl font-semibold text-ink">{formatPrice(order.total_price)}</dd>
              </div>
            </dl>
          </div>
        </section>

        <aside className="space-y-4">
          <div className="card-soft p-5">
            <h2 className="font-serif text-lg text-ink">Детали</h2>
            <dl className="mt-4 space-y-3.5 text-sm">
              <div className="flex items-start gap-3">
                <ClockIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                <div>
                  <dt className="text-xs text-muted">Способ получения</dt>
                  <dd className="font-medium text-ink">
                    {order.delivery_type_display || DELIVERY_META[order.delivery_type]?.label || '—'}
                  </dd>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <PhoneIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                <div>
                  <dt className="text-xs text-muted">Телефон</dt>
                  <dd className="font-medium text-ink">{order.phone || '—'}</dd>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <MapPinIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                <div>
                  <dt className="text-xs text-muted">
                    {order.delivery_type === 'delivery' ? 'Адрес доставки' : 'Где забрать'}
                  </dt>
                  <dd className="font-medium text-ink">
                    {order.delivery_type === 'delivery'
                      ? order.address || '—'
                      : `${SITE.address}, ${SITE.addressNote}`}
                  </dd>
                </div>
              </div>
            </dl>
          </div>

          <div className="card-soft p-5">
            <h2 className="font-serif text-lg text-ink">Нужна помощь?</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Позвоните нам — подскажем статус заказа и поможем с любым вопросом.
            </p>
            <a href={`tel:${SITE.phoneHref}`} className="btn-secondary mt-4 w-full">
              <PhoneIcon className="h-4 w-4" />
              {SITE.phone}
            </a>
            <p className="mt-3 text-center text-xs text-muted">Ежедневно {SITE.hours}</p>
          </div>

          {!isCompleted && order.status !== 'cancelled' && (
            <div className="rounded-2xl border border-dashed border-line bg-surface/60 p-4 text-xs leading-relaxed text-muted">
              <p className="flex items-center gap-2 font-semibold text-ink">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
                </span>
                Статус обновляется автоматически
              </p>
              <p className="mt-1.5">Страница проверяет изменения каждые 5 секунд.</p>
            </div>
          )}
        </aside>
      </div>

      {currentStepIndex >= 0 && (
        <p className="mt-6 text-center text-xs text-muted">
          {ORDER_STATUS_META[order.status]?.hint || ''}
        </p>
      )}

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={() => cancelMutation.mutate(order.id)}
        loading={cancelMutation.isPending}
        title="Отменить заказ?"
        description="Заказ будет отменён без возможности восстановления. Если вы уже оплатили, деньги вернутся на карту."
        confirmLabel="Да, отменить"
        cancelLabel="Оставить заказ"
      />

      <ReviewModal
        open={Boolean(reviewItem)}
        onClose={() => setReviewItem(null)}
        item={reviewItem}
        orderId={order.id}
        onSubmitted={(dishId) => setReviewedDishes((prev) => [...prev, dishId])}
      />
    </div>
  )
}
