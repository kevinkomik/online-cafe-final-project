import { useCallback, useEffect, useMemo, useState } from 'react'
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
import { adminApi, extractErrorMessage } from '../../api/client'
import ErrorState from '../../components/ErrorState'
import { BlockSkeleton } from '../../components/Skeleton'
import { formatChartDate, formatPrice, isoDate } from '../../lib/format'
import { CalendarIcon, ChartIcon, ClockIcon, ReceiptIcon, UserIcon } from '../../components/icons'

const ACCENT = '#D2552B'
const GOLD = '#E9B872'
const SUCCESS = '#4C7A5A'

const PRESETS = [
  { id: 'week', label: '7 дней' },
  { id: 'month', label: '30 дней' },
  { id: 'this-month', label: 'Этот месяц' },
]

function startOfDay(date) {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

function addDays(date, days) {
  const d = new Date(date)
  d.setDate(d.getDate() + days)
  return d
}

function presetRange(preset) {
  const today = startOfDay(new Date())
  if (preset === 'week') return { from: isoDate(addDays(today, -6)), to: isoDate(today) }
  if (preset === 'month') return { from: isoDate(addDays(today, -29)), to: isoDate(today) }
  if (preset === 'this-month') {
    return { from: isoDate(new Date(today.getFullYear(), today.getMonth(), 1)), to: isoDate(today) }
  }
  return { from: isoDate(addDays(today, -6)), to: isoDate(today) }
}

function ChartTooltip({ active, payload, label, kind }) {
  if (!active || !payload || !payload.length) return null
  const dataPoint = payload[0]?.payload ?? {}
  const dateLabel = dataPoint?.date ? formatChartDate(dataPoint.date) : label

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

function ChartCard({ title, subtitle, children, loading, empty, total }) {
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

function KpiCard({ label, value, hint, accent = 'accent', icon: Icon }) {
  const toneMap = {
    accent: 'bg-accent/10 text-accent-dark',
    gold: 'bg-gold/20 text-[#9a6d25]',
    success: 'bg-success/10 text-success',
    ink: 'bg-ink/5 text-ink',
  }
  return (
    <div className="card-soft flex items-start justify-between gap-3 p-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">{label}</p>
        <p className="mt-2 font-serif text-2xl font-semibold leading-tight text-ink sm:text-3xl">{value}</p>
        {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
      </div>
      {Icon && (
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${toneMap[accent]}`}>
          <Icon className="h-5 w-5" />
        </span>
      )}
    </div>
  )
}

export default function AdminStatsPage() {
  const [preset, setPreset] = useState('week')
  const initial = useMemo(() => presetRange('week'), [])
  const [from, setFrom] = useState(initial.from)
  const [to, setTo] = useState(initial.to)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryKey, setRetryKey] = useState(0)

  const applyPreset = (id) => {
    const range = presetRange(id)
    setPreset(id)
    setFrom(range.from)
    setTo(range.to)
  }

  const handleFromChange = (value) => {
    setPreset('custom')
    setFrom(value)
    if (value && to && value > to) setTo(value)
  }

  const handleToChange = (value) => {
    setPreset('custom')
    setTo(value)
    if (value && from && value < from) setFrom(value)
  }

  const load = useCallback(() => {
    if (!from || !to) return
    setLoading(true)
    setError('')
    adminApi
      .stats({ from, to })
      .then((payload) => setData(payload))
      .catch((err) => setError(extractErrorMessage(err, 'Не удалось загрузить статистику.')))
      .finally(() => setLoading(false))
  }, [from, to])

  useEffect(() => {
    load()
  }, [load, retryKey])

  const mergedByDay = useMemo(() => {
    if (!data) return []
    const map = new Map()
    const add = (date, key, value) => {
      if (!date) return
      if (!map.has(date)) map.set(date, { date, count: 0, revenue: 0 })
      map.get(date)[key] += Number(value) || 0
    }
    ;(data.orders_by_day ?? []).forEach((row) => add(row.date, 'count', row.count))
    ;(data.revenue_by_day ?? []).forEach((row) => add(row.date, 'revenue', row.revenue))

    if (from && to) {
      const start = new Date(`${from}T00:00:00`)
      const end = new Date(`${to}T00:00:00`)
      if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && end >= start) {
        const days = Math.round((end - start) / 86400000) + 1
        if (days <= 120) {
          for (let index = 0; index < days; index += 1) {
            add(isoDate(addDays(start, index)), 'count', 0)
          }
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => (a.date < b.date ? -1 : 1))
  }, [data, from, to])

  const topDishes = useMemo(() => (data?.top_dishes ?? []).slice(0, 7), [data])
  const summary = data?.summary ?? {}

  const ordersCount = Number(summary.orders_count) || 0
  const revenue = Number(summary.revenue) || 0
  const avgCheck = Number(summary.avg_check) || 0
  const clientsCount = Number(summary.clients_count) || 0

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
        </div>
      </div>

      {error ? (
        <ErrorState description={error} onRetry={() => setRetryKey((key) => key + 1)} />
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
                  <Tooltip content={<ChartTooltip kind="orders" />} cursor={{ stroke: '#EADFD2' }} />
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
                    tickFormatter={(value) => `${Math.round(value / 1000)}к`}
                    tick={{ fill: '#8A7A6B', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={42}
                  />
                  <Tooltip content={<ChartTooltip kind="revenue" />} cursor={{ stroke: '#EADFD2' }} />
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
                  <Tooltip content={<ChartTooltip kind="dishes" />} cursor={{ fill: 'rgba(234,223,210,0.35)' }} />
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
