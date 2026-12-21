import { describe, expect, it } from 'vitest'
import { PICKUP_LABEL, SITE, SITE_TITLE } from './site'

/**
 * В src/lib/format.js форматтера телефона нет — телефон хранится готовой
 * строкой в SITE (см. отчёт). Поэтому проверяем согласованность данных:
 * phoneHref должен быть пригоден для ссылки tel:, а телефон на странице —
 * совпадать с ним по цифрам.
 */
describe('SITE', () => {
  it('содержит обязательные контактные данные', () => {
    expect(SITE.name).toBe('КафеОнлайн')
    expect(SITE.address).toBeTruthy()
    expect(SITE.hours).toMatch(/^\d{2}:\d{2}–\d{2}:\d{2}$/)
    expect(SITE.deliveryPrice).toBe(199)
  })

  it('phoneHref — валидная ссылка tel:, совпадающая с отображаемым телефоном', () => {
    expect(SITE.phoneHref).toMatch(/^\+\d{10,15}$/)
    const digitsOfPhone = SITE.phone.replace(/\D/g, '')
    const digitsOfHref = SITE.phoneHref.replace(/\D/g, '')
    expect(digitsOfHref).toBe(digitsOfPhone)
    expect(digitsOfHref.startsWith('7')).toBe(true)
  })

  it('заголовок и подпись самовывоза собираются из данных кафе', () => {
    expect(SITE_TITLE).toContain(SITE.name)
    expect(PICKUP_LABEL).toContain(SITE.address)
  })
})
