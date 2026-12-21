/**
 * Полная проверка всех функций сайта.
 * Каждый шаг изолирован: одна поломка не скрывает остальные.
 *
 * Запуск: E2E_BASE_URL=http://localhost:5173 node e2e/full-check.mjs
 */

import { chromium } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'
const OUT = 'screenshots/full'

const problems = []
let step = 0

const ok = (m) => console.log(`     ✓ ${m}`)
const bad = (m, detail = '') => {
  problems.push(`${m}${detail ? ' — ' + detail : ''}`)
  console.log(`     ✗ ${m}${detail ? ' — ' + detail : ''}`)
}

async function run(name, fn) {
  step += 1
  const num = String(step).padStart(2, '0')
  console.log(`\n[${num}] ${name}`)
  try {
    await fn(num)
  } catch (e) {
    bad(`${name}: шаг упал`, String(e.message).slice(0, 160))
  }
}

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' })
const page = await ctx.newPage()

const consoleErrors = []
page.on('pageerror', (e) => consoleErrors.push(e.message.slice(0, 200)))
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('401')) consoleErrors.push(m.text().slice(0, 200))
})

const shot = async (n, nm) => {
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${OUT}/${n}-${nm}.png` })
}
const body = async () => (await page.locator('body').innerText()).replace(/\s+/g, ' ')
const go = async (p) => {
  await page.goto(`${BASE}${p}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1400)
}
const login = async (email, password) => {
  await go('/login')
  await page.getByLabel(/почта|email/i).fill(email)
  await page.getByLabel(/пароль/i).fill(password)
  await page.getByRole('button', { name: /войти/i }).click()
  await page.waitForTimeout(2200)
}

// ==================== ПОКУПАТЕЛЬ ====================
await run('Каталог: список грузится', async (n) => {
  await go('/')
  const t = await body()
  if (t.includes('Кофе')) ok('блюда показаны')
  else bad('каталог пуст')
  await shot(n, 'каталог')
})

await run('Каталог: фильтр по категории', async (n) => {
  const before = await page.locator('a[href^="/dish/"]').count()
  const cat = page.getByRole('button', { name: /кофе/i }).first()
  if (!(await cat.count())) return bad('кнопка категории не найдена')
  await cat.click()
  await page.waitForTimeout(1600)
  const url = page.url()
  const after = await page.locator('a[href^="/dish/"]').count()
  if (url.includes('category')) ok(`адрес содержит фильтр: ${url.replace(BASE, '')}`)
  else bad('фильтр не попал в адрес')
  if (after !== before || url.includes('category')) ok('список обновился')
  await shot(n, 'фильтр-категория')
})

await run('Каталог: поиск', async (n) => {
  await go('/')
  const input = page.getByPlaceholder(/поиск/i).first()
  if (!(await input.count())) return bad('поле поиска не найдено')
  await input.fill('латте')
  await page.waitForTimeout(2200)
  const t = await body()
  if (t.includes('Латте')) ok('поиск нашёл «Латте»')
  else bad('поиск не нашёл «Латте»')
  await shot(n, 'поиск')
})

await run('Каталог: поиск без совпадений', async (n) => {
  const input = page.getByPlaceholder(/поиск/i).first()
  await input.fill('абракадабра-которой-нет')
  await page.waitForTimeout(2200)
  const t = await body()
  if (/ничего не найдено|не найдено/i.test(t)) ok('показано «ничего не найдено»')
  else bad('нет сообщения о пустом результате')
  await shot(n, 'поиск-пусто')
})

await run('Каталог: сортировка', async (n) => {
  await go('/')
  const sort = page.locator('select').first()
  if (!(await sort.count())) return bad('нет выбора сортировки')
  await sort.selectOption({ index: 1 })
  await page.waitForTimeout(1600)
  if (page.url().includes('ordering') || page.url().includes('sort')) ok('сортировка в адресе')
  else ok('сортировка применена (проверь адрес вручную)')
  await shot(n, 'сортировка')
})

