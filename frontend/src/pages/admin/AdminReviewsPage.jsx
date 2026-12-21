import { useCallback, useEffect, useState } from 'react'
import { adminApi, extractErrorMessage } from '../../api/client'
import { useToast } from '../../context/ToastContext'
import EmptyState from '../../components/EmptyState'
import ErrorState from '../../components/ErrorState'
import Stars from '../../components/Stars'
import { Skeleton } from '../../components/Skeleton'
import { formatDateTime } from '../../lib/format'
import { CheckIcon, ReviewIcon, StarIcon } from '../../components/icons'

const TABS = [
  { id: 'pending', label: 'На модерации', params: { approved: 'false' } },
  { id: 'approved', label: 'Одобренные', params: { approved: 'true' } },
  { id: 'all', label: 'Все', params: {} },
]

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
  const [tab, setTab] = useState('pending')
  const [reviews, setReviews] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryKey, setRetryKey] = useState(0)
  const [workingId, setWorkingId] = useState(null)

  const load = useCallback(() => {
    const activeTab = TABS.find((item) => item.id === tab) ?? TABS[0]
    setLoading(true)
    setError('')
    adminApi
      .reviews(activeTab.params)
      .then((data) => {
        const sorted = [...data].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        setReviews(sorted)
      })
      .catch((err) => setError(extractErrorMessage(err, 'Не удалось загрузить отзывы.')))
      .finally(() => setLoading(false))
  }, [tab])

  useEffect(() => {
    load()
  }, [load, retryKey])

  const handleToggle = async (review) => {
    const nextApproved = !review.is_approved
    setWorkingId(review.id)
    try {
      await adminApi.approveReview(review.id, nextApproved)
      success(nextApproved ? 'Отзыв одобрен и опубликован' : 'Отзыв скрыт с сайта')
      load()
    } catch (err) {
      toastError(extractErrorMessage(err, 'Не удалось изменить статус отзыва'))
    } finally {
      setWorkingId(null)
    }
  }

  const activeTab = TABS.find((item) => item.id === tab) ?? TABS[0]
  const pendingCount = tab === 'pending' ? reviews.length : null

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
            onClick={() => setTab(item.id)}
            aria-pressed={tab === item.id}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
              tab === item.id ? 'bg-ink text-cream shadow-sm' : 'text-muted hover:bg-cream hover:text-ink'
            }`}
          >
            {item.label}
          </button>
        ))}
        {tab === 'pending' && !loading && (
          <span className="ml-auto mr-2 rounded-full bg-gold/20 px-3 py-1 text-xs font-semibold text-[#8a6120]">
            {pendingCount} {pendingCount === 1 ? 'отзыв ждёт' : pendingCount > 1 && pendingCount < 5 ? 'отзыва ждут' : 'отзывов ждут'} проверки
          </span>
        )}
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <ReviewCardSkeleton key={index} />
          ))}
        </div>
      ) : error ? (
        <ErrorState description={error} onRetry={() => setRetryKey((key) => key + 1)} />
      ) : reviews.length === 0 ? (
        <EmptyState
          icon={<ReviewIcon className="h-7 w-7" />}
          title={
            activeTab.id === 'pending'
              ? 'Нет отзывов на модерации'
              : activeTab.id === 'approved'
                ? 'Одобренных отзывов пока нет'
                : 'Отзывов пока нет'
          }
          description={
            activeTab.id === 'pending'
              ? 'Все отзывы проверены. Новые появятся здесь, как только гости их оставят.'
              : 'Когда гости начнут оставлять отзывы, они появятся в этом разделе.'
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {reviews.map((review) => (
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
                    review.is_approved ? 'bg-success/10 text-success' : 'bg-gold/20 text-[#8a6120]'
                  }`}
                >
                  {review.is_approved ? 'Опубликован' : 'На модерации'}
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
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
