import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useForm } from 'react-hook-form'
import { useMutation, useQuery } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from '../lib/zod'
import { extractErrorMessage, extractFieldErrors } from '../api/client'
import { orderMutations, withPageCallbacks } from '../api/mutations'
import { promoApi } from '../api/promo'
import type { Order, OrderCreateRequest } from '../api/types'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { useToast } from '../context/ToastContext'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import DishImage from '../components/DishImage'
import EmptyState from '../components/EmptyState'
import PageHeader from '../components/PageHeader'
import { formatPrice, pluralRu } from '../lib/format'
import { SITE, PICKUP_LABEL } from '../lib/site'
import { ArrowLeftIcon, CartIcon, CheckCircleIcon, MapPinIcon, PhoneIcon, ReceiptIcon } from '../components/icons'

const DELIVERY_OPTIONS = [
  {
    value: 'pickup',
    title: 'Самовывоз',
    description: `Заберёте сами: ${SITE.address}`,
    price: 'Бесплатно',
    hint: 'Обычно готово через 20–30 минут',
  },
  {
    value: 'delivery',
    title: 'Доставка',
    description: 'Привезём по адресу за 30–40 минут',
    price: '199 ₽',
    hint: 'Доставляем по центру города',
  },
] as const

/**
 * Схема формы оформления заказа (Ф5).
 *
 * Собирается функцией, а не одной константой: для самовывоза адрес не нужен,
 * а для доставки обязателен. Раньше здесь был `checkoutSchema.omit({address})`,
 * и это роняло страницу — Zod запрещает `.omit()` на схеме, к которой уже
 * применён `.refine()` (такая схема перестаёт быть объектной).
 *
 * Поэтому проверка адреса вынесена в `superRefine`, который сам смотрит
 * на выбранный способ получения. Возвращается всегда схема одного вида,
 * так что и типы, и резолвер остаются согласованными.
 */
function makeCheckoutSchema(isDelivery: boolean) {
  return z
    .object({
      phone: z
        .string()
        .trim()
        .min(1, 'Укажите телефон — по нему курьер или мы свяжемся с вами')
        .refine((value) => value.replace(/\D/g, '').length >= 10, 'Проверьте номер телефона'),
      address: z.string().optional(),
    })
    .superRefine((values, ctx) => {
      if (!isDelivery) return
      if ((values.address ?? '').trim().length < 5) {
        ctx.addIssue({
          code: 'custom',
          path: ['address'],
          message: 'Адрес слишком короткий',
        })
      }
    })
}

type CheckoutFormValues = z.input<ReturnType<typeof makeCheckoutSchema>>

/** Поля бэкенда, которые показываем прямо под соответствующим полем формы. */
const API_FIELDS = ['phone', 'address'] as const

