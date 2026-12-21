import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from '../../lib/zod'
import { extractErrorMessage, extractFieldErrors } from '../../api/client'
import { promoApi } from '../../api/promo'
import type { AdminPromoCode } from '../../api/promo'
import { useToast } from '../../context/ToastContext'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import Modal from '../../components/Modal'
import EmptyState from '../../components/EmptyState'
import ErrorState from '../../components/ErrorState'
import { RowSkeleton } from '../../components/Skeleton'
import { formatPrice, pluralRu } from '../../lib/format'
import { PlusIcon, TrashIcon } from '../../components/icons'

/** Ключ кэша списка промокодов. Один на страницу — по нему же идёт сброс. */
const PROMO_KEY = ['admin', 'promo-codes'] as const

/**
 * Схема формы промокода (Ф5).
 *
 * Проверки повторяют серверные, но нужны и здесь: пользователь должен
 * увидеть ошибку сразу, не дожидаясь ответа. Даты необязательны —
 * пустая означает «без ограничения».
 */
const promoSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(2, 'Код слишком короткий')
      .max(32, 'Код слишком длинный')
      .regex(/^[A-Za-z0-9_-]+$/, 'Только латинские буквы, цифры, дефис и подчёркивание'),
    discount_percent: z.coerce
      .number()
      .int('Целое число процентов')
      .min(1, 'Минимум 1 %')
      .max(100, 'Максимум 100 %'),
    min_amount: z.coerce.number().min(0, 'Сумма не может быть отрицательной'),
    max_uses: z.union([z.coerce.number().int().min(1), z.literal('')]).optional(),
    // Обе даты обязательны: модель не допускает пустых значений, и без них
    // сервер отвечал 400 «Это поле не может быть пустым».
    valid_from: z.string().min(1, 'Укажите дату начала'),
    valid_until: z.string().min(1, 'Укажите дату окончания'),
  })
  .refine(
    (values) =>
      !values.valid_from || !values.valid_until || values.valid_from <= values.valid_until,
    { message: 'Дата начала позже даты окончания', path: ['valid_until'] },
  )

type PromoFormValues = z.input<typeof promoSchema>

/** Дата в формате input[type=date]: ГГГГ-ММ-ДД. */
function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/**
 * Сроки по умолчанию: с сегодняшнего дня на месяц вперёд.
 *
 * Модель требует обе даты обязательными, поэтому без значений форма
 * отправляла пустые строки и получала 400 «Это поле не может быть пустым».
 * Пустые поля — самая частая причина падения; лучше подставить разумный
 * срок, который пользователь поправит при необходимости.
 */
function defaultDates(): { valid_from: string; valid_until: string } {
  const today = new Date()
  const inMonth = new Date(today)
  inMonth.setDate(inMonth.getDate() + 30)
  return { valid_from: isoDay(today), valid_until: isoDay(inMonth) }
}

interface PromoModalProps {
  open: boolean
  onClose: () => void
}