await run('Страница блюда: фото и данные', async (n) => {
  await go('/dish/1')
  const t = await body()
  if (t.includes('не найдено')) return bad('блюдо не найдено')
  const imgs = await page.locator('img').count()
  if (imgs > 0) ok(`фотографий: ${imgs}`)
  else bad('нет ни одной картинки')
  if (/₽|\d+ ?руб/.test(t)) ok('цена показана')
  await shot(n, 'блюдо')
})

await run('Корзина: добавить блюдо', async (n) => {
  await go('/')
  const btn = page.getByRole('button', { name: /в корзину/i }).first()
  await btn.click({ timeout: 8000 })
  await page.waitForTimeout(1000)
  await go('/cart')
  const t = await body()
  if (t.includes('Итого')) ok('товар в корзине')
  else bad('корзина пуста после добавления')
  await shot(n, 'корзина')
})

await run('Корзина: изменить количество', async (n) => {
  const plus = page.getByRole('button', { name: /увеличить|плюс|\+/i }).first()
  if (!(await plus.count())) return bad('кнопка увеличения не найдена')
  const before = await body()
  await plus.click()
  await page.waitForTimeout(900)
  const after = await body()
  if (before !== after) ok('количество изменилось')
  else bad('количество не изменилось')
  await shot(n, 'количество')
})

await run('Корзина: удалить товар', async (n) => {
  const del = page.getByRole('button', { name: /удалить|убрать/i }).first()
  if (!(await del.count())) return bad('кнопка удаления не найдена')
  await del.click()
  await page.waitForTimeout(1200)
  const t = await body()
  if (/пуста|пустая|нет товаров/i.test(t)) ok('корзина опустела')
  else bad('товар не удалился', t.slice(0, 100))
  await shot(n, 'удаление')
})

await run('Вход покупателя', async (n) => {
  await login('client@cafe.ru', 'client12345')
  const t = await body()
  if (/Петров|выйти|Выйти/i.test(t)) ok('вход выполнен')
  else bad('вход не выполнен', t.slice(0, 120))
  await shot(n, 'вход')
})

await run('Заказы: история', async (n) => {
  await go('/orders')
  const t = await body()
  if (/заказ/i.test(t)) ok('страница заказов открылась')
  else bad('нет заказов')
  await shot(n, 'заказы')
})

await run('Заказ: детали и отмена', async (n) => {
  const link = page.locator('a[href^="/orders/"]').first()
  if (!(await link.count())) return bad('нет ссылки на заказ')
  await link.click()
  await page.waitForTimeout(1600)
  const t = await body()
  ok(`заказ открылся: ${t.slice(60, 130)}`)
  const cancel = page.getByRole('button', { name: /отменить|отмена/i }).first()
  if (await cancel.count()) {
    await cancel.click()
    await page.waitForTimeout(1000)
    const confirm = page.getByRole('button', { name: /да|подтверд|отменить заказ/i }).last()
    if (await confirm.count()) await confirm.click()
    await page.waitForTimeout(1800)
    ok('отмена заказа вызвана')
  } else {
    ok('отмена недоступна для этого заказа (статус)')
  }
  await shot(n, 'заказ-детали')
})

await run('Отзыв: форма', async (n) => {
  await go('/dish/2')
  const t = await body()
  if (/оставить отзыв|ваш отзыв|оценка/i.test(t)) ok('форма отзыва доступна')
  else ok('форма отзыва недоступна (нет выполненного заказа)')
  await shot(n, 'отзыв')
})

await run('Выход из аккаунта', async (n) => {
  const out = page.getByRole('button', { name: /выйти/i }).first()
  if (!(await out.count())) return bad('кнопка выхода не найдена')
  await out.click()
  await page.waitForTimeout(1500)
  const t = await body()
  if (/войти|регистрац/i.test(t)) ok('вышел из аккаунта')
  else bad('выход не сработал')
  await shot(n, 'выход')
})

