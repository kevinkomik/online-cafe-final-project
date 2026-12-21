import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import FavoritesPage from './FavoritesPage'
import { server } from '../test/msw/server'
import { ACCESS_TOKEN, CLIENT_USER, REFRESH_TOKEN } from '../test/msw/handlers'
import { renderWithProviders } from '../test/utils'
import { tokenStore } from '../lib/storage'
import type { Dish } from '../api/types'

/**
 * Страница избранного (М3).
 *
 * Список переиспользует карточку каталога, поэтому убирание блюда проверяется
 * здесь же: карточка исчезает оптимистично (сразу), а если сервер ответил
 * ошибкой — возвращается вместе с сообщением.
 */
const BORSCH: Dish = {
  id: 7,
  name: 'Борщ',
  description: 'Свёкла, капуста, сметана',
  price: 320,
  image: null,
  category: 1,
  category_name: 'Супы',
  is_available: true,
  rating: 4.5,
  reviews_count: 3,
  can_review: false,
  review_block_reason: null,
}

const LATTE: Dish = {
  id: 9,
  name: 'Латте',
  description: 'Кофе с молоком',
  price: 210,
  image: null,
  category: 2,
  category_name: 'Напитки',
  is_available: true,
  rating: 4.8,
  reviews_count: 12,
  can_review: false,
  review_block_reason: null,
}

function signIn() {
  tokenStore.setSession({ access: ACCESS_TOKEN, refresh: REFRESH_TOKEN, user: CLIENT_USER })
}

/** Замок для ответа сервера: пока не отпустим — запрос висит. */
function createGate() {
  let release: () => void = () => {}
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  return { promise, release: () => release() }
}

describe('FavoritesPage', () => {
  it('показывает пустое состояние, когда в избранном ничего нет', async () => {
    signIn()
    server.use(http.get('*/api/favorites/', () => HttpResponse.json([])))

    renderWithProviders(<FavoritesPage />)

    expect(await screen.findByText('В избранном пока пусто')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Перейти в меню' })).toBeInTheDocument()
  })

  it('показывает избранные блюда', async () => {
    signIn()
    server.use(http.get('*/api/favorites/', () => HttpResponse.json([BORSCH, LATTE])))

    renderWithProviders(<FavoritesPage />)

    expect(await screen.findByText('Борщ')).toBeInTheDocument()
    expect(screen.getByText('Латте')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Открыть блюдо «Борщ»' })).toHaveAttribute(
      'href',
      '/dish/7',
    )
  })

  it('убирает блюдо сразу, а при ошибке сервера возвращает его и сообщает об этом', async () => {
    const user = userEvent.setup()
    signIn()
    const gate = createGate()
    const favorites: Dish[] = [BORSCH, LATTE]
    server.use(
      http.get('*/api/favorites/', () => HttpResponse.json(favorites)),
      http.delete('*/api/favorites/:dishId/', async () => {
        await gate.promise
        return HttpResponse.json({ detail: 'Сервер недоступен' }, { status: 500 })
      }),
    )

    renderWithProviders(<FavoritesPage />)

    expect(await screen.findByText('Борщ')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Убрать «Борщ» из избранного' }))

    // Блюдо исчезло до ответа сервера — это оптимистичное обновление.
    await waitFor(() => expect(screen.queryByText('Борщ')).not.toBeInTheDocument())
    expect(screen.getByText('Латте')).toBeInTheDocument()

    gate.release()

    // Сервер ответил ошибкой: блюдо вернулось в список, причина показана.
    expect(await screen.findByText('Борщ')).toBeInTheDocument()
    expect(await screen.findByText('Сервер недоступен')).toBeInTheDocument()
    expect(favorites).toHaveLength(2)
  })
})
