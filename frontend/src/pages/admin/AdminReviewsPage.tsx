import { useMemo } from 'react'
import { useSearchParams } from 'react-router'
import { useMutation, useQuery } from '@tanstack/react-query'
import { extractErrorMessage } from '../../api/client'
import type { AdminReviewFilters } from '../../api/client'
import { adminMutations, withPageCallbacks } from '../../api/mutations'
import { adminQueries } from '../../api/queries'
import type { Review } from '../../api/types'
import { useToast } from '../../context/ToastContext'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import EmptyState from '../../components/EmptyState'
import ErrorState from '../../components/ErrorState'
import Stars from '../../components/Stars'
import { Skeleton } from '../../components/Skeleton'
import { formatDateTime } from '../../lib/format'
import { CheckIcon, CloseIcon, ReviewIcon, StarIcon } from '../../components/icons'

interface ReviewTab {
  id: string
  label: string
  params: AdminReviewFilters
}

/**
 * Вкладки отзывов. Активная вкладка хранится в адресе (Ф6) — ссылку можно
 * переслать, а обновление страницы не возвращает фильтр к «На модерации».
 */
const TABS: ReviewTab[] = [
  { id: 'pending', label: 'На модерации', params: { approved: 'false' } },
  { id: 'approved', label: 'Одобренные', params: { approved: 'true' } },
  { id: 'all', label: 'Все', params: {} },
]

const DEFAULT_TAB = TABS[0]

function tabById(id: string | null): ReviewTab {
  return TABS.find((item) => item.id === id) ?? DEFAULT_TAB
}

function ReviewCardSkeleton() {
  return (
    <div className="card-soft space-y-3 p-5">
      <div className="flex items-center gap-3">
        <Skeleton className="h-10 w-10 rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-24" />
        </div>
      </div>
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-4/5" />
    </div>
  )
}

