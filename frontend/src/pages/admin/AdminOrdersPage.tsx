import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useMutation, useQuery } from '@tanstack/react-query'
import { extractErrorMessage } from '../../api/client'
import type { AdminOrderFilters } from '../../api/client'
import { adminMutations, withPageCallbacks } from '../../api/mutations'
import { adminQueries } from '../../api/queries'
import type { Order, OrderStatus } from '../../api/types'
import { useToast } from '../../context/ToastContext'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import Modal from '../../components/Modal'
import ExportButtons from '../../components/ExportButtons'
import StatusPill from '../../components/StatusPill'
import EmptyState from '../../components/EmptyState'
import ErrorState from '../../components/ErrorState'
import DishImage from '../../components/DishImage'
import { RowSkeleton } from '../../components/Skeleton'
import { formatDateTime, formatPrice } from '../../lib/format'
import { PICKUP_LABEL } from '../../lib/site'
import { DELIVERY_META, ORDER_STATUS_META, isOrderStatus } from '../../lib/status'
import {
  ArrowRightIcon,
  CheckIcon,
  MapPinIcon,
  PhoneIcon,
  ReceiptIcon,
  SearchIcon,
} from '../../components/icons'

interface StatusFilter {
  value: string
  label: string
}

const STATUS_FILTERS: StatusFilter[] = [
  { value: '', label: 'Все' },
  { value: 'new', label: 'Новый' },
  { value: 'accepted', label: 'Принят' },
  { value: 'cooking', label: 'Готовится' },
  { value: 'ready', label: 'Готов' },
  { value: 'completed', label: 'Выдан' },
  { value: 'cancelled', label: 'Отменён' },
]

const TRANSITION_LABELS: Record<string, string> = {
  accepted: 'Принять заказ',
  cooking: 'Начать готовить',
  ready: 'Отметить готовым',
  completed: 'Завершить заказ',
  cancelled: 'Отменить заказ',
}

const FALLBACK_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  new: ['accepted', 'cancelled'],
  accepted: ['cooking', 'cancelled'],
  cooking: ['ready', 'cancelled'],
  ready: ['completed'],
  completed: [],
  cancelled: [],
}

/** Допустимые следующие статусы: из ответа API или запасной справочник. */
function getAllowedTransitions(order: Order): OrderStatus[] {
  const allowed: unknown = order.allowed_next_statuses
  if (Array.isArray(allowed)) return allowed.filter(isOrderStatus)
  if (typeof allowed === 'string') {
    return allowed
      .split(',')
      .map((item) => item.trim())
      .filter(isOrderStatus)
  }
  return isOrderStatus(order.status) ? FALLBACK_TRANSITIONS[order.status] : []
}

interface OrderDrawerProps {
  order: Order | null
  open: boolean
  onClose: () => void
  onStatusChange: (order: Order, status: OrderStatus) => void
  updating: boolean
}

