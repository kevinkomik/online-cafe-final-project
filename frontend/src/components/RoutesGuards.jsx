import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { SpinnerIcon } from '../components/icons'

function FullScreenLoader({ label = 'Загружаем…' }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-muted">
      <SpinnerIcon className="h-8 w-8 animate-spin text-accent" />
      <p className="text-sm">{label}</p>
    </div>
  )
}

export function ProtectedRoute({ children }) {
  const { user, booting } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    if (!booting && !user) {
      const next = encodeURIComponent(`${location.pathname}${location.search}`)
      navigate(`/login?next=${next}`, { replace: true })
    }
  }, [booting, user, location.pathname, location.search, navigate])

  if (booting) return <FullScreenLoader label="Проверяем авторизацию…" />
  if (!user) return <FullScreenLoader label="Перенаправляем на вход…" />
  return children
}

export function AdminRoute({ children }) {
  const { user, booting } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    if (booting) return
    if (!user) {
      const next = encodeURIComponent(`${location.pathname}${location.search}`)
      navigate(`/login?next=${next}`, { replace: true })
    } else if (user.role !== 'admin') {
      navigate('/', { replace: true })
    }
  }, [booting, user, location.pathname, location.search, navigate])

  if (booting) return <FullScreenLoader label="Проверяем доступ…" />
  if (!user || user.role !== 'admin') return <FullScreenLoader label="Недостаточно прав…" />
  return children
}
