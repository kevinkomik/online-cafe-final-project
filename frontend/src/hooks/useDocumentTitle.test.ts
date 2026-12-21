import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { SITE } from '../lib/site'
import { useDocumentTitle } from './useDocumentTitle'

/**
 * Тесты заголовка вкладки (требование Ф12).
 *
 * Проверяем именно `document.title`: название сайта хук дописывает сам,
 * поэтому в ожиданиях оно берётся из SITE, а не дублируется строкой.
 */
describe('useDocumentTitle', () => {
  afterEach(() => {
    document.title = ''
  })

  it('выставляет заголовок страницы вместе с названием сайта', () => {
    renderHook(() => useDocumentTitle('Корзина'))

    expect(document.title).toBe(`Корзина — ${SITE.name}`)
  })

  it('без аргумента оставляет только название сайта', () => {
    renderHook(() => useDocumentTitle())

    expect(document.title).toBe(SITE.name)
  })

  it('обновляет заголовок при смене значения', () => {
    const { rerender } = renderHook(({ title }) => useDocumentTitle(title), {
      initialProps: { title: 'Меню' },
    })
    expect(document.title).toBe(`Меню — ${SITE.name}`)

    rerender({ title: 'Заказ №7' })
    expect(document.title).toBe(`Заказ №7 — ${SITE.name}`)
  })

  it('возвращает название сайта, если заголовок сбросили в пустую строку', () => {
    const { rerender } = renderHook(({ title }) => useDocumentTitle(title), {
      initialProps: { title: 'Оформление заказа' },
    })
    expect(document.title).toBe(`Оформление заказа — ${SITE.name}`)

    rerender({ title: '' })
    expect(document.title).toBe(SITE.name)
  })
})
