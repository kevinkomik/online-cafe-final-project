import Modal from './Modal'
import type { ReactNode } from 'react'

export interface ConfirmDialogProps {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title?: ReactNode
  description?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'danger' | 'primary'
  loading?: boolean
}

export default function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title = 'Подтвердите действие',
  description,
  confirmLabel = 'Подтвердить',
  cancelLabel = 'Отмена',
  tone = 'danger',
  loading = false,
}: ConfirmDialogProps) {
  const confirmClass =
    tone === 'danger'
      ? 'btn bg-danger text-white hover:bg-[#93281e]'
      : 'btn-primary'

  return (
    <Modal
      open={open}
      onClose={loading ? () => {} : onClose}
      title={title}
      description={description}
      size="sm"
      footer={
        <>
          <button type="button" className="btn-secondary w-full sm:w-auto" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </button>
          <button type="button" className={`${confirmClass} w-full sm:w-auto`} onClick={onConfirm} disabled={loading}>
            {loading ? 'Секунду…' : confirmLabel}
          </button>
        </>
      }
    >
      <p className="text-sm text-muted">Действие нельзя отменить. Проверьте, пожалуйста, всё ли верно.</p>
    </Modal>
  )
}
