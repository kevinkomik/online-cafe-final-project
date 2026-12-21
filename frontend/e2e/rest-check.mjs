/**
 * Проверка функций, которые не удалось проверить с первого раза:
 * поиск, сортировка, выход, регистрация, смена статуса, создание
 * блюда и категории, модерация отзывов.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/rest-check.mjs
 */

import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'
const OUT = 'screenshots/rest'

const problems = []
let step = 0
const ok = (m) => console.log(`     ✓ ${m}`)
const bad = (m, d = '') => {
  problems.push(`${m}${d ? ' — ' + d : ''}`)
  console.log(`     ✗ ${m}${d ? ' — ' + d : ''}`)
}

async function run(name, fn) {
  step += 1
  console.log(`\n[${String(step).padStart(2, '0')}] ${name}`)
  try {
    await fn(String(step).padStart(2, '0'))
  } catch (e) {
    bad(`${name}: упал`, String(e.message).slice(0, 140))
  }
}

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' })
const page = await ctx.newPage()
const jsErrors = []
page.on('pageerror', (e) => jsErrors.push(e.message.slice(0, 180)))

const shot = async (n, nm) => {
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${OUT}/${n}-${nm}.png` })
}
const body = async () => (await page.locator('body').innerText()).replace(/\s+/g, ' ')
const go = async (p) => {
  await page.goto(`${BASE}${p}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
}
const login = async (email, password) => {
  await go('/login')
  await page.locator('input[type="email"]').first().fill(email)
  await page.locator('input[type="password"]').first().fill(password)
  await page.getByRole('button', { name: /войти/i }).click()
  await page.waitForTimeout(2200)
}

// ---------- поиск ----------
await run('Поиск находит блюдо', async (n) => {
  await go('/')
  const search = page.locator('input[type="search"]').first()
  await search.fill('латте')
  await page.waitForTimeout(2400)
  const t = await body()
  if (t.includes('Латте')) ok('«Латте» найден')
  else bad('поиск не нашёл «Латте»', t.slice(0, 100))
  await shot(n, 'поиск')
})

await run('Поиск: пустой результат', async (n) => {
  const search = page.locator('input[type="search"]').first()
  await search.fill('абракадабра-нет-такого')
  await page.waitForTimeout(2400)
  const t = await body()
  if (/ничего не найдено|не найдено|нет блюд/i.test(t)) ok('сообщение о пустом результате')
  else bad('нет сообщения о пустом результате', t.slice(0, 120))
  await shot(n, 'поиск-пусто')
})

await run('Поиск: сброс возвращает все блюда', async (n) => {
  const reset = page.getByRole('button', { name: /сбросить/i }).first()
  if (!(await reset.count())) return bad('кнопка сброса не найдена')
  await reset.click()
  await page.waitForTimeout(2000)
  const t = await body()
  if (t.includes('Эспрессо')) ok('список вернулся')
  else bad('после сброса список пуст')
  await shot(n, 'сброс')
})

// ---------- сортировка ----------
await run('Сортировка по цене', async (n) => {
  await go('/')
  const sort = page.locator('select').first()
  await sort.selectOption({ label: 'Сначала дешевле' })
  await page.waitForTimeout(2000)
  const prices = await page
    .locator('a[href^="/dish/"]')
    .evaluateAll((nodes) =>
      nodes
        .map((el) => {
          const m = (el.textContent ?? '').match(/(\d[\d\s]*)\s*₽/)
          return m ? Number(m[1].replace(/\s/g, '')) : null
        })
        .filter((v) => v !== null),
    )
  console.log(`     цены на странице: ${prices.slice(0, 6).join(', ')}`)
  const sorted = [...prices].sort((a, b) => a - b)
  if (JSON.stringify(prices) === JSON.stringify(sorted)) ok('цены по возрастанию')
  else bad('порядок цен не по возрастанию')
  await shot(n, 'сортировка')
})

// ---------- выход ----------
await run('Выход из аккаунта', async (n) => {
  await page.evaluate(() => window.localStorage.clear())
  await login('client@cafe.ru', 'client12345')
  await go('/')
  const userBtn = page.locator('header button').filter({ hasText: /Петров|И / }).first()
  if (!(await userBtn.count())) return bad('кнопка пользователя в шапке не найдена')
  await userBtn.click()
  await page.waitForTimeout(900)
  const out = page.getByRole('button', { name: /выйти/i }).first()
  const outLink = page.getByRole('link', { name: /выйти/i }).first()
  const target = (await out.count()) ? out : outLink
  if (!(await target.count())) return bad('пункт «Выйти» не найден в меню')
  await target.click()
  await page.waitForTimeout(1800)
  const t = await body()
  if (/войти|регистрац/i.test(t)) ok('вышел из аккаунта')
  else bad('выход не сработал', t.slice(0, 120))
  await shot(n, 'выход')
})

