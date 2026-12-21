import { describe, expect, it } from 'vitest'
import {
  dishGradient,
  formatChartDate,
  formatDate,
  formatDateTime,
  formatPrice,
  formatShortDate,
  getImageUrl,
  isoDate,
  pluralRu,
} from './format'
import { normalizeSpaces } from '../test/utils'

/**
 * Цены, даты и склонения. Intl вставляет неразрывные пробелы, поэтому текст
 * сравнивается через normalizeSpaces (см. src/test/utils.jsx).
 */

describe('formatPrice', () => {
  it('форматирует целую цену с символом рубля', () => {
    expect(normalizeSpaces(formatPrice(350))).toBe('350 ₽')
  })

  it('разделяет тысячи', () => {
    expect(normalizeSpaces(formatPrice(1234))).toBe('1 234 ₽')
  })

  it('показывает копейки для нецелой цены', () => {
    expect(normalizeSpaces(formatPrice(199.5))).toBe('199,50 ₽')
  })

  it('округляет до двух знаков', () => {
    expect(normalizeSpaces(formatPrice(1234.567))).toBe('1 234,57 ₽')
  })

  it('возвращает 0 ₽ для мусора', () => {
    expect(formatPrice(null)).toBe('0 ₽')
    expect(formatPrice(undefined)).toBe('0 ₽')
    expect(formatPrice('не число')).toBe('0 ₽')
    expect(formatPrice(Number.NaN)).toBe('0 ₽')
    expect(formatPrice(Number.POSITIVE_INFINITY)).toBe('0 ₽')
  })

  it('принимает числовые строки', () => {
    expect(normalizeSpaces(formatPrice('275'))).toBe('275 ₽')
  })
})

describe('formatDate / formatDateTime / formatShortDate', () => {
  it('форматирует длинную дату по-русски', () => {
    // Время берём локальное (12:00 без Z), чтобы тест не зависел от таймзоны.
    const result = normalizeSpaces(formatDate('2026-03-05T12:00:00'))
    expect(result).toContain('марта')
    expect(result).toContain('2026')
    expect(result).toContain('5')
  })

  it('возвращает прочерк для пустой или битой даты', () => {
    expect(formatDate(null)).toBe('—')
    expect(formatDate('')).toBe('—')
    expect(formatDate('не-дата')).toBe('—')
    expect(formatDateTime('не-дата')).toBe('—')
    expect(formatShortDate(null)).toBe('—')
  })

  it('форматирует дату и время в дд.мм.гггг чч:мм', () => {
    const result = formatDateTime('2026-03-05T14:30:00')
    expect(result).toMatch(/\d{2}\.\d{2}\.\d{4}/)
    expect(result).toMatch(/\d{2}:\d{2}/)
  })

  it('форматирует короткую дату в дд.мм', () => {
    expect(formatShortDate('2026-03-05')).toMatch(/^\d{2}\.\d{2}$/)
  })

  it('принимает опции Intl в formatDate', () => {
    const result = formatDate('2026-03-05T12:00:00', { month: 'short' })
    expect(normalizeSpaces(result)).toContain('мар')
  })
})

describe('formatChartDate', () => {
  it('превращает ISO-дату в подпись для графика', () => {
    expect(normalizeSpaces(formatChartDate('2026-03-05'))).toBe('5 мар.')
  })

  it('возвращает пустую строку без даты', () => {
    expect(formatChartDate('')).toBe('')
    expect(formatChartDate(null)).toBe('')
  })

  it('возвращает исходное значение для неразбираемой даты', () => {
    expect(formatChartDate('2026-99-99')).toBe('2026-99-99')
  })
})

describe('isoDate', () => {
  it('форматирует Date в YYYY-MM-DD', () => {
    expect(isoDate(new Date(2026, 2, 5))).toBe('2026-03-05')
  })

  it('дополняет месяц и день нулями', () => {
    expect(isoDate(new Date(2026, 0, 9))).toBe('2026-01-09')
  })
})

describe('pluralRu', () => {
  it('выбирает форму по числу', () => {
    expect(pluralRu(1, 'блюдо', 'блюда', 'блюд')).toBe('блюдо')
    expect(pluralRu(2, 'блюдо', 'блюда', 'блюд')).toBe('блюда')
    expect(pluralRu(4, 'блюдо', 'блюда', 'блюд')).toBe('блюда')
    expect(pluralRu(5, 'блюдо', 'блюда', 'блюд')).toBe('блюд')
    expect(pluralRu(0, 'блюдо', 'блюда', 'блюд')).toBe('блюд')
  })

  it('обрабатывает исключения 11–14', () => {
    expect(pluralRu(11, 'блюдо', 'блюда', 'блюд')).toBe('блюд')
    expect(pluralRu(12, 'блюдо', 'блюда', 'блюд')).toBe('блюд')
    expect(pluralRu(14, 'товар', 'товара', 'товаров')).toBe('товаров')
  })

  it('работает для чисел больше сотни', () => {
    expect(pluralRu(21, 'блюдо', 'блюда', 'блюд')).toBe('блюдо')
    expect(pluralRu(22, 'блюдо', 'блюда', 'блюд')).toBe('блюда')
    expect(pluralRu(111, 'блюдо', 'блюда', 'блюд')).toBe('блюд')
  })
})

describe('getImageUrl', () => {
  it('пропускает относительные, абсолютные и data-URL', () => {
    expect(getImageUrl('/media/dishes/latte.jpg')).toBe('/media/dishes/latte.jpg')
    expect(getImageUrl('https://example.com/latte.jpg')).toBe('https://example.com/latte.jpg')
    expect(getImageUrl('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA')
  })

  it('отбрасывает пустое значение и «голое» имя файла', () => {
    expect(getImageUrl(null)).toBeNull()
    expect(getImageUrl('')).toBeNull()
    expect(getImageUrl('latte.jpg')).toBeNull()
    expect(getImageUrl({ url: '/media/a.jpg' })).toBeNull()
  })
})

describe('dishGradient', () => {
  it('детерминирован для одного и того же ключа', () => {
    expect(dishGradient(42)).toBe(dishGradient(42))
    expect(dishGradient('Латте')).toBe(dishGradient('Латте'))
    expect(dishGradient(42)).toMatch(/^from-\[#[0-9a-f]{6}\] to-\[#[0-9a-f]{6}\]$/)
  })

  it('не падает на пустом значении', () => {
    expect(dishGradient(null)).toMatch(/^from-\[/)
    expect(dishGradient(undefined)).toMatch(/^from-\[/)
  })
})
