import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MockInstance } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary'

/**
 * Тесты границы ошибок (требование Ф10).
 *
 * Ошибка отрисовки намеренно бросается из ребёнка — иначе перехват не проверить.
 * React и сам компонент пишут об этом в консоль, поэтому вывод ошибок глушится:
 * без этого тест зашумит стектрейсами, хотя всё работает как задумано.
 */

/** Флаг управляет поведением «хрупкого» компонента между перерисовками. */
let shouldThrow = false

function Boom() {
  if (shouldThrow) throw new Error('Тестовая ошибка отрисовки')
  return <p>Всё хорошо</p>
}

describe('ErrorBoundary', () => {
  let consoleError: MockInstance

  beforeEach(() => {
    shouldThrow = false
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    consoleError.mockRestore()
  })

  it('отрисовывает обычного ребёнка', () => {
    render(
      <ErrorBoundary>
        <p>Всё хорошо</p>
      </ErrorBoundary>,
    )

    expect(screen.getByText('Всё хорошо')).toBeInTheDocument()
    expect(screen.queryByText('Что-то пошло не так')).not.toBeInTheDocument()
    expect(consoleError).not.toHaveBeenCalled()
  })

  it('при ошибке в ребёнке показывает сообщение и ссылку на главную', () => {
    shouldThrow = true

    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    )

    expect(screen.getByRole('heading', { name: 'Что-то пошло не так' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'На главную' })).toHaveAttribute('href', '/')
    // Ошибка ушла в консоль для разбора, а не в интерфейс.
    expect(consoleError).toHaveBeenCalled()
  })

  it('поддерживает свой заголовок', () => {
    shouldThrow = true

    render(
      <ErrorBoundary title="Меню не открылось">
        <Boom />
      </ErrorBoundary>,
    )

    expect(screen.getByRole('heading', { name: 'Меню не открылось' })).toBeInTheDocument()
  })

  it('нажатие «Попробовать снова» сбрасывает состояние', async () => {
    shouldThrow = true
    const user = userEvent.setup()

    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    )
    expect(screen.getByRole('heading', { name: 'Что-то пошло не так' })).toBeInTheDocument()

    // Причина сбоя устранена — повторная отрисовка должна пройти успешно.
    shouldThrow = false
    await user.click(screen.getByRole('button', { name: 'Попробовать снова' }))

    expect(screen.queryByText('Что-то пошло не так')).not.toBeInTheDocument()
    expect(screen.getByText('Всё хорошо')).toBeInTheDocument()
  })
})
