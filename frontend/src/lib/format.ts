const priceFormatter = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 0,
})

const priceFormatterCents = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function formatPrice(value: number | string | null | undefined): string {
  const num = Number(value)
  if (!Number.isFinite(num)) return '0 ₽'
  const rounded = Math.round(num * 100) / 100
  const text = Number.isInteger(rounded) ? priceFormatter.format(rounded) : priceFormatterCents.format(rounded)
  return `${text} ₽`
}

export type DateInput = string | number | Date | null | undefined

export function formatDate(value: DateInput, opts: Intl.DateTimeFormatOptions = {}): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    ...opts,
  }).format(date)
}

export function formatDateTime(value: DateInput): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export function formatShortDate(value: DateInput): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit' }).format(date)
}

export function formatChartDate(value: DateInput): string {
  if (!value) return ''
  const date = new Date(`${String(value)}T00:00:00`)
  if (Number.isNaN(date.getTime())) return String(value)
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(date)
}

/** ISO date (YYYY-MM-DD) -> ru short date used in charts */
export function isoDate(date: Date | string | number): string {
  const d = date instanceof Date ? date : new Date(date)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function pluralRu(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n) % 100
  const last = abs % 10
  if (abs > 10 && abs < 20) return many
  if (last > 1 && last < 5) return few
  if (last === 1) return one
  return many
}

export function getImageUrl(image: unknown): string | null {
  if (!image) return null
  if (typeof image === 'string' && (image.startsWith('http') || image.startsWith('/') || image.startsWith('data:'))) {
    return image
  }
  return null
}

/** Palette for image-less dish placeholders, deterministically picked by id/name */
const GRADIENTS = [
  'from-[#f3d9c4] to-[#e0b088]',
  'from-[#e9dfd0] to-[#cbb79c]',
  'from-[#f6e2c4] to-[#dba98a]',
  'from-[#e6e2d4] to-[#b9c0a5]',
  'from-[#f3d6cd] to-[#d59a7f]',
  'from-[#e4ddcf] to-[#c4a98e]',
]

export function dishGradient(seed: unknown): string {
  const key = String(seed ?? '')
  let hash = 0
  for (let i = 0; i < key.length; i += 1) hash = (hash * 31 + key.charCodeAt(i)) % 9973
  return GRADIENTS[hash % GRADIENTS.length]
}
