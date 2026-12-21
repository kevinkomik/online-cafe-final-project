import { useEffect, useState } from 'react'
import type { ComponentType } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import {
  CategoryIcon,
  ChartIcon,
  CoffeeCupIcon,
  DishIcon,
  HomeIcon,
  LogoutIcon,
  MenuIcon,
  ReceiptIcon,
  ReviewIcon,
  TagIcon,
} from './icons'
import type { IconProps } from './icons'
import { SITE } from '../lib/site'

interface AdminNavItem {
  to: string
  label: string
  icon: ComponentType<IconProps>
}

const ADMIN_NAV: AdminNavItem[] = [
  { to: '/admin/stats', label: 'Статистика', icon: ChartIcon },
  { to: '/admin/dishes', label: 'Блюда', icon: DishIcon },
  { to: '/admin/categories', label: 'Категории', icon: CategoryIcon },
  { to: '/admin/orders', label: 'Заказы', icon: ReceiptIcon },
  { to: '/admin/reviews', label: 'Отзывы', icon: ReviewIcon },
  { to: '/admin/promo-codes', label: 'Промокоды', icon: TagIcon },
]

const PAGE_TITLES: Record<string, string> = {
  '/admin/stats': 'Статистика',
  '/admin/dishes': 'Блюда',
  '/admin/categories': 'Категории',
  '/admin/orders': 'Заказы',
  '/admin/reviews': 'Отзывы',
}

interface SidebarContentProps {
  onNavigate?: () => void
}

function SidebarContent({ onNavigate }: SidebarContentProps) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const { success } = useToast()

  return (
    <div className="flex h-full flex-col bg-[#241C16] text-[#f3eadf]">
      <div className="flex h-[4.5rem] items-center gap-2.5 border-b border-white/10 px-5">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-cream">
          <CoffeeCupIcon className="h-5 w-5" />
        </span>
        <div className="leading-tight">
          <p className="font-serif text-base font-semibold text-white">{SITE.name}</p>
          <p className="text-[10px] uppercase tracking-[0.2em] text-white/50">админ-панель</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 p-3" aria-label="Навигация администратора">
        {ADMIN_NAV.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            onClick={onNavigate}
            className={({ isActive }) =>
              `group flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                isActive
                  ? 'bg-accent text-white shadow-sm'
                  : 'text-white/65 hover:bg-white/5 hover:text-white'
              }`
            }
          >
            <Icon className="h-5 w-5 shrink-0" />
            {label}
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-white/10 p-3">
        <Link
          to="/"
          className="mb-2 flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-white/65 transition-colors hover:bg-white/5 hover:text-white"
        >
          <HomeIcon className="h-5 w-5" />
          На сайт
        </Link>
        <div className="rounded-xl bg-white/5 px-3.5 py-3">
          <p className="truncate text-sm font-semibold text-white">{user?.full_name || 'Администратор'}</p>
          <p className="truncate text-xs text-white/50">{user?.email}</p>
          <button
            type="button"
            onClick={() => {
              logout()
              success('Вы вышли из аккаунта')
              void navigate('/')
            }}
            className="mt-2.5 flex items-center gap-2 text-xs font-semibold text-[#e9b872] transition-colors hover:text-[#f3d5a3]"
          >
            <LogoutIcon className="h-4 w-4" />
            Выйти
          </button>
        </div>
      </div>
    </div>
  )
}

export default function AdminLayout() {
  const { user } = useAuth()
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!mobileOpen) return undefined
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      document.removeEventListener('keydown', onKey)
    }
  }, [mobileOpen])

  const title = PAGE_TITLES[location.pathname] ?? 'Админ-панель'

  return (
    <div className="min-h-screen bg-[#f7f1e8]">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 lg:block">
        <SidebarContent />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]" onClick={() => setMobileOpen(false)} />
          <div className="animate-drawer-in absolute inset-y-0 left-0 w-72 shadow-2xl">
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </div>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-line bg-white/85 px-4 backdrop-blur-lg sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-xl border border-line bg-surface p-2 text-ink lg:hidden"
              aria-label="Открыть меню администратора"
            >
              <MenuIcon className="h-5 w-5" />
            </button>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">Панель управления</p>
              <h1 className="font-serif text-lg font-semibold leading-tight text-ink">{title}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Link to="/" className="btn-secondary hidden !px-3 !py-2 text-xs sm:inline-flex">
              <HomeIcon className="h-4 w-4" />
              На сайт
            </Link>
            <div className="flex items-center gap-2 rounded-xl border border-line bg-surface px-2.5 py-1.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-cream text-xs font-bold uppercase text-accent-dark">
                {(user?.full_name || user?.email || 'A').trim().charAt(0)}
              </span>
              <div className="hidden leading-tight sm:block">
                <p className="max-w-[10rem] truncate text-xs font-semibold text-ink">{user?.full_name || 'Админ'}</p>
                <p className="max-w-[10rem] truncate text-[10px] text-muted">{user?.email}</p>
              </div>
            </div>
          </div>
        </header>

        <main className="px-4 py-6 sm:px-6 sm:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
