import { describe, expect, it } from 'vitest'
import { DELIVERY_META, ORDER_STATUS_META, ORDER_TIMELINE, statusLabel } from './status'

describe('statusLabel', () => {
  it('переводит технический статус в человекочитаемый', () => {
    expect(statusLabel('new')).toBe('Новый')
    expect(statusLabel('accepted')).toBe('Принят')
    expect(statusLabel('cooking')).toBe('Готовится')
    expect(statusLabel('ready')).toBe('Готов')
    expect(statusLabel('completed')).toBe('Выдан')
    expect(statusLabel('cancelled')).toBe('Отменён')
  })

  it('отдаёт приоритет подписи с бэкенда', () => {
    expect(statusLabel('cooking', 'Готовится на кухне')).toBe('Готовится на кухне')
    expect(statusLabel('cooking', '')).toBe('Готовится')
  })

  it('не ломается на неизвестном или пустом статусе', () => {
    expect(statusLabel('archived')).toBe('archived')
    expect(statusLabel(null)).toBe('—')
    expect(statusLabel(undefined)).toBe('—')
  })
})

describe('справочники статусов', () => {
  it('для каждого статуса из таймлайна есть подпись, тон и подсказка', () => {
    ORDER_TIMELINE.forEach((status) => {
      const meta = ORDER_STATUS_META[status]
      expect(meta, `нет метаданных для статуса ${status}`).toBeTruthy()
      expect(typeof meta.label).toBe('string')
      expect(meta.label.length).toBeGreaterThan(0)
      expect(typeof meta.hint).toBe('string')
      expect(['accent', 'gold', 'success', 'danger', 'muted']).toContain(meta.tone)
    })
  })

  it('таймлайн начинается с new и заканчивается completed', () => {
    expect(ORDER_TIMELINE[0]).toBe('new')
    expect(ORDER_TIMELINE[ORDER_TIMELINE.length - 1]).toBe('completed')
  })

  it('описывает оба способа получения заказа', () => {
    expect(DELIVERY_META.pickup.label).toBe('Самовывоз')
    expect(DELIVERY_META.delivery.label).toBe('Доставка')
  })
})
