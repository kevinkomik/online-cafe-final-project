import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDebounce } from './useDebounce'

/**
 * Тесты задержки значения (требование Ф4).
 *
 * Таймеры подменяются фейковыми: реальные задержки сделали бы тесты
 * медленными и нестабильными, а здесь время полностью под контролем.
 */
describe('useDebounce', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('возвращает исходное значение сразу, не дожидаясь задержки', () => {
    const { result } = renderHook(() => useDebounce('латте', 300))

    expect(result.current).toBe('латте')
  })

  it('меняет значение только после задержки', () => {
    const { result, rerender } = renderHook(({ value }) => useDebounce(value, 300), {
      initialProps: { value: 'латте' },
    })

    rerender({ value: 'капучино' })
    expect(result.current).toBe('латте')

    act(() => {
      vi.advanceTimersByTime(299)
    })
    expect(result.current).toBe('латте')

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(result.current).toBe('капучино')
  })

  it('при быстром изменении срабатывает только последнее значение', () => {
    const { result, rerender } = renderHook(({ value }) => useDebounce(value, 300), {
      initialProps: { value: 'л' },
    })

    // Пользователь печатает без паузы: каждое нажатие сбрасывает таймер.
    rerender({ value: 'ла' })
    act(() => {
      vi.advanceTimersByTime(100)
    })
    rerender({ value: 'лат' })
    act(() => {
      vi.advanceTimersByTime(100)
    })
    rerender({ value: 'латте' })

    // Ни одно из промежуточных значений не просочилось наружу.
    expect(result.current).toBe('л')

    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(result.current).toBe('латте')
  })

  it('очищает таймер при размонтировании', () => {
    const { result, rerender, unmount } = renderHook(({ value }) => useDebounce(value, 300), {
      initialProps: { value: 'латте' },
    })

    rerender({ value: 'капучино' })
    const pending = vi.getTimerCount()
    expect(pending).toBeGreaterThan(0)

    unmount()

    // Задержка снята с очереди: отложенного setState после ухода со страницы
    // не будет. Сравниваем с «до», а не с нулём: свои таймеры может держать
    // и сам React, важно, что наш среди них больше не ждёт.
    expect(vi.getTimerCount()).toBeLessThan(pending)

    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(result.current).toBe('латте')
  })

  it('использует задержку 300 мс по умолчанию', () => {
    const { result, rerender } = renderHook(({ value }) => useDebounce(value), {
      initialProps: { value: 'латте' },
    })

    rerender({ value: 'капучино' })
    act(() => {
      vi.advanceTimersByTime(299)
    })
    expect(result.current).toBe('латте')

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(result.current).toBe('капучино')
  })
})
