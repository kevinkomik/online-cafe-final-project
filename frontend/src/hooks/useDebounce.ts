import { useEffect, useState } from 'react'

/**
 * Задерживает значение на `delay` миллисекунд.
 *
 * Нужен для поиска: пока пользователь печатает, запрос к API не уходит.
 * Запрос отправится только после паузы в наборе, а каждое новое нажатие
 * сбрасывает таймер — поэтому лишних обращений к серверу не будет.
 *
 *   const debouncedQuery = useDebounce(query, 300)
 *   useQuery({ queryKey: ['dishes', debouncedQuery], ... })
 *
 * Таймер обязательно очищается при размонтировании и при смене значения:
 * иначе после ухода со страницы сработал бы отложенный вызов setState.
 */
export function useDebounce<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])

  return debounced
}
