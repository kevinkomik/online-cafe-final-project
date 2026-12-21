import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ordersApi, extractErrorMessage } from '../api/client'
import StatusPill from '../components/StatusPill'
import EmptyState from '../components/EmptyState'
import ErrorState from '../components/ErrorState'
import PageHeader from '../components/PageHeader'
import DishImage from '../components/DishImage'
import { Skeleton } from '../components/Skeleton'
import { formatDateTime, formatPrice, pluralRu } from '../lib/format'
import { PICKUP_LABEL } from '../lib/site'
import { ArrowRightIcon, ReceiptIcon } from '../components/icons'

function OrderCardSkeleton() {
  return (
    <div className="card-soft p-5">
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-6 w-24" />
      </div>
      <div className="mt-4 flex items-center gap-2">
        <Skeleton className="h-12 w-12" rounded="rounded-lg" />
        <Skeleton className="h-12 w-12" rounded="rounded-lg" />
        <Skeleton className="h-12 w-12" rounded="rounded-lg" />
      </div>
      <div className="mt-4 flex items-center justify-between">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-5 w-24" />
      </div>
    </div>
  )
}

export default function OrdersPage() {
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    setLoading(true)
    setError('')
    ordersApi
      .my()
      .then((data) => {
        const sorted = [...data].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        setOrders(sorted)
      })
      .catch((err) => setError(extractErrorMessage(err, 'Не удалось загрузить ваши заказы.')))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    load()
  }, [load])

  return (
    <div className="container-page py-8 sm:py-12">
      <PageHeader
        eyebrow="История"
        title="Мои заказы"
        description="Здесь хранится всё, что вы заказывали. Откройте заказ, чтобы следить за статусом или оставить отзыв."
        actions={
          <Link to="/" className="btn-primary">
            Заказать ещё
            <ArrowRightIcon className="h-4 w-4" />
          </Link>
        }
      />

      {loading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, index) => (
            <OrderCardSkeleton key={index} />
          ))}
        </div>
      ) : error ? (
        <ErrorState description={error} onRetry={load} />
      ) : orders.length === 0 ? (
        <EmptyState
          icon={<ReceiptIcon className="h-7 w-7" />}
          title="Заказов пока нет"
          description="Самое время это исправить: в меню есть свежая выпечка, супы и кофе, ради которого стоит зайти."
          actionLabel="Перейти в меню"
          actionTo="/"
        />
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const items = Array.isArray(order.items) ? order.items : []
            const totalQuantity = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0)
            return (
              <article
                key={order.id}
                className="card-soft animate-fade-up p-5 transition-shadow hover:shadow-[0_16px_40px_-20px_rgba(36,28,22,0.25)] sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="font-serif text-xl text-ink">Заказ №{order.id}</h2>
                      <StatusPill status={order.status} label={order.status_display} />
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {formatDateTime(order.created_at)} · {order.delivery_type_display || (order.delivery_type === 'delivery' ? 'Доставка' : 'Самовывоз')}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-serif text-xl font-semibold text-ink">
                      {formatPrice(order.total_price)}
                    </p>
                    <p className="text-xs text-muted">
                      {totalQuantity} {pluralRu(totalQuantity, 'позиция', 'позиции', 'позиций')}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-2 overflow-x-auto no-scrollbar">
                  {items.slice(0, 5).map((item) => (
                    <DishImage
                      key={item.id ?? `${item.dish}-${item.dish_name}`}
                      image={item.dish_image}
                      name={item.dish_name}
                      className="h-12 w-12 shrink-0 rounded-lg border border-line"
                    />
                  ))}
                  {items.length > 5 && (
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-line bg-cream text-xs font-semibold text-muted">
                      +{items.length - 5}
                    </span>
                  )}
                  {items.length === 0 && <span className="text-xs text-muted">Состав заказа недоступен</span>}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                  <p className="text-xs text-muted">
                    {order.address
                      ? `Адрес: ${order.address}`
                      : order.delivery_type === 'pickup'
                        ? PICKUP_LABEL
                        : 'Адрес уточняется'}
                  </p>
                  <Link to={`/orders/${order.id}`} className="btn-secondary !px-4 !py-2 text-xs">
                    Подробнее
                    <ArrowRightIcon className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
