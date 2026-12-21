import { Link } from 'react-router'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { CoffeeCupIcon } from '../components/icons'

export default function NotFoundPage() {
  useDocumentTitle('Страница не найдена')

  return (
    <div className="container-page flex min-h-[60vh] flex-col items-center justify-center py-16 text-center">
      <span className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-accent/10 text-accent">
        <CoffeeCupIcon className="h-9 w-9" />
      </span>
      <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-accent">Ошибка 404</p>
      <h1 className="font-serif text-4xl text-ink sm:text-5xl">Такой страницы нет</h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
        Возможно, ссылка устарела или в адресе опечатка. Зато у нас всегда есть кофе — возвращайтесь в меню.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <Link to="/" className="btn-primary">
          В меню
        </Link>
        <Link to="/orders" className="btn-secondary">
          Мои заказы
        </Link>
      </div>
    </div>
  )
}
