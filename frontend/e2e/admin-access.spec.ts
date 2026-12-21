import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { login } from './helpers'

/**
 * Сценарий 3: покупатель не попадает в админский раздел.
 *
 * Реализация (src/components/RoutesGuards.jsx): AdminRoute для не-админа
 * показывает заглушку «Недостаточно прав…» и делает replace-переход на «/»,
 * поэтому проверяем итоговое состояние — админского интерфейса нет, мы на
 * главной странице.
 */
test.describe('Доступ в админку', () => {
  test('покупателя не пускает в админский раздел', async ({ page }: { page: Page }) => {
    await login(page)

    await page.goto('/admin/stats')

    await expect(page).not.toHaveURL(/\/admin/)

    // Ни бокового меню админки, ни её заголовков.
    await expect(page.getByText('Панель управления')).toHaveCount(0)
    await expect(page.getByRole('navigation', { name: 'Навигация администратора' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Отзывы' })).toHaveCount(0)

    // Мы действительно вернулись на клиентскую часть — главную с меню.
    await expect(page.getByRole('heading', { name: /Кофе, еда/ })).toBeVisible()
  })

  test('гостя при заходе в админку отправляет на вход', async ({ page }: { page: Page }) => {
    await page.goto('/admin/stats')

    await expect(page).toHaveURL(/\/login/)
    await expect(page.getByRole('heading', { name: 'Вход в аккаунт' })).toBeVisible()
  })
})
