import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { useToast } from '../context/ToastContext'
import { notificationQueries } from '../api/queries'
import {
  CartIcon,
  ChevronDownIcon,
  CloseIcon,
  CoffeeCupIcon,
  LogoutIcon,
  MenuIcon,
  ChartIcon,
  StarIcon,
  UserIcon,
  MapPinIcon,
  PhoneIcon,
  ClockIcon,
} from './icons'
import { SITE } from '../lib/site'
import type { User } from '../api/types'

export function BrandMark({ className = '' }: { className?: string }) {
  return (
    <Link
      to="/"
      className={`group flex items-center gap-2.5 ${className}`}
      aria-label={`${SITE.name} — на главную`}
    >
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-cream shadow-sm transition-transform duration-300 group-hover:-rotate-6">
        <CoffeeCupIcon className="h-6 w-6" />
      </span>
      <span className="leading-tight">
        <span className="block font-serif text-lg font-semibold tracking-tight text-ink">
          {SITE.name}
        </span>
        <span className="block text-[10px] font-medium uppercase tracking-[0.22em] text-muted">
          онлайн-кафе
        </span>
      </span>
    </Link>
  )
}

/**
 * Период опроса счётчика непрочитанных уведомлений (М3).
 *
 * 30 секунд — требование модуля. Адрес /notifications/unread-count/ для этого
 * и сделан лёгким: один COUNT на сервере вместо сериализации всей ленты.
 */
const UNREAD_POLL_MS = 30_000

/** Колокольчик. В общем наборе иконок его нет, поэтому локально. */
function BellIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M6.5 10a5.5 5.5 0 0 1 11 0c0 4 1.5 5.5 1.5 5.5H5S6.5 14 6.5 10Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M10 18.5a2 2 0 0 0 4 0" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  )
}

interface NavItem {
  to: string
  label: string
  end?: boolean
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Меню', end: true },
  { to: '/#about', label: 'О нас' },
  { to: '/orders', label: 'Заказы' },
]

interface UserMenuProps {
  user: User
  logout: () => void
  isAdmin: boolean
}