export default function CheckoutPage() {
  const { user } = useAuth()
  const { items, count, subtotal, deliveryType, setDeliveryType, deliveryPrice, total, promoCode, clearCart } =
    useCart()
  const { success } = useToast()
  const navigate = useNavigate()

  // Заголовок вкладки (Ф12) — до ранних return (успех заказа, пустая корзина).
  useDocumentTitle('Оформление заказа')

  const [formError, setFormError] = useState('')
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null)

  const isDelivery = deliveryType === 'delivery'

  /**
   * Скидка по промокоду (модуль М2).
   *
   * Ключ запроса совпадает с ключом на странице корзины, поэтому повторного
   * запроса не будет — сюда приходит уже посчитанный результат. Сумму скидки
   * присылает сервер; на оформление уходит только код, иначе её можно
   * подделать в обход кассы.
   */
  const promoQuery = useQuery({
    queryKey: ['promo', 'check', promoCode, subtotal],
    queryFn: () => promoApi.check(promoCode, subtotal),
    enabled: promoCode.length > 0 && subtotal > 0,
    retry: false,
    staleTime: 30_000,
  })
  const promo = promoQuery.data
  const discount = promo?.valid ? Number(promo.discount) : 0
  const totalLabel = formatPrice(Math.max(0, total - discount))

  // Схема пересобирается при смене способа получения: для самовывоза
  // адрес не проверяется, для доставки — обязателен.
  const schema = useMemo(() => makeCheckoutSchema(isDelivery), [isDelivery])

  const { register, handleSubmit, setError, formState } = useForm<CheckoutFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { phone: user?.phone ?? '', address: '' },
    mode: 'onSubmit',
  })

  const createOrder = useMutation(
    withPageCallbacks(orderMutations.create(), {
      onSuccess: (order) => {
        clearCart()
        success('Заказ успешно оформлен')
        setCreatedOrder(order)
        window.scrollTo(0, 0)
      },
      onError: (error: Error) => {
        const fieldErrors = extractFieldErrors(error)
        let mapped = false
        const apiFields = isDelivery ? API_FIELDS : (['phone'] as const)
        apiFields.forEach((field) => {
          const message = fieldErrors[field]
          if (!message) return
          mapped = true
          setError(field, { type: 'server', message })
        })
        if (!mapped) {
          setFormError(extractErrorMessage(error, 'Не удалось оформить заказ. Попробуйте ещё раз.'))
        }
      },
    }),
  )

  const onSubmit = handleSubmit((values) => {
    setFormError('')
    const payload: OrderCreateRequest = {
      delivery_type: deliveryType,
      phone: values.phone.trim(),
      items: items.map((item) => ({ dish_id: item.id, quantity: item.quantity })),
    }
    const address = (values.address ?? '').trim()
    if (isDelivery && address) payload.address = address
    // Уходит только код: сумму скидки считает сервер, иначе её можно подделать.
    if (promoCode) payload.promo_code = promoCode
    createOrder.mutate(payload)
  })

  if (createdOrder) {
    return (
      <div className="container-page py-12 sm:py-16">
        <div className="mx-auto max-w-xl">
          <div className="animate-fade-up card-soft overflow-hidden">
            <div className="bg-success/10 px-6 py-8 text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-success text-white">
                <CheckCircleIcon className="h-9 w-9" />
              </div>
              <h1 className="font-serif text-3xl text-ink">Заказ оформлен!</h1>
              <p className="mt-2 text-sm text-muted">
                Спасибо за доверие. Мы уже передали заказ на кухню — оставайтесь на связи.
              </p>
            </div>
            <div className="space-y-3 px-6 py-6 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted">Номер заказа</span>
                <span className="font-serif text-xl font-semibold text-ink">№{createdOrder.id}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">Сумма</span>
                <span className="font-semibold text-ink">{formatPrice(createdOrder.total_price ?? total)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">Способ получения</span>
                <span className="font-medium text-ink">
                  {createdOrder.delivery_type === 'delivery' ? 'Доставка' : 'Самовывоз'}
                </span>
              </div>
              {createdOrder.delivery_type === 'delivery' && createdOrder.address && (
                <div className="flex items-start justify-between gap-6">
                  <span className="shrink-0 text-muted">Адрес</span>
                  <span className="text-right font-medium text-ink">{createdOrder.address}</span>
                </div>
              )}
              <p className="rounded-xl bg-cream px-4 py-3 text-xs leading-relaxed text-muted">
                Статус заказа можно отслеживать на странице заказа — она обновляется автоматически.
              </p>
              <div className="flex flex-col gap-2 pt-2 sm:flex-row">
                <Link to={`/orders/${createdOrder.id}`} className="btn-primary flex-1">
                  <ReceiptIcon className="h-4 w-4" />
                  К заказу
                </Link>
                <Link to="/" className="btn-secondary flex-1">
                  В меню
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (items.length === 0) {
    return (
      <div className="container-page py-12 sm:py-16">
        <PageHeader eyebrow="Оформление" title="Оформление заказа" />
        <EmptyState
          icon={<CartIcon className="h-7 w-7" />}
          title="Корзина пуста"
          description="Добавьте блюда из меню, прежде чем оформлять заказ."
          actionLabel="Перейти в меню"
          actionTo="/"
        />
      </div>
    )
  }

  const submitting = createOrder.isPending
  const phoneError = formState.errors.phone?.message
  const addressError = formState.errors.address?.message

  return (
    <div className="container-page py-8 sm:py-12">
      <button
        type="button"
        onClick={() => void navigate('/cart')}
        className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-muted transition-colors hover:text-accent"
      >
        <ArrowLeftIcon className="h-4 w-4" />
        Назад в корзину
      </button>

      <PageHeader
        eyebrow="Оформление"
        title="Оформление заказа"
        description="Осталось несколько деталей — и мы начнём готовить."
      />

      <form onSubmit={onSubmit} className="grid gap-6 lg:grid-cols-[1fr_400px]" noValidate>
        <div className="space-y-5">
          <section className="card-soft p-5 sm:p-6" aria-labelledby="delivery-heading">
            <h2 id="delivery-heading" className="font-serif text-xl text-ink">
              Способ получения
            </h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {DELIVERY_OPTIONS.map((option) => {
                const active = deliveryType === option.value
                return (
                  <label
                    key={option.value}
                    className={`relative cursor-pointer rounded-2xl border p-4 transition-all ${
                      active
                        ? 'border-accent bg-accent/[0.04] shadow-sm'
                        : 'border-line bg-surface hover:border-accent/30'
                    }`}
                  >
                    <input
                      type="radio"
                      name="delivery_type"
                      value={option.value}
                      checked={active}
                      onChange={() => setDeliveryType(option.value)}
                      className="sr-only"
                    />
                    <span className="flex items-start justify-between gap-3">
                      <span>
                        <span className="block font-semibold text-ink">{option.title}</span>
                        <span className="mt-0.5 block text-xs text-muted">{option.description}</span>
                      </span>
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${active ? 'border-accent bg-accent text-white' : 'border-line bg-surface'}`}
                        aria-hidden="true"
                      >
                        {active && <CheckCircleIcon className="h-4 w-4" />}
                      </span>
                    </span>
                    <span className="mt-3 flex items-center justify-between text-xs">
                      <span className="font-semibold text-accent">{option.price}</span>
                      <span className="text-muted">{option.hint}</span>
                    </span>
                  </label>
                )
              })}
            </div>
          </section>

          <section className="card-soft p-5 sm:p-6" aria-labelledby="contact-heading">
            <h2 id="contact-heading" className="font-serif text-xl text-ink">
              Контакты и адрес
            </h2>
            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="phone" className="label">
                  Телефон
                </label>
                <div className="relative">
                  <PhoneIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                  <input
                    id="phone"
                    type="tel"
                    autoComplete="tel"
                    placeholder="+7 (999) 000-11-22"
                    aria-invalid={Boolean(phoneError)}
                    className={`input !pl-9 ${phoneError ? 'border-danger/60' : ''}`}
                    {...register('phone')}
                  />
                </div>
                {phoneError ? (
                  <p className="mt-1.5 text-xs font-medium text-danger" role="alert">
                    {phoneError}
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs text-muted">Позвоним только если что-то пойдёт не так.</p>
                )}
              </div>

              {isDelivery && (
                <div className="animate-fade-in">
                  <label htmlFor="address" className="label">
                    Адрес доставки
                  </label>
                  <div className="relative">
                    <MapPinIcon className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
                    <textarea
                      id="address"
                      rows={3}
                      autoComplete="street-address"
                      placeholder={`${SITE.address}, кв. 10, подъезд 2, домофон 123`}
                      aria-invalid={Boolean(addressError)}
                      className={`input !pl-9 ${addressError ? 'border-danger/60' : ''}`}
                      {...register('address')}
                    />
                  </div>
                  {addressError ? (
                    <p className="mt-1.5 text-xs font-medium text-danger" role="alert">
                      {addressError}
                    </p>
                  ) : (
                    <p className="mt-1.5 text-xs text-muted">Курьер позвонит, когда будет у подъезда.</p>
                  )}
                </div>
              )}

              {!isDelivery && (
                <div className="rounded-xl border border-line bg-cream px-4 py-3 text-sm text-muted">
                  <p className="font-medium text-ink">{PICKUP_LABEL}</p>
                  <p className="mt-0.5 text-xs">
                    {SITE.addressNote}. Ежедневно {SITE.hours}.
                  </p>
                  <p className="mt-1 text-xs">
                    Телефон кафе:{' '}
                    <a href={`tel:${SITE.phoneHref}`} className="font-medium text-accent">
                      {SITE.phone}
                    </a>
                  </p>
                </div>
              )}
            </div>
          </section>

          {formError && (
            <div className="rounded-xl border border-danger/25 bg-danger/5 px-4 py-3 text-sm text-danger" role="alert">
              {formError}
            </div>
          )}
        </div>

        <aside className="h-fit lg:sticky lg:top-24">
          <div className="card-soft p-5 sm:p-6">
            <h2 className="font-serif text-xl text-ink">Ваш заказ</h2>
            <p className="mt-1 text-xs text-muted">
              {count} {pluralRu(count, 'товар', 'товара', 'товаров')}
            </p>

            <ul className="mt-4 max-h-64 space-y-3 overflow-y-auto pr-1">
              {items.map((item) => (
                <li key={item.id} className="flex items-center gap-3">
                  <DishImage
                    dish={item}
                    name={item.name}
                    image={item.image}
                    className="h-11 w-11 shrink-0 rounded-lg"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{item.name}</p>
                    <p className="text-xs text-muted">
                      {item.quantity} × {formatPrice(item.price)}
                    </p>
                  </div>
                  <span className="text-sm font-semibold text-ink">{formatPrice(item.price * item.quantity)}</span>
                </li>
              ))}
            </ul>

            <dl className="mt-4 space-y-2.5 border-t border-line pt-4 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-muted">Товары</dt>
                <dd className="font-medium text-ink">{formatPrice(subtotal)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-muted">Доставка</dt>
                <dd className="font-medium text-ink">
                  {isDelivery ? formatPrice(deliveryPrice || 199) : 'бесплатно'}
                </dd>
              </div>
              {discount > 0 && (
                <div className="flex items-center justify-between">
                  <dt className="text-muted">Скидка {promoCode}</dt>
                  <dd className="font-medium text-success">−{formatPrice(discount)}</dd>
                </div>
              )}
              <div className="flex items-center justify-between border-t border-line pt-3">
                <dt className="font-semibold text-ink">Итого</dt>
                <dd className="font-serif text-2xl font-semibold text-ink">{totalLabel}</dd>
              </div>
            </dl>

            <button type="submit" className="btn-primary mt-5 w-full !py-3" disabled={submitting}>
              {submitting ? 'Оформляем…' : `Оформить заказ · ${totalLabel}`}
            </button>
            <p className="mt-3 text-center text-xs leading-relaxed text-muted">
              Нажимая кнопку, вы соглашаетесь с условиями обработки персональных данных.
            </p>
          </div>
        </aside>
      </form>
    </div>
  )
}
