export const ORDER_STATUS_META = {
  new: { label: 'Новый', tone: 'accent', hint: 'Заказ принят в системе и ждёт подтверждения' },
  accepted: { label: 'Принят', tone: 'gold', hint: 'Мы подтвердили заказ и передали на кухню' },
  cooking: { label: 'Готовится', tone: 'gold', hint: 'Повара уже готовят ваш заказ' },
  ready: { label: 'Готов', tone: 'success', hint: 'Заказ готов — можно забирать или ждать курьера' },
  completed: { label: 'Выдан', tone: 'success', hint: 'Заказ выдан. Спасибо, что выбрали нас!' },
  cancelled: { label: 'Отменён', tone: 'danger', hint: 'Заказ отменён' },
}

export const ORDER_TIMELINE = ['new', 'accepted', 'cooking', 'ready', 'completed']

export const DELIVERY_META = {
  pickup: { label: 'Самовывоз', short: 'Самовывоз' },
  delivery: { label: 'Доставка', short: 'Доставка' },
}

export function statusLabel(status, fallback) {
  if (fallback) return fallback
  return ORDER_STATUS_META[status]?.label ?? status ?? '—'
}