function OrderDrawer({ order, open, onClose, onStatusChange, updating }: OrderDrawerProps) {
  if (!order) return null
  const transitions = getAllowedTransitions(order)
  const items = Array.isArray(order.items) ? order.items : []
  const meta = ORDER_STATUS_META[order.status]

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Заказ №${order.id}`}
      description={`${formatDateTime(order.created_at)} · ${order.status_display || meta?.label || order.status}`}
      size="xl"
      footer={
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-between">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Закрыть
          </button>
          <div className="flex flex-col gap-2 sm:flex-row">
            {transitions.length === 0 && (
              <span className="self-center text-xs text-muted">Заказ в финальном статусе — действий нет.</span>
            )}
            {transitions.map((status) => {
              const isCancel = status === 'cancelled'
              return (
                <button
                  key={status}
                  type="button"
                  disabled={updating}
                  onClick={() => onStatusChange(order, status)}
                  className={
                    isCancel
                      ? 'btn-secondary text-danger hover:border-danger/40 hover:bg-danger/5'
                      : 'btn-primary'
                  }
                >
                  {!isCancel && <CheckIcon className="h-4 w-4" />}
                  {TRANSITION_LABELS[status] || ORDER_STATUS_META[status]?.label || status}
                </button>
              )
            })}
          </div>
        </div>
      }
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="rounded-xl bg-cream/60 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Клиент</p>
          <p className="mt-1.5 font-medium text-ink">{order.user_name || '—'}</p>
          <p className="text-sm text-muted">{order.user_email || '—'}</p>
          <p className="mt-2 flex items-center gap-2 text-sm text-ink">
            <PhoneIcon className="h-4 w-4 text-accent" />
            {order.phone || '—'}
          </p>
        </div>
        <div className="rounded-xl bg-cream/60 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Получение</p>
          <p className="mt-1.5 font-medium text-ink">
            {order.delivery_type_display || DELIVERY_META[order.delivery_type]?.label || '—'}
          </p>
          <p className="mt-2 flex items-start gap-2 text-sm text-ink">
            <MapPinIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
            {order.delivery_type === 'delivery'
              ? order.address || 'Адрес не указан'
              : PICKUP_LABEL}
          </p>
        </div>
      </div>

      <div className="mt-5 overflow-hidden rounded-xl border border-line">
        <table className="w-full min-w-[28rem] text-sm">
          <thead>
            <tr className="border-b border-line bg-cream/60 text-left text-xs uppercase tracking-wide text-muted">
              <th scope="col" className="px-4 py-2.5 font-semibold">Блюдо</th>
              <th scope="col" className="px-3 py-2.5 text-center font-semibold">Кол-во</th>
              <th scope="col" className="px-3 py-2.5 text-right font-semibold">Цена</th>
              <th scope="col" className="px-4 py-2.5 text-right font-semibold">Сумма</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {items.map((item) => (
              <tr key={item.id}>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <DishImage
                      image={item.dish_image}
                      name={item.dish_name}
                      className="h-9 w-9 shrink-0 rounded-md border border-line"
                    />
                    <span className="font-medium text-ink">{item.dish_name}</span>
                  </div>
                </td>
                <td className="px-3 py-2.5 text-center text-muted">{item.quantity}</td>
                <td className="px-3 py-2.5 text-right text-muted">{formatPrice(item.price_at_order)}</td>
                <td className="px-4 py-2.5 text-right font-semibold text-ink">{formatPrice(item.sum)}</td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-4 text-center text-sm text-muted">
                  Состав заказа недоступен
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <dl className="ml-auto mt-4 max-w-xs space-y-2 text-sm">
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
          <dd className="font-serif text-xl font-semibold text-ink">{formatPrice(order.total_price)}</dd>
        </div>
      </dl>

      {meta?.hint && <p className="mt-4 rounded-xl bg-cream px-4 py-3 text-xs text-muted">{meta.hint}</p>}
    </Modal>
  )
}

export default function AdminOrdersPage() {
  const { success, error: toastError } = useToast()

  useDocumentTitle('Заказы')

  // Фильтры списка живут в адресе (Ф6).
  const [searchParams, setSearchParams] = useSearchParams()
  const status = searchParams.get('status') ?? ''
  const search = searchParams.get('search') ?? ''

  const [searchInput, setSearchInput] = useState(search)
  const committedSearch = useRef(search)
  const [selectedId, setSelectedId] = useState<number | null>(null)

  const filters = useMemo<AdminOrderFilters>(() => {
    const result: AdminOrderFilters = {}
    if (status) result.status = status
    if (search) result.search = search
    return result
  }, [status, search])

  const ordersQuery = useQuery(adminQueries.orders(filters))

  const orders = useMemo(
    () =>
      [...(ordersQuery.data ?? [])].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      ),
    [ordersQuery.data],
  )

  const selected = useMemo(
    () => orders.find((order) => order.id === selectedId) ?? null,
    [orders, selectedId],
  )

  const error = ordersQuery.isError
    ? extractErrorMessage(ordersQuery.error, 'Не удалось загрузить заказы.')
    : ''

  // Поле поиска синхронизируется с адресом (debounce 350 мс, как раньше).
  useEffect(() => {
    if (search === committedSearch.current) return
    committedSearch.current = search
    setSearchInput(search)
  }, [search])

  useEffect(() => {
    const trimmed = searchInput.trim()
    if (trimmed === search) return undefined
    const timer = window.setTimeout(() => {
      committedSearch.current = trimmed
      const next = new URLSearchParams(searchParams)
      if (trimmed) next.set('search', trimmed)
      else next.delete('search')
      if (next.toString() !== searchParams.toString()) setSearchParams(next)
    }, 350)
    return () => window.clearTimeout(timer)
  }, [searchInput, search, searchParams, setSearchParams])

  const statusMutation = useMutation(
    withPageCallbacks(adminMutations.updateOrderStatus(), {
      onSuccess: (updated, variables) => {
        success(
          `Статус заказа №${variables.id}: ${
            updated.status_display || ORDER_STATUS_META[updated.status]?.label || updated.status
          }`,
        )
      },
      onError: (err: Error) => {
        toastError(extractErrorMessage(err, 'Не удалось изменить статус заказа'))
      },
    }),
  )

  const handleStatusChange = (order: Order, nextStatus: OrderStatus) => {
    if (statusMutation.isPending) return
    statusMutation.mutate({ id: order.id, status: nextStatus })
  }

  const totalSum = useMemo(
    () => orders.reduce((sum, order) => sum + (Number(order.total_price) || 0), 0),
    [orders],
  )

  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-6">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-accent">Операции</p>
        <h1 className="font-serif text-3xl text-ink">Заказы</h1>
        <p className="mt-1.5 text-sm text-muted">
          Отслеживайте новые заказы и переводите их по статусам. Нажмите на строку, чтобы открыть детали.
        </p>
      </div>

      <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          {STATUS_FILTERS.map((filter) => (
            <button
              key={filter.value || 'all'}
              type="button"
              onClick={() => {
                const next = new URLSearchParams(searchParams)
                if (filter.value) next.set('status', filter.value)
                else next.delete('status')
                setSearchParams(next)
              }}
              aria-pressed={status === filter.value}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                status === filter.value
                  ? 'border-accent bg-accent text-white'
                  : 'border-line bg-surface text-muted hover:border-accent/35 hover:text-ink'
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>
        <div className="relative">
          <label htmlFor="admin-orders-search" className="sr-only">
            Поиск заказов
          </label>
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            id="admin-orders-search"
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Поиск по номеру, имени или телефону"
            className="input !pl-9"
          />
        </div>
        {/* Выгрузка (Р4) идёт по тем же фильтрам, что и список на экране */}
        <div className="border-t border-line pt-3">
          <ExportButtons
            report="orders"
            label="Заказы"
            filters={filters}
            formats={['csv', 'xlsx', 'pdf']}
          />
        </div>
      </div>

      {ordersQuery.isLoading ? (
        <RowSkeleton columns={7} rows={7} />
      ) : error ? (
        <ErrorState description={error} onRetry={() => void ordersQuery.refetch()} />
      ) : orders.length === 0 ? (
        <EmptyState
          icon={<ReceiptIcon className="h-7 w-7" />}
          title="Заказов не найдено"
          description={
            status || search
              ? 'Попробуйте изменить фильтр или поисковый запрос.'
              : 'Новые заказы будут появляться здесь автоматически.'
          }
          actionLabel={status || search ? 'Сбросить фильтры' : undefined}
          onAction={() => {
            setSearchInput('')
            committedSearch.current = ''
            setSearchParams(new URLSearchParams())
          }}
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[62rem] text-sm">
              <thead>
                <tr className="border-b border-line bg-cream/60 text-left text-xs uppercase tracking-wide text-muted">
                  <th scope="col" className="px-4 py-3 font-semibold">№</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Клиент</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Телефон</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Тип</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Сумма</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Статус</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Дата</th>
                  <th scope="col" className="px-4 py-3" aria-label="Открыть" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {orders.map((order) => (
                  <tr
                    key={order.id}
                    onClick={() => setSelectedId(order.id)}
                    className="cursor-pointer transition-colors hover:bg-cream/40"
                  >
                    <td className="px-4 py-3 font-semibold text-ink">#{order.id}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-ink">{order.user_name || '—'}</p>
                      <p className="text-xs text-muted">{order.user_email || ''}</p>
                    </td>
                    <td className="px-4 py-3 text-muted">{order.phone || '—'}</td>
                    <td className="px-4 py-3 text-muted">
                      {order.delivery_type_display || DELIVERY_META[order.delivery_type]?.short || '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-ink">{formatPrice(order.total_price)}</td>
                    <td className="px-4 py-3">
                      <StatusPill status={order.status} label={order.status_display} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-muted">
                      {formatDateTime(order.created_at)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className="inline-flex rounded-lg p-1.5 text-muted">
                        <ArrowRightIcon className="h-4 w-4" />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-cream/40 px-4 py-3 text-xs text-muted">
            <span>Заказов в списке: {orders.length}</span>
            <span className="font-semibold text-ink">Сумма: {formatPrice(totalSum)}</span>
          </div>
        </div>
      )}

      <OrderDrawer
        order={selected}
        open={Boolean(selected)}
        onClose={() => setSelectedId(null)}
        onStatusChange={handleStatusChange}
        updating={statusMutation.isPending}
      />
    </div>
  )
}
