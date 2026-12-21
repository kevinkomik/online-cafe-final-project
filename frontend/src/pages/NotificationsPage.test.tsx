import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import NotificationsPage from './NotificationsPage'
import { server } from '../test/msw/server'
import { renderWithProviders } from '../test/utils'
import type { NotificationItem } from '../api/types'

/**
 * Страница уведомлений (М3): список, отметка одного прочитанным и «прочитать всё».
 *
 * Обработчики MSW здесь с состоянием: после отметки лента на сервере меняется,
 * поэтому повторный запрос (инвалидация кэша после мутации) возвращает уже
 * прочитанное уведомление — так проверяется, что кэш действительно обновился,
 * а не просто «кнопка нажалась».
 */
const NOTIFICATIONS: NotificationItem[] = [
  {
    id: 1,
    text: 'Заказ №12 принят',
    link: '/orders/12',
    is_read: false,
    created_at: '2026-12-21T10:00:00Z',
  },
  {
    id: 2,
    text: 'Заказ №11 готов к выдаче',
    link: '/orders/11',
    is_read: true,
    created_at: '2026-12-20T09:00:00Z',
  },
]

function serveNotifications(initial: NotificationItem[]) {
  let items = initial.map((item) => ({ ...item }))
  server.use(
    http.get('*/api/notifications/', () => HttpResponse.json(items)),
    http.get('*/api/notifications/unread-count/', () =>
      HttpResponse.json({ count: items.filter((item) => item.is_read !== true).length }),
    ),
    http.post('*/api/notifications/read-all/', () => {
      const updated = items.filter((item) => item.is_read !== true).length
      items = items.map((item) => ({ ...item, is_read: true }))
      return HttpResponse.json({ updated })
    }),
    http.post('*/api/notifications/:id/read/', ({ params }) => {
      const id = Number(params.id)
      items = items.map((item) => (item.id === id ? { ...item, is_read: true } : item))
      return HttpResponse.json(items.find((item) => item.id === id))
    }),
  )
}

function markReadButton(text: string): HTMLElement {
  return screen.getByRole('button', { name: `Отметить уведомление прочитанным: ${text}` })
}

describe('NotificationsPage', () => {
  it('показывает пустое состояние, когда уведомлений нет', async () => {
    serveNotifications([])

    renderWithProviders(<NotificationsPage />)

    expect(await screen.findByText('Уведомлений нет')).toBeInTheDocument()
  })

  it('показывает ленту и отмечает одно уведомление прочитанным', async () => {
    const user = userEvent.setup()
    serveNotifications(NOTIFICATIONS)

    renderWithProviders(<NotificationsPage />)

    expect(await screen.findByText('Заказ №12 принят')).toBeInTheDocument()
    expect(screen.getByText('Заказ №11 готов к выдаче')).toBeInTheDocument()
    // У прочитанного уведомления кнопки отметки нет — только у непрочитанного.
    expect(markReadButton('Заказ №12 принят')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Отметить уведомление прочитанным: Заказ №11 готов к выдаче' }),
    ).not.toBeInTheDocument()

    await user.click(markReadButton('Заказ №12 принят'))

    expect(await screen.findByText('Уведомление прочитано')).toBeInTheDocument()

    // Кэш инвалидирован: после перезапроса кнопка отметки исчезла.
    await waitFor(() =>
      expect(
        screen.queryByRole('button', {
          name: 'Отметить уведомление прочитанным: Заказ №12 принят',
        }),
      ).not.toBeInTheDocument(),
    )
  })

  it('отмечает прочитанными все уведомления кнопкой «Прочитать всё»', async () => {
    const user = userEvent.setup()
    serveNotifications(NOTIFICATIONS)

    renderWithProviders(<NotificationsPage />)

    expect(await screen.findByText('Заказ №12 принят')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Прочитать всё/ }))

    expect(await screen.findByText('Прочитано уведомлений: 1')).toBeInTheDocument()

    await waitFor(() =>
      expect(
        screen.queryByRole('button', {
          name: 'Отметить уведомление прочитанным: Заказ №12 принят',
        }),
      ).not.toBeInTheDocument(),
    )
  })

  it('ведёт по ссылке из уведомления на страницу заказа', async () => {
    serveNotifications(NOTIFICATIONS)

    renderWithProviders(<NotificationsPage />)

    const openLinks = await screen.findAllByRole('link', { name: 'Открыть' })
    expect(openLinks[0]).toHaveAttribute('href', '/orders/12')
  })
})
