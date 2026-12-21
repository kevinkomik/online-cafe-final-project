import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import DishPage from './DishPage'
import { server } from '../test/msw/server'
import { ACCESS_TOKEN, CLIENT_USER, REFRESH_TOKEN } from '../test/msw/handlers'
import { renderWithProviders } from '../test/utils'
import { tokenStore } from '../lib/storage'
import type { Dish } from '../api/types'

/**
 * Кнопка «В избранное» на странице блюда (М3).
 *
 * Логика та же, что на карточке (одна мутация favoriteMutations.toggle), но
 * проверять её нужно отдельно: здесь другой экран, другой источник данных
 * (полный Dish из /dishes/{id}/) и другая ветка для гостя — не скрытая кнопка,
 * а ссылка на вход.
 */
const DISH: Dish = {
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
  review_block_reason: 'guest',
}

const DISH_URL = '*/api/dishes/7/'

/** Замок для ответа сервера: пока не отпустим — запрос висит. */
function createGate() {
  let release: () => void = () => {}
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  return { promise, release: () => release() }
}

function renderDishPage() {
  return renderWithProviders(
    <Routes>
      <Route path="/dish/:id" element={<DishPage />} />
      <Route path="/login" element={<div>страница входа</div>} />
    </Routes>,
    { initialEntries: ['/dish/7'] },
  )
}

/** Блюдо и отзывы — два запроса страницы; отзывы в тестах пустые. */
function useDishHandlers() {
  server.use(
    http.get(DISH_URL, () => HttpResponse.json(DISH)),
    http.get('*/api/dishes/7/reviews/', () => HttpResponse.json([])),
  )
}

describe('DishPage — кнопка «В избранное»', () => {
  it('гостю показывает ссылку на вход с возвратом на это же блюдо', async () => {
    useDishHandlers()

    renderDishPage()

    const loginLink = await screen.findByRole('link', {
      name: 'Войти, чтобы добавить в избранное',
    })
    expect(loginLink).toHaveAttribute('href', '/login?next=%2Fdish%2F7')
    expect(screen.queryByRole('button', { name: /избранное/ })).not.toBeInTheDocument()
  })

  it('отмечает блюдо сразу, а при ошибке сервера возвращает отметку и сообщает об этом', async () => {
    const user = userEvent.setup()
    tokenStore.setSession({ access: ACCESS_TOKEN, refresh: REFRESH_TOKEN, user: CLIENT_USER })
    useDishHandlers()

    const gate = createGate()
    server.use(
      http.get('*/api/favorites/', () => HttpResponse.json([])),
      http.post('*/api/favorites/', async () => {
        await gate.promise
        return HttpResponse.json({ detail: 'Не удалось сохранить' }, { status: 500 })
      }),
    )

    renderDishPage()

    const button = await screen.findByRole('button', { name: 'Добавить «Борщ» в избранное' })
    expect(button).toHaveAttribute('aria-pressed', 'false')

    await user.click(button)

    // Оптимистично: отметка переключилась до ответа сервера.
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Убрать «Борщ» из избранного' }),
      ).toHaveAttribute('aria-pressed', 'true'),
    )

    gate.release()

    // Сервер ответил ошибкой — отметка вернулась, пользователь видит причину.
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Добавить «Борщ» в избранное' }),
      ).toHaveAttribute('aria-pressed', 'false'),
    )
    expect(await screen.findByText('Не удалось сохранить')).toBeInTheDocument()
  })

  it('работает с клавиатуры: Enter на кнопке переключает отметку', async () => {
    const user = userEvent.setup()
    tokenStore.setSession({ access: ACCESS_TOKEN, refresh: REFRESH_TOKEN, user: CLIENT_USER })
    useDishHandlers()
    // Список избранного на сервере тоже обновляется — иначе сверка кэша после
    // мутации (onSettled) вернула бы блюдо «как не отмеченное».
    let favorites: Dish[] = []
    server.use(
      http.get('*/api/favorites/', () => HttpResponse.json(favorites)),
      http.post('*/api/favorites/', () => {
        favorites = [DISH]
        return HttpResponse.json(DISH, { status: 201 })
      }),
    )

    renderDishPage()

    const button = await screen.findByRole('button', { name: 'Добавить «Борщ» в избранное' })
    button.focus()
    expect(button).toHaveFocus()

    await user.keyboard('{Enter}')

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Убрать «Борщ» из избранного' }),
      ).toHaveAttribute('aria-pressed', 'true'),
    )
    expect(favorites).toHaveLength(1)
  })
})