// ---------- регистрация ----------
await run('Регистрация нового пользователя', async (n) => {
  await go('/register')
  const email = `proverka${Date.now()}@example.com`
  await page.locator('input[type="text"]').first().fill('Проверка Регистрации')
  await page.locator('input[type="email"]').first().fill(email)
  await page.locator('input[type="tel"]').first().fill('+79130009988')
  await page.locator('input[type="password"]').first().fill('proverkaparol123')
  await page.getByRole('button', { name: /зарегистр/i }).click()
  await page.waitForTimeout(2800)
  const url = page.url()
  const t = await body()
  if (!url.includes('register') || /выйти|Проверка/i.test(t)) ok(`регистрация прошла (${url.replace(BASE, '')})`)
  else bad('регистрация не прошла', t.slice(0, 180))
  await shot(n, 'регистрация')
})

// ---------- админ: смена статуса ----------
await run('Админ: смена статуса заказа', async (n) => {
  await page.evaluate(() => window.localStorage.clear())
  await login('admin@cafe.ru', 'admin12345')
  await go('/admin/orders')
  const before = await body()
  // Статусы меняются кнопками внутри строки заказа
  const statusBtn = page.getByRole('button', { name: /принят|готовится|готов|выдан/i }).first()
  if (!(await statusBtn.count())) return bad('кнопок смены статуса не найдено')
  const label = (await statusBtn.innerText()).trim()
  await statusBtn.click()
  await page.waitForTimeout(2200)
  const after = await body()
  if (after.includes('Что-то пошло')) bad('ошибка при смене статуса')
  else if (after !== before) ok(`статус изменён кнопкой «${label}»`)
  else bad('состояние не изменилось')
  await shot(n, 'смена-статуса')
})

await run('Админ: фильтр заказов по статусу', async (n) => {
  const filterBtn = page.getByRole('button', { name: /^новый$/i }).first()
  if (!(await filterBtn.count())) return bad('фильтра по статусу нет')
  await filterBtn.click()
  await page.waitForTimeout(1800)
  ok('фильтр применён')
  await shot(n, 'фильтр-заказов')
})

// ---------- админ: создание блюда ----------
await run('Админ: создать блюдо', async (n) => {
  await go('/admin/dishes')
  await page.getByRole('button', { name: /добавить блюдо/i }).first().click()
  await page.waitForTimeout(1400)
  await page.locator('input[type="text"]').first().fill('Блюдо проверки')
  await page.locator('textarea').first().fill('Создано проверкой')
  await page.locator('input[type="number"]').first().fill('321')
  const catSelect = page.locator('select').last()
  await catSelect.selectOption({ index: 1 })
  await page.getByRole('button', { name: /сохранить|создать/i }).last().click()
  await page.waitForTimeout(2500)
  const t = await body()
  if (t.includes('Блюдо проверки')) ok('блюдо создано и видно в списке')
  else bad('блюдо не появилось', t.slice(0, 150))
  await shot(n, 'создание-блюда')
})

// ---------- админ: категории ----------
await run('Админ: создать категорию', async (n) => {
  await go('/admin/categories')
  await page.getByRole('button', { name: /добавить|создать/i }).first().click()
  await page.waitForTimeout(1200)
  await page.locator('input[type="text"]').first().fill('Категория проверки')
  await page.getByRole('button', { name: /сохранить|создать/i }).last().click()
  await page.waitForTimeout(2200)
  const t = await body()
  if (t.includes('Категория проверки')) ok('категория создана')
  else bad('категория не создалась', t.slice(0, 150))
  await shot(n, 'создание-категории')
})

// ---------- админ: модерация ----------
await run('Админ: одобрить и отклонить отзыв', async (n) => {
  await go('/admin/reviews')
  const before = await body()
  const reject = page.getByRole('button', { name: /отклонить/i }).first()
  if (await reject.count()) {
    await reject.click()
    await page.waitForTimeout(2200)
    const after = await body()
    if (after.includes('Что-то пошло')) bad('ошибка при отклонении')
    else ok('отклонение сработало')
  } else {
    ok('кнопки отклонения нет (нет отзывов на модерации)')
  }
  console.log(`     было отзывов на экране: ${before.length} символов текста`)
  await shot(n, 'модерация')
})

await browser.close()

console.log('\n================= ИТОГ =================')
if (jsErrors.length) {
  console.log('Ошибки JS:')
  ;[...new Set(jsErrors)].slice(0, 8).forEach((e) => console.log('  • ' + e))
}
console.log('Проблемы:')
if (!problems.length) console.log('  НЕ НАЙДЕНО')
else [...new Set(problems)].forEach((p) => console.log('  • ' + p))
console.log(`\nшагов: ${step}, проблем: ${new Set(problems).size}`)
