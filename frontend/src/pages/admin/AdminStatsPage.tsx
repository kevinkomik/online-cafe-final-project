import { useMemo } from 'react'
import type { ComponentType, ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import type { TooltipProps } from 'recharts'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { extractErrorMessage } from '../../api/client'
import type { StatsFilters } from '../../api/client'
import { adminQueries } from '../../api/queries'
import type { Stats } from '../../api/types'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import ErrorState from '../../components/ErrorState'
import ExportButtons from '../../components/ExportButtons'
import { BlockSkeleton } from '../../components/Skeleton'
import { formatChartDate, formatPrice, isoDate } from '../../lib/format'
import { CalendarIcon, ChartIcon, ClockIcon, ReceiptIcon, UserIcon } from '../../components/icons'
import type { IconProps } from '../../components/icons'

const ACCENT = '#D2552B'
const GOLD = '#E9B872'

interface Preset {
  id: string
  label: string
}

const PRESETS: Preset[] = [
  { id: 'week', label: '7 дней' },
  { id: 'month', label: '30 дней' },
  { id: 'this-month', label: 'Этот месяц' },
]

const DEFAULT_PRESET = 'week'

interface DateRange {
  from: string
  to: string
}

function startOfDay(date: Date): Date {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date)
  d.setDate(d.getDate() + days)
  return d
}

function presetRange(preset: string): DateRange {
  const today = startOfDay(new Date())
  if (preset === 'month') return { from: isoDate(addDays(today, -29)), to: isoDate(today) }
  if (preset === 'this-month') {
    return { from: isoDate(new Date(today.getFullYear(), today.getMonth(), 1)), to: isoDate(today) }
  }
  return { from: isoDate(addDays(today, -6)), to: isoDate(today) }
}

type ChartKind = 'orders' | 'revenue' | 'dishes'

interface ChartPoint {
  date?: string
  count?: number
  revenue?: number
  name?: string
  quantity?: number
}

interface ChartTooltipProps {
  active?: boolean
  payload?: { payload?: ChartPoint }[]
  label?: string | number
  kind: ChartKind
}

