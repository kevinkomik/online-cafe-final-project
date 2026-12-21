import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { DELIVERY_PRICE, useCart } from './CartContext'
import type { CartDishInput } from './CartContext'
import { createProvidersWrapper } from '../test/utils'

const STORAGE_KEY = 'cafe_cart_v1'

const LATTE: CartDishInput = { id: 1, name: 'Латте', price: 250, image: '/media/dishes/latte.jpg' }
const CHEESECAKE: CartDishInput = { id: 2, name: 'Чизкейк', price: 320, image: null }

const wrapper = createProvidersWrapper()

function renderCart() {
  return renderHook(() => useCart(), { wrapper })
}

/** Черновик корзины в localStorage: содержимое может быть любым (тесты мусора). */
interface StoredCart {
  items?: unknown[]
  deliveryType?: unknown
}

/** Читает корзину прямо из localStorage. */
function readStoredCart(): StoredCart {
  return JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as StoredCart
}

describe('CartContext', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('начинает с пустой корзины и доставки по умолчанию', () => {
    const { result } = renderCart()

    expect(result.current.items).toEqual([])
    expect(result.current.count).toBe(0)
    expect(result.current.subtotal).toBe(0)
    expect(result.current.total).toBe(0)
    expect(result.current.deliveryType).toBe('delivery')
    expect(result.current.deliveryPrice).toBe(0)
  })

  it('добавляет блюдо и суммирует количество при повторном добавлении', () => {
    const { result } = renderCart()

    act(() => result.current.addItem(LATTE, 1))
    expect(result.current.items).toHaveLength(1)
    expect(result.current.items[0]).toMatchObject({ id: 1, name: 'Латте', price: 250, quantity: 1 })

    act(() => result.current.addItem(LATTE, 2))
    expect(result.current.items).toHaveLength(1)
    expect(result.current.items[0].quantity).toBe(3)
    expect(result.current.count).toBe(3)
  })

  it('добавляет второе блюдо отдельной позицией', () => {
    const { result } = renderCart()

    act(() => result.current.addItem(LATTE))
    act(() => result.current.addItem(CHEESECAKE))

    expect(result.current.items.map((item) => item.name)).toEqual(['Латте', 'Чизкейк'])
    expect(result.current.count).toBe(2)
    expect(result.current.subtotal).toBe(570)
  })

  it('игнорирует блюдо без id или с отрицательной ценой', () => {
    const { result } = renderCart()

    act(() => result.current.addItem(null))
    act(() => result.current.addItem({ name: 'Без цены' }))
    act(() => result.current.addItem({ id: 9, name: 'Странное', price: -100 }))

    expect(result.current.items).toEqual([])
  })

  it('меняет количество через setQuantity, а 0 удаляет позицию', () => {
    const { result } = renderCart()
    act(() => result.current.addItem(LATTE))

    act(() => result.current.setQuantity(1, 5))
    expect(result.current.items[0].quantity).toBe(5)

    act(() => result.current.setQuantity(1, 2.8))
    expect(result.current.items[0].quantity).toBe(2)

    act(() => result.current.setQuantity(1, 0))
    expect(result.current.items).toEqual([])
    expect(result.current.count).toBe(0)
  })

  it('increment и decrement меняют количество, decrement до нуля удаляет', () => {
    const { result } = renderCart()
    act(() => result.current.addItem(LATTE, 2))

    act(() => result.current.increment(1))
    expect(result.current.items[0].quantity).toBe(3)

    act(() => result.current.decrement(1))
    act(() => result.current.decrement(1))
    expect(result.current.items[0].quantity).toBe(1)

    act(() => result.current.decrement(1))
    expect(result.current.items).toEqual([])
  })

  it('removeItem удаляет одну позицию, clearCart — все', () => {
    const { result } = renderCart()
    act(() => {
      result.current.addItem(LATTE)
      result.current.addItem(CHEESECAKE)
    })

    act(() => result.current.removeItem(1))
    expect(result.current.items.map((item) => item.id)).toEqual([2])

    act(() => result.current.clearCart())
    expect(result.current.items).toEqual([])
  })

  it('считает сумму заказа и стоимость доставки', () => {
    const { result } = renderCart()

    act(() => {
      result.current.addItem(LATTE, 1)
      result.current.addItem(CHEESECAKE, 2)
    })

    expect(result.current.count).toBe(3)
    expect(result.current.subtotal).toBe(890)
    expect(result.current.deliveryPrice).toBe(DELIVERY_PRICE)
    expect(result.current.total).toBe(890 + DELIVERY_PRICE)

    act(() => result.current.setDeliveryType('pickup'))
    expect(result.current.deliveryPrice).toBe(0)
    expect(result.current.total).toBe(890)
  })

  it('не берёт плату за доставку при пустой корзине', () => {
    const { result } = renderCart()

    act(() => result.current.setDeliveryType('delivery'))
    expect(result.current.deliveryPrice).toBe(0)
    expect(result.current.total).toBe(0)
  })

  it('сохраняет корзину в localStorage', () => {
    const { result } = renderCart()

    act(() => {
      result.current.addItem(LATTE, 2)
      result.current.setDeliveryType('pickup')
    })

    const stored = readStoredCart()
    expect(stored.deliveryType).toBe('pickup')
    expect(stored.items).toEqual([
      { id: 1, name: 'Латте', price: 250, image: '/media/dishes/latte.jpg', quantity: 2 },
    ])
  })

  it('восстанавливает корзину из localStorage при загрузке', () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        items: [{ id: 3, name: 'Сырники', price: 290, quantity: 2 }],
        deliveryType: 'pickup',
      }),
    )

    const { result } = renderCart()

    expect(result.current.items).toHaveLength(1)
    expect(result.current.items[0]).toMatchObject({ id: 3, name: 'Сырники', quantity: 2 })
    expect(result.current.deliveryType).toBe('pickup')
    expect(result.current.subtotal).toBe(580)
    expect(result.current.total).toBe(580)
  })

  it('переживает мусор в localStorage', () => {
    window.localStorage.setItem(STORAGE_KEY, '{это не json')
    const first = renderCart()
    expect(first.result.current.items).toEqual([])
    first.unmount()

    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        items: [null, 'строка', { id: 'не число' }, { id: 5, price: -10 }, { id: 6, name: 'Ок', price: 100 }],
        deliveryType: 'телепорт',
      }),
    )
    const second = renderCart()

    expect(second.result.current.items).toEqual([
      { id: 6, name: 'Ок', price: 100, image: null, quantity: 1 },
    ])
    expect(second.result.current.deliveryType).toBe('delivery')
  })
})