function PromoModal({ open, onClose }: PromoModalProps) {
  const { success } = useToast()
  const queryClient = useQueryClient()

  const { register, handleSubmit, reset, setError, formState } = useForm<PromoFormValues>({
    resolver: zodResolver(promoSchema),
    defaultValues: {
      code: '',
      discount_percent: 10,
      min_amount: 0,
      max_uses: '',
      ...defaultDates(),
    },
  })

  useEffect(() => {
    if (!open) return
    reset({
      code: '',
      discount_percent: 10,
      min_amount: 0,
      max_uses: '',
      ...defaultDates(),
    })
  }, [open, reset])

  const createMutation = useMutation({
    mutationFn: (values: PromoFormValues) =>
      promoApi.create({
        code: values.code.trim().toUpperCase(),
        discount_percent: Number(values.discount_percent),
        min_amount: String(Number(values.min_amount) || 0),
        max_uses: values.max_uses === '' || values.max_uses === undefined ? null : Number(values.max_uses),
        valid_from: values.valid_from || null,
        valid_until: values.valid_until || null,
        is_active: true,
      }),
    onSuccess: () => {
      // Без сброса кэша новый промокод не появился бы в таблице —
      // ровно тот баг, на котором уже обжигались в других разделах.
      void queryClient.invalidateQueries({ queryKey: PROMO_KEY })
      success('Промокод создан')
      onClose()
    },
    onError: (error: Error) => {
      const fieldErrors = extractFieldErrors(error)
      setError('code', {
        type: 'server',
        message: fieldErrors.code ?? extractErrorMessage(error, 'Не удалось создать промокод'),
      })
    },
  })

  return (
    <Modal open={open} onClose={onClose} title="Новый промокод">
      <form
        id="promo-form"
        onSubmit={handleSubmit((values) => createMutation.mutate(values))}
        className="space-y-4"
        noValidate
      >
        <div>
          <label htmlFor="promo-code-field" className="label">
            Код
          </label>
          <input id="promo-code-field" type="text" placeholder="SALE10" className="input" {...register('code')} />
          {formState.errors.code && <p className="field-error">{formState.errors.code.message}</p>}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="promo-discount" className="label">
              Скидка, %
            </label>
            <input
              id="promo-discount"
              type="number"
              min={1}
              max={100}
              placeholder="10"
              className="input"
              {...register('discount_percent')}
            />
            {formState.errors.discount_percent && (
              <p className="field-error">{formState.errors.discount_percent.message}</p>
            )}
          </div>
          <div>
            <label htmlFor="promo-min" className="label">
              Минимальная сумма, ₽
            </label>
            <input
              id="promo-min"
              type="number"
              min={0}
              placeholder="0"
              className="input"
              {...register('min_amount')}
            />
            {formState.errors.min_amount && (
              <p className="field-error">{formState.errors.min_amount.message}</p>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="promo-max" className="label">
            Лимит использований (пусто — без ограничения)
          </label>
          <input id="promo-max" type="number" min={1} placeholder="50" className="input" {...register('max_uses')} />
          {formState.errors.max_uses && (
            <p className="field-error">{formState.errors.max_uses.message}</p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="promo-from" className="label">
              Действует с
            </label>
            <input id="promo-from" type="date" className="input" {...register('valid_from')} />
          </div>
          <div>
            <label htmlFor="promo-until" className="label">
              Действует до
            </label>
            <input id="promo-until" type="date" className="input" {...register('valid_until')} />
            {formState.errors.valid_until && (
              <p className="field-error">{formState.errors.valid_until.message}</p>
            )}
          </div>
        </div>

        <div className="flex gap-2 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">
            Отмена
          </button>
          <button
            type="submit"
            form="promo-form"
            disabled={createMutation.isPending}
            className="btn-primary flex-1"
          >
            {createMutation.isPending ? 'Сохраняем…' : 'Создать'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default function AdminPromoCodesPage() {
  useDocumentTitle('Промокоды')
  const { success, error: toastError } = useToast()
  const queryClient = useQueryClient()
  const [modalOpen, setModalOpen] = useState(false)

  const promosQuery = useQuery({
    queryKey: PROMO_KEY,
    queryFn: () => promoApi.list(),
  })

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: number; isActive: boolean }) =>
      promoApi.update(id, { is_active: isActive }),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: PROMO_KEY })
      success(variables.isActive ? 'Промокод включён' : 'Промокод выключен')
    },
    onError: (err: Error) => toastError(extractErrorMessage(err, 'Не удалось изменить промокод')),
  })

  const promos: AdminPromoCode[] = promosQuery.data ?? []

  return (
    <div className="container-page py-8 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Панель управления</p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Промокоды</h1>
          <p className="mt-2 max-w-xl text-sm text-muted">
            Скидки, которые покупатели вводят в корзине. Скидка считается на сервере.
          </p>
        </div>
        <button type="button" onClick={() => setModalOpen(true)} className="btn-primary">
          <PlusIcon className="h-4 w-4" />
          Добавить промокод
        </button>
      </div>

      <div className="mt-6">
        {promosQuery.isPending && <RowSkeleton rows={4} />}
        {promosQuery.isError && (
          <ErrorState
            title="Не удалось загрузить промокоды"
            description={extractErrorMessage(promosQuery.error, 'Попробуйте обновить страницу.')}
            onRetry={() => void promosQuery.refetch()}
          />
        )}
        {!promosQuery.isPending && !promosQuery.isError && promos.length === 0 && (
          <EmptyState
            title="Промокодов пока нет"
            description="Создайте первый — например, SALE10 со скидкой 10 %."
            actionLabel="Добавить промокод"
            onAction={() => setModalOpen(true)}
          />
        )}

        {promos.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-line bg-surface">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                  <th scope="col" className="px-4 py-3 font-medium">Код</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Скидка</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">От суммы</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Использований</th>
                  <th scope="col" className="px-4 py-3 font-medium">Срок</th>
                  <th scope="col" className="px-4 py-3 font-medium">Состояние</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Действия</th>
                </tr>
              </thead>
              <tbody>
                {promos.map((promo) => {
                  const exhausted =
                    promo.max_uses !== null && promo.used_count >= promo.max_uses
                  return (
                    <tr key={promo.id} className="border-b border-line/60 last:border-0">
                      <td className="px-4 py-3 font-mono font-medium text-ink">{promo.code}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-ink">
                        {promo.discount_percent} %
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-muted">
                        {Number(promo.min_amount) > 0 ? formatPrice(Number(promo.min_amount)) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-muted">
                        {promo.used_count}
                        {promo.max_uses !== null ? ` / ${promo.max_uses}` : ''}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted">
                        {promo.valid_from ?? promo.valid_until
                          ? `${promo.valid_from ?? '…'} — ${promo.valid_until ?? '…'}`
                          : 'без ограничения'}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {!promo.is_active ? (
                          <span className="text-muted">Выключен</span>
                        ) : exhausted ? (
                          <span className="text-danger">Лимит исчерпан</span>
                        ) : promo.status_reason ? (
                          <span className="text-danger">{promo.status_reason}</span>
                        ) : (
                          <span className="text-success">Действует</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            toggleMutation.mutate({ id: promo.id, isActive: !promo.is_active })
                          }
                          disabled={toggleMutation.isPending}
                          className="btn-secondary !px-3 !py-1.5 text-xs"
                          aria-label={
                            promo.is_active
                              ? `Деактивировать промокод ${promo.code}`
                              : `Активировать промокод ${promo.code}`
                          }
                        >
                          <TrashIcon className="h-3.5 w-3.5" />
                          {promo.is_active ? 'Деактивировать' : 'Включить'}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {promos.length > 0 && (
          <p className="mt-3 text-xs text-muted">
            Всего: {promos.length} {pluralRu(promos.length, 'промокод', 'промокода', 'промокодов')}
          </p>
        )}
      </div>

      <PromoModal open={modalOpen} onClose={() => setModalOpen(false)} />
    </div>
  )
}