function UserMenu({ user, logout, isAdmin }: UserMenuProps) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const { success } = useToast()

  useEffect(() => {
    if (!open) return undefined
    const onDocClick = (event: MouseEvent) => {
      if (ref.current && event.target instanceof Node && !ref.current.contains(event.target)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const handleLogout = () => {
    setOpen(false)
    logout()
    success('Вы вышли из аккаунта')
    void navigate('/')
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex items-center gap-2 rounded-xl border border-line bg-surface/70 py-1.5 pl-1.5 pr-2.5 text-sm font-medium text-ink transition-colors hover:border-accent/30 hover:bg-surface"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-cream text-xs font-bold uppercase text-accent-dark">
          {(user.full_name || user.email || '?').trim().charAt(0)}
        </span>
        <span className="hidden max-w-[9rem] truncate sm:inline">{user.full_name || user.email}</span>
        <ChevronDownIcon className={`h-4 w-4 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div
          role="menu"
          className="animate-fade-up absolute right-0 top-[calc(100%+8px)] w-56 overflow-hidden rounded-2xl border border-line bg-surface p-1.5 shadow-[0_20px_50px_-20px_rgba(36,28,22,0.35)]"
        >
          <div className="border-b border-line px-3 py-2.5">
            <p className="truncate text-sm font-semibold text-ink">{user.full_name || 'Гость'}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          {isAdmin && (
            <Link
              to="/admin/stats"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-ink transition-colors hover:bg-cream"
            >
              <ChartIcon className="h-4 w-4 text-accent" />
              Админ-панель
            </Link>
          )}
          <Link
            to="/orders"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-ink transition-colors hover:bg-cream"
          >
            <UserIcon className="h-4 w-4 text-muted" />
            Мои заказы
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={handleLogout}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-danger transition-colors hover:bg-danger/5"
          >
            <LogoutIcon className="h-4 w-4" />
            Выйти
          </button>
        </div>
      )}
    </div>
  )
}

interface MobileDrawerProps {
  open: boolean
  onClose: () => void
}

function MobileDrawer({ open, onClose }: MobileDrawerProps) {
  const { user, isAdmin, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  useEffect(() => {
    onClose()
  }, [location.pathname, onClose])

  useEffect(() => {
    if (!open) return undefined
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      document.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  return (
    <div className={`fixed inset-0 z-[80] lg:hidden ${open ? '' : 'pointer-events-none'}`} aria-hidden={!open}>
      <div
        className={`absolute inset-0 bg-ink/40 backdrop-blur-[2px] transition-opacity duration-300 ${open ? 'opacity-100' : 'opacity-0'}`}
        onClick={onClose}
      />
      <div
        className={`absolute right-0 top-0 flex h-full w-[85%] max-w-sm flex-col bg-cream shadow-2xl transition-transform duration-300 ${open ? 'translate-x-0' : 'translate-x-full'}`}
        role="dialog"
        aria-modal="true"
        aria-label="Меню навигации"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <BrandMark />
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-muted hover:bg-ink/5 hover:text-ink"
            aria-label="Закрыть меню"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>
        <nav className="flex flex-col gap-1 p-4">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="rounded-xl px-4 py-3 text-base font-medium text-ink transition-colors hover:bg-surface"
            >
              {item.label}
            </Link>
          ))}
          {isAdmin && (
            <Link to="/admin/stats" className="rounded-xl px-4 py-3 text-base font-medium text-accent transition-colors hover:bg-surface">
              Админ-панель
            </Link>
          )}
        </nav>
        <div className="mt-auto border-t border-line px-4 py-3 text-xs leading-relaxed text-muted">
          <p className="font-medium text-ink">{SITE.address}</p>
          <p>{SITE.addressNote}</p>
          <p className="mt-1">Ежедневно {SITE.hours}</p>
          <a href={`tel:${SITE.phoneHref}`} className="mt-1 inline-block font-semibold text-accent">
            {SITE.phone}
          </a>
        </div>
        <div className="border-t border-line p-4">
          {user ? (
            <div className="space-y-3">
              <div className="rounded-xl bg-surface p-3">
                <p className="truncate text-sm font-semibold text-ink">{user.full_name || 'Гость'}</p>
                <p className="truncate text-xs text-muted">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  logout()
                  onClose()
                  void navigate('/')
                }}
                className="btn-secondary w-full"
              >
                <LogoutIcon className="h-4 w-4" />
                Выйти
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <Link to="/login" onClick={onClose} className="btn-secondary w-full">
                Войти
              </Link>
              <Link to="/register" onClick={onClose} className="btn-primary w-full">
                Регистрация
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function Footer() {
  return (
    <footer className="mt-20 border-t border-line bg-[#f6eee3]">
      <div className="container-page py-12">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <BrandMark />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted">
              {SITE.tagline} {SITE.description}
            </p>
          </div>
          <div>
            <h3 className="mb-3 font-serif text-base font-semibold text-ink">Мы работаем</h3>
            <ul className="space-y-2 text-sm text-muted">
              <li className="flex items-center justify-between gap-3">
                <span>Ежедневно</span>
                <span className="font-medium text-ink">{SITE.hours}</span>
              </li>
              <li className="flex items-center justify-between gap-3">
                <span>Кухня</span>
                <span className="font-medium text-ink">{SITE.kitchenUntil}</span>
              </li>
            </ul>
          </div>
          <div>
            <h3 className="mb-3 font-serif text-base font-semibold text-ink">Где нас найти</h3>
            <address className="space-y-2 text-sm not-italic text-muted">
              <p className="text-ink">{SITE.address}</p>
              <p>{SITE.addressNote}</p>
              <p>
                <a href={`tel:${SITE.phoneHref}`} className="link">
                  {SITE.phone}
                </a>
              </p>
            </address>
          </div>
          <div>
            <h3 className="mb-3 font-serif text-base font-semibold text-ink">Доставка</h3>
            <ul className="space-y-2 text-sm text-muted">
              <li>По центру — 30–40 минут</li>
              <li>Доставка — 199 ₽</li>
              <li>Самовывоз — бесплатно</li>
            </ul>
          </div>
        </div>
        <div className="mt-10 flex flex-col gap-3 border-t border-line pt-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 {SITE.name}. Все права защищены.</p>
          <p>Готовим вручную, без полуфабрикатов. Оплата картой и наличными.</p>
        </div>
      </div>
    </footer>
  )
}

export default function Layout() {
  const { user, isAdmin, logout } = useAuth()
  const { count } = useCart()
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()
  const closeMobile = useCallback(() => setMobileOpen(false), [])

  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  // Счётчик непрочитанных (М3). Свой дешёвый запрос: список уведомлений шапке
  // не нужен, а поллить его каждые 30 секунд было бы расточительно.
  const unreadQuery = useQuery({ ...notificationQueries.unreadCount(), enabled: Boolean(user) })
  // refetch у react-query стабилен между рендерами, поэтому эффекты ниже
  // не пересоздают таймер и слушатель на каждый рендер.
  const refetchUnread = unreadQuery.refetch
  const unreadCount = unreadQuery.data?.count ?? 0

  /*
    Счётчик обновляется сам — двумя независимыми способами.

    1. Опрос таймером. Это требование модуля, а не костыль: уведомления
       появляются не от действий самого пользователя (их создаёт сервер,
       например при смене статуса заказа), поэтому «перезапросить после своей
       мутации» тут не помогает — чужие изменения иначе были бы видны только
       после перезагрузки страницы. Адрес /notifications/unread-count/ для
       этого специально лёгкий (один COUNT, без сериализации ленты), поэтому
       30 секунд ничего не стоят. setInterval в эффекте, а не refetchInterval
       у react-query: период задан требованием и не должен зависеть от
       staleTime кэша; очистка в return обязательна — иначе после ухода со
       страницы или выхода из аккаунта таймер продолжил бы опрашивать API
       от имени уже неактуальной сессии.

    2. Возврат на вкладку (visibilitychange). Браузер душит таймеры в фоновых
       вкладках: setInterval там может срабатывать редко или не срабатывать
       вовсе. Поэтому по возвращении на вкладку запрашиваем счётчик сразу,
       не дожидаясь следующего тика. Слушатель снимается в очистке — по той же
       причине, что и таймер.
  */
  useEffect(() => {
    if (!user) return undefined
    const timer = window.setInterval(() => {
      void refetchUnread()
    }, UNREAD_POLL_MS)
    return () => window.clearInterval(timer)
  }, [user, refetchUnread])

  useEffect(() => {
    if (!user) return undefined
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void refetchUnread()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [user, refetchUnread])

  const cartLabel = count > 0 ? `Корзина, товаров: ${count}` : 'Корзина'
  const unreadLabel =
    unreadCount > 0 ? `Уведомления, непрочитанных: ${unreadCount}` : 'Уведомления'

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-50 border-b border-line/70 bg-cream/90 backdrop-blur-lg">
        <div className="hidden border-b border-line/60 bg-ink/[0.04] md:block">
          <div className="container-page flex h-9 items-center justify-between gap-4 text-[11px] font-medium text-muted">
            <div className="flex items-center gap-5">
              <span className="inline-flex items-center gap-1.5">
                <MapPinIcon className="h-3.5 w-3.5 text-accent" />
                {SITE.address} · {SITE.addressNote}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ClockIcon className="h-3.5 w-3.5 text-accent" />
                Ежедневно {SITE.hours}
              </span>
            </div>
            <a
              href={`tel:${SITE.phoneHref}`}
              className="inline-flex items-center gap-1.5 transition-colors hover:text-ink"
            >
              <PhoneIcon className="h-3.5 w-3.5 text-accent" />
              {SITE.phone}
            </a>
          </div>
        </div>
        <div className="container-page flex h-16 items-center justify-between gap-4 sm:h-[4.5rem]">
          <BrandMark />

          <nav className="hidden items-center gap-1 lg:flex" aria-label="Основная навигация">
            {NAV_ITEMS.map((item) =>
              item.to.startsWith('/#') ? (
                <Link
                  key={item.to}
                  to={item.to}
                  className="rounded-lg px-3.5 py-2 text-sm font-medium text-ink/80 transition-colors hover:bg-ink/5 hover:text-ink"
                >
                  {item.label}
                </Link>
              ) : (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                      isActive ? 'bg-ink/5 text-ink' : 'text-ink/80 hover:bg-ink/5 hover:text-ink'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ),
            )}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            {/*
              Ссылки на страницы избранного и уведомлений (М3) — только
              авторизованному: гостю обе недоступны (ProtectedRoute увёл бы его
              на вход), а лишние «мёртвые» кнопки в шапке только путают.
            */}
            {user && (
              <>
                <Link
                  to="/favorites"
                  className="rounded-xl border border-line bg-surface/70 p-2 text-ink transition-colors hover:border-accent/30 hover:bg-surface"
                  aria-label="Избранное"
                >
                  <StarIcon className="h-5 w-5" filled={false} />
                </Link>
                <Link
                  to="/notifications"
                  className="relative rounded-xl border border-line bg-surface/70 p-2 text-ink transition-colors hover:border-accent/30 hover:bg-surface"
                  aria-label={unreadLabel}
                >
                  <BellIcon className="h-5 w-5" />
                  {unreadCount > 0 && (
                    <span
                      data-testid="unread-badge"
                      className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[11px] font-bold text-white shadow-sm"
                    >
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
                </Link>
              </>
            )}

            <Link
              to="/cart"
              className="relative flex items-center gap-2 rounded-xl border border-line bg-surface/70 px-3 py-2 text-sm font-medium text-ink transition-colors hover:border-accent/30 hover:bg-surface"
              aria-label={cartLabel}
            >
              <CartIcon className="h-5 w-5" />
              <span className="hidden sm:inline">Корзина</span>
              {count > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[11px] font-bold text-white shadow-sm">
                  {count > 99 ? '99+' : count}
                </span>
              )}
            </Link>

            {user ? (
              <div className="hidden sm:block">
                <UserMenu user={user} logout={logout} isAdmin={isAdmin} />
              </div>
            ) : (
              <div className="hidden items-center gap-2 sm:flex">
                <Link to="/login" className="btn-ghost !px-3">
                  Войти
                </Link>
                <Link to="/register" className="btn-primary !px-3.5">
                  Регистрация
                </Link>
              </div>
            )}

            <button
              type="button"
              className="rounded-xl border border-line bg-surface/70 p-2 text-ink transition-colors hover:bg-surface lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Открыть меню"
              aria-expanded={mobileOpen}
            >
              <MenuIcon className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <Footer />
      <MobileDrawer open={mobileOpen} onClose={closeMobile} />
    </div>
  )
}
