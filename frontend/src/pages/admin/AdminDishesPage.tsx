import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { useSearchParams } from 'react-router'
import { useForm } from 'react-hook-form'
import { useMutation, useQuery } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from '../../lib/zod'
import { extractErrorMessage, extractFieldErrors } from '../../api/client'
import type { ExportFilters } from '../../api/exports'
import { adminMutations, withPageCallbacks } from '../../api/mutations'
import { adminQueries, menuQueries } from '../../api/queries'
import type { Category, Dish } from '../../api/types'
import { useToast } from '../../context/ToastContext'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import Modal from '../../components/Modal'
import ConfirmDialog from '../../components/ConfirmDialog'
import DishImage from '../../components/DishImage'
import EmptyState from '../../components/EmptyState'
import ErrorState from '../../components/ErrorState'
import ExportButtons from '../../components/ExportButtons'
import { RowSkeleton } from '../../components/Skeleton'
import { formatPrice } from '../../lib/format'
import {
  DishIcon,
  EditIcon,
  ImageIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
} from '../../components/icons'

/**
 * Схема формы блюда (Ф5). Файл фото в схему не входит: File невозможно
 * провалидировать Zod-схемой, его проверяет браузер (accept="image/*") и
 * бэкенд, который вернёт ошибку поля image.
 */
const dishSchema = z.object({
  name: z.string().trim().min(1, 'Укажите название блюда'),
  description: z.string().optional(),
  price: z
    .string()
    .trim()
    .min(1, 'Укажите корректную цену')
    .refine((value) => Number(value) >= 0, 'Укажите корректную цену'),
  category: z.string().min(1, 'Выберите категорию'),
  is_available: z.boolean(),
})

type DishFormValues = z.input<typeof dishSchema>

const EMPTY_FORM: DishFormValues = {
  name: '',
  description: '',
  price: '',
  category: '',
  is_available: true,
}

interface DishFormModalProps {
  open: boolean
  onClose: () => void
  dish: Dish | null
  categories: Category[]
}

