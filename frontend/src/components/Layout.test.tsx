import { act, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Layout from './Layout'
import { server } from '../test/msw/server'
import { ACCESS_TOKEN, CLIENT_USER, REFRESH_TOKEN } from '../test/msw/handlers'
import { renderWithProviders } from '../test/utils'
import { tokenStore } from '../lib/storage'

/**
 * Счётчик непрочитанных уведомлений в шапке (М3).
 *
 * Требование: счётчик обновляется сам каждые 30 секунд (setInterval в эффекте
 * с обязательной очисткой) и при возврате на вкладку (visibilitychange).
 *
 * Реальные 30 секунд в тесте не ждём: перехватываем setInterval и вызываем тот
 * же колбэк, который браузер вызвал бы сам. Проверка от этого не слабеет —
 * сверяем и задержку (ровно 30 000 мс), и то, что колбэк перезапрашивает
 * счётчик, и что при размонтировании таймер снимается (clearInterval получает
 * тот же id), — но прогон тестов не тормозит на полминуты.
 */
function renderLayout() {
  return renderWithProviders(
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<div>содержимое страницы</div>} />
      </Route>
    </Routes>,
    { initialEntries: ['/'] },
  )
}

function signIn() {
  tokenStore.setSession({ access: ACCESS_TOKEN, refresh: REFRESH_TOKEN, user: CLIENT_USER })
}

/** Ответ счётчика, растущий с каждым запросом: так видно каждое обновление. */
function serveGrowingUnreadCount(counter: { requests: number }) {
  server.use(
    http.get('*/api/notifications/unread-count/', () => {
      counter.requests += 1
      return HttpResponse.json({ count: counter.requests })
    }),
  )
}

/**
 * Перехватывает setInterval, не подменяя его: вызов и возвращённый id остаются
 * настоящими, поэтому clearInterval в компоненте действительно снимает наш
 * таймер. find() отдаёт колбэк и id именно таймера опроса (задержка 30 000 мс).
 */
function trackUnreadPoll() {
  const intervalSpy = vi.spyOn(window, 'setInterval')
  return {
    find(): { callback: () => void; timerId: unknown } | null {
      const index = intervalSpy.mock.calls.findIndex(([, delay]) => delay === 30_000)
      if (index < 0) return null
      const handler = intervalSpy.mock.calls[index][0]
      if (typeof handler !== 'function') return null
      const timerId: unknown = intervalSpy.mock.results[index]?.value
      return {
        callback: () => {
          handler()
        },
        timerId,
      }
    },
  }
}

/**
 * jsdom всегда отдаёт visibilityState = 'visible', поэтому состояние вкладки
 * задаём вручную и в конце возвращаем исходное — иначе оно протекло бы в
 * следующий тест (документ в jsdom общий на весь файл).
 */
function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
}

afterEach(() => {
  setVisibility('visible')
})

describe('Layout — счётчик непрочитанных уведомлений', () => {
  it('гостю счётчик не показывается и запросы к уведомлениям не уходят', async () => {
    const counter = { requests: 0 }
    serveGrowingUnreadCount(counter)

    renderLayout()

    expect(await screen.findByText('содержимое страницы')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Уведомления/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Избранное' })).not.toBeInTheDocument()
    expect(counter.requests).toBe(0)
  })

  it('показывает число непрочитанных и обновляет его каждые 30 секунд, снимая таймер при размонтировании', async () => {
    signIn()
    const counter = { requests: 0 }
    serveGrowingUnreadCount(counter)
    const pollTracker = trackUnreadPoll()
    const clearIntervalSpy = vi.spyOn(window, 'clearInterval')

    const { unmount } = renderLayout()

    // Первый запрос уходит при монтировании, счётчик сразу виден в шапке.
    expect(
      await screen.findByRole('link', { name: 'Уведомления, непрочитанных: 1' }),
    ).toBeInTheDocument()

    // Опрос идёт ровно раз в 30 секунд (М3).
    const poll = pollTracker.find()
    if (!poll) throw new Error('таймер опроса (30 000 мс) не создан')

    // Браузер вызвал бы этот колбэк сам через 30 секунд — вызываем вручную.
    await act(async () => {
      poll.callback()
    })

    expect(
      await screen.findByRole('link', { name: 'Уведомления, непрочитанных: 2' }),
    ).toBeInTheDocument()

    unmount()

    // Очистка обязательна: без неё таймер продолжил бы опрашивать API и после
    // ухода со страницы (в том числе от имени уже закрытой сессии).
    expect(clearIntervalSpy).toHaveBeenCalledWith(poll.timerId)
  })

  it('обновляет счётчик при возврате на вкладку', async () => {
    signIn()
    const counter = { requests: 0 }
    serveGrowingUnreadCount(counter)

    renderLayout()

    expect(
      await screen.findByRole('link', { name: 'Уведомления, непрочитанных: 1' }),
    ).toBeInTheDocument()

    // Вкладка в фоне: счётчик не дёргаем — за это отвечает таймер, когда
    // вкладка снова станет активной.
    setVisibility('hidden')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(counter.requests).toBe(1)

    // Вернулись — обновляем сразу, не дожидаясь следующего тика.
    setVisibility('visible')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    expect(
      await screen.findByRole('link', { name: 'Уведомления, непрочитанных: 2' }),
    ).toBeInTheDocument()
  })

  it('снимает слушатель visibilitychange при размонтировании', async () => {
    signIn()
    const counter = { requests: 0 }
    serveGrowingUnreadCount(counter)
    const removeSpy = vi.spyOn(document, 'removeEventListener')

    const { unmount } = renderLayout()
    await screen.findByRole('link', { name: 'Уведомления, непрочитанных: 1' })

    unmount()

    expect(removeSpy).toHaveBeenCalledWith('visibilitychange', expect.any(Function))

    // Слушателя больше нет: событие ничего не перезапрашивает.
    setVisibility('visible')
    const requestsBefore = counter.requests
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(counter.requests).toBe(requestsBefore)
  })

  it('не показывает значок, когда непрочитанных нет', async () => {
    signIn()
    server.use(
      http.get('*/api/notifications/unread-count/', () => HttpResponse.json({ count: 0 })),
    )

    renderLayout()

    expect(await screen.findByRole('link', { name: 'Уведомления' })).toBeInTheDocument()
  })
})
