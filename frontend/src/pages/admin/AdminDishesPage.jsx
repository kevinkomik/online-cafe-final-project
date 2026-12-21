import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { adminApi, menuApi, extractErrorMessage, extractFieldErrors } from '../../api/client'
import { useToast } from '../../context/ToastContext'
import Modal from '../../components/Modal'
import ConfirmDialog from '../../components/ConfirmDialog'
import DishImage from '../../components/DishImage'
import EmptyState from '../../components/EmptyState'
import ErrorState from '../../components/ErrorState'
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

const EMPTY_FORM = {
  name: '',
  description: '',
  price: '',
  category: '',
  is_available: true,
  image: null,
}

function DishFormModal({ open, onClose, dish, categories, onSaved }) {
  const { success, error: toastError } = useToast()
  const [form, setForm] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [preview, setPreview] = useState(null)
  const [saving, setSaving] = useState(false)
  const fileInputRef = useRef(null)
  const previewUrlRef = useRef(null)

  const resetPreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
    setPreview(null)
  }, [])

  useEffect(() => {
    if (!open) return
    setErrors({})
    if (dish) {
      setForm({
        name: dish.name ?? '',
        description: dish.description ?? '',
        price: dish.price != null ? String(dish.price) : '',
        category: dish.category != null ? String(dish.category) : '',
        is_available: dish.is_available !== false,
        image: null,
      })
    } else {
      setForm(EMPTY_FORM)
    }
    resetPreview()
    if (fileInputRef.current) fileInputRef.current.value = ''
  }, [open, dish, resetPreview])

  useEffect(() => () => resetPreview(), [resetPreview])

  const handleFile = (event) => {
    const file = event.target.files?.[0] ?? null
    resetPreview()
    setForm((prev) => ({ ...prev, image: file }))
    if (file) {
      const url = URL.createObjectURL(file)
      previewUrlRef.current = url
      setPreview(url)
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (saving) return
    const validation = {}
    if (!form.name.trim()) validation.name = 'Укажите название блюда'
    if (!form.category) validation.category = 'Выберите категорию'
    if (!form.price || !(Number(form.price) >= 0)) validation.price = 'Укажите корректную цену'
    if (Object.keys(validation).length) {
      setErrors(validation)
      return
    }

    const payload = new FormData()
    payload.append('name', form.name.trim())
    payload.append('description', form.description.trim())
    payload.append('price', Number(form.price))
    payload.append('category', form.category)
    payload.append('is_available', form.is_available ? 'true' : 'false')
    if (form.image) payload.append('image', form.image)

    setSaving(true)
    setErrors({})
    try {
      if (dish) await adminApi.updateDish(dish.id, payload)
      else await adminApi.createDish(payload)
      success(dish ? 'Блюдо обновлено' : 'Блюдо добавлено в меню')
      onSaved?.()
      onClose?.()
    } catch (error) {
      const fieldErrors = extractFieldErrors(error)
      const mapped = {}
      ;['name', 'description', 'price', 'category', 'image'].forEach((field) => {
        if (fieldErrors[field]) mapped[field] = String(fieldErrors[field])
      })
      setErrors(mapped)
      if (Object.keys(mapped).length === 0) {
        toastError(extractErrorMessage(error, 'Не удалось сохранить блюдо'))
      }
    } finally {
      setSaving(false)
    }
  }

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
      <form id="dish-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="dish-name" className="label">
              Название
            </label>
            <input
              id="dish-name"
              type="text"
              value={form.name}
              onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
              placeholder="Латте"
              aria-invalid={Boolean(errors.name)}
              className={`input ${errors.name ? 'border-danger/60' : ''}`}
            />
            {errors.name && <p className="mt-1.5 text-xs font-medium text-danger">{errors.name}</p>}
          </div>

          <div>
            <label htmlFor="dish-category" className="label">
              Категория
            </label>
            <select
              id="dish-category"
              value={form.category}
              onChange={(event) => setForm((prev) => ({ ...prev, category: event.target.value }))}
              aria-invalid={Boolean(errors.category)}
              className={`input ${errors.category ? 'border-danger/60' : ''}`}
            >
              <option value="">Выберите категорию</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            {errors.category && <p className="mt-1.5 text-xs font-medium text-danger">{errors.category}</p>}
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
              value={form.price}
              onChange={(event) => setForm((prev) => ({ ...prev, price: event.target.value }))}
              placeholder="280"
              aria-invalid={Boolean(errors.price)}
              className={`input ${errors.price ? 'border-danger/60' : ''}`}
            />
            {errors.price && <p className="mt-1.5 text-xs font-medium text-danger">{errors.price}</p>}
          </div>

          <div className="flex items-end pb-1">
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3">
              <input
                type="checkbox"
                checked={form.is_available}
                onChange={(event) => setForm((prev) => ({ ...prev, is_available: event.target.checked }))}
                className="h-4 w-4 accent-[#D2552B]"
              />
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
            value={form.description}
            onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
            placeholder="Нежный кофе на основе эспрессо с молоком"
            className="input resize-none"
          />
          {errors.description && <p className="mt-1.5 text-xs font-medium text-danger">{errors.description}</p>}
        </div>

        <div>
          <span className="label">Фото блюда</span>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="h-24 w-32 shrink-0 overflow-hidden rounded-xl border border-line bg-cream">
              {preview || dish?.image ? (
                <img
                  src={preview || dish.image}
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
                    setForm((prev) => ({ ...prev, image: null }))
                    if (fileInputRef.current) fileInputRef.current.value = ''
                  }}
                  className="mt-1 text-xs font-medium text-danger hover:underline"
                >
                  Убрать новое фото
                </button>
              )}
              {errors.image && <p className="mt-1.5 text-xs font-medium text-danger">{errors.image}</p>}
            </div>
          </div>
        </div>
      </form>
    </Modal>
  )
}

