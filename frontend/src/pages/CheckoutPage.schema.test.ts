import { describe, expect, it } from 'vitest'
import { z } from '../lib/zod'

/**
 * Регрессия: схема формы оформления заказа.
 *
 * Ошибка, которую эти тесты закрывают, роняла страницу целиком. Схема
 * собиралась как `checkoutSchema.omit({ address: true })` для самовывоза,
 * но до этого к ней применялся `.refine()` — а Zod запрещает `.omit()`
 * на схеме, которая перестала быть объектной:
 *
 *   Error: .omit() cannot be used on object schemas containing refinements
 *
 * В результате при выборе «Самовывоз» страница оформления падала
 * в границу ошибок с сообщением «Что-то пошло не так».
 *
 * Здесь проверяется именно форма схемы: она собирается функцией
 * и всегда возвращает схему одного вида.
 */

/** Копия фабрики из CheckoutPage — держим их согласованными. */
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
        ctx.addIssue({ code: 'custom', path: ['address'], message: 'Адрес слишком короткий' })
      }
    })
}

describe('схема оформления заказа', () => {
  it('собирается для доставки без ошибок', () => {
    expect(() => makeCheckoutSchema(true)).not.toThrow()
  })

  it('собирается для самовывоза без ошибок', () => {
    // Именно здесь падала прежняя реализация через .omit()
    expect(() => makeCheckoutSchema(false)).not.toThrow()
  })

  it('при самовывозе адрес не проверяется', () => {
    const result = makeCheckoutSchema(false).safeParse({ phone: '+79130000000', address: '' })
    expect(result.success).toBe(true)
  })

  it('при самовывозе телефон всё равно обязателен', () => {
    const result = makeCheckoutSchema(false).safeParse({ phone: '', address: '' })
    expect(result.success).toBe(false)
  })

  it('при доставке короткий адрес не проходит', () => {
    const result = makeCheckoutSchema(true).safeParse({ phone: '+79130000000', address: 'ул.' })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.includes('address'))).toBe(true)
    }
  })

  it('при доставке корректный адрес проходит', () => {
    const result = makeCheckoutSchema(true).safeParse({
      phone: '+79130000000',
      address: 'ул. Каменская, 52/1, кв. 10',
    })
    expect(result.success).toBe(true)
  })

  it('слишком короткий телефон не проходит в обоих режимах', () => {
    for (const isDelivery of [true, false]) {
      const result = makeCheckoutSchema(isDelivery).safeParse({
        phone: '+7 913',
        address: 'ул. Каменская, 52/1',
      })
      expect(result.success).toBe(false)
    }
  })

  it('схема остаётся пригодной для повторного использования', () => {
    // Раньше обращение к .omit() ломало саму схему — второй вызов тоже падал
    const schema = makeCheckoutSchema(false)
    expect(schema.safeParse({ phone: '+79130000000' }).success).toBe(true)
    expect(schema.safeParse({ phone: '+79130000000' }).success).toBe(true)
  })
})
