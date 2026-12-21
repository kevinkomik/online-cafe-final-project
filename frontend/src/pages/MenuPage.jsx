import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { menuApi, extractErrorMessage } from '../api/client'
import { useCart } from '../context/CartContext'
import { useToast } from '../context/ToastContext'
import DishCard from '../components/DishCard'
import { DishGridSkeleton } from '../components/Skeleton'
import EmptyState from '../components/EmptyState'
import ErrorState from '../components/ErrorState'
import { pluralRu, formatPrice } from '../lib/format'
import { SITE } from '../lib/site'
import {
  ArrowRightIcon,
  ClockIcon,
  FilterIcon,
  SearchIcon,
  StarIcon,
  CloseIcon,
  MapPinIcon,
  PhoneIcon,
} from '../components/icons'

const SORT_OPTIONS = [
  { value: '', label: 'По умолчанию' },
  { value: 'price', label: 'Сначала дешевле' },
  { value: '-price', label: 'Сначала дороже' },
  { value: '-rating', label: 'По рейтингу' },
  { value: 'name', label: 'По названию' },
]

const HERO_FALLBACK_GRADIENT =
  'from-[#e9c9a8] via-[#d8a878] to-[#b97a4e]'

function Hero({ featured }) {
  const image = featured?.image ?? null
  return (
    <section className="relative overflow-hidden">
      <div className="noise-bg absolute inset-0" aria-hidden="true" />
      <div className="container-page relative grid items-center gap-10 py-12 lg:grid-cols-2 lg:gap-14 lg:py-20">
        <div className="animate-fade-up">
          <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/70 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-accent-dark backdrop-blur">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            {SITE.name}
          </span>
          <h1 className="mt-5 font-serif text-4xl leading-[1.08] text-ink sm:text-5xl xl:text-6xl">
            Кофе, еда
            <br />
            и немного <span className="text-accent">тепла</span>
          </h1>
          <p className="mt-5 max-w-lg text-base leading-relaxed text-muted sm:text-lg">
            Онлайн-кафе с большой душой: готовим по-домашнему, варим кофе на совесть и
            привозим заказ, пока он ещё горячий. Без полуфабрикатов и лишней суеты.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a href="#menu" className="btn-primary !px-6 !py-3">
              Смотреть меню
              <ArrowRightIcon className="h-4 w-4" />
            </a>
            <Link to="/orders" className="btn-secondary !px-6 !py-3">
              Мои заказы
            </Link>
          </div>

          <div className="mt-9 flex flex-wrap gap-2.5">
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink shadow-sm">
              <ClockIcon className="h-4 w-4 text-accent" />
              Доставка 30–40 минут
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink shadow-sm">
              <span className="font-semibold text-accent">199 ₽</span>
              доставка по центру
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink shadow-sm">
              <StarIcon className="h-4 w-4 text-gold" filled />
              4.8 из 5 по отзывам
            </span>
          </div>
        </div>

        <div className="animate-fade-up" style={{ animationDelay: '120ms' }}>
          <div
            className={`relative mx-auto aspect-[5/4] w-full max-w-xl overflow-hidden rounded-[2rem] border border-line bg-gradient-to-br ${HERO_FALLBACK_GRADIENT} shadow-[0_30px_60px_-30px_rgba(36,28,22,0.55)]`}
          >
            {image && (
              <img
                src={image}
                alt={featured?.name ? `Блюдо дня — ${featured.name}` : `${SITE.name} — блюдо дня`}
                className="absolute inset-0 h-full w-full object-cover"
                onError={(event) => {
                  event.currentTarget.style.display = 'none'
                }}
              />
            )}
            <div
              className="absolute inset-0 bg-gradient-to-t from-ink/65 via-ink/10 to-transparent"
              aria-hidden="true"
            />
            {featured && (
              <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between gap-3 rounded-2xl border border-white/25 bg-white/20 px-4 py-3 text-white backdrop-blur-md sm:bottom-5 sm:left-5 sm:right-5">
                <div className="min-w-0">
                  <p className="font-serif text-lg leading-tight">Блюдо дня</p>
                  <p className="truncate text-xs text-white/80">{featured.name}</p>
                </div>
                <span className="shrink-0 rounded-full bg-cream px-3 py-1.5 text-sm font-semibold text-ink">
                  {formatPrice(featured.price)}
                </span>
              </div>
            )}
          </div>

          <div className="mx-auto mt-4 flex max-w-xl flex-wrap gap-2.5">
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink shadow-sm">
              <StarIcon className="h-4 w-4 text-accent" filled />
              100% свежая выпечка
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink shadow-sm">
              <MapPinIcon className="h-4 w-4 text-accent" />
              {SITE.address}
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}

function AboutSection() {
  return (
    <section id="about" className="container-page scroll-mt-28 py-16">
      <div className="grid gap-8 rounded-3xl border border-line bg-surface p-6 shadow-sm sm:p-10 lg:grid-cols-[1.35fr_1fr] lg:gap-14">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-accent">О нас</p>
          <h2 className="font-serif text-3xl leading-tight text-ink sm:text-4xl">
            Онлайн-кафе
            <br />
            с большой душой
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-muted sm:text-base">
            Проект создан в рамках учебной дисциплины «Разработка корпоративных ИС» как
            демонстрация полного цикла разработки корпоративной информационной системы: от
            проектирования базы данных и REST API до клиентского интерфейса и административной
            панели.
          </p>
          <p className="mt-4 border-l-2 border-accent/40 pl-4 font-serif text-base leading-relaxed text-ink sm:text-lg">
            {SITE.tagline} {SITE.description}
          </p>
          <div className="mt-6 flex flex-wrap gap-2.5">
            <span className="inline-flex items-center gap-2 rounded-full bg-cream px-3.5 py-2 text-xs font-medium text-ink">
              <ClockIcon className="h-4 w-4 text-accent" />
              Ежедневно {SITE.hours}
            </span>
            <span className="inline-flex items-center gap-2 rounded-full bg-cream px-3.5 py-2 text-xs font-medium text-ink">
              <ArrowRightIcon className="h-4 w-4 text-accent" />
              Доставка 30–40 минут
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-cream/70 p-5 sm:p-6">
          <h3 className="font-serif text-xl text-ink">Где нас найти</h3>
          <address className="mt-4 space-y-3 text-sm not-italic text-muted">
            <p className="flex items-start gap-2.5">
              <MapPinIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <span>
                <span className="block font-semibold text-ink">{SITE.address}</span>
                {SITE.addressNote}
              </span>
            </p>
            <p className="flex items-start gap-2.5">
              <PhoneIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <a href={`tel:${SITE.phoneHref}`} className="font-semibold text-ink transition-colors hover:text-accent">
                {SITE.phone}
              </a>
            </p>
            <p className="flex items-start gap-2.5">
              <ClockIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <span>Ежедневно {SITE.hours}</span>
            </p>
          </address>
          <a href="#menu" className="btn-secondary mt-5 w-full !py-2.5 text-sm">
            Перейти к меню
            <ArrowRightIcon className="h-4 w-4" />
          </a>
        </div>
      </div>
    </section>
  )
}

function CategoryChips({ categories, active, onChange }) {
  const chips = [{ id: 'all', name: 'Все' }, ...categories]
  return (
    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Категории блюд">
      {chips.map((category) => {
        const isActive = String(active) === String(category.id)
        return (
          <button
            key={category.id}
            type="button"
            onClick={() => onChange(String(category.id))}
            aria-pressed={isActive}
            className={`shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition-all ${
              isActive
                ? 'border-accent bg-accent text-white shadow-sm'
                : 'border-line bg-surface text-ink/75 hover:border-accent/35 hover:text-ink'
            }`}
          >
            {category.name}
            {typeof category.dishes_count === 'number' && category.id !== 'all' && (
              <span className={`ml-1.5 text-xs ${isActive ? 'text-white/70' : 'text-muted'}`}>
                {category.dishes_count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export default function MenuPage() {
  const { addItem } = useCart()
  const { success } = useToast()

  const [categories, setCategories] = useState([])
  const [dishes, setDishes] = useState([])
  const [allDishes, setAllDishes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryKey, setRetryKey] = useState(0)

  const [categoryId, setCategoryId] = useState('all')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [minPrice, setMinPrice] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [sort, setSort] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)

  const requestId = useRef(0)

  useEffect(() => {
    let alive = true
    menuApi
      .categories()
      .then((data) => {
        if (alive) setCategories(data.filter((category) => category?.is_active !== false))
      })
      .catch(() => {
        /* categories are optional for menu rendering */
      })
    return () => {
      alive = false
    }
  }, [retryKey])

  // Полное меню — только для блока «Блюдо дня» (не зависит от фильтров)
  useEffect(() => {
    let alive = true
    menuApi
      .dishes()
      .then((data) => {
        if (alive) setAllDishes(data)
      })
      .catch(() => {
        /* «Блюдо дня» — необязательный блок */
      })
    return () => {
      alive = false
    }
  }, [retryKey])

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 350)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const params = useMemo(() => {
    const result = {}
    if (categoryId !== 'all') result.category = categoryId
    if (search) result.search = search
    if (minPrice !== '' && Number.isFinite(Number(minPrice))) result.min_price = Number(minPrice)
    if (maxPrice !== '' && Number.isFinite(Number(maxPrice))) result.max_price = Number(maxPrice)
    if (sort) result.ordering = sort
    return result
  }, [categoryId, search, minPrice, maxPrice, sort])

  useEffect(() => {
    const currentRequest = ++requestId.current
    setLoading(true)
    setError('')
    menuApi
      .dishes(params)
      .then((data) => {
        if (requestId.current === currentRequest) setDishes(data)
      })
      .catch((err) => {
        if (requestId.current === currentRequest) {
          setError(extractErrorMessage(err, 'Не удалось загрузить меню. Проверьте соединение и попробуйте снова.'))
          setDishes([])
        }
      })
      .finally(() => {
        if (requestId.current === currentRequest) setLoading(false)
      })
  }, [params, retryKey])

  const handleAdd = useCallback(
    (dish) => {
      addItem(dish, 1)
      success(`«${dish.name}» в корзине`)
    },
    [addItem, success],
  )

  const resetFilters = () => {
    setCategoryId('all')
    setSearchInput('')
    setMinPrice('')
    setMaxPrice('')
    setSort('')
  }

  const hasFilters = categoryId !== 'all' || searchInput || minPrice || maxPrice || sort
  const activeCategoryName =
    categoryId === 'all'
      ? null
      : categories.find((category) => String(category.id) === String(categoryId))?.name

  // «Блюдо дня» — лучшее по рейтингу блюдо из полного меню.
  // При равном рейтинге берём то, у которого больше отзывов: у блюда с пятью
  // отзывами оценка надёжнее, чем у блюда с одним. Без этого правила ничья
  // решалась произвольно — какое блюдо раньше пришло в ответе, то и попадало
  // на витрину.
  const featured = useMemo(() => {
    const source = allDishes.length ? allDishes : dishes
    if (!source.length) return null
    const withImage = source.filter((dish) => dish?.image && dish.is_available !== false)
    const pool = withImage.length ? withImage : source
    return [...pool].sort((a, b) => {
      const byRating = (Number(b.rating) || 0) - (Number(a.rating) || 0)
      if (byRating !== 0) return byRating
      return (Number(b.reviews_count) || 0) - (Number(a.reviews_count) || 0)
    })[0]
  }, [allDishes, dishes])

  return (
    <>
      <Hero featured={featured} />

      <section id="menu" className="container-page scroll-mt-20 pb-4">
        <div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-accent">Меню</p>
            <h2 className="font-serif text-3xl text-ink sm:text-4xl">
              {activeCategoryName ? activeCategoryName : 'Что сегодня приготовили'}
            </h2>
            <p className="mt-2 text-sm text-muted">
              {loading
                ? 'Обновляем меню…'
                : `Нашли ${dishes.length} ${pluralRu(dishes.length, 'блюдо', 'блюда', 'блюд')}`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setFiltersOpen((prev) => !prev)}
            className="btn-secondary self-start sm:hidden"
            aria-expanded={filtersOpen}
          >
            <FilterIcon className="h-4 w-4" />
            Фильтры
            {hasFilters && <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />}
          </button>
        </div>

        <div className="mb-5">
          <CategoryChips categories={categories} active={categoryId} onChange={setCategoryId} />
        </div>

        <div className={`${filtersOpen ? 'block' : 'hidden'} mb-6 sm:block`}>
          <div className="grid gap-3 rounded-2xl border border-line bg-surface p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-[1.6fr_0.7fr_0.7fr_1fr_auto] lg:items-end">
            <div>
              <label htmlFor="dish-search" className="label">
                Поиск по меню
              </label>
              <div className="relative">
                <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  id="dish-search"
                  type="search"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Латте, сырники, паста…"
                  className="input !pl-9"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => setSearchInput('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted hover:bg-cream hover:text-ink"
                    aria-label="Очистить поиск"
                  >
                    <CloseIcon className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="min-price" className="label">
                Цена от
              </label>
              <input
                id="min-price"
                type="number"
                inputMode="numeric"
                min="0"
                value={minPrice}
                onChange={(event) => setMinPrice(event.target.value)}
                placeholder="0"
                className="input"
              />
            </div>

            <div>
              <label htmlFor="max-price" className="label">
                Цена до
              </label>
              <input
                id="max-price"
                type="number"
                inputMode="numeric"
                min="0"
                value={maxPrice}
                onChange={(event) => setMaxPrice(event.target.value)}
                placeholder="1000"
                className="input"
              />
            </div>

            <div>
              <label htmlFor="sort" className="label">
                Сортировка
              </label>
              <select id="sort" value={sort} onChange={(event) => setSort(event.target.value)} className="input">
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={resetFilters}
              disabled={!hasFilters}
              className="btn-secondary lg:!px-3"
            >
              Сбросить
            </button>
          </div>
        </div>

        {loading ? (
          <DishGridSkeleton count={8} />
        ) : error ? (
          <ErrorState description={error} onRetry={() => setRetryKey((key) => key + 1)} />
        ) : dishes.length === 0 ? (
          <EmptyState
            icon={<SearchIcon className="h-6 w-6" />}
            title="Ничего не нашлось"
            description={
              hasFilters
                ? 'Попробуйте изменить фильтры или поискать другое блюдо — в меню точно есть что-то вкусное.'
                : 'Повара ещё не добавили блюда в меню. Загляните чуть позже.'
            }
            actionLabel={hasFilters ? 'Сбросить фильтры' : undefined}
            onAction={resetFilters}
          />
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {dishes.map((dish, index) => (
              <DishCard key={dish.id} dish={dish} index={index} onAdd={handleAdd} />
            ))}
          </div>
        )}

        {!loading && !error && dishes.length > 0 && (
          <p className="mt-6 text-center text-xs text-muted">
            Все цены указаны в рублях. Оплата картой или наличными при получении.
          </p>
        )}
      </section>

      <AboutSection />
    </>
  )
}
