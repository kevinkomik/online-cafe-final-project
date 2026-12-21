import type { DeliveryType, OrderStatus } from '../api/types'

export type StatusTone = 'accent' | 'gold' | 'success' | 'danger' | 'muted'

export interface OrderStatusMeta {
  label: string
  tone: StatusTone
  hint: string
}

export const ORDER_STATUS_META: Record<OrderStatus, OrderStatusMeta> = {
  new: { label: 'Новый', tone: 'accent', hint: 'Заказ принят в системе и ждёт подтверждения' },
  accepted: { label: 'Принят', tone: 'gold', hint: 'Мы подтвердили заказ и передали на кухню' },
  cooking: { label: 'Готовится', tone: 'gold', hint: 'Повара уже готовят ваш заказ' },
  ready: { label: 'Готов', tone: 'success', hint: 'Заказ готов — можно забирать или ждать курьера' },
  completed: { label: 'Выдан', tone: 'success', hint: 'Заказ выдан. Спасибо, что выбрали нас!' },
  cancelled: { label: 'Отменён', tone: 'danger', hint: 'Заказ отменён' },
}

export const ORDER_TIMELINE: readonly OrderStatus[] = ['new', 'accepted', 'cooking', 'ready', 'completed']

export interface DeliveryMeta {
  label: string
  short: string
}

export const DELIVERY_META: Record<DeliveryType, DeliveryMeta> = {
  pickup: { label: 'Самовывоз', short: 'Самовывоз' },
  delivery: { label: 'Доставка', short: 'Доставка' },
}

/** Справочник по «сырому» статусу с бэкенда: неизвестный статус даёт undefined. */
export function statusMeta(status: string | null | undefined): OrderStatusMeta | undefined {
  if (!status) return undefined
  return isOrderStatus(status) ? ORDER_STATUS_META[status] : undefined
}

export function isOrderStatus(value: string): value is OrderStatus {
  return Object.hasOwn(ORDER_STATUS_META, value)
}

export function statusLabel(status: string | null | undefined, fallback?: string | null): string {
  if (fallback) return fallback
  return statusMeta(status)?.label ?? status ?? '—'
}
