import { useEffect, useState } from 'react'
import { dishGradient, getImageUrl } from '../lib/format'

/** Минимум данных, которые нужны компоненту для картинки блюда. */
export interface DishImageSource {
  id?: number | string | null
  name?: string | null
  image?: string | null
}

export interface DishImageProps {
  dish?: DishImageSource | null
  image?: string | null
  name?: string | null
  className?: string
  imgClassName?: string
  alt?: string
}

/**
 * Dish image with a warm gradient fallback showing the dish initial.
 */
export default function DishImage({
  dish,
  image,
  name,
  className = '',
  imgClassName = '',
  alt,
}: DishImageProps) {
  const src = getImageUrl(image ?? dish?.image)
  const label = name ?? dish?.name ?? 'Блюдо'
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [src])

  const showImage = Boolean(src) && !failed
  const gradient = dishGradient(dish?.id ?? label)

  return (
    <div className={`relative overflow-hidden bg-[#efe4d6] ${className}`}>
      {showImage ? (
        <img
          src={src ?? undefined}
          alt={alt ?? label}
          loading="lazy"
          onError={() => setFailed(true)}
          className={`h-full w-full object-cover ${imgClassName}`}
        />
      ) : (
        <div
          className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${gradient}`}
          role="img"
          aria-label={`${label} — изображение отсутствует`}
        >
          <span className="select-none font-serif text-4xl text-white/85 drop-shadow-sm">
            {label.trim().charAt(0).toUpperCase() || '?'}
          </span>
        </div>
      )}
    </div>
  )
}
