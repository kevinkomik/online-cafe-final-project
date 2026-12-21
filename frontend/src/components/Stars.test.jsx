import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import Stars, { StarsInput } from './Stars'

describe('Stars', () => {
  it('показывает оценку и количество отзывов', () => {
    render(<Stars value={4.2} count={7} />)

    const root = screen.getByLabelText('Рейтинг 4.2 из 5')
    expect(root).toBeInTheDocument()
    expect(root.textContent).toBe('4.2(7)')
  })

  it('закрашивает по одной звезде за каждый балл', () => {
    const { container } = render(<Stars value={3} />)

    expect(container.querySelectorAll('svg')).toHaveLength(5)
    expect(container.querySelectorAll('svg[fill="currentColor"]')).toHaveLength(3)
  })

  it('для нулевого рейтинга показывает прочерк', () => {
    const { container } = render(<Stars value={0} />)

    expect(screen.getByLabelText('Рейтинг 0.0 из 5')).toBeInTheDocument()
    expect(container.textContent).toContain('—')
    expect(container.querySelectorAll('svg[fill="currentColor"]')).toHaveLength(0)
  })

  it('не падает на нечисловом значении', () => {
    render(<Stars value="не число" />)

    expect(screen.getByLabelText('Рейтинг 0.0 из 5')).toBeInTheDocument()
  })

  it('умеет скрывать числовое значение', () => {
    const { container } = render(<Stars value={4.5} showValue={false} />)

    expect(container.textContent).toBe('')
    expect(container.querySelectorAll('svg[fill="currentColor"]')).toHaveLength(5)
  })
})

describe('StarsInput', () => {
  it('сообщает выбранную оценку', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<StarsInput value={0} onChange={onChange} />)

    expect(screen.getByRole('radiogroup', { name: 'Оценка блюда' })).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: '4 из 5' }))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(4)
  })

  it('помечает выбранную оценку через aria-checked', () => {
    render(<StarsInput value={5} onChange={() => {}} />)

    expect(screen.getByRole('radio', { name: '5 из 5' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: '4 из 5' })).toHaveAttribute('aria-checked', 'false')
  })
})
