import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { login } from './helpers'

/**
 * Сценарий 2: покупатель входит и видит свои заказы.
 * Сценарий 3 (часть): гостя на страницу заказов не пускают.
 */
test.describe('Заказы покупателя', () => {
  test('покупатель входит и видит свои заказы', async ({ page }: { page: Page }) => {
    await login(page)

    // Токен доступа сохранён (AuthContext → tokenStore → localStorage).
    const access: string | null = await page.evaluate(() => window.localStorage.getItem('access'))
    expect(access).toBeTruthy()

    await page.goto('/orders')

    await expect(page).not.toHaveURL(/\/login/)
    await expect(page.getByRole('heading', { name: 'Мои заказы' })).toBeVisible()

    // Либо список заказов, либо пустое состояние — оба варианта корректны.
    await expect(page.getByText(/Заказ №\d+|Заказов пока нет/).first()).toBeVisible()
  })

  test('гостя перенаправляет со страницы заказов на вход', async ({ page }: { page: Page }) => {
    await page.goto('/orders')

    await expect(page).toHaveURL(/\/login/)
    await expect(page.getByRole('heading', { name: 'Вход в аккаунт' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Мои заказы' })).toHaveCount(0)
  })
})
