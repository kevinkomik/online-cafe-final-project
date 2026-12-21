import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import StatusPill from './StatusPill'

describe('StatusPill', () => {
  it('берёт подпись из справочника статусов', () => {
    render(<StatusPill status="cooking" />)

    expect(screen.getByText('Готовится')).toBeInTheDocument()
  })

  it('подставляет тон статуса из справочника', () => {
    const { container } = render(<StatusPill status="ready" />)

    const pill = container.querySelector('span')
    expect(pill).toHaveTextContent('Готов')
    expect(pill).toHaveClass('text-success')
  })

  it('отдаёт приоритет переданной подписи', () => {
    render(<StatusPill status="new" label="Принят оператором" />)

    expect(screen.getByText('Принят оператором')).toBeInTheDocument()
    expect(screen.queryByText('Новый')).not.toBeInTheDocument()
  })

  it('показывает «сырой» статус, если он неизвестен', () => {
    render(<StatusPill status="archived" />)

    expect(screen.getByText('archived')).toBeInTheDocument()
  })

  it('показывает прочерк без статуса', () => {
    render(<StatusPill />)

    expect(screen.getByText('—')).toBeInTheDocument()
  })

  it('применяет переданный тон и дополнительный класс', () => {
    const { container } = render(<StatusPill status="cancelled" tone="danger" className="mt-2" />)

    const pill = container.querySelector('span')
    expect(pill).toHaveClass('text-danger')
    expect(pill).toHaveClass('mt-2')
    expect(pill).toHaveTextContent('Отменён')
  })
})