function DishFormModal({ open, onClose, dish, categories }: DishFormModalProps) {
  const { success, error: toastError } = useToast()
  const [image, setImage] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [imageError, setImageError] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const previewUrlRef = useRef<string | null>(null)

  const { register, handleSubmit, reset, setError, formState } = useForm<DishFormValues>({
    resolver: zodResolver(dishSchema),
    defaultValues: EMPTY_FORM,
  })

  const resetPreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
    setPreview(null)
  }, [])

  useEffect(() => {
    if (!open) return
    reset(
      dish
        ? {
            name: dish.name ?? '',
            description: dish.description ?? '',
            price: dish.price !== null && dish.price !== undefined ? String(dish.price) : '',
            category:
              dish.category !== null && dish.category !== undefined ? String(dish.category) : '',
            is_available: dish.is_available !== false,
          }
        : EMPTY_FORM,
    )
    setImage(null)
    setImageError('')
    resetPreview()
    if (fileInputRef.current) fileInputRef.current.value = ''
  }, [open, dish, reset, resetPreview])

  useEffect(() => () => resetPreview(), [resetPreview])

  function reportSaveError(error: Error): void {
    const fieldErrors = extractFieldErrors(error)
    let mapped = false
    ;(['name', 'description', 'price', 'category'] as const).forEach((field) => {
      const message = fieldErrors[field]
      if (!message) return
      mapped = true
      setError(field, { type: 'server', message })
    })
    if (fieldErrors.image) {
      mapped = true
      setImageError(fieldErrors.image)
    }
    if (!mapped) toastError(extractErrorMessage(error, 'Не удалось сохранить блюдо'))
  }

  const createMutation = useMutation(
    withPageCallbacks(adminMutations.createDish(), {
      onSuccess: () => {
        success('Блюдо добавлено в меню')
        onClose()
      },
      onError: (error: Error) => reportSaveError(error),
    }),
  )

  const updateMutation = useMutation(
    withPageCallbacks(adminMutations.updateDish(), {
      onSuccess: () => {
        success('Блюдо обновлено')
        onClose()
      },
      onError: (error: Error) => reportSaveError(error),
    }),
  )

  const saving = createMutation.isPending || updateMutation.isPending

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null
    resetPreview()
    setImage(file)
    setImageError('')
    if (file) {
      const url = URL.createObjectURL(file)
      previewUrlRef.current = url
      setPreview(url)
    }
  }

  const onSubmit = handleSubmit((values) => {
    const payload = new FormData()
    payload.append('name', values.name.trim())
    payload.append('description', (values.description ?? '').trim())
    payload.append('price', String(Number(values.price)))
    payload.append('category', values.category)
    payload.append('is_available', values.is_available ? 'true' : 'false')
    if (image) payload.append('image', image)

    if (dish) updateMutation.mutate({ id: dish.id, formData: payload })
    else createMutation.mutate(payload)
  })

  return (
    <Modal
      open={open}
      onClose={saving ? () => {} : onClose}
      title={dish ? 'Редактировать блюдо' : 'Добавить блюдо'}
      description={dish ? 'Изменения сразу появятся в меню на сайте.' : 'Новое блюдо появится в меню после сохранения.'}
      size="lg"
      footer={
        <>
          <button type="button" className="btn-secondary w-full sm:w-auto" onClick={onClose} disabled={saving}>
            Отмена
          </button>
          <button type="submit" form="dish-form" className="btn-primary w-full sm:w-auto" disabled={saving}>
            {saving ? 'Сохраняем…' : dish ? 'Сохранить изменения' : 'Добавить блюдо'}
          </button>
        </>
      }
    >
      <form id="dish-form" onSubmit={onSubmit} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="dish-name" className="label">
              Название
            </label>
            <input
              id="dish-name"
              type="text"
              placeholder="Латте"
              aria-invalid={Boolean(formState.errors.name)}
              className={`input ${formState.errors.name ? 'border-danger/60' : ''}`}
              {...register('name')}
            />
            {formState.errors.name && (
              <p className="mt-1.5 text-xs font-medium text-danger">{formState.errors.name.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="dish-category" className="label">
              Категория
            </label>
            <select
              id="dish-category"
              aria-invalid={Boolean(formState.errors.category)}
              className={`input ${formState.errors.category ? 'border-danger/60' : ''}`}
              {...register('category')}
            >
              <option value="">Выберите категорию</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            {formState.errors.category && (
              <p className="mt-1.5 text-xs font-medium text-danger">{formState.errors.category.message}</p>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="dish-price" className="label">
              Цена, ₽
            </label>
            <input
              id="dish-price"
              type="number"
              min="0"
              step="1"
              inputMode="decimal"
              placeholder="280"
              aria-invalid={Boolean(formState.errors.price)}
              className={`input ${formState.errors.price ? 'border-danger/60' : ''}`}
              {...register('price')}
            />
            {formState.errors.price && (
              <p className="mt-1.5 text-xs font-medium text-danger">{formState.errors.price.message}</p>
            )}
          </div>

          <div className="flex items-end pb-1">
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3">
              <input type="checkbox" className="h-4 w-4 accent-[#D2552B]" {...register('is_available')} />
              <span>
                <span className="block text-sm font-medium text-ink">В наличии</span>
                <span className="block text-xs text-muted">Блюдо можно заказать</span>
              </span>
            </label>
          </div>
        </div>

        <div>
          <label htmlFor="dish-description" className="label">
            Описание
          </label>
          <textarea
            id="dish-description"
            rows={3}
            placeholder="Нежный кофе на основе эспрессо с молоком"
            className="input resize-none"
            {...register('description')}
          />
          {formState.errors.description && (
            <p className="mt-1.5 text-xs font-medium text-danger">{formState.errors.description.message}</p>
          )}
        </div>

        <div>
          <span className="label">Фото блюда</span>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="h-24 w-32 shrink-0 overflow-hidden rounded-xl border border-line bg-cream">
              {preview || dish?.image ? (
                <img
                  src={preview ?? dish?.image ?? undefined}
                  alt="Предпросмотр фото блюда"
                  className="h-full w-full object-cover"
                  onError={(event) => {
                    event.currentTarget.style.display = 'none'
                  }}
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-muted">
                  <ImageIcon className="h-6 w-6" />
                  <span className="text-[10px]">Нет фото</span>
                </div>
              )}
            </div>
            <div className="flex-1">
              {/* Подпись обязательна (требование Ф12): без неё поле выбора
                  файла не читается ни скринридером, ни при обходе с клавиатуры */}
              <label htmlFor="dish-image" className="mb-1.5 block text-xs font-medium text-ink">
                Фотография блюда
              </label>
              <input
                ref={fileInputRef}
                id="dish-image"
                type="file"
                accept="image/*"
                onChange={handleFile}
                className="block w-full text-sm text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-cream file:px-3 file:py-2 file:text-xs file:font-semibold file:text-ink hover:file:bg-[#efe4d6]"
              />
              <p className="mt-1.5 text-xs text-muted">
                JPG, PNG или WebP. {dish ? 'Оставьте пустым, чтобы сохранить текущее фото.' : 'Можно добавить позже.'}
              </p>
              {preview && (
                <button
                  type="button"
                  onClick={() => {
                    resetPreview()
                    setImage(null)
                    if (fileInputRef.current) fileInputRef.current.value = ''
                  }}
                  className="mt-1 text-xs font-medium text-danger hover:underline"
                >
                  Убрать новое фото
                </button>
              )}
              {imageError && <p className="mt-1.5 text-xs font-medium text-danger">{imageError}</p>}
            </div>
          </div>
        </div>
      </form>
    </Modal>
  )
}

export default function AdminDishesPage() {
  const { success, error: toastError } = useToast()

  useDocumentTitle('Блюда')

  // Поиск и фильтр по категории живут в адресе (Ф6).
  const [searchParams, setSearchParams] = useSearchParams()
  const search = searchParams.get('search') ?? ''
  const categoryFilter = searchParams.get('category') ?? 'all'

  const [searchInput, setSearchInput] = useState(search)
  const committedSearch = useRef(search)

  const [modalOpen, setModalOpen] = useState(false)
  const [editingDish, setEditingDish] = useState<Dish | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Dish | null>(null)

  const dishesQuery = useQuery(adminQueries.dishes())
  const categoriesQuery = useQuery(menuQueries.categories())

  const dishes = useMemo(() => dishesQuery.data ?? [], [dishesQuery.data])
  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data])

  const error = dishesQuery.isError
    ? extractErrorMessage(dishesQuery.error, 'Не удалось загрузить блюда.')
    : ''

  // Поле поиска синхронизируется с адресом (debounce 350 мс, как раньше).
  useEffect(() => {
    if (search === committedSearch.current) return
    committedSearch.current = search
    setSearchInput(search)
  }, [search])

  useEffect(() => {
    const trimmed = searchInput.trim()
    if (trimmed === search) return undefined
    const timer = window.setTimeout(() => {
      committedSearch.current = trimmed
      const next = new URLSearchParams(searchParams)
      if (trimmed) next.set('search', trimmed)
      else next.delete('search')
      if (next.toString() !== searchParams.toString()) setSearchParams(next)
    }, 350)
    return () => window.clearTimeout(timer)
  }, [searchInput, search, searchParams, setSearchParams])

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return dishes.filter((dish) => {
      const matchesCategory =
        categoryFilter === 'all' || String(dish.category) === String(categoryFilter)
      const matchesSearch =
        !query ||
        String(dish.name ?? '').toLowerCase().includes(query) ||
        String(dish.category_name ?? '').toLowerCase().includes(query)
      return matchesCategory && matchesSearch
    })
  }, [dishes, search, categoryFilter])

  // Фильтры выгрузки (Р4): те же поиск и категория, что и у списка на экране
  const exportFilters = useMemo<ExportFilters>(() => {
    const result: ExportFilters = {}
    if (search) result.search = search
    if (categoryFilter !== 'all') result.category = categoryFilter
    return result
  }, [search, categoryFilter])

  const toggleMutation = useMutation(
    withPageCallbacks(adminMutations.toggleDishAvailability(), {
      onSuccess: (_updated, variables) => {
        success(variables.isAvailable ? 'Блюдо снова в наличии' : 'Блюдо скрыто из меню')
      },
      onError: (err: Error) => {
        toastError(extractErrorMessage(err, 'Не удалось изменить наличие'))
      },
    }),
  )

  const deleteMutation = useMutation(
    withPageCallbacks(adminMutations.deleteDish(), {
      onSuccess: () => {
        success('Блюдо удалено')
        setDeleteTarget(null)
      },
      onError: (err: Error) => {
        toastError(extractErrorMessage(err, 'Не удалось удалить блюдо'))
      },
    }),
  )

  const togglingId =
    toggleMutation.isPending && toggleMutation.variables ? toggleMutation.variables.id : null

  const handleToggleAvailability = (dish: Dish) => {
    toggleMutation.mutate({ id: dish.id, isAvailable: dish.is_available === false })
  }

  const openCreate = () => {
    setEditingDish(null)
    setModalOpen(true)
  }

  const openEdit = (dish: Dish) => {
    setEditingDish(dish)
    setModalOpen(true)
  }

  const resetFilters = () => {
    setSearchInput('')
    committedSearch.current = ''
    setSearchParams(new URLSearchParams())
  }

  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-accent">Меню</p>
          <h1 className="font-serif text-3xl text-ink">Блюда</h1>
          <p className="mt-1.5 text-sm text-muted">
            Управляйте меню: добавляйте блюда, меняйте цены и наличие.
          </p>
        </div>
        <button type="button" onClick={openCreate} className="btn-primary self-start">
          <PlusIcon className="h-4 w-4" />
          Добавить блюдо
        </button>
      </div>

      <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label htmlFor="admin-dish-search" className="label">
            Поиск
          </label>
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              id="admin-dish-search"
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Название блюда или категории"
              className="input !pl-9"
            />
          </div>
        </div>
        <div className="sm:w-56">
          <label htmlFor="admin-dish-category" className="label">
            Категория
          </label>
          <select
            id="admin-dish-category"
            value={categoryFilter}
            onChange={(event) => {
              const next = new URLSearchParams(searchParams)
              if (event.target.value === 'all') next.delete('category')
              else next.set('category', event.target.value)
              setSearchParams(next)
            }}
            className="input"
          >
            <option value="all">Все категории</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>
        {/* Выгрузка (Р4) идёт по тем же фильтрам, что и список на экране */}
        <div className="sm:pb-2">
          <ExportButtons report="dishes" label="Блюда" filters={exportFilters} />
        </div>
      </div>

      {dishesQuery.isLoading ? (
        <RowSkeleton columns={6} rows={7} />
      ) : error ? (
        <ErrorState description={error} onRetry={() => void dishesQuery.refetch()} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<DishIcon className="h-7 w-7" />}
          title={dishes.length === 0 ? 'В меню пока нет блюд' : 'Ничего не найдено'}
          description={
            dishes.length === 0
              ? 'Добавьте первое блюдо — оно сразу появится на сайте.'
              : 'Попробуйте изменить поиск или выбрать другую категорию.'
          }
          actionLabel={dishes.length === 0 ? 'Добавить блюдо' : undefined}
          onAction={openCreate}
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[54rem] text-sm">
              <thead>
                <tr className="border-b border-line bg-cream/60 text-left text-xs uppercase tracking-wide text-muted">
                  <th scope="col" className="px-4 py-3 font-semibold">Блюдо</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Категория</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Цена</th>
                  <th scope="col" className="px-4 py-3 text-center font-semibold">В наличии</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((dish) => (
                  <tr key={dish.id} className="transition-colors hover:bg-cream/30">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <DishImage
                          dish={dish}
                          className="h-12 w-12 shrink-0 rounded-lg border border-line"
                        />
                        <div className="min-w-0">
                          <p className="font-medium text-ink">{dish.name}</p>
                          {dish.description && (
                            <p className="max-w-xs truncate text-xs text-muted">{dish.description}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-muted">{dish.category_name || '—'}</td>
                    <td className="px-4 py-3 text-right font-semibold text-ink">{formatPrice(dish.price)}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-center">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={dish.is_available !== false}
                          aria-label={`Наличие блюда «${dish.name}»`}
                          onClick={() => handleToggleAvailability(dish)}
                          disabled={togglingId === dish.id}
                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                            dish.is_available !== false ? 'bg-success' : 'bg-line'
                          } disabled:opacity-60`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                              dish.is_available !== false ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(dish)}
                          className="rounded-lg p-2 text-muted transition-colors hover:bg-cream hover:text-accent"
                          aria-label={`Редактировать «${dish.name}»`}
                        >
                          <EditIcon className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(dish)}
                          className="rounded-lg p-2 text-muted transition-colors hover:bg-danger/5 hover:text-danger"
                          aria-label={`Удалить «${dish.name}»`}
                        >
                          <TrashIcon className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-line bg-cream/40 px-4 py-3 text-xs text-muted">
            <span>
              Показано {filtered.length} из {dishes.length}
            </span>
            {(search || categoryFilter !== 'all') && (
              <button
                type="button"
                onClick={resetFilters}
                className="font-medium text-accent hover:underline"
              >
                Сбросить фильтры
              </button>
            )}
          </div>
        </div>
      )}

      <DishFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        dish={editingDish}
        categories={categories}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id)
        }}
        loading={deleteMutation.isPending}
        title="Удалить блюдо?"
        description={`«${deleteTarget?.name ?? ''}» будет удалено из меню без возможности восстановления.`}
        confirmLabel="Удалить"
      />
    </div>
  )
}
