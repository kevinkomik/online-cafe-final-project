import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

/**
 * Сценарий 4: переход на несуществующую страницу даёт «не найдено».
 */
test.describe('Страница 404', () => {
  test('несуществующий адрес показывает страницу «не найдено»', async ({ page }: { page: Page }) => {
    await page.goto('/takoy-stranicy-net-12345')

    await expect(page.getByText('Ошибка 404')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Такой страницы нет' })).toBeVisible()

    // Кнопка возвращает в меню.
    await page.getByRole('link', { name: 'В меню' }).click()
    await expect(page).toHaveURL('/')
  })

  test('вложенный несуществующий адрес тоже даёт 404', async ({ page }: { page: Page }) => {
    await page.goto('/dish/999999999/reviews/nothing')

    await expect(page.getByRole('heading', { name: 'Такой страницы нет' })).toBeVisible()
  })
})