export default function AdminDishesPage() {
  const { success, error: toastError } = useToast()
  const [dishes, setDishes] = useState([])
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryKey, setRetryKey] = useState(0)
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [modalOpen, setModalOpen] = useState(false)
  const [editingDish, setEditingDish] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [togglingId, setTogglingId] = useState(null)

  const load = useCallback(() => {
    setLoading(true)
    setError('')
    Promise.all([
      adminApi.dishes(),
      menuApi.categories().catch(() => []),
    ])
      .then(([dishList, categoryList]) => {
        setDishes(dishList)
        setCategories(categoryList)
      })
      .catch((err) => setError(extractErrorMessage(err, 'Не удалось загрузить блюда.')))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    load()
  }, [load, retryKey])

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

  const handleToggleAvailability = async (dish) => {
    setTogglingId(dish.id)
    try {
      const payload = new FormData()
      payload.append('is_available', dish.is_available ? 'false' : 'true')
      const updated = await adminApi.updateDish(dish.id, payload)
      const nextAvailable = updated?.is_available ?? !dish.is_available
      setDishes((prev) =>
        prev.map((item) => (item.id === dish.id ? { ...item, is_available: nextAvailable } : item)),
      )
      success(nextAvailable ? 'Блюдо снова в наличии' : 'Блюдо скрыто из меню')
    } catch (err) {
      toastError(extractErrorMessage(err, 'Не удалось изменить наличие'))
    } finally {
      setTogglingId(null)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await adminApi.deleteDish(deleteTarget.id)
      setDishes((prev) => prev.filter((item) => item.id !== deleteTarget.id))
      success('Блюдо удалено')
      setDeleteTarget(null)
    } catch (err) {
      toastError(extractErrorMessage(err, 'Не удалось удалить блюдо'))
    } finally {
      setDeleting(false)
    }
  }

  const openCreate = () => {
    setEditingDish(null)
    setModalOpen(true)
  }

  const openEdit = (dish) => {
    setEditingDish(dish)
    setModalOpen(true)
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
              value={search}
              onChange={(event) => setSearch(event.target.value)}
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
            onChange={(event) => setCategoryFilter(event.target.value)}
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
      </div>

      {loading ? (
        <RowSkeleton columns={6} rows={7} />
      ) : error ? (
        <ErrorState description={error} onRetry={() => setRetryKey((key) => key + 1)} />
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
                onClick={() => {
                  setSearch('')
                  setCategoryFilter('all')
                }}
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
        onSaved={load}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Удалить блюдо?"
        description={`«${deleteTarget?.name ?? ''}» будет удалено из меню без возможности восстановления.`}
        confirmLabel="Удалить"
      />
    </div>
  )
}
