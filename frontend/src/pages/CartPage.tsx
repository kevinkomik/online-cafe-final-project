import { Link, useNavigate } from 'react-router'
import { useCart } from '../context/CartContext'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import DishImage from '../components/DishImage'
import QuantityStepper from '../components/QuantityStepper'
import EmptyState from '../components/EmptyState'
import PageHeader from '../components/PageHeader'
import { formatPrice, pluralRu } from '../lib/format'
import { ArrowRightIcon, CartIcon, TrashIcon } from '../components/icons'

export default function CartPage() {
  const {
    items,
    count,
    subtotal,
    deliveryType,
    setDeliveryType,
    deliveryPrice,
    total,
    setQuantity,
    removeItem,
    clearCart,
  } = useCart()
  const { user } = useAuth()
  const { success } = useToast()
  const navigate = useNavigate()

  // Заголовок вкладки (Ф12) — до раннего return для пустой корзины.
  useDocumentTitle('Корзина')

  if (items.length === 0) {
    return (
      <div className="container-page py-12 sm:py-16">
        <PageHeader eyebrow="Корзина" title="Ваша корзина" />
        <EmptyState
          icon={<CartIcon className="h-7 w-7" />}
          title="Корзина пока пустая"
          description="Загляните в меню — там свежая выпечка, ароматный кофе и сытные обеды. Добавьте что-нибудь вкусное."
          actionLabel="Перейти в меню"
          actionTo="/"
        />
      </div>
    )
  }

  const handleCheckout = () => {
    if (!user) {
      void navigate('/login?next=%2Fcheckout')
      return
    }
    void navigate('/checkout')
  }

  const handleClear = () => {
    clearCart()
    success('Корзина очищена')
  }

  return (
    <div className="container-page py-8 sm:py-12">
      <PageHeader
        eyebrow="Корзина"
        title="Ваша корзина"
        description={`${count} ${pluralRu(count, 'товар', 'товара', 'товаров')} — можно переходить к оформлению.`}
        actions={
          <button type="button" onClick={handleClear} className="btn-ghost !px-3 text-sm text-danger hover:bg-danger/5">
            <TrashIcon className="h-4 w-4" />
            Очистить корзину
          </button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-3">
          {items.map((item) => (
            <article
              key={item.id}
              className="card-soft relative flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5"
            >
              <Link to={`/dish/${item.id}`} className="shrink-0" aria-label={`Открыть «${item.name}»`}>
                <DishImage
                  dish={item}
                  name={item.name}
                  image={item.image}
                  className="h-20 w-20 rounded-xl sm:h-24 sm:w-24"
                />
              </Link>

              <div className="min-w-0 flex-1">
                <Link
                  to={`/dish/${item.id}`}
                  className="font-serif text-lg font-semibold text-ink transition-colors hover:text-accent"
                >
                  {item.name}
                </Link>
                <p className="mt-1 text-sm text-muted">{formatPrice(item.price)} за порцию</p>
                <div className="mt-3 flex items-center gap-4 sm:hidden">
                  <QuantityStepper
                    value={item.quantity}
                    onChange={(next) => setQuantity(item.id, next)}
                    min={1}
                    size="sm"
                  />
                  <span className="text-sm font-semibold text-ink">{formatPrice(item.price * item.quantity)}</span>
                </div>
              </div>

              <div className="hidden items-center gap-5 sm:flex">
                <QuantityStepper
                  value={item.quantity}
                  onChange={(next) => setQuantity(item.id, next)}
                  min={1}
                  label={`Количество «${item.name}»`}
                />
                <span className="w-24 text-right font-serif text-lg font-semibold text-ink">
                  {formatPrice(item.price * item.quantity)}
                </span>
                <button
                  type="button"
                  onClick={() => removeItem(item.id)}
                  className="rounded-lg p-2 text-muted transition-colors hover:bg-danger/5 hover:text-danger"
                  aria-label={`Удалить «${item.name}» из корзины`}
                >
                  <TrashIcon className="h-5 w-5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => removeItem(item.id)}
                className="absolute right-4 top-4 rounded-lg p-1.5 text-muted hover:bg-danger/5 hover:text-danger sm:hidden"
                aria-label={`Удалить «${item.name}» из корзины`}
              >
                <TrashIcon className="h-4 w-4" />
              </button>
            </article>
          ))}
          <p className="text-xs text-muted">
            Количество можно изменить здесь или на странице оформления. Скидки и промокоды не суммируются.
          </p>
        </div>

        <aside className="h-fit lg:sticky lg:top-24">
          <div className="card-soft p-5 sm:p-6">
            <h2 className="font-serif text-xl text-ink">Итого</h2>

            <fieldset className="mt-4">
              <legend className="label">Способ получения</legend>
              <div className="grid grid-cols-2 gap-2">
                <label
                  className={`cursor-pointer rounded-xl border p-3 text-sm transition-colors ${
                    deliveryType === 'delivery'
                      ? 'border-accent bg-accent/5 text-ink'
                      : 'border-line bg-surface text-muted hover:border-accent/30'
                  }`}
                >
                  <input
                    type="radio"
                    name="cart-delivery"
                    value="delivery"
                    checked={deliveryType === 'delivery'}
                    onChange={() => setDeliveryType('delivery')}
                    className="sr-only"
                  />
                  <span className="block font-semibold">Доставка</span>
                  <span className="text-xs">{formatPrice(199)}</span>
                </label>
                <label
                  className={`cursor-pointer rounded-xl border p-3 text-sm transition-colors ${
                    deliveryType === 'pickup'
                      ? 'border-accent bg-accent/5 text-ink'
                      : 'border-line bg-surface text-muted hover:border-accent/30'
                  }`}
                >
                  <input
                    type="radio"
                    name="cart-delivery"
                    value="pickup"
                    checked={deliveryType === 'pickup'}
                    onChange={() => setDeliveryType('pickup')}
                    className="sr-only"
                  />
                  <span className="block font-semibold">Самовывоз</span>
                  <span className="text-xs">бесплатно</span>
                </label>
              </div>
            </fieldset>

            <dl className="mt-5 space-y-2.5 border-t border-line pt-4 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-muted">Товары ({count})</dt>
                <dd className="font-medium text-ink">{formatPrice(subtotal)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-muted">Доставка</dt>
                <dd className="font-medium text-ink">
                  {deliveryPrice > 0 ? formatPrice(deliveryPrice) : 'бесплатно'}
                </dd>
              </div>
              <div className="flex items-center justify-between border-t border-line pt-3">
                <dt className="font-semibold text-ink">Итого</dt>
                <dd className="font-serif text-2xl font-semibold text-ink">{formatPrice(total)}</dd>
              </div>
            </dl>

            <button type="button" onClick={handleCheckout} className="btn-primary mt-5 w-full !py-3">
              Перейти к оформлению
              <ArrowRightIcon className="h-4 w-4" />
            </button>

            {!user && (
              <p className="mt-3 text-center text-xs text-muted">
                Для оформления заказа нужно{' '}
                <Link to="/login?next=%2Fcheckout" className="link">
                  войти
                </Link>{' '}
                или{' '}
                <Link to="/register?next=%2Fcheckout" className="link">
                  зарегистрироваться
                </Link>
                .
              </p>
            )}

            <p className="mt-4 border-t border-line pt-4 text-xs leading-relaxed text-muted">
              Оплата картой или наличными при получении. Курьер привезёт заказ за 30–40 минут.
            </p>
          </div>

          <div className="mt-4 flex items-center justify-center gap-2 text-xs text-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-success" />
            Готовим после подтверждения заказа
          </div>
        </aside>
      </div>
    </div>
  )
}
