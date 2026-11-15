import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes, useLocation } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { LinkOculto } from '../src/telas/LinkOculto/LinkOculto'
import { montar } from './apoio/montar'
import { chamadas, servir } from './apoio/servidorFalso'

function Onde() {
  const local = useLocation()
  return <output data-testid="onde">{local.pathname}</output>
}

describe('endereço mascarado aberto fora da aba (ADR 0024)', () => {
  it('explica que foi escondido, não entra nem cria Sala, e leva ao saguão', async () => {
    servir({ 'GET /api/salas': { corpo: [] } })
    const usuario = userEvent.setup()
    montar(
      <>
        <Routes>
          <Route path="/oculta/*" element={<LinkOculto />} />
          <Route path="/" element={<div>início</div>} />
        </Routes>
        <Onde />
      </>,
      '/oculta/eclipse',
    )

    const dialogo = screen.getByRole('dialog', { name: 'Este endereço foi escondido' })
    expect(dialogo).toHaveTextContent('Convidar')
    expect(chamadas.some((c) => c.metodo === 'POST')).toBe(false)

    await usuario.click(within(dialogo).getByRole('button', { name: 'Ir ao saguão' }))
    expect(screen.getByTestId('onde')).toHaveTextContent(/^\/$/)
  })
})
