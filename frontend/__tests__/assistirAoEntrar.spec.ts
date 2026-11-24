import { afterEach, describe, expect, it } from 'vitest'
import {
  esquecerPedidoParaAssistir,
  pedidoParaAssistir,
  pedirParaAssistir,
  VALIDADE_DO_PEDIDO_MS,
} from '../src/salas/assistirAoEntrar'

afterEach(() => esquecerPedidoParaAssistir())

describe('o pedido de assistir ao entrar', () => {
  it('vale para a Sala pedida, e só para ela', () => {
    pedirParaAssistir('jogatina', 'Bia', 1_000)
    expect(pedidoParaAssistir('jogatina', 1_000)).toBe('Bia')
    expect(pedidoParaAssistir('reuniao', 1_000)).toBeNull()
  })

  it('vence depois de um minuto', () => {
    pedirParaAssistir('jogatina', 'Bia', 0)
    expect(pedidoParaAssistir('jogatina', VALIDADE_DO_PEDIDO_MS + 1)).toBeNull()
    expect(pedidoParaAssistir('jogatina', 0)).toBeNull()
  })

  it('o pedido novo substitui o anterior', () => {
    pedirParaAssistir('jogatina', 'Bia', 0)
    pedirParaAssistir('reuniao', 'Cid', 0)
    expect(pedidoParaAssistir('jogatina', 0)).toBeNull()
    expect(pedidoParaAssistir('reuniao', 0)).toBe('Cid')
  })
})
