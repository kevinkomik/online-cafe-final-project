import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import DishImage from './DishImage'

/**
 * DishImage показывает <img>, если ссылка валидная (http/https, /media/... или
 * data:), и градиентную заглушку с первой буквой названия во всех остальных
 * случаях, включая ошибку загрузки картинки.
 */
describe('DishImage', () => {
  it('показывает картинку блюда', () => {
    render(<DishImage dish={{ id: 1, name: 'Латте', image: '/media/dishes/latte.jpg' }} className="h-20 w-20" />)

    const img = screen.getByRole('img', { name: 'Латте' })
    expect(img).toHaveAttribute('src', '/media/dishes/latte.jpg')
    expect(img).toHaveAttribute('loading', 'lazy')
  })

  it('принимает src и alt через пропсы', () => {
    render(<DishImage image="https://cdn.example.com/tea.jpg" name="Чай" alt="Чай с чабрецом" />)

    expect(screen.getByRole('img', { name: 'Чай с чабрецом' })).toHaveAttribute(
      'src',
      'https://cdn.example.com/tea.jpg',
    )
  })

  it('подставляет заглушку с первой буквой, если картинки нет', () => {
    render(<DishImage dish={{ id: 2, name: 'чизкейк' }} />)

    const fallback = screen.getByRole('img', { name: 'чизкейк — изображение отсутствует' })
    expect(fallback).toHaveTextContent('Ч')
  })

  it('считает «голое» имя файла отсутствующей картинкой', () => {
    render(<DishImage name="Смузи" image="smoothie.jpg" />)

    expect(screen.getByRole('img', { name: 'Смузи — изображение отсутствует' })).toBeInTheDocument()
  })

  it('переходит на заглушку при ошибке загрузки', () => {
    render(<DishImage dish={{ id: 3, name: 'Сырники', image: '/media/dishes/missing.jpg' }} />)

    fireEvent.error(screen.getByRole('img', { name: 'Сырники' }))

    expect(screen.getByRole('img', { name: 'Сырники — изображение отсутствует' })).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'Сырники' })).not.toBeInTheDocument()
  })

  it('для блюда без названия использует подпись по умолчанию', () => {
    render(<DishImage />)

    const fallback = screen.getByRole('img', { name: 'Блюдо — изображение отсутствует' })
    expect(fallback).toHaveTextContent('Б')
  })
})
