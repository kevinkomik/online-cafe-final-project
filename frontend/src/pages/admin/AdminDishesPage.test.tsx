import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import AdminDishesPage from './AdminDishesPage'
import type { Category, Dish } from '../../api/types'
import { server } from '../../test/msw/server'
import { renderWithProviders } from '../../test/utils'

/**
 * Регрессия: создание блюда в админке должно обновлять список без перезагрузки.
 *
 * Прежняя страница писала так:
 *
 *   useMutation({ ...adminMutations.createDish(), onSuccess: ... })
 *
 * Второй onSuccess в useMutation не дополняет первый, а заменяет его, поэтому
 * invalidateKeys из mutations.ts не вызывался, кэш оставался свежим (staleTime
 * 30 с), и повторного GET /admin/dishes/ не было. Блюдо создавалось на сервере
 * (201), но в таблице не появлялось.
 *
 * Тест ловит именно это: MSW считает запросы списка. Если инвалидации нет,
 * счётчик останется равным 1 и созданное блюдо не отрисуется.
 */

const COFFEE: Category = { id: 1, name: 'Кофе', is_active: true, dishes_count: 0 }

/** Ответ сервера на успешное создание блюда (поля — как у adminApi.createDish). */
const CREATED_DISH: Dish = {
  id: 501,
  name: 'Раф ванильный',
  description: 'Нежный, с ванилью',
  price: 280,
  image: null,
  category: COFFEE.id,
  category_name: COFFEE.name,
  is_available: true,
  rating: 0,
  reviews_count: 0,
  // Поля появились вместе с модулем М1: может ли текущий пользователь
  // оставить отзыв и почему нет. В админке они не используются, но тип
  // Dish общий, поэтому фикстура должна им соответствовать.
  can_review: false,
  review_block_reason: null,
}

describe('AdminDishesPage: обновление списка после мутации', () => {
  it('перезапрашивает список и показывает созданное блюдо', async () => {
    const dishes: Dish[] = []
    let listRequests = 0

    server.use(
      http.get('*/api/categories/', () => HttpResponse.json([COFFEE])),
      http.get('*/api/admin/dishes/', () => {
        listRequests += 1
        return HttpResponse.json(dishes)
      }),
      // Тело запроса намеренно не разбираем: в jsdom FormData принадлежит
      // другому realm, и multipart-парсинг MSW здесь не показателен. Баг не
      // про тело запроса, а про то, перезапросился ли список после успеха.
      http.post('*/api/admin/dishes/', () => {
        dishes.push(CREATED_DISH)
        return HttpResponse.json(CREATED_DISH, { status: 201 })
      }),
    )

    const user = userEvent.setup()
    renderWithProviders(<AdminDishesPage />, { initialEntries: ['/admin/dishes'] })

    // Первичная загрузка списка.
    await waitFor(() => expect(listRequests).toBe(1))

    // На странице две такие кнопки (шапка и пустое состояние) — обе открывают модалку.
    await user.click(screen.getAllByRole('button', { name: /добавить блюдо/i })[0])

    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Название'), 'Раф ванильный')
    await user.selectOptions(within(dialog).getByLabelText('Категория'), String(COFFEE.id))
    await user.type(within(dialog).getByLabelText(/цена/i), '280')
    await user.type(within(dialog).getByLabelText('Описание'), 'Нежный, с ванилью')
    await user.click(within(dialog).getByRole('button', { name: /добавить блюдо/i }))

    // Главная проверка: onSuccess мутации должен был инвалидировать кэш,
    // поэтому список запрошен заново. На прежнем коде здесь оставалось бы 1.
    await waitFor(() => expect(listRequests).toBeGreaterThanOrEqual(2))

    // И созданное блюдо отрисовано в таблице, без перезагрузки страницы.
    await waitFor(() => expect(screen.getByText('Раф ванильный')).toBeInTheDocument())
  })
})
