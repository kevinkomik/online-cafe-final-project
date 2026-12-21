import { useEffect, useMemo, useRef, useState } from 'react'
import type { InputHTMLAttributes, ReactNode, Ref } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from '../lib/zod'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { extractErrorMessage, extractFieldErrors } from '../api/client'
import type { LoginRequest, RegisterRequest } from '../api/types'
import { BrandMark } from '../components/Layout'
import { SpinnerIcon } from '../components/icons'
import { SITE } from '../lib/site'

const IMAGE = '/auth-photo.jpg'

export type AuthMode = 'login' | 'register'

interface AuthPageProps {
  mode?: AuthMode
}

function AuthAside({ mode }: { mode: AuthMode }) {
  const [imageOk, setImageOk] = useState(true)
  return (
    <aside className="relative hidden overflow-hidden bg-[#241C16] lg:flex lg:w-[46%] lg:flex-col lg:justify-between">
      {imageOk && (
        <img
          src={IMAGE}
          alt=""
          onError={() => setImageOk(false)}
          className="absolute inset-0 h-full w-full object-cover opacity-70"
          aria-hidden="true"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-[#241C16] via-[#241C16]/55 to-[#241C16]/20" aria-hidden="true" />
      <div className="relative z-10 p-10">
        <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-white/85 backdrop-blur">
          <span className="h-1.5 w-1.5 rounded-full bg-gold" />
          {SITE.name}
        </span>
      </div>
      <div className="relative z-10 p-10 text-white">
        <p className="mb-4 font-serif text-4xl leading-tight xl:text-5xl">
          Кофе, еда
          <br />
          и немного тепла
        </p>
        <p className="max-w-md text-sm leading-relaxed text-white/75">
          {mode === 'login'
            ? 'Войдите, чтобы повторять любимые заказы в один клик, следить за статусом доставки и оставлять отзывы.'
            : 'Создайте аккаунт — и мы запомним ваш адрес, телефон и любимый латте. Обещаем не звонить без повода.'}
        </p>
        <div className="mt-8 grid max-w-md grid-cols-3 gap-4 border-t border-white/15 pt-6">
          <div>
            <p className="font-serif text-2xl text-gold">30–40</p>
            <p className="mt-0.5 text-xs text-white/60">минут доставка</p>
          </div>
          <div>
            <p className="font-serif text-2xl text-gold">4.8</p>
            <p className="mt-0.5 text-xs text-white/60">средняя оценка</p>
          </div>
          <div>
            <p className="font-serif text-2xl text-gold">199 ₽</p>
            <p className="mt-0.5 text-xs text-white/60">доставка</p>
          </div>
        </div>
        <p className="mt-8 text-xs text-white/50">
          {SITE.address} · ежедневно {SITE.hours}
        </p>
      </div>
    </aside>
  )
}

/**
 * Поле формы в стиле страницы. Регистрация поля react-hook-form (name/onChange/
 * onBlur/ref) передаётся пропом `registration`, остальные атрибуты — как обычно.
 */
interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'name'> {
  id: string
  label: ReactNode
  error?: string
  registration?: {
    name: string
    onChange: InputHTMLAttributes<HTMLInputElement>['onChange']
    onBlur: InputHTMLAttributes<HTMLInputElement>['onBlur']
    ref: Ref<HTMLInputElement>
  }
}

function Field({ id, label, error, registration, ...props }: FieldProps) {
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <input
        id={id}
        name={id}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className={`input ${error ? 'border-danger/60 focus:border-danger focus:ring-danger/15' : ''}`}
        {...registration}
        {...props}
      />
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-xs font-medium text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

const emailSchema = z
  .string()
  .trim()
  .min(1, 'Укажите email')
  .refine((value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), 'Похоже, email с опечаткой')

/**
 * Схема формы (Ф5). Вход и регистрация используют одно и то же поле значений —
 * различается только набор проверок, поэтому схема собирается по режиму.
 */
function createAuthSchema(isLogin: boolean) {
  const base = z.object({
    email: emailSchema,
    password: z.string(),
    full_name: z.string(),
    phone: z.string(),
  })
  return base.superRefine((values, ctx) => {
    if (!values.password) {
      ctx.addIssue({ code: 'custom', path: ['password'], message: 'Введите пароль' })
    } else if (!isLogin && values.password.length < 8) {
      ctx.addIssue({ code: 'custom', path: ['password'], message: 'Минимум 8 символов' })
    }
    if (isLogin) return
    if (!values.full_name.trim()) {
      ctx.addIssue({ code: 'custom', path: ['full_name'], message: 'Как к вам обращаться?' })
    }
    if (!values.phone.trim()) {
      ctx.addIssue({ code: 'custom', path: ['phone'], message: 'Укажите телефон для связи' })
    } else if (values.phone.replace(/\D/g, '').length < 10) {
      ctx.addIssue({ code: 'custom', path: ['phone'], message: 'Проверьте номер телефона' })
    }
  })
}

type AuthFormValues = z.input<ReturnType<typeof createAuthSchema>>

/** Поля, ошибки которых бэкенд возвращает отдельно от общего сообщения. */
const API_FIELDS = ['email', 'password', 'full_name', 'phone'] as const

export default function AuthPage({ mode = 'login' }: AuthPageProps) {
  const isLogin = mode === 'login'
  const { login, register: registerUser, user, booting } = useAuth()
  const { success } = useToast()
  const navigate = useNavigate()

  // Заголовок вкладки (Ф12) зависит от режима страницы: вход или регистрация.
  useDocumentTitle(isLogin ? 'Вход' : 'Регистрация')

  const [searchParams] = useSearchParams()
  const nextParam = searchParams.get('next')

  const next = useMemo(() => {
    if (!nextParam) return null
    try {
      const decoded = decodeURIComponent(nextParam)
      return decoded.startsWith('/') && !decoded.startsWith('//') ? decoded : null
    } catch {
      return null
    }
  }, [nextParam])

  const [formError, setFormError] = useState('')
  // Отправка идёт через authApi внутри AuthContext, поэтому «занятость» формы
  // держим локально, а не через useMutation.
  const submitting = useRef(false)
  const [pending, setPending] = useState(false)

  const schema = useMemo(() => createAuthSchema(isLogin), [isLogin])

  const { register, handleSubmit, setError, clearErrors, formState } = useForm<AuthFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '', full_name: '', phone: '' },
  })

  // Уже авторизованного гостя уводим туда, куда он шёл (или в админку/меню).
  useEffect(() => {
    if (!booting && user) {
      void navigate(next ?? (user.role === 'admin' ? '/admin/stats' : '/'), { replace: true })
    }
  }, [booting, user, next, navigate])

  const onSubmit = handleSubmit(async (values) => {
    if (submitting.current) return
    submitting.current = true
    setPending(true)
    setFormError('')
    try {
      const loggedUser = isLogin
        ? await login({ email: values.email.trim(), password: values.password } satisfies LoginRequest)
        : await registerUser({
            email: values.email.trim(),
            password: values.password,
            full_name: values.full_name.trim(),
            phone: values.phone.trim(),
          } satisfies RegisterRequest)
      success(isLogin ? 'Добро пожаловать!' : 'Аккаунт создан. Добро пожаловать!')
      void navigate(next ?? (loggedUser.role === 'admin' ? '/admin/stats' : '/'), { replace: true })
      return
    } catch (error) {
      const apiFieldErrors = extractFieldErrors(error)
      let mapped = false
      API_FIELDS.forEach((field) => {
        const message = apiFieldErrors[field]
        if (!message) return
        mapped = true
        clearErrors(field)
        setError(field, { type: 'server', message })
      })
      if (!mapped) {
        const message = extractErrorMessage(
          error,
          isLogin ? 'Неверный email или пароль' : 'Не удалось создать аккаунт',
        )
        // DRF на неверные данные отвечает английской фразой про «no active
        // account». Показывать её посетителю кафе нельзя — подменяем на
        // понятную. Проверяем именно текст, потому что статус 401 бывает
        // и у других случаев (например, истёк токен).
        const isDriverDefault = /no active account|given credentials/i.test(message)
        setFormError(
          isDriverDefault
            ? isLogin
              ? 'Неверный email или пароль'
              : 'Не удалось создать аккаунт'
            : message,
        )
      }
    } finally {
      submitting.current = false
      setPending(false)
    }
  })

  return (
    <div className="flex min-h-screen bg-cream">
      <AuthAside mode={mode} />

      <div className="flex w-full flex-col lg:w-[54%]">
        <div className="flex items-center justify-between px-5 py-5 sm:px-8">
          <BrandMark />
          <Link to="/" className="text-sm font-medium text-muted transition-colors hover:text-ink">
            На главную
          </Link>
        </div>

        <div className="flex flex-1 items-center justify-center px-5 py-8 sm:px-8">
          <div className="w-full max-w-md animate-fade-up">
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-accent">
              {isLogin ? 'С возвращением' : 'Добро пожаловать'}
            </p>
            <h1 className="text-3xl font-semibold text-ink sm:text-4xl">
              {isLogin ? 'Вход в аккаунт' : 'Создать аккаунт'}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              {isLogin
                ? 'Введите email и пароль — и продолжим с любимыми блюдами.'
                : 'Пара минут — и заказ будет оформляться в один клик.'}
            </p>

            <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate>
              {!isLogin && (
                <Field
                  id="full_name"
                  label="Имя и фамилия"
                  type="text"
                  autoComplete="name"
                  placeholder="Иван Петров"
                  error={formState.errors.full_name?.message}
                  registration={register('full_name')}
                />
              )}

              <Field
                id="email"
                label="Email"
                type="email"
                autoComplete="email"
                placeholder="you@example.ru"
                error={formState.errors.email?.message}
                registration={register('email')}
              />

              {!isLogin && (
                <Field
                  id="phone"
                  label="Телефон"
                  type="tel"
                  autoComplete="tel"
                  placeholder="+7 (999) 000-11-22"
                  error={formState.errors.phone?.message}
                  registration={register('phone')}
                />
              )}

              <Field
                id="password"
                label="Пароль"
                type="password"
                autoComplete={isLogin ? 'current-password' : 'new-password'}
                placeholder={isLogin ? 'Ваш пароль' : 'Минимум 8 символов'}
                error={formState.errors.password?.message}
                registration={register('password')}
              />

              {formError && (
                <div className="rounded-xl border border-danger/25 bg-danger/5 px-4 py-3 text-sm text-danger" role="alert">
                  {formError}
                </div>
              )}

              <button type="submit" className="btn-primary w-full !py-3" disabled={pending}>
                {pending && <SpinnerIcon className="h-4 w-4 animate-spin" />}
                {pending
                  ? isLogin
                    ? 'Входим…'
                    : 'Создаём аккаунт…'
                  : isLogin
                    ? 'Войти'
                    : 'Зарегистрироваться'}
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-muted">
              {isLogin ? (
                <>
                  Ещё нет аккаунта?{' '}
                  <Link to={`/register${next ? `?next=${encodeURIComponent(next)}` : ''}`} className="link font-medium">
                    Зарегистрироваться
                  </Link>
                </>
              ) : (
                <>
                  Уже с нами?{' '}
                  <Link to={`/login${next ? `?next=${encodeURIComponent(next)}` : ''}`} className="link font-medium">
                    Войти
                  </Link>
                </>
              )}
            </p>

            {isLogin && (
              <div className="mt-8 rounded-xl border border-line bg-surface/60 px-4 py-3 text-xs leading-relaxed text-muted">
                <p className="font-semibold text-ink">Тестовые аккаунты</p>
                <p className="mt-1">Клиент: client@cafe.ru / client12345</p>
                <p>Админ: admin@cafe.ru / admin12345</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
