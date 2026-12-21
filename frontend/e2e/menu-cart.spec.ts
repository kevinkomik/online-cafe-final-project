import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { firstAvailableDishName } from './helpers'

/**
 * Сценарий 1: гость открывает меню, кладёт блюдо в корзину и видит его в корзине.
 * Сайт уже запущен (baseURL в playwright.config.ts) — тест его не поднимает.
 */
test.describe('Меню и корзина', () => {
  test('гость добавляет блюдо в корзину и видит его в корзине', async ({ page }: { page: Page }) => {
    await page.goto('/')

    // Меню загружается с бэкенда: дожидаемся первой карточки с кнопкой «В корзину».
    const dishName: string = await firstAvailableDishName(page)

    await page.getByRole('button', { name: `Добавить «${dishName}» в корзину` }).first().click()

    // Подтверждение добавления (тост из ToastContext).
    await expect(page.getByText(`«${dishName}» в корзине`)).toBeVisible()

    // Счётчик товаров в шапке обновился.
    await expect(page.getByRole('link', { name: /Корзина, товаров: 1/ })).toBeVisible()

    await page.getByRole('link', { name: /Корзина/ }).first().click()

    await expect(page).toHaveURL('/cart')
    await expect(page.getByRole('heading', { name: 'Ваша корзина' })).toBeVisible()
    await expect(page.getByRole('link', { name: dishName, exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Итого' })).toBeVisible()
  })

  test('корзина переживает перезагрузку страницы', async ({ page }: { page: Page }) => {
    await page.goto('/')

    const dishName: string = await firstAvailableDishName(page)
    await page.getByRole('button', { name: `Добавить «${dishName}» в корзину` }).first().click()

    await page.goto('/cart')
    await expect(page.getByRole('link', { name: dishName, exact: true })).toBeVisible()

    await page.reload()

    // Корзина хранится в localStorage (CartContext, ключ cafe_cart_v1).
    await expect(page.getByRole('link', { name: dishName, exact: true })).toBeVisible()
  })
})
