import { Navigate, Outlet, RouterProvider, createBrowserRouter } from 'react-router'
import type { LoaderFunctionArgs, RouteObject } from 'react-router'
import Layout from './components/Layout'
import AdminLayout from './components/AdminLayout'
import { ErrorBoundary } from './components/ErrorBoundary'
import ScrollToTop from './components/ScrollToTop'
import { AdminRoute, ProtectedRoute } from './components/RoutesGuards'
import AuthPage from './pages/AuthPage'
import MenuPage from './pages/MenuPage'
import DishPage from './pages/DishPage'
import CartPage from './pages/CartPage'
import CheckoutPage from './pages/CheckoutPage'
import OrdersPage from './pages/OrdersPage'
import OrderDetailPage from './pages/OrderDetailPage'
import FavoritesPage from './pages/FavoritesPage'
import NotificationsPage from './pages/NotificationsPage'
import NotFoundPage from './pages/NotFoundPage'
import AdminStatsPage from './pages/admin/AdminStatsPage'
import AdminDishesPage from './pages/admin/AdminDishesPage'
import AdminCategoriesPage from './pages/admin/AdminCategoriesPage'
import AdminOrdersPage from './pages/admin/AdminOrdersPage'
import AdminReviewsPage from './pages/admin/AdminReviewsPage'
import AdminPromoCodesPage from './pages/admin/AdminPromoCodesPage'
import { queryClient } from './api/queryClient'
import { authQueries, favoriteQueries, menuQueries, notificationQueries, orderQueries } from './api/queries'
import { parseMenuFilters, toDishFilters } from './lib/menuFilters'

/**
 * Маршруты приложения в режиме данных React Router (Ф3).
 *
 * Данные грузятся загрузчиками маршрута: `queryClient.ensureQueryData` наполняет
 * кэш TanStack Query теми же ключами, что используют страницы (Ф4), поэтому
 * компонент сразу получает данные и не делает второй запрос.
 *
 * `throwOnError: false` у запросов важен и здесь, и на страницах: сбой сети
 * должен показать ErrorState с кнопкой «Повторить» (как было до перехода на
 * React Query), а не уронить маршрут в errorElement.
 */

/** Безопасно разбирает :id из адреса — «abc» не должен уходить в API. */
function parseRouteId(value: string | undefined): number | null {
  const id = Number(value)
  return Number.isInteger(id) && id > 0 ? id : null
}

/**
 * Прогревает кэш и в любом случае пропускает маршрут дальше.
 *
 * Принимает **уже вызванный** промис, а не опции запроса. Так типы выводятся
 * правильно: `queryClient.ensureQueryData` получает настоящий объект из
 * `queries.ts`. Если обернуть вызов в функцию с параметром-дженериком, типы
 * не сходятся — у `queryOptions` ключ помечен брендом, и он не подставляется
 * в неразрешённый `QueryKey`.
 *
 * Сбой сети не должен ронять маршрут в `errorElement`: страница покажет свой
 * ErrorState с кнопкой «Повторить», как было до перехода на React Query.
 */
async function prefetch(request: Promise<unknown>): Promise<null> {
  try {
    await request
  } catch {
    // ошибку покажет страница
  }
  return null
}

async function menuLoader({ request }: LoaderFunctionArgs): Promise<null> {
  const url = new URL(request.url)
  const filters = toDishFilters(parseMenuFilters(url.searchParams))
  await Promise.all([
    prefetch(queryClient.ensureQueryData(menuQueries.dishesPage(filters))),
    prefetch(queryClient.ensureQueryData(menuQueries.categories())),
    prefetch(queryClient.ensureQueryData(menuQueries.dishes())),
  ])
  return null
}

async function dishLoader({ params }: LoaderFunctionArgs): Promise<null> {
  const id = parseRouteId(params.id)
  if (!id) return null
  await prefetch(queryClient.ensureQueryData(menuQueries.dish(id)))
  return null
}

async function meLoader(): Promise<null> {
  await prefetch(queryClient.ensureQueryData(authQueries.me()))
  return null
}

async function ordersLoader(): Promise<null> {
  await prefetch(queryClient.ensureQueryData(orderQueries.my()))
  return null
}

async function orderDetailLoader({ params }: LoaderFunctionArgs): Promise<null> {
  const id = parseRouteId(params.id)
  if (!id) return null
  await prefetch(queryClient.ensureQueryData(orderQueries.detail(id)))
  return null
}

/**
 * Избранное и уведомления (М3) прогреваются теми же ключами, что и страницы,
 * поэтому список показывается сразу, без второго запроса. Счётчик непрочитанных
 * сюда не входит: он опрашивается из шапки и живёт по своему расписанию.
 */
async function favoritesLoader(): Promise<null> {
  await prefetch(queryClient.ensureQueryData(favoriteQueries.list()))
  return null
}

async function notificationsLoader(): Promise<null> {
  await prefetch(queryClient.ensureQueryData(notificationQueries.list()))
  return null
}

function RootRoute() {
  return (
    <>
      <ScrollToTop />
      {/*
        Граница ошибок (Ф10) стоит на уровне каркаса: ошибка отрисовки
        внутри любой страницы показывает сообщение и ссылку на главную,
        а не роняет всё приложение в белый экран. Каркас и шапка при этом
        остаются на месте — пользователю есть куда нажать.
      */}
      <ErrorBoundary>
        <Outlet />
      </ErrorBoundary>
    </>
  )
}

const routes: RouteObject[] = [
  {
    Component: RootRoute,
    children: [
      {
        path: '/',
        Component: Layout,
        children: [
          { index: true, Component: MenuPage, loader: menuLoader },
          { path: 'dish/:id', Component: DishPage, loader: dishLoader },
          { path: 'cart', Component: CartPage },
          {
            path: 'checkout',
            element: (
              <ProtectedRoute>
                <CheckoutPage />
              </ProtectedRoute>
            ),
          },
          {
            path: 'orders',
            element: (
              <ProtectedRoute>
                <OrdersPage />
              </ProtectedRoute>
            ),
            loader: ordersLoader,
          },
          {
            path: 'orders/:id',
            element: (
              <ProtectedRoute>
                <OrderDetailPage />
              </ProtectedRoute>
            ),
            loader: orderDetailLoader,
          },
          {
            path: 'favorites',
            element: (
              <ProtectedRoute>
                <FavoritesPage />
              </ProtectedRoute>
            ),
            loader: favoritesLoader,
          },
          {
            path: 'notifications',
            element: (
              <ProtectedRoute>
                <NotificationsPage />
              </ProtectedRoute>
            ),
            loader: notificationsLoader,
          },
          { path: '*', Component: NotFoundPage },
        ],
      },
      { path: '/login', element: <AuthPage mode="login" />, loader: meLoader },
      { path: '/register', element: <AuthPage mode="register" />, loader: meLoader },
      {
        path: '/admin',
        element: (
          <AdminRoute>
            <AdminLayout />
          </AdminRoute>
        ),
        children: [
          { index: true, element: <Navigate to="/admin/stats" replace /> },
          { path: 'stats', Component: AdminStatsPage },
          { path: 'dishes', Component: AdminDishesPage },
          { path: 'categories', Component: AdminCategoriesPage },
          { path: 'orders', Component: AdminOrdersPage },
          { path: 'reviews', Component: AdminReviewsPage },
          { path: 'promo-codes', Component: AdminPromoCodesPage },
          { path: '*', element: <Navigate to="/admin/stats" replace /> },
        ],
      },
    ],
  },
]

export const router = createBrowserRouter(routes)

export default function App() {
  return <RouterProvider router={router} />
}
