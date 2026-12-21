import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

const CartContext = createContext(null)
const STORAGE_KEY = 'cafe_cart_v1'
export const DELIVERY_PRICE = 199

function normalizeItem(raw) {
  if (!raw || typeof raw !== 'object') return null
  const id = Number(raw.id ?? raw.dish_id ?? raw.dish)
  const price = Number(raw.price)
  const quantity = Number(raw.quantity)
  if (!Number.isFinite(id) || id <= 0) return null
  if (!Number.isFinite(price) || price < 0) return null
  return {
    id,
    name: String(raw.name ?? raw.dish_name ?? 'Блюдо'),
    price,
    image: raw.image ?? raw.dish_image ?? null,
    quantity: Number.isFinite(quantity) && quantity > 0 ? Math.floor(quantity) : 1,
  }
}

function loadCart() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { items: [], deliveryType: 'delivery' }
    const parsed = JSON.parse(raw)
    const items = Array.isArray(parsed?.items) ? parsed.items.map(normalizeItem).filter(Boolean) : []
    const deliveryType = parsed?.deliveryType === 'pickup' ? 'pickup' : 'delivery'
    return { items, deliveryType }
  } catch {
    return { items: [], deliveryType: 'delivery' }
  }
}

export function CartProvider({ children }) {
  const initial = useMemo(loadCart, [])
  const [items, setItems] = useState(initial.items)
  const [deliveryType, setDeliveryType] = useState(initial.deliveryType)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ items, deliveryType }))
    } catch {
      /* storage can be unavailable in private mode — cart stays in memory */
    }
  }, [items, deliveryType])

  const addItem = useCallback((dish, quantity = 1) => {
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

  const removeItem = useCallback((dishId) => {
    setItems((prev) => prev.filter((entry) => entry.id !== Number(dishId)))
  }, [])

  const setQuantity = useCallback((dishId, quantity) => {
    const qty = Math.floor(Number(quantity) || 0)
    setItems((prev) => {
      if (qty <= 0) return prev.filter((entry) => entry.id !== Number(dishId))
      return prev.map((entry) => (entry.id === Number(dishId) ? { ...entry, quantity: qty } : entry))
    })
  }, [])

  const increment = useCallback((dishId) => {
    setItems((prev) =>
      prev.map((entry) =>
        entry.id === Number(dishId) ? { ...entry, quantity: entry.quantity + 1 } : entry,
      ),
    )
  }, [])

  const decrement = useCallback((dishId) => {
    setItems((prev) =>
      prev
        .map((entry) =>
          entry.id === Number(dishId) ? { ...entry, quantity: entry.quantity - 1 } : entry,
        )
        .filter((entry) => entry.quantity > 0),
    )
  }, [])

  const clearCart = useCallback(() => setItems([]), [])

  const value = useMemo(() => {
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
    addItem,
    removeItem,
    setQuantity,
    increment,
    decrement,
    clearCart,
  ])

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart() {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart must be used within CartProvider')
  return ctx
}
