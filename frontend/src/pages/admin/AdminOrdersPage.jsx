import { useCallback, useEffect, useMemo, useState } from 'react'
import { adminApi, extractErrorMessage } from '../../api/client'
import { useToast } from '../../context/ToastContext'
import Modal from '../../components/Modal'
import StatusPill from '../../components/StatusPill'
import EmptyState from '../../components/EmptyState'
import ErrorState from '../../components/ErrorState'
import DishImage from '../../components/DishImage'
import { RowSkeleton } from '../../components/Skeleton'
import { formatDateTime, formatPrice } from '../../lib/format'
import { PICKUP_LABEL } from '../../lib/site'
import { DELIVERY_META, ORDER_STATUS_META } from '../../lib/status'
import {
  ArrowRightIcon,
  CheckIcon,
  MapPinIcon,
  PhoneIcon,
  ReceiptIcon,
  SearchIcon,
} from '../../components/icons'

const STATUS_FILTERS = [
  { value: '', label: 'Все' },
  { value: 'new', label: 'Новый' },
  { value: 'accepted', label: 'Принят' },
  { value: 'cooking', label: 'Готовится' },
  { value: 'ready', label: 'Готов' },
  { value: 'completed', label: 'Выдан' },
  { value: 'cancelled', label: 'Отменён' },
]

const TRANSITION_LABELS = {
  accepted: 'Принять заказ',
  cooking: 'Начать готовить',
  ready: 'Отметить готовым',
  completed: 'Завершить заказ',
  cancelled: 'Отменить заказ',
}

const FALLBACK_TRANSITIONS = {
  new: ['accepted', 'cancelled'],
  accepted: ['cooking', 'cancelled'],
  cooking: ['ready', 'cancelled'],
  ready: ['completed'],
  completed: [],
  cancelled: [],
}

function getAllowedTransitions(order) {
  const allowed = order?.allowed_next_statuses
  if (Array.isArray(allowed)) return allowed
  if (typeof allowed === 'string') return allowed.split(',').map((item) => item.trim()).filter(Boolean)
  return FALLBACK_TRANSITIONS[order?.status] ?? []
}

function OrderDrawer({ order, open, onClose, onStatusChange, updating }) {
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
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryKey, setRetryKey] = useState(0)
  const [status, setStatus] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState(null)
  const [updating, setUpdating] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 350)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const load = useCallback(() => {
    setLoading(true)
    setError('')
    const params = {}
    if (status) params.status = status
    if (search) params.search = search
    adminApi
      .orders(params)
      .then((data) => {
        const sorted = [...data].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        setOrders(sorted)
      })
      .catch((err) => setError(extractErrorMessage(err, 'Не удалось загрузить заказы.')))
      .finally(() => setLoading(false))
  }, [status, search])

  useEffect(() => {
    load()
  }, [load, retryKey])

  const handleStatusChange = async (order, nextStatus) => {
    if (updating) return
    setUpdating(true)
    try {
      const updated = await adminApi.updateOrderStatus(order.id, nextStatus)
      setOrders((prev) =>
        prev.map((item) => (item.id === order.id ? { ...item, ...(updated ?? {}), status: updated?.status ?? nextStatus } : item)),
      )
      setSelected((prev) =>
        prev && prev.id === order.id
          ? { ...prev, ...(updated ?? {}), status: updated?.status ?? nextStatus }
          : prev,
      )
      success(`Статус заказа №${order.id}: ${updated?.status_display || ORDER_STATUS_META[nextStatus]?.label || nextStatus}`)
      load()
    } catch (err) {
      toastError(extractErrorMessage(err, 'Не удалось изменить статус заказа'))
    } finally {
      setUpdating(false)
    }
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
              onClick={() => setStatus(filter.value)}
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
      </div>

      {loading ? (
        <RowSkeleton columns={7} rows={7} />
      ) : error ? (
        <ErrorState description={error} onRetry={() => setRetryKey((key) => key + 1)} />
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
            setStatus('')
            setSearchInput('')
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
                    onClick={() => setSelected(order)}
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
        onClose={() => setSelected(null)}
        onStatusChange={handleStatusChange}
        updating={updating}
      />
    </div>
  )
}
