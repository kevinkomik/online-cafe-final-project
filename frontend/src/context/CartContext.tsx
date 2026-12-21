import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'

export type DeliveryType = 'pickup' | 'delivery'

export interface CartItem {
  id: number
  name: string
  price: number
  image: string | null
  quantity: number
}

/** Всё, что можно положить в корзину: и блюдо из API, и «сырые» данные из storage. */
export interface CartDishInput {
  id?: number | string | null
  name?: string | null
  price?: number | string | null
  image?: string | null
}

export interface CartContextValue {
  items: CartItem[]
  count: number
  subtotal: number
  deliveryType: DeliveryType
  setDeliveryType: (type: DeliveryType) => void
  deliveryPrice: number
  total: number
  /**
   * Применённый промокод (модуль М2).
   *
   * Хранится вместе с корзиной, а не отдельно: промокод действует ровно на
   * тот набор блюд, для которого его ввели. Если бы он жил отдельным ключом,
   * после очистки корзины он остался бы «висеть» и применился бы к новой.
   *
   * Пустая строка — промокода нет. Саму скидку здесь НЕ считаем: её считает
   * сервер, иначе её можно подделать в обход кассы.
   */
  promoCode: string
  setPromoCode: (code: string) => void
  addItem: (dish: CartDishInput | null, quantity?: number) => void
  removeItem: (dishId: number) => void
  setQuantity: (dishId: number, quantity: number) => void
  increment: (dishId: number) => void
  decrement: (dishId: number) => void
  clearCart: () => void
}

const CartContext = createContext<CartContextValue | null>(null)
const STORAGE_KEY = 'cafe_cart_v1'
export const DELIVERY_PRICE = 199

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeItem(raw: unknown): CartItem | null {
  if (!isRecord(raw)) return null
  const id = Number(raw.id ?? raw.dish_id ?? raw.dish)
  const price = Number(raw.price)
  const quantity = Number(raw.quantity)
  if (!Number.isFinite(id) || id <= 0) return null
  if (!Number.isFinite(price) || price < 0) return null
  const name = raw.name ?? raw.dish_name
  const image = raw.image ?? raw.dish_image
  return {
    id,
    name: typeof name === 'string' ? name : 'Блюдо',
    price,
    image: typeof image === 'string' ? image : null,
    quantity: Number.isFinite(quantity) && quantity > 0 ? Math.floor(quantity) : 1,
  }
}

function loadCart(): { items: CartItem[]; deliveryType: DeliveryType; promoCode: string } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { items: [], deliveryType: 'delivery', promoCode: '' }
    const parsed: unknown = JSON.parse(raw)
    const rawItems = isRecord(parsed) && Array.isArray(parsed.items) ? parsed.items : []
    const items = rawItems.map(normalizeItem).filter((item): item is CartItem => item !== null)
    const deliveryType = isRecord(parsed) && parsed.deliveryType === 'pickup' ? 'pickup' : 'delivery'
    // Промокод переживает перезагрузку вместе с корзиной; хранится в верхнем
    // регистре, чтобы «sale10» и «SALE10» не считались разными кодами.
    const promoCode =
      isRecord(parsed) && typeof parsed.promoCode === 'string'
        ? parsed.promoCode.trim().toUpperCase()
        : ''
    return { items, deliveryType, promoCode }
  } catch {
    return { items: [], deliveryType: 'delivery', promoCode: '' }
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(loadCart)
  const [items, setItems] = useState<CartItem[]>(initial.items)
  const [deliveryType, setDeliveryType] = useState<DeliveryType>(initial.deliveryType)
  const [promoCode, setPromoCodeState] = useState<string>(initial.promoCode)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ items, deliveryType, promoCode }))
    } catch {
      /* storage can be unavailable in private mode — cart stays in memory */
    }
  }, [items, deliveryType, promoCode])

  /** Код приводим к верхнему регистру сразу: сервер тоже сравнивает без учёта регистра. */
  const setPromoCode = useCallback((code: string) => {
    setPromoCodeState(code.trim().toUpperCase())
  }, [])

  const addItem = useCallback((dish: CartDishInput | null, quantity = 1) => {
    const qty = Math.max(1, Math.floor(Number(quantity) || 1))
    const item = normalizeItem({
      id: dish?.id,
      name: dish?.name,
      price: dish?.price,
      image: dish?.image,
      quantity: qty,
    })
    if (!item) return
    setItems((prev) => {
      const existing = prev.find((entry) => entry.id === item.id)
      if (existing) {
        return prev.map((entry) =>
          entry.id === item.id ? { ...entry, quantity: entry.quantity + qty } : entry,
        )
      }
      return [...prev, item]
    })
  }, [])

  const removeItem = useCallback((dishId: number) => {
    setItems((prev) => prev.filter((entry) => entry.id !== Number(dishId)))
  }, [])

  const setQuantity = useCallback((dishId: number, quantity: number) => {
    const qty = Math.floor(Number(quantity) || 0)
    setItems((prev) => {
      if (qty <= 0) return prev.filter((entry) => entry.id !== Number(dishId))
      return prev.map((entry) => (entry.id === Number(dishId) ? { ...entry, quantity: qty } : entry))
    })
  }, [])

  const increment = useCallback((dishId: number) => {
    setItems((prev) =>
      prev.map((entry) =>
        entry.id === Number(dishId) ? { ...entry, quantity: entry.quantity + 1 } : entry,
      ),
    )
  }, [])

  const decrement = useCallback((dishId: number) => {
    setItems((prev) =>
      prev
        .map((entry) =>
          entry.id === Number(dishId) ? { ...entry, quantity: entry.quantity - 1 } : entry,
        )
        .filter((entry) => entry.quantity > 0),
    )
  }, [])

  // Очистка корзины снимает и промокод: скидка считалась от конкретного
  // набора блюд, и переносить её на пустую корзину бессмысленно.
  const clearCart = useCallback(() => {
    setItems([])
    setPromoCodeState('')
  }, [])

  const value = useMemo<CartContextValue>(() => {
    const count = items.reduce((sum, item) => sum + item.quantity, 0)
    const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0)
    const deliveryPrice = deliveryType === 'delivery' && items.length > 0 ? DELIVERY_PRICE : 0
    return {
      items,
      count,
      subtotal,
      deliveryType,
      setDeliveryType,
      deliveryPrice,
      total: subtotal + deliveryPrice,
      promoCode,
      setPromoCode,
      addItem,
      removeItem,
      setQuantity,
      increment,
      decrement,
      clearCart,
    }
  }, [
    items,
    deliveryType,
    promoCode,
    setPromoCode,
    addItem,
    removeItem,
    setQuantity,
    increment,
    decrement,
    clearCart,
  ])

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart must be used within CartProvider')
  return ctx
}
