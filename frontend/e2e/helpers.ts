import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

/**
 * Общие шаги для E2E. Логин/пароль тестового покупателя те же, что показаны на
 * странице входа (AuthPage, блок «Тестовые аккаунты»); при необходимости их
 * можно переопределить переменными окружения.
 */
export const CLIENT_EMAIL: string = process.env.E2E_CLIENT_EMAIL ?? 'client@cafe.ru'
export const CLIENT_PASSWORD: string = process.env.E2E_CLIENT_PASSWORD ?? 'client12345'

/** Учётные данные для входа; не указанные поля берутся из значений по умолчанию. */
export interface LoginCredentials {
  email?: string
  password?: string
}

/** Входит на сайт под тестовым покупателем и ждёт ухода со страницы входа. */
export async function login(
  page: Page,
  { email = CLIENT_EMAIL, password = CLIENT_PASSWORD }: LoginCredentials = {},
): Promise<void> {
  await page.goto('/login')

  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Пароль').fill(password)
  await page.getByRole('button', { name: 'Войти' }).click()

  await expect(page).not.toHaveURL(/\/login/)
  await expect(page.getByRole('heading', { name: 'Вход в аккаунт' })).toHaveCount(0)
}

/** Возвращает имя первого доступного блюда в меню. */
export async function firstAvailableDishName(page: Page): Promise<string> {
  const button: Locator = page.getByRole('button', { name: /^Добавить «.+» в корзину$/ }).first()
  await expect(button).toBeVisible()

  const label: string | null = await button.getAttribute('aria-label')
  const name: string = String(label).replace(/^Добавить «(.*)» в корзину$/, '$1')

  expect(name.length).toBeGreaterThan(0)
  return name
}