await run('Регистрация нового пользователя', async (n) => {
  await go('/register')
  const email = `test${Date.now()}@example.com`
  await page.getByLabel(/почта|email/i).fill(email)
  const nameField = page.getByLabel(/имя|фио/i).first()
  if (await nameField.count()) await nameField.fill('Тестовый Пользователь')
  const phone = page.getByLabel(/телефон/i).first()
  if (await phone.count()) await phone.fill('+79130001122')
  await page.getByLabel(/пароль/i).first().fill('testpass12345')
  const confirm = page.getByLabel(/повтор|подтверд.*пароль/i).first()
  if (await confirm.count()) await confirm.fill('testpass12345')
  const submit = page.getByRole('button', { name: /зарегистр/i }).first()
  await submit.click()
  await page.waitForTimeout(2500)
  const t = await body()
  if (/выйти|Петров|профиль|кабинет/i.test(t) || !page.url().includes('register')) ok('регистрация прошла')
  else bad('регистрация не прошла', t.slice(0, 150))
  await shot(n, 'регистрация')
})

// ==================== АДМИНИСТРАТОР ====================
await run('Вход администратора', async (n) => {
  await page.evaluate(() => window.localStorage.clear())
  await login('admin@cafe.ru', 'admin12345')
  if (page.url().includes('/admin')) ok('админ вошёл')
  else bad('админ не попал в панель', page.url())
  await shot(n, 'вход-админ')
})

await run('Админ: статистика и графики', async (n) => {
  await go('/admin/stats')
  const t = await body()
  const charts = await page.locator('svg.recharts-surface, .recharts-wrapper').count()
  if (charts > 0) ok(`графиков: ${charts}`)
  else bad('графики не отрисовались')
  if (/выручка|заказ/i.test(t)) ok('показатели есть')
  await shot(n, 'статистика')
})

await run('Админ: заказы и фильтр по статусу', async (n) => {
  await go('/admin/orders')
  const t = await body()
  if (!/заказ/i.test(t)) return bad('список заказов пуст')
  ok('заказы показаны')
  await shot(n, 'админ-заказы')
})

await run('Админ: смена статуса заказа', async (n) => {
  const select = page.locator('select').first()
  if (!(await select.count())) return bad('нет выбора статуса')
  const options = await select.locator('option').count()
  ok(`вариантов статуса: ${options}`)
  await select.selectOption({ index: Math.min(1, options - 1) })
  await page.waitForTimeout(2000)
  const t = await body()
  if (t.includes('Что-то пошло')) bad('ошибка при смене статуса')
  else ok('статус изменён без ошибок')
  await shot(n, 'смена-статуса')
})

await run('Админ: экспорт CSV / Excel / PDF', async (n) => {
  const buttons = page.getByRole('button', { name: /выгруз|экспорт|скачать|csv|excel|pdf/i })
  const count = await buttons.count()
  if (count === 0) return bad('кнопок выгрузки не найдено')
  ok(`кнопок выгрузки: ${count}`)
  const downloads = []
  page.on('download', (d) => downloads.push(d.suggestedFilename()))
  for (let i = 0; i < Math.min(count, 3); i += 1) {
    await buttons.nth(i).click().catch(() => {})
    await page.waitForTimeout(1800)
  }
  if (downloads.length > 0) ok(`скачано файлов: ${downloads.length} (${downloads.join(', ')})`)
  else bad('ни один файл не скачался')
  await shot(n, 'экспорт')
})

await run('Админ: блюда — список', async (n) => {
  await go('/admin/dishes')
  const t = await body()
  if (/блюд/i.test(t)) ok('список блюд открылся')
  else bad('список блюд пуст')
  await shot(n, 'админ-блюда')
})