export default function AdminReviewsPage() {
  const { success, error: toastError } = useToast()
  const [searchParams, setSearchParams] = useSearchParams()

  useDocumentTitle('Отзывы')

  const tab = tabById(searchParams.get('tab'))
  const filters = tab.params

  const reviewsQuery = useQuery(adminQueries.reviews(filters))

  const reviews = useMemo(
    () =>
      [...(reviewsQuery.data ?? [])].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      ),
    [reviewsQuery.data],
  )

  /**
   * Очередь «На модерации» (модуль М1).
   *
   * Сервер с `approved=false` отдаёт и отклонённые отзывы, поэтому фильтр
   * нужен на клиенте. Без него отклонённый отзыв остался бы в очереди —
   * и «исчезнуть сразу» после нажатия не получилось бы.
   */
  const visibleReviews = useMemo(
    () => (tab.id === 'pending' ? reviews.filter((review) => !review.is_rejected) : reviews),
    [reviews, tab.id],
  )

  const error = reviewsQuery.isError
    ? extractErrorMessage(reviewsQuery.error, 'Не удалось загрузить отзывы.')
    : ''

  const approveMutation = useMutation(
    withPageCallbacks(adminMutations.approveReview(), {
      onSuccess: (_updated: Review, variables) => {
        success(variables.isApproved ? 'Отзыв одобрен и опубликован' : 'Отзыв скрыт с сайта')
      },
      onError: (err: Error) => {
        toastError(extractErrorMessage(err, 'Не удалось изменить статус отзыва'))
      },
    }),
  )

  const workingId =
    approveMutation.isPending && approveMutation.variables ? approveMutation.variables.id : null

  const rejectMutation = useMutation(
    withPageCallbacks(adminMutations.rejectReview(), {
      onSuccess: (_updated: Review, variables) => {
        success(variables.isRejected ? 'Отзыв отклонён' : 'Отзыв возвращён в очередь')
      },
      onError: (err: Error) => {
        toastError(extractErrorMessage(err, 'Не удалось отклонить отзыв'))
      },
    }),
  )

  const rejectingId =
    rejectMutation.isPending && rejectMutation.variables ? rejectMutation.variables.id : null

  const handleToggle = (review: Review) => {
    approveMutation.mutate({ id: review.id, isApproved: !review.is_approved })
  }

  const handleReject = (review: Review) => {
    rejectMutation.mutate({ id: review.id, isRejected: !review.is_rejected })
  }

  const pendingCount = tab.id === 'pending' ? visibleReviews.length : null

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-accent">Обратная связь</p>
        <h1 className="font-serif text-3xl text-ink">Отзывы</h1>
        <p className="mt-1.5 text-sm text-muted">
          Отзывы появляются на сайте только после одобрения. Проверяйте их и скрывайте нежелательные.
        </p>
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface p-1.5">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              const next = new URLSearchParams(searchParams)
              if (item.id === DEFAULT_TAB.id) next.delete('tab')
              else next.set('tab', item.id)
              setSearchParams(next)
            }}
            aria-pressed={tab.id === item.id}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
              tab.id === item.id ? 'bg-ink text-cream shadow-sm' : 'text-muted hover:bg-cream hover:text-ink'
            }`}
          >
            {item.label}
          </button>
        ))}
        {tab.id === 'pending' && !reviewsQuery.isPending && (
          <span className="ml-auto mr-2 rounded-full bg-gold/20 px-3 py-1 text-xs font-semibold text-[#8a6120]">
            {pendingCount} {pendingCount === 1 ? 'отзыв ждёт' : pendingCount !== null && pendingCount > 1 && pendingCount < 5 ? 'отзыва ждут' : 'отзывов ждут'} проверки
          </span>
        )}
      </div>

      {reviewsQuery.isPending ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <ReviewCardSkeleton key={index} />
          ))}
        </div>
      ) : error ? (
        <ErrorState description={error} onRetry={() => void reviewsQuery.refetch()} />
      ) : visibleReviews.length === 0 ? (
        <EmptyState
          icon={<ReviewIcon className="h-7 w-7" />}
          title={
            tab.id === 'pending'
              ? 'Нет отзывов на модерации'
              : tab.id === 'approved'
                ? 'Одобренных отзывов пока нет'
                : 'Отзывов пока нет'
          }
          description={
            tab.id === 'pending'
              ? 'Все отзывы проверены. Новые появятся здесь, как только гости их оставят.'
              : 'Когда гости начнут оставлять отзывы, они появятся в этом разделе.'
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleReviews.map((review) => (
            <article
              key={review.id}
              className={`card-soft animate-fade-up flex flex-col p-5 ${
                review.is_approved ? '' : 'border-gold/50 bg-[#fffdf8]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-cream text-sm font-bold uppercase text-accent-dark">
                    {(review.user_name || 'Г').trim().charAt(0)}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-ink">{review.user_name || 'Гость'}</p>
                    <p className="text-xs text-muted">{formatDateTime(review.created_at)}</p>
                  </div>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                    review.is_rejected
                      ? 'bg-danger/10 text-danger'
                      : review.is_approved
                        ? 'bg-success/10 text-success'
                        : 'bg-gold/20 text-[#8a6120]'
                  }`}
                >
                  {review.is_rejected
                    ? 'Отклонён'
                    : review.is_approved
                      ? 'Опубликован'
                      : 'На модерации'}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-3">
                <Stars value={Number(review.rating) || 0} size={14} showValue={false} />
                <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-cream/60 px-2.5 py-1 text-xs font-medium text-ink">
                  <StarIcon className="h-3.5 w-3.5 text-accent" filled />
                  {review.dish_name || 'Блюдо'}
                </span>
              </div>

              <p className="mt-3 flex-1 text-sm leading-relaxed text-ink/85">
                {review.text || <span className="italic text-muted">Гость не оставил текст отзыва</span>}
              </p>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-3">
                <span className="text-xs text-muted">Отзыв #{review.id}</span>
                <div className="flex gap-2">
                  {review.is_approved ? (
                    <button
                      type="button"
                      onClick={() => handleToggle(review)}
                      disabled={workingId === review.id}
                      className="btn-secondary !px-3 !py-1.5 text-xs"
                    >
                      Скрыть с сайта
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleToggle(review)}
                      disabled={workingId === review.id}
                      className="btn-primary !px-3 !py-1.5 text-xs"
                    >
                      <CheckIcon className="h-3.5 w-3.5" />
                      {workingId === review.id ? 'Публикуем…' : 'Одобрить'}
                    </button>
                  )}

                  {/*
                    «Отклонить» (модуль М1). Отклонённый отзыв уходит из
                    очереди сразу: кэш правится оптимистично, а список
                    дополнительно фильтруется по is_rejected.
                  */}
                  <button
                    type="button"
                    onClick={() => handleReject(review)}
                    disabled={rejectingId === review.id}
                    className="btn-secondary !px-3 !py-1.5 text-xs"
                    aria-label={
                      review.is_rejected
                        ? `Вернуть отзыв ${review.id} в очередь`
                        : `Отклонить отзыв ${review.id}`
                    }
                  >
                    <CloseIcon className="h-3.5 w-3.5" />
                    {rejectingId === review.id
                      ? 'Отклоняем…'
                      : review.is_rejected
                        ? 'Вернуть'
                        : 'Отклонить'}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
