import { describe, expect, it } from 'vitest'
import { estacaoDe, marcarEstacao } from '../src/estacao'

describe('estacaoDe', () => {
  it('o Natal vai de 30 de novembro ao Dia de Reis', () => {
    expect(estacaoDe(new Date(2026, 10, 29, 23, 59))).toBeNull()
    expect(estacaoDe(new Date(2026, 10, 30, 0, 0))).toBe('natal')
    expect(estacaoDe(new Date(2026, 11, 1))).toBe('natal')
    expect(estacaoDe(new Date(2026, 11, 31))).toBe('natal')
    expect(estacaoDe(new Date(2027, 0, 6, 23, 59))).toBe('natal')
    expect(estacaoDe(new Date(2027, 0, 7))).toBeNull()
    expect(estacaoDe(new Date(2027, 6, 15))).toBeNull()
  })
})

describe('marcarEstacao', () => {
  const dezembro = new Date(2026, 11, 10)
  const julho = new Date(2027, 6, 10)

  it('na época marca a raiz, fora dela tira', () => {
    const raiz = document.createElement('div')
    marcarEstacao(raiz, dezembro, '')
    expect(raiz.dataset.estacao).toBe('natal')
    marcarEstacao(raiz, julho, '')
    expect(raiz.dataset.estacao).toBeUndefined()
  })

  it('?estacao= vence o calendário para os dois lados', () => {
    const raiz = document.createElement('div')
    marcarEstacao(raiz, julho, '?estacao=natal')
    expect(raiz.dataset.estacao).toBe('natal')
    marcarEstacao(raiz, dezembro, '?estacao=nenhuma')
    expect(raiz.dataset.estacao).toBeUndefined()
    marcarEstacao(raiz, julho, '?estacao=carnaval')
    expect(raiz.dataset.estacao).toBeUndefined()
  })
})
