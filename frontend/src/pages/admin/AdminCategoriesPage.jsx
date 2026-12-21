import { useCallback, useEffect, useState } from 'react'
import { adminApi, extractErrorMessage, extractFieldErrors } from '../../api/client'
import { useToast } from '../../context/ToastContext'
import Modal from '../../components/Modal'
import ConfirmDialog from '../../components/ConfirmDialog'
import EmptyState from '../../components/EmptyState'
import ErrorState from '../../components/ErrorState'
import { RowSkeleton } from '../../components/Skeleton'
import { pluralRu } from '../../lib/format'
import { CategoryIcon, EditIcon, PlusIcon, TrashIcon } from '../../components/icons'

function CategoryModal({ open, onClose, category, onSaved }) {
  const { success, error: toastError } = useToast()
  const [name, setName] = useState('')
  const [isActive, setIsActive] = useState(true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setName(category?.name ?? '')
    setIsActive(category?.is_active !== false)
    setError('')
  }, [open, category])

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (saving) return
    if (!name.trim()) {
      setError('Укажите название категории')
      return
    }
    setSaving(true)
    setError('')
    try {
      const payload = { name: name.trim(), is_active: isActive }
      if (category) await adminApi.updateCategory(category.id, payload)
      else await adminApi.createCategory(payload)
      success(category ? 'Категория обновлена' : 'Категория создана')
      onSaved?.()
      onClose?.()
    } catch (err) {
      const fieldErrors = extractFieldErrors(err)
      setError(fieldErrors.name ? String(fieldErrors.name) : extractErrorMessage(err, 'Не удалось сохранить категорию'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={saving ? () => {} : onClose}
      title={category ? 'Редактировать категорию' : 'Новая категория'}
      size="sm"
      footer={
        <>
          <button type="button" className="btn-secondary w-full sm:w-auto" onClick={onClose} disabled={saving}>
            Отмена
          </button>
          <button type="submit" form="category-form" className="btn-primary w-full sm:w-auto" disabled={saving}>
            {saving ? 'Сохраняем…' : 'Сохранить'}
          </button>
        </>
      }
    >
      <form id="category-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="category-name" className="label">
            Название
          </label>
          <input
            id="category-name"
            type="text"
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              setError('')
            }}
            placeholder="Например, Десерты"
            aria-invalid={Boolean(error)}
            className={`input ${error ? 'border-danger/60' : ''}`}
          />
        </div>
        <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-cream/50 px-4 py-3">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(event) => setIsActive(event.target.checked)}
            className="h-4 w-4 accent-[#D2552B]"
          />
          <span>
            <span className="block text-sm font-medium text-ink">Активна</span>
            <span className="block text-xs text-muted">Показывать категорию в меню на сайте</span>
          </span>
        </label>
        {error && (
          <p className="text-sm font-medium text-danger" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}

export default function AdminCategoriesPage() {
  const { success, error: toastError } = useToast()
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryKey, setRetryKey] = useState(0)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [togglingId, setTogglingId] = useState(null)

  const load = useCallback(() => {
    setLoading(true)
    setError('')
    adminApi
      .categories()
      .then((data) => setCategories(data))
      .catch((err) => setError(extractErrorMessage(err, 'Не удалось загрузить категории.')))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    load()
  }, [load, retryKey])

  const handleToggle = async (category) => {
    setTogglingId(category.id)
    const nextActive = category.is_active === false
    try {
      const updated = await adminApi.updateCategory(category.id, { is_active: nextActive })
      setCategories((prev) =>
        prev.map((item) =>
          item.id === category.id ? { ...item, is_active: updated?.is_active ?? nextActive } : item,
        ),
      )
      success(nextActive ? 'Категория активирована' : 'Категория скрыта')
    } catch (err) {
      toastError(extractErrorMessage(err, 'Не удалось изменить категорию'))
    } finally {
      setTogglingId(null)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await adminApi.deleteCategory(deleteTarget.id)
      setCategories((prev) => prev.filter((item) => item.id !== deleteTarget.id))
      success('Категория удалена')
      setDeleteTarget(null)
    } catch (err) {
      toastError(
        extractErrorMessage(
          err,
          'Не удалось удалить категорию. Возможно, в ней ещё есть блюда — сначала перенесите их.',
        ),
      )
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-accent">Меню</p>
          <h1 className="font-serif text-3xl text-ink">Категории</h1>
          <p className="mt-1.5 text-sm text-muted">
            Группируйте блюда по разделам, чтобы гостям было проще выбирать.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing(null)
            setModalOpen(true)
          }}
          className="btn-primary self-start"
        >
          <PlusIcon className="h-4 w-4" />
          Добавить категорию
        </button>
      </div>

      {loading ? (
        <RowSkeleton columns={4} rows={6} />
      ) : error ? (
        <ErrorState description={error} onRetry={() => setRetryKey((key) => key + 1)} />
      ) : categories.length === 0 ? (
        <EmptyState
          icon={<CategoryIcon className="h-7 w-7" />}
          title="Категорий пока нет"
          description="Создайте первую категорию — например, «Кофе» или «Десерты», и добавьте в неё блюда."
          actionLabel="Добавить категорию"
          onAction={() => {
            setEditing(null)
            setModalOpen(true)
          }}
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-sm">
              <thead>
                <tr className="border-b border-line bg-cream/60 text-left text-xs uppercase tracking-wide text-muted">
                  <th scope="col" className="px-4 py-3 font-semibold">Название</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Блюд</th>
                  <th scope="col" className="px-4 py-3 text-center font-semibold">Активна</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {categories.map((category) => (
                  <tr key={category.id} className="transition-colors hover:bg-cream/30">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-cream text-accent">
                          <CategoryIcon className="h-4 w-4" />
                        </span>
                        <span className="font-medium text-ink">{category.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-muted">
                      {typeof category.dishes_count === 'number'
                        ? `${category.dishes_count} ${pluralRu(category.dishes_count, 'блюдо', 'блюда', 'блюд')}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-center">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={category.is_active !== false}
                          aria-label={`Активность категории «${category.name}»`}
                          onClick={() => handleToggle(category)}
                          disabled={togglingId === category.id}
                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                            category.is_active !== false ? 'bg-success' : 'bg-line'
                          } disabled:opacity-60`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                              category.is_active !== false ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(category)
                            setModalOpen(true)
                          }}
                          className="rounded-lg p-2 text-muted transition-colors hover:bg-cream hover:text-accent"
                          aria-label={`Редактировать «${category.name}»`}
                        >
                          <EditIcon className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(category)}
                          className="rounded-lg p-2 text-muted transition-colors hover:bg-danger/5 hover:text-danger"
                          aria-label={`Удалить «${category.name}»`}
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
          <div className="border-t border-line bg-cream/40 px-4 py-3 text-xs text-muted">
            Всего категорий: {categories.length}
          </div>
        </div>
      )}

      <CategoryModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        category={editing}
        onSaved={load}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Удалить категорию?"
        description={`«${deleteTarget?.name ?? ''}» будет удалена. Если в категории есть блюда, удаление может быть отклонено.`}
        confirmLabel="Удалить"
      />
    </div>
  )
}