function ChartTooltip({ active, payload, label, kind }: ChartTooltipProps) {
  if (!active || !payload || !payload.length) return null
  const dataPoint: ChartPoint = payload[0]?.payload ?? {}
  const dateLabel = dataPoint.date ? formatChartDate(dataPoint.date) : label

  if (kind === 'orders') {
    return (
      <div className="rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm shadow-lg">
        <p className="text-xs font-medium text-muted">{dateLabel}</p>
        <p className="mt-0.5 font-semibold text-ink">
          {Number(dataPoint.count) || 0} заказов
        </p>
      </div>
    )
  }

  if (kind === 'revenue') {
    return (
      <div className="rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm shadow-lg">
        <p className="text-xs font-medium text-muted">{dateLabel}</p>
        <p className="mt-0.5 font-semibold text-ink">{formatPrice(Number(dataPoint.revenue) || 0)}</p>
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm shadow-lg">
      <p className="font-semibold text-ink">{dataPoint.name}</p>
      <p className="mt-0.5 text-xs text-muted">
        Продано: {Number(dataPoint.quantity) || 0} · {formatPrice(Number(dataPoint.revenue) || 0)}
      </p>
    </div>
  )
}

/** recharts ждёт компонент со своими пропсами — оборачиваем наш тултип. */
function renderTooltip(kind: ChartKind) {
  function RechartsTooltip(props: TooltipProps<number, string>) {
    return (
      <ChartTooltip
        active={props.active}
        payload={props.payload as unknown as { payload?: ChartPoint }[] | undefined}
        label={props.label}
        kind={kind}
      />
    )
  }
  return <RechartsTooltip />
}

interface ChartCardProps {
  title: string
  subtitle: string
  loading: boolean
  empty: boolean
  total?: number
  children: ReactNode
}

function ChartCard({ title, subtitle, children, loading, empty, total }: ChartCardProps) {
  return (
    <section className="card-soft p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-serif text-xl text-ink">{title}</h2>
          <p className="mt-0.5 text-xs text-muted">{subtitle}</p>
        </div>
        {typeof total === 'number' && (
          <span className="rounded-full bg-cream px-3 py-1 text-xs font-semibold text-ink">
            {total.toLocaleString('ru-RU')}
          </span>
        )}
      </div>
      {loading ? (
        <BlockSkeleton className="h-72" />
      ) : empty ? (
        <div className="flex h-72 items-center justify-center rounded-xl border border-dashed border-line text-sm text-muted">
          За выбранный период данных нет
        </div>
      ) : (
        <div className="h-72 w-full">{children}</div>
      )}
    </section>
  )
}

type KpiTone = 'accent' | 'gold' | 'success' | 'ink'

interface KpiCardProps {
  label: string
  value: string
  hint: string
  accent?: KpiTone
  icon: ComponentType<IconProps>
}

const KPI_TONES: Record<KpiTone, string> = {
  accent: 'bg-accent/10 text-accent-dark',
  gold: 'bg-gold/20 text-[#9a6d25]',
  success: 'bg-success/10 text-success',
  ink: 'bg-ink/5 text-ink',
}

function KpiCard({ label, value, hint, accent = 'accent', icon: Icon }: KpiCardProps) {
  return (
    <div className="card-soft flex items-start justify-between gap-3 p-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">{label}</p>
        <p className="mt-2 font-serif text-2xl font-semibold leading-tight text-ink sm:text-3xl">{value}</p>
        {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
      </div>
      {Icon && (
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${KPI_TONES[accent]}`}>
          <Icon className="h-5 w-5" />
        </span>
      )}
    </div>
  )
}

interface MergedPoint {
  date: string
  count: number
  revenue: number
}

export default function AdminStatsPage() {
  // Период отчёта хранится в адресе (Ф6) — ссылкой можно поделиться.
  const [searchParams, setSearchParams] = useSearchParams()

  useDocumentTitle('Статистика')

  const presetParam = searchParams.get('preset')
  const preset = presetParam ?? DEFAULT_PRESET
  const presetDates = useMemo(() => presetRange(preset), [preset])

  const from = searchParams.get('from') ?? presetDates.from
  const to = searchParams.get('to') ?? presetDates.to

  const filters = useMemo<StatsFilters>(() => ({ from, to }), [from, to])
  const statsQuery = useQuery(adminQueries.stats(filters))
  const data = statsQuery.data ?? null

  const applyPreset = (id: string) => {
    const range = presetRange(id)
    setSearchParams({ preset: id, from: range.from, to: range.to })
  }

  const handleFromChange = (value: string) => {
    const next: Record<string, string> = {
      preset: 'custom',
      from: value,
      to: value && to && value > to ? value : to,
    }
    setSearchParams(next)
  }

  const handleToChange = (value: string) => {
    setSearchParams({
      preset: 'custom',
      from: value && from && value < from ? value : from,
      to: value,
    })
  }

  const mergedByDay = useMemo<MergedPoint[]>(() => {
    if (!data) return []
    const map = new Map<string, MergedPoint>()
    const add = (date: string | undefined, key: 'count' | 'revenue', value: unknown) => {
      if (!date) return
      const point = map.get(date) ?? { date, count: 0, revenue: 0 }
      point[key] += Number(value) || 0
      map.set(date, point)
    }
    ;(data.orders_by_day ?? []).forEach((row) => add(row.date, 'count', row.count))
    ;(data.revenue_by_day ?? []).forEach((row) => add(row.date, 'revenue', row.revenue))

    if (from && to) {
      const start = new Date(`${from}T00:00:00`)
      const end = new Date(`${to}T00:00:00`)
      if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && end >= start) {
        const days = Math.round((end.getTime() - start.getTime()) / 86400000) + 1
        if (days <= 120) {
          for (let index = 0; index < days; index += 1) {
            const date = isoDate(addDays(start, index))
            if (!map.has(date)) map.set(date, { date, count: 0, revenue: 0 })
          }
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => (a.date < b.date ? -1 : 1))
  }, [data, from, to])

  const topDishes = useMemo<Stats['top_dishes']>(
    () => (data?.top_dishes ?? []).slice(0, 7),
    [data],
  )
  const summary = data?.summary

  const loading = statsQuery.isPending
  const error = statsQuery.isError
    ? extractErrorMessage(statsQuery.error, 'Не удалось загрузить статистику.')
    : ''

  const ordersCount = Number(summary?.orders_count) || 0
  const revenue = Number(summary?.revenue) || 0
  const avgCheck = Number(summary?.avg_check) || 0
  const clientsCount = Number(summary?.clients_count) || 0

  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-6 flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-accent">Аналитика</p>
          <h1 className="font-serif text-3xl text-ink">Статистика заказов</h1>
          <p className="mt-1.5 text-sm text-muted">Сводка по продажам, выручке и популярным блюдам.</p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex rounded-xl border border-line bg-surface p-1">
            {PRESETS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => applyPreset(item.id)}
                aria-pressed={preset === item.id}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  preset === item.id ? 'bg-accent text-white shadow-sm' : 'text-muted hover:text-ink'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="flex items-end gap-2">
            <div>
              <label htmlFor="stats-from" className="label">
                С
              </label>
              <input
                id="stats-from"
                type="date"
                value={from}
                max={to}
                onChange={(event) => handleFromChange(event.target.value)}
                className="input !py-2"
              />
            </div>
            <div>
              <label htmlFor="stats-to" className="label">
                По
              </label>
              <input
                id="stats-to"
                type="date"
                value={to}
                min={from}
                max={isoDate(new Date())}
                onChange={(event) => handleToChange(event.target.value)}
                className="input !py-2"
              />
            </div>
          </div>
          {/* Выгрузка (Р4) идёт за тот же период, что показан на графиках */}
          <ExportButtons
            report="stats"
            label="Сводка"
            filters={filters}
            formats={['xlsx', 'pdf']}
          />
        </div>
      </div>

      {error ? (
        <ErrorState description={error} onRetry={() => void statsQuery.refetch()} />
      ) : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Заказы"
              value={loading ? '…' : ordersCount.toLocaleString('ru-RU')}
              hint="за выбранный период"
              icon={ReceiptIcon}
              accent="accent"
            />
            <KpiCard
              label="Выручка"
              value={loading ? '…' : formatPrice(revenue)}
              hint="с учётом доставки"
              icon={ChartIcon}
              accent="gold"
            />
            <KpiCard
              label="Средний чек"
              value={loading ? '…' : formatPrice(avgCheck)}
              hint="на один заказ"
              icon={ClockIcon}
              accent="success"
            />
            <KpiCard
              label="Клиенты"
              value={loading ? '…' : clientsCount.toLocaleString('ru-RU')}
              hint="уникальные покупатели"
              icon={UserIcon}
              accent="ink"
            />
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <ChartCard
              title="Заказы по дням"
              subtitle="Количество оформленных заказов"
              loading={loading}
              empty={mergedByDay.length === 0}
              total={ordersCount}
            >
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={mergedByDay} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
                  <CartesianGrid stroke="#EADFD2" strokeDasharray="4 4" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickFormatter={formatChartDate}
                    tick={{ fill: '#8A7A6B', fontSize: 11 }}
                    tickLine={false}
                    axisLine={{ stroke: '#EADFD2' }}
                    minTickGap={18}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#8A7A6B', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={40}
                  />
                  <Tooltip content={renderTooltip('orders')} cursor={{ stroke: '#EADFD2' }} />
                  <Line
                    type="monotone"
                    dataKey="count"
                    name="Заказы"
                    stroke={ACCENT}
                    strokeWidth={2.5}
                    dot={{ r: 3, fill: ACCENT, strokeWidth: 0 }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard
              title="Выручка по дням"
              subtitle="Сумма оплаченных заказов, ₽"
              loading={loading}
              empty={mergedByDay.length === 0}
            >
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={mergedByDay} margin={{ top: 8, right: 8, bottom: 0, left: 2 }}>
                  <defs>
                    <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={GOLD} stopOpacity={0.55} />
                      <stop offset="100%" stopColor={GOLD} stopOpacity={0.05} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#EADFD2" strokeDasharray="4 4" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickFormatter={formatChartDate}
                    tick={{ fill: '#8A7A6B', fontSize: 11 }}
                    tickLine={false}
                    axisLine={{ stroke: '#EADFD2' }}
                    minTickGap={18}
                  />
                  <YAxis
                    tickFormatter={(value: number) => `${Math.round(value / 1000)}к`}
                    tick={{ fill: '#8A7A6B', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={42}
                  />
                  <Tooltip content={renderTooltip('revenue')} cursor={{ stroke: '#EADFD2' }} />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    name="Выручка"
                    stroke={ACCENT}
                    strokeWidth={2.5}
                    fill="url(#revenueFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>

          <div className="mt-5">
            <ChartCard
              title="Топ блюд"
              subtitle="Самые популярные позиции меню"
              loading={loading}
              empty={topDishes.length === 0}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topDishes} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 4 }}>
                  <CartesianGrid stroke="#EADFD2" strokeDasharray="4 4" horizontal={false} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fill: '#8A7A6B', fontSize: 11 }}
                    tickLine={false}
                    axisLine={{ stroke: '#EADFD2' }}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={140}
                    tick={{ fill: '#241C16', fontSize: 12 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip content={renderTooltip('dishes')} cursor={{ fill: 'rgba(234,223,210,0.35)' }} />
                  <Bar dataKey="quantity" name="Продано" radius={[0, 8, 8, 0]} barSize={22}>
                    {topDishes.map((entry, index) => (
                      <Cell key={entry.dish_id ?? entry.name} fill={index === 0 ? ACCENT : index === 1 ? '#DD7448' : GOLD} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>

          <p className="mt-6 flex items-center justify-center gap-2 text-xs text-muted">
            <CalendarIcon className="h-3.5 w-3.5" />
            Период: {formatChartDate(from)} — {formatChartDate(to)}
          </p>
        </>
      )}

      {!loading && !error && ordersCount === 0 && (
        <p className="mt-4 text-center text-sm text-muted">
          За выбранный период заказов не было. Попробуйте выбрать другой диапазон дат.
        </p>
      )}
    </div>
  )
}
