import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { extractErrorMessage, extractFieldErrors } from '../api/client'
import { BrandMark } from '../components/Layout'
import { SpinnerIcon } from '../components/icons'
import { SITE } from '../lib/site'

const IMAGE = '/auth-photo.jpg'

function AuthAside({ mode }) {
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

function Field({ id, label, error, ...props }) {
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

export default function AuthPage({ mode = 'login' }) {
  const isLogin = mode === 'login'
  const { login, register, user, booting } = useAuth()
  const { success } = useToast()
  const navigate = useNavigate()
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

  const [form, setForm] = useState({
    email: '',
    password: '',
    full_name: '',
    phone: '',
  })
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!booting && user) {
      navigate(next || (user.role === 'admin' ? '/admin/stats' : '/'), { replace: true })
    }
  }, [booting, user, next, navigate])

  const setField = (key) => (event) => {
    setForm((prev) => ({ ...prev, [key]: event.target.value }))
    setErrors((prev) => ({ ...prev, [key]: undefined }))
  }

  const validate = () => {
    const nextErrors = {}
    if (!form.email.trim()) nextErrors.email = 'Укажите email'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) nextErrors.email = 'Похоже, email с опечаткой'
    if (!form.password) nextErrors.password = 'Введите пароль'
    else if (!isLogin && form.password.length < 8) nextErrors.password = 'Минимум 8 символов'
    if (!isLogin) {
      if (!form.full_name.trim()) nextErrors.full_name = 'Как к вам обращаться?'
      if (!form.phone.trim()) nextErrors.phone = 'Укажите телефон для связи'
      else if (form.phone.replace(/\D/g, '').length < 10) nextErrors.phone = 'Проверьте номер телефона'
    }
    return nextErrors
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (submitting) return
    setFormError('')
    const validationErrors = validate()
    if (Object.keys(validationErrors).length) {
      setErrors(validationErrors)
      return
    }

    setSubmitting(true)
    try {
      const payload = isLogin
        ? { email: form.email.trim(), password: form.password }
        : {
            email: form.email.trim(),
            password: form.password,
            full_name: form.full_name.trim(),
            phone: form.phone.trim(),
          }
      const loggedUser = isLogin ? await login(payload) : await register(payload)
      success(isLogin ? 'Добро пожаловать!' : 'Аккаунт создан. Добро пожаловать!')
      navigate(next || (loggedUser?.role === 'admin' ? '/admin/stats' : '/'), { replace: true })
    } catch (error) {
      const apiFieldErrors = extractFieldErrors(error)
      const mapped = {}
      if (apiFieldErrors.email) mapped.email = Array.isArray(apiFieldErrors.email) ? apiFieldErrors.email[0] : apiFieldErrors.email
      if (apiFieldErrors.password) mapped.password = String(apiFieldErrors.password)
      if (apiFieldErrors.full_name) mapped.full_name = String(apiFieldErrors.full_name)
      if (apiFieldErrors.phone) mapped.phone = String(apiFieldErrors.phone)
      if (apiFieldErrors.non_field_errors) mapped.password = String(apiFieldErrors.non_field_errors)
      setErrors(mapped)
      const message = extractErrorMessage(
        error,
        isLogin ? 'Неверный email или пароль' : 'Не удалось создать аккаунт',
      )
      if (!Object.keys(mapped).length) setFormError(message)
      else if (error?.response?.status === 401) setFormError('Неверный email или пароль')
    } finally {
      setSubmitting(false)
    }
  }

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

            <form onSubmit={handleSubmit} className="mt-8 space-y-4" noValidate>
              {!isLogin && (
                <Field
                  id="full_name"
                  label="Имя и фамилия"
                  type="text"
                  autoComplete="name"
                  placeholder="Иван Петров"
                  value={form.full_name}
                  onChange={setField('full_name')}
                  error={errors.full_name}
                />
              )}

              <Field
                id="email"
                label="Email"
                type="email"
                autoComplete="email"
                placeholder="you@example.ru"
                value={form.email}
                onChange={setField('email')}
                error={errors.email}
              />

              {!isLogin && (
                <Field
                  id="phone"
                  label="Телефон"
                  type="tel"
                  autoComplete="tel"
                  placeholder="+7 (999) 000-11-22"
                  value={form.phone}
                  onChange={setField('phone')}
                  error={errors.phone}
                />
              )}

              <Field
                id="password"
                label="Пароль"
                type="password"
                autoComplete={isLogin ? 'current-password' : 'new-password'}
                placeholder={isLogin ? 'Ваш пароль' : 'Минимум 8 символов'}
                value={form.password}
                onChange={setField('password')}
                error={errors.password}
              />

              {formError && (
                <div className="rounded-xl border border-danger/25 bg-danger/5 px-4 py-3 text-sm text-danger" role="alert">
                  {formError}
                </div>
              )}

              <button type="submit" className="btn-primary w-full !py-3" disabled={submitting}>
                {submitting && <SpinnerIcon className="h-4 w-4 animate-spin" />}
                {submitting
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