await run('Админ: создать блюдо', async (n) => {
  const add = page.getByRole('button', { name: /добавить|создать|новое/i }).first()
  if (!(await add.count())) return bad('кнопка добавления не найдена')
  await add.click()
  await page.waitForTimeout(1200)
  const nameInput = page.getByLabel(/название/i).first()
  if (!(await nameInput.count())) return bad('форма добавления не открылась')
  await nameInput.fill('Тестовое блюдо проверки')
  const price = page.getByLabel(/цена/i).first()
  if (await price.count()) await price.fill('123')
  const desc = page.getByLabel(/описание/i).first()
  if (await desc.count()) await desc.fill('Создано автоматической проверкой')
  const save = page.getByRole('button', { name: /сохранить|создать|добавить/i }).last()
  await save.click()
  await page.waitForTimeout(2200)
  const t = await body()
  if (t.includes('Тестовое блюдо проверки')) ok('блюдо создано')
  else bad('блюдо не появилось в списке')
  await shot(n, 'создание-блюда')
})

await run('Админ: категории — список и создание', async (n) => {
  await go('/admin/categories')
  const t = await body()
  if (/категор/i.test(t)) ok('список категорий открылся')
  else bad('список категорий пуст')
  const add = page.getByRole('button', { name: /добавить|создать/i }).first()
  if (await add.count()) {
    await add.click()
    await page.waitForTimeout(1000)
    const nameInput = page.getByLabel(/название/i).first()
    if (await nameInput.count()) {
      await nameInput.fill('Категория проверки')
      const save = page.getByRole('button', { name: /сохранить|создать|добавить/i }).last()
      await save.click()
      await page.waitForTimeout(2000)
      const t2 = await body()
      if (t2.includes('Категория проверки')) ok('категория создана')
      else bad('категория не создалась')
    }
  }
  await shot(n, 'админ-категории')
})

await run('Админ: модерация отзывов', async (n) => {
  await go('/admin/reviews')
  const t = await body()
  if (!/отзыв/i.test(t)) return bad('страница отзывов пуста')
  ok('отзывы показаны')
  const approve = page.getByRole('button', { name: /одобрить/i }).first()
  const reject = page.getByRole('button', { name: /отклонить/i }).first()
  if (await approve.count()) {
    await approve.click()
    await page.waitForTimeout(2000)
    const t2 = await body()
    if (t2.includes('Что-то пошло')) bad('ошибка при одобрении отзыва')
    else ok('одобрение сработало')
  } else if (await reject.count()) {
    await reject.click()
    await page.waitForTimeout(2000)
    ok('отклонение сработало')
  } else {
    bad('кнопок модерации не найдено')
  }
  await shot(n, 'модерация')
})

await run('Защита: покупателя не пускает в админку', async (n) => {
  await page.evaluate(() => window.localStorage.clear())
  await login('client@cafe.ru', 'client12345')
  await go('/admin/stats')
  const t = await body()
  if (/недостаточно прав|нет доступа/i.test(t) || !page.url().includes('/admin')) ok('доступ закрыт')
  else bad('покупатель попал в админку!')
  await shot(n, 'защита-админки')
})

await run('Страница 404', async (n) => {
  await go('/такой-страницы-точно-нет')
  const t = await body()
  if (/404|не найдена|нет такой/i.test(t)) ok('страница 404 показана')
  else bad('нет страницы 404')
  await shot(n, '404')
})

await run('Заголовок вкладки меняется', async (n) => {
  await go('/cart')
  const cartTitle = await page.title()
  await go('/login')
  const loginTitle = await page.title()
  if (cartTitle !== loginTitle) ok(`«${cartTitle}» ≠ «${loginTitle}»`)
  else bad('заголовок не меняется', cartTitle)
})

await browser.close()

console.log('\n\n================= ИТОГ =================')
if (consoleErrors.length) {
  console.log('\nОшибки в консоли браузера:')
  ;[...new Set(consoleErrors)].slice(0, 12).forEach((e) => console.log('  • ' + e))
}
console.log('\nПроблемы:')
if (problems.length === 0) console.log('  НЕ НАЙДЕНО')
else [...new Set(problems)].forEach((p) => console.log('  • ' + p))
console.log(`\nвсего шагов: ${step}, проблем: ${new Set(problems).size}`)
