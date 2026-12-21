import { Link } from 'react-router'
import { useMutation, useQuery } from '@tanstack/react-query'
import EmptyState from '../components/EmptyState'
import ErrorState from '../components/ErrorState'
import PageHeader from '../components/PageHeader'
import { Skeleton } from '../components/Skeleton'
import { CheckIcon } from '../components/icons'
import { extractErrorMessage } from '../api/client'
import { notificationQueries } from '../api/queries'
import { notificationMutations, withPageCallbacks } from '../api/mutations'
import { useToast } from '../context/ToastContext'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { formatDateTime, pluralRu } from '../lib/format'

/** Ссылка на блюдо/заказ — внутренняя; внешние адреса открываем отдельной вкладкой. */
function NotificationLink({ to, children }: { to: string; children: string }) {
  if (to.startsWith('/')) {
    return (
      <Link to={to} className="btn-ghost !px-3 text-xs">
        {children}
      </Link>
    )
  }
  return (
    <a href={to} target="_blank" rel="noreferrer" className="btn-ghost !px-3 text-xs">
      {children}
    </a>
  )
}

/**
 * Лента уведомлений (М3).
 *
 * Отметка «прочитано» и «прочитать всё» — мутации из api/mutations.ts, то есть
 * всегда через withPageCallbacks: иначе страничный onSuccess перекрыл бы
 * инвалидацию кэша, и ни лента, ни счётчик в шапке не обновились бы
 * (на этом в проекте уже обжигались — см. комментарий в api/mutations.ts).
 *
 * Инвалидация идёт по префиксу ['notifications'], под которым живут и список,
 * и счётчик непрочитанных, поэтому счётчик в шапке обновляется сразу после
 * «прочитать всё», без ручной синхронизации.
 */
export default function NotificationsPage() {
  const { success, error: toastError } = useToast()

  const notificationsQuery = useQuery(notificationQueries.list())
  const unreadQuery = useQuery(notificationQueries.unreadCount())

  const readOne = useMutation(
    withPageCallbacks(notificationMutations.readOne(), {
      onSuccess: () => success('Уведомление прочитано'),
      onError: (err: Error) =>
        toastError(extractErrorMessage(err, 'Не удалось отметить уведомление')),
    }),
  )

  const readAll = useMutation(
    withPageCallbacks(notificationMutations.readAll(), {
      onSuccess: (data) =>
        success(
          data.updated > 0
            ? `Прочитано уведомлений: ${data.updated}`
            : 'Непрочитанных уведомлений не было',
        ),
      onError: (err: Error) =>
        toastError(extractErrorMessage(err, 'Не удалось прочитать уведомления')),
    }),
  )

  useDocumentTitle('Уведомления')

  const notifications = notificationsQuery.data ?? []
  // Пока счётчик не пришёл, оцениваем непрочитанные по самой ленте — так кнопка
  // «Прочитать всё» не выглядит активной там, где читать нечего.
  const unreadCount =
    unreadQuery.data?.count ?? notifications.filter((item) => item.is_read !== true).length

  return (
    <div className="container-page py-8 sm:py-10">
      <PageHeader
        eyebrow="Личный кабинет"
        title="Уведомления"
        description={
          unreadCount > 0
            ? `Непрочитанных: ${unreadCount} ${pluralRu(unreadCount, 'уведомление', 'уведомления', 'уведомлений')}.`
            : 'Здесь появятся сообщения о статусе ваших заказов и ответах на отзывы.'
        }
        actions={
          <button
            type="button"
            onClick={() => readAll.mutate()}
            disabled={readAll.isPending || notifications.length === 0}
            className="btn-secondary"
          >
            <CheckIcon className="h-4 w-4" />
            Прочитать всё
          </button>
        }
      />

      {notificationsQuery.isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-16 w-full" />
          ))}
        </div>
      ) : notificationsQuery.isError ? (
        <ErrorState
          title="Не удалось загрузить уведомления"
          description={extractErrorMessage(
            notificationsQuery.error,
            'Проверьте соединение и попробуйте ещё раз.',
          )}
          onRetry={() => void notificationsQuery.refetch()}
        />
      ) : notifications.length === 0 ? (
        <EmptyState
          title="Уведомлений нет"
          description="Как только статус заказа изменится, здесь появится сообщение — заглядывать в личный кабинет специально не нужно."
          actionLabel="Перейти в меню"
          actionTo="/"
        />
      ) : (
        <ul className="space-y-3">
          {notifications.map((item) => {
            const link = item.link?.trim()
            const isUnread = item.is_read !== true
            return (
              <li
                key={item.id}
                className={`card-soft flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between ${
                  isUnread ? 'border-accent/25 bg-accent/[0.04]' : ''
                }`}
              >
                <div className="min-w-0">
                  <p className="flex items-start gap-2 text-sm leading-relaxed text-ink">
                    {isUnread && (
                      <span
                        className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent"
                        aria-hidden="true"
                      />
                    )}
                    <span className="min-w-0">
                      {item.text}
                      {isUnread && <span className="sr-only"> (не прочитано)</span>}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-muted">{formatDateTime(item.created_at)}</p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {link && <NotificationLink to={link}>Открыть</NotificationLink>}
                  {isUnread && (
                    <button
                      type="button"
                      onClick={() => readOne.mutate(item.id)}
                      disabled={readOne.isPending}
                      className="btn-secondary !px-3 !py-1.5 text-xs"
                      aria-label={`Отметить уведомление прочитанным: ${item.text}`}
                    >
                      <CheckIcon className="h-3.5 w-3.5" />
                      Прочитано
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
