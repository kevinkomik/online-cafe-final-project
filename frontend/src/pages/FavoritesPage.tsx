import { useCallback } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import DishCard from '../components/DishCard'
import type { DishCardDish } from '../components/DishCard'
import EmptyState from '../components/EmptyState'
import ErrorState from '../components/ErrorState'
import PageHeader from '../components/PageHeader'
import { DishGridSkeleton } from '../components/Skeleton'
import { StarIcon } from '../components/icons'
import { extractErrorMessage } from '../api/client'
import { favoriteQueries } from '../api/queries'
import { useCart } from '../context/CartContext'
import { useToast } from '../context/ToastContext'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { pluralRu } from '../lib/format'

/**
 * Избранные блюда (М3).
 *
 * Список переиспользует карточку каталога: у неё уже есть и картинка, и цена,
 * и кнопка «В избранное». Убирать блюдо можно этой же кнопкой — её мутация
 * оптимистично убирает запись из кэша списка избранного, поэтому карточка
 * исчезает сразу, не дожидаясь ответа сервера.
 *
 * Маршрут закрыт ProtectedRoute (см. App.tsx): избранное привязано к аккаунту,
 * и без токена сервер отвечает 403.
 */
export default function FavoritesPage() {
  const { addItem } = useCart()
  const { success } = useToast()
  const favoritesQuery = useQuery(favoriteQueries.list())

  useDocumentTitle('Избранное')

  const dishes = favoritesQuery.data ?? []

  const handleAdd = useCallback(
    (dish: DishCardDish) => {
      addItem(dish, 1)
      success(`«${dish.name}» в корзине`)
    },
    [addItem, success],
  )

  return (
    <div className="container-page py-8 sm:py-10">
      <PageHeader
        eyebrow="Личный кабинет"
        title="Избранное"
        description={
          dishes.length > 0
            ? `${dishes.length} ${pluralRu(dishes.length, 'блюдо', 'блюда', 'блюд')} в вашем списке. Убрать блюдо можно звёздочкой на карточке.`
            : 'Блюда, которые вы отметили звёздочкой, собираются здесь — чтобы быстро найти их и заказать снова.'
        }
      />

      {favoritesQuery.isLoading ? (
        <DishGridSkeleton count={4} />
      ) : favoritesQuery.isError ? (
        <ErrorState
          title="Не удалось загрузить избранное"
          description={extractErrorMessage(
            favoritesQuery.error,
            'Проверьте соединение и попробуйте ещё раз.',
          )}
          onRetry={() => void favoritesQuery.refetch()}
        />
      ) : dishes.length === 0 ? (
        <EmptyState
          icon={<StarIcon className="h-6 w-6" filled={false} />}
          title="В избранном пока пусто"
          description="Отметьте звёздочкой блюда, которые хотите заказать позже: они появятся здесь, и их не придётся искать в меню заново."
          actionLabel="Перейти в меню"
          actionTo="/"
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {dishes.map((dish, index) => (
              <DishCard key={dish.id} dish={dish} index={index} onAdd={handleAdd} />
            ))}
          </div>
          <div className="mt-8 text-center">
            <Link to="/" className="btn-secondary">
              Перейти в меню
            </Link>
          </div>
        </>
      )}
    </div>
  )
}
