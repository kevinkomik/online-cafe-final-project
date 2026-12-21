import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import DishCard from './DishCard'
import type { DishCardDish } from './DishCard'
import { server } from '../test/msw/server'
import { ACCESS_TOKEN, CLIENT_USER, REFRESH_TOKEN } from '../test/msw/handlers'
import { renderWithProviders } from '../test/utils'
import { tokenStore } from '../lib/storage'
import type { Dish } from '../api/types'

/**
 * Кнопка «В избранное» на карточке каталога (М3).
 *
 * Главное здесь — оптимистичное обновление: отметка обязана переключиться до
 * ответа сервера, а при ошибке — вернуться обратно вместе с сообщением. Чтобы
 * это можно было проверить, ответ сервера «подвешивается» на замок (createGate):
 * пока он закрыт, на экране ровно оптимистичное состояние, а не результат
 * запроса. Иначе отличить одно от другого нельзя — MSW отвечает быстрее, чем
 * успевает выполниться проверка.
 */
const BORSCH: DishCardDish = {
  id: 7,
  name: 'Борщ',
  description: 'Свёкла, капуста, сметана',
  price: 320,
  category_name: 'Супы',
  is_available: true,
  rating: 4.5,
  reviews_count: 3,
}

/** Полный ответ API: /favorites/ отдаёт блюда тем же Dish, что и каталог. */
const BORSCH_FULL: Dish = {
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

/** Сессия: избранное доступно только авторизованному пользователю. */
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

describe('DishCard — кнопка «В избранное»', () => {
  it('гостю кнопку не показывает: избранное привязано к аккаунту', async () => {
    renderWithProviders(<DishCard dish={BORSCH} />)

    expect(await screen.findByText('Борщ')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /избранное/ })).not.toBeInTheDocument()
  })

  it('отмечает блюдо сразу, не дожидаясь ответа сервера', async () => {
    const user = userEvent.setup()
    signIn()
    const gate = createGate()
    let favorites: Dish[] = []
    server.use(
      http.get('*/api/favorites/', () => HttpResponse.json(favorites)),
      http.post('*/api/favorites/', async () => {
        await gate.promise
        favorites = [BORSCH_FULL]
        return HttpResponse.json(BORSCH_FULL, { status: 201 })
      }),
    )

    renderWithProviders(<DishCard dish={BORSCH} />)

    const button = await screen.findByRole('button', { name: 'Добавить «Борщ» в избранное' })
    expect(button).toHaveAttribute('aria-pressed', 'false')

    await user.click(button)

    // Ответ сервера ещё висит на замке, но отметка уже переключилась.
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Убрать «Борщ» из избранного' }),
      ).toHaveAttribute('aria-pressed', 'true'),
    )

    gate.release()

    // Сервер подтвердил добавление — отметка осталась на месте.
    await waitFor(() => expect(favorites).toHaveLength(1))
    expect(
      screen.getByRole('button', { name: 'Убрать «Борщ» из избранного' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(await screen.findByText('Добавлено в избранное')).toBeInTheDocument()
  })

  it('возвращает отметку обратно и показывает сообщение об ошибке', async () => {
    const user = userEvent.setup()
    signIn()
    const gate = createGate()
    server.use(
      http.get('*/api/favorites/', () => HttpResponse.json([])),
      http.post('*/api/favorites/', async () => {
        await gate.promise
        return HttpResponse.json({ detail: 'Сервер не принял запрос' }, { status: 500 })
      }),
    )

    renderWithProviders(<DishCard dish={BORSCH} />)

    await user.click(await screen.findByRole('button', { name: 'Добавить «Борщ» в избранное' }))

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Убрать «Борщ» из избранного' }),
      ).toHaveAttribute('aria-pressed', 'true'),
    )

    gate.release()

    // Откат: кэш вернулся к снимку, кнопка снова «Добавить».
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Добавить «Борщ» в избранное' }),
      ).toHaveAttribute('aria-pressed', 'false'),
    )
    expect(await screen.findByText('Сервер не принял запрос')).toBeInTheDocument()
  })

  it('убирает блюдо из избранного сразу и откатывает при ошибке удаления', async () => {
    const user = userEvent.setup()
    signIn()
    const gate = createGate()
    let favorites: Dish[] = [BORSCH_FULL]
    server.use(
      http.get('*/api/favorites/', () => HttpResponse.json(favorites)),
      http.delete('*/api/favorites/:dishId/', async () => {
        await gate.promise
        return HttpResponse.json({ detail: 'Не удалось убрать блюдо' }, { status: 500 })
      }),
    )

    renderWithProviders(<DishCard dish={BORSCH} />)

    const marked = await screen.findByRole('button', { name: 'Убрать «Борщ» из избранного' })
    expect(marked).toHaveAttribute('aria-pressed', 'true')

    await user.click(marked)

    // Блюдо уже убрано из кэша, хотя DELETE ещё не ответил.
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Добавить «Борщ» в избранное' }),
      ).toHaveAttribute('aria-pressed', 'false'),
    )

    gate.release()

    // Ошибка удаления — отметка вернулась, сервер ничего не потерял.
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Убрать «Борщ» из избранного' }),
      ).toHaveAttribute('aria-pressed', 'true'),
    )
    expect(await screen.findByText('Не удалось убрать блюдо')).toBeInTheDocument()
    expect(favorites).toHaveLength(1)
  })
})
