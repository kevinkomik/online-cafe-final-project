import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import QuantityStepper from './QuantityStepper'

describe('QuantityStepper', () => {
  it('показывает текущее количество и доступные кнопки', () => {
    render(<QuantityStepper value={3} onChange={() => {}} />)

    expect(screen.getByRole('group', { name: 'Количество' })).toHaveTextContent('3')
    expect(screen.getByRole('button', { name: 'Увеличить количество' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Уменьшить количество' })).toBeEnabled()
  })

  it('увеличивает и уменьшает значение на единицу', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<QuantityStepper value={2} onChange={onChange} min={1} max={5} />)

    await user.click(screen.getByRole('button', { name: 'Увеличить количество' }))
    expect(onChange).toHaveBeenLastCalledWith(3)

    await user.click(screen.getByRole('button', { name: 'Уменьшить количество' }))
    expect(onChange).toHaveBeenLastCalledWith(1)
    expect(onChange).toHaveBeenCalledTimes(2)
  })

  it('блокирует уменьшение на минимуме', () => {
    render(<QuantityStepper value={1} onChange={() => {}} min={1} />)

    expect(screen.getByRole('button', { name: 'Уменьшить количество' })).toBeDisabled()
  })

  it('блокирует увеличение на максимуме', () => {
    render(<QuantityStepper value={99} onChange={() => {}} max={99} />)

    expect(screen.getByRole('button', { name: 'Увеличить количество' })).toBeDisabled()
  })

  it('поддерживает свой label и компактный размер', () => {
    render(<QuantityStepper value={1} onChange={() => {}} size="sm" label="Количество «Латте»" />)

    expect(screen.getByRole('group', { name: 'Количество «Латте»' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Увеличить количество' })).toHaveClass('h-8', 'w-8')
  })
})
