import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQuery } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from '../../lib/zod'
import { extractErrorMessage, extractFieldErrors } from '../../api/client'
import { adminMutations, withPageCallbacks } from '../../api/mutations'
import { adminQueries } from '../../api/queries'
import type { Category } from '../../api/types'
import { useToast } from '../../context/ToastContext'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import Modal from '../../components/Modal'
import ConfirmDialog from '../../components/ConfirmDialog'
import EmptyState from '../../components/EmptyState'
import ErrorState from '../../components/ErrorState'
import { RowSkeleton } from '../../components/Skeleton'
import { pluralRu } from '../../lib/format'
import { CategoryIcon, EditIcon, PlusIcon, TrashIcon } from '../../components/icons'

/** Схема формы категории (Ф5). */
const categorySchema = z.object({
  name: z.string().trim().min(1, 'Укажите название категории'),
  is_active: z.boolean(),
})

type CategoryFormValues = z.input<typeof categorySchema>

interface CategoryModalProps {
  open: boolean
  onClose: () => void
  category: Category | null
}

function CategoryModal({ open, onClose, category }: CategoryModalProps) {
  const { success } = useToast()

  const { register, handleSubmit, reset, setError, formState } = useForm<CategoryFormValues>({
    resolver: zodResolver(categorySchema),
    defaultValues: { name: '', is_active: true },
  })

  useEffect(() => {
    if (!open) return
    reset({ name: category?.name ?? '', is_active: category?.is_active !== false })
  }, [open, category, reset])

  const saveMutation = useMutation(
    withPageCallbacks(adminMutations.createCategory(), {
      onSuccess: () => {
        success('Категория создана')
        onClose()
      },
      onError: (error: Error) => {
        const fieldErrors = extractFieldErrors(error)
        setError('name', {
          type: 'server',
          message:
            fieldErrors.name ??
            extractErrorMessage(error, 'Не удалось сохранить категорию'),
        })
      },
    }),
  )

  const updateMutation = useMutation(
    withPageCallbacks(adminMutations.updateCategory(), {
      onSuccess: () => {
        success('Категория обновлена')
        onClose()
      },
      onError: (error: Error) => {
        const fieldErrors = extractFieldErrors(error)
        setError('name', {
          type: 'server',
          message:
            fieldErrors.name ??
            extractErrorMessage(error, 'Не удалось сохранить категорию'),
        })
      },
    }),
  )

  const saving = saveMutation.isPending || updateMutation.isPending

  const onSubmit = handleSubmit((values) => {
    const payload = { name: values.name.trim(), is_active: values.is_active }
    if (category) updateMutation.mutate({ id: category.id, payload })
    else saveMutation.mutate(payload)
  })

  const nameError = formState.errors.name?.message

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
      <form id="category-form" onSubmit={onSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="category-name" className="label">
            Название
          </label>
          <input
            id="category-name"
            type="text"
            placeholder="Например, Десерты"
            aria-invalid={Boolean(nameError)}
            className={`input ${nameError ? 'border-danger/60' : ''}`}
            {...register('name')}
          />
        </div>
        <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-cream/50 px-4 py-3">
          <input type="checkbox" className="h-4 w-4 accent-[#D2552B]" {...register('is_active')} />
          <span>
            <span className="block text-sm font-medium text-ink">Активна</span>
            <span className="block text-xs text-muted">Показывать категорию в меню на сайте</span>
          </span>
        </label>
        {nameError && (
          <p className="text-sm font-medium text-danger" role="alert">
            {nameError}
          </p>
        )}
      </form>
    </Modal>
  )
}

export default function AdminCategoriesPage() {
  const { success, error: toastError } = useToast()

  useDocumentTitle('Категории')

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Category | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null)

  const categoriesQuery = useQuery(adminQueries.categories())
  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data])

  const error = categoriesQuery.isError
    ? extractErrorMessage(categoriesQuery.error, 'Не удалось загрузить категории.')
    : ''

  const toggleMutation = useMutation(
    withPageCallbacks(adminMutations.updateCategory(), {
      onSuccess: (updated) => {
        success(updated.is_active !== false ? 'Категория активирована' : 'Категория скрыта')
      },
      onError: (err: Error) => {
        toastError(extractErrorMessage(err, 'Не удалось изменить категорию'))
      },
    }),
  )

  const deleteMutation = useMutation(
    withPageCallbacks(adminMutations.deleteCategory(), {
      onSuccess: () => {
        success('Категория удалена')
        setDeleteTarget(null)
      },
      onError: (err: Error) => {
        toastError(
          extractErrorMessage(
            err,
            'Не удалось удалить категорию. Возможно, в ней ещё есть блюда — сначала перенесите их.',
          ),
        )
      },
    }),
  )

  const togglingId =
    toggleMutation.isPending && toggleMutation.variables ? toggleMutation.variables.id : null

  const handleToggle = (category: Category) => {
    toggleMutation.mutate({
      id: category.id,
      payload: { name: category.name, is_active: category.is_active === false },
    })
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

      {categoriesQuery.isLoading ? (
        <RowSkeleton columns={4} rows={6} />
      ) : error ? (
        <ErrorState description={error} onRetry={() => void categoriesQuery.refetch()} />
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

      <CategoryModal open={modalOpen} onClose={() => setModalOpen(false)} category={editing} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id)
        }}
        loading={deleteMutation.isPending}
        title="Удалить категорию?"
        description={`«${deleteTarget?.name ?? ''}» будет удалена. Если в категории есть блюда, удаление может быть отклонено.`}
        confirmLabel="Удалить"
      />
    </div>
  )
}
