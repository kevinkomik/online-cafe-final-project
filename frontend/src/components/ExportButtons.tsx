import { useState } from 'react'
import { extractErrorMessage } from '../api/client'
import { fetchExport, saveBlob } from '../api/exports'
import type { ExportFilters, ExportFormat, ExportReport } from '../api/exports'
import { useToast } from '../context/ToastContext'
import { DownloadIcon, SpinnerIcon } from './icons'

/**
 * Кнопки выгрузки отчёта (Р4).
 *
 * Скачивание запускается нажатием: сначала запрос с токеном, потом сохранение
 * полученного blob. Состояние «идёт выгрузка» локальное — это не данные
 * интерфейса, и в кэш react-query ему попадать незачем.
 */

const FORMAT_TITLES: Record<ExportFormat, string> = {
  csv: 'CSV',
  xlsx: 'Excel',
  pdf: 'PDF',
}

const FORMAT_HINTS: Record<ExportFormat, string> = {
  csv: 'Таблица с разделителем «;» — открывается в Excel',
  xlsx: 'Книга Excel с форматированием',
  pdf: 'Печатная форма',
}

export interface ExportButtonsProps {
  /** Какой отчёт выгружаем: заказы, блюда или сводку. */
  report: ExportReport
  /** Что подставить в уведомление об успехе. */
  label: string
  /** Фильтры те же, что у списка на экране. */
  filters?: ExportFilters
  formats?: ExportFormat[]
}

export default function ExportButtons({
  report,
  label,
  filters = {},
  formats = ['csv', 'xlsx'],
}: ExportButtonsProps) {
  const { success, error: toastError } = useToast()
  const [pending, setPending] = useState<ExportFormat | null>(null)

  const handleDownload = async (format: ExportFormat) => {
    if (pending) return
    setPending(format)
    try {
      const file = await fetchExport(report, format, filters)
      saveBlob(file.blob, file.filename)
      success(`${label}: файл ${file.filename} скачан`)
    } catch (error) {
      toastError(extractErrorMessage(error, 'Не удалось скачать файл'))
    } finally {
      setPending(null)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
        <DownloadIcon className="h-4 w-4" />
        Выгрузить
      </span>
      {formats.map((format) => (
        <button
          key={format}
          type="button"
          onClick={() => void handleDownload(format)}
          disabled={pending !== null}
          title={FORMAT_HINTS[format]}
          aria-label={`Выгрузить: ${FORMAT_TITLES[format]}`}
          className="btn-secondary !px-3 !py-1.5 text-xs"
        >
          {pending === format ? (
            <SpinnerIcon className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <DownloadIcon className="h-3.5 w-3.5" />
          )}
          {FORMAT_TITLES[format]}
        </button>
      ))}
    </div>
  )
}
