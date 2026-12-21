import { Component, type ErrorInfo, type ReactNode } from 'react'

import { SITE } from '../lib/site'

/**
 * Граница ошибок уровня каркаса (требование Ф10).
 *
 * Без неё любая ошибка отрисовки внутри страницы роняет всё приложение
 * в белый экран: React размонтирует дерево целиком, и пользователь не
 * понимает ни что случилось, ни куда нажать. Здесь ошибка перехватывается,
 * показывается понятное сообщение и ссылка на главную.
 *
 * Компонент классовый намеренно: перехватывать ошибки отрисовки умеют
 * только классы с `componentDidCatch` — хука для этого в React нет.
 */
type Props = {
  children: ReactNode
  /** Свой заголовок, если каркас хочет сказать что-то более конкретное. */
  title?: string
}

type State = {
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    // В консоль — чтобы ошибку было видно при разборе; в интерфейс
    // технические подробности не выносим.
    console.error('Ошибка отрисовки:', error, info.componentStack)
  }

  private handleReload = () => {
    this.setState({ error: null })
  }

  override render() {
    const { error } = this.state
    if (!error) return this.props.children

    const title = this.props.title ?? 'Что-то пошло не так'

    return (
      <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-4 text-center">
        <p className="text-5xl" aria-hidden="true">
          ☕
        </p>
        <h1 className="mt-4 text-2xl font-semibold text-stone-900">{title}</h1>
        <p className="mt-2 text-stone-600">
          Страница не смогла отобразиться. Попробуйте обновить её или вернитесь в меню.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={this.handleReload}
            className="rounded-lg bg-amber-600 px-4 py-2 font-medium text-white transition hover:bg-amber-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
          >
            Попробовать снова
          </button>
          <a
            href="/"
            className="rounded-lg border border-stone-300 px-4 py-2 font-medium text-stone-700 transition hover:bg-stone-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-stone-400 focus-visible:ring-offset-2"
          >
            На главную
          </a>
        </div>

        <p className="mt-8 text-xs text-stone-400">{SITE.name}</p>
      </div>
    )
  }
}
