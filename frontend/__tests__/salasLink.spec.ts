import { afterEach, describe, expect, it } from 'vitest'
import {
  enderecoDaSala,
  fraseDaGuarda,
  palpiteDoSlug,
} from '../src/salas/link'
import {
  CHAVE_DAS_SUAS_SALAS,
  esquecerSala,
  LIMITE_DE_SUAS_SALAS,
  lembrarSala,
  lerSuasSalas,
  salaLembrada,
} from '../src/salas/suasSalas'

afterEach(() => localStorage.clear())

describe('link da sala', () => {
  it('o link é só o slug (ADR 0024)', () => {
    expect(enderecoDaSala('eclipse')).toBe('/sala/eclipse')
    expect(enderecoDaSala('cafe-da-noite-7f3a91')).toBe('/sala/cafe-da-noite-7f3a91')
  })

  it('a frase do prazo é uma só para cada tipo', () => {
    expect(fraseDaGuarda(true)).toBe('Volta pelo mesmo link depois que todos saírem.')
    expect(fraseDaGuarda(false)).toBe('Some quando todos saírem.')
  })

  it('o palpite do slug tira o sufixo da privada e devolve espaços', () => {
    expect(palpiteDoSlug('eclipse-3')).toEqual({ nome: 'Eclipse 3', privada: false })
    expect(palpiteDoSlug('cafe-da-noite-7f3a91')).toEqual({ nome: 'Cafe da noite', privada: true })
  })
})

describe('suas salas', () => {
  const eclipse = { slug: 'eclipse', nome: 'Eclipse', privada: false }

  it('lembrar põe no topo, e lembrar de novo não duplica', () => {
    lembrarSala(eclipse, undefined, 1000)
    lembrarSala({ ...eclipse, slug: 'lua', nome: 'Lua' }, undefined, 2000)
    lembrarSala({ ...eclipse, nome: 'Eclipse!' }, undefined, 3000)

    expect(lerSuasSalas(3000).map((sala) => [sala.slug, sala.nome])).toEqual([
      ['eclipse', 'Eclipse!'],
      ['lua', 'Lua'],
    ])
  })

  it('a Sala que mudou de nome substitui o item antigo', () => {
    lembrarSala(eclipse, undefined, 1000)
    lembrarSala({ ...eclipse, slug: 'lua', nome: 'Lua' }, 'eclipse', 2000)

    expect(lerSuasSalas(2000).map((sala) => sala.slug)).toEqual(['lua'])
  })

  it('guarda no máximo o limite, e a mais antiga sai', () => {
    for (let i = 0; i <= LIMITE_DE_SUAS_SALAS; i++) lembrarSala({ ...eclipse, slug: `s-${i}` }, undefined, 1000 + i)

    const salas = lerSuasSalas(5000)
    expect(salas).toHaveLength(LIMITE_DE_SUAS_SALAS)
    expect(salas.some((sala) => sala.slug === 's-0')).toBe(false)
  })

  it('esquece depois de 3 dias e quando a pessoa tira da lista', () => {
    lembrarSala(eclipse, undefined, 0)
    expect(lerSuasSalas(3 * 24 * 60 * 60 * 1000 - 1)).toHaveLength(1)
    expect(lerSuasSalas(3 * 24 * 60 * 60 * 1000)).toEqual([])

    lembrarSala(eclipse)
    expect(salaLembrada('eclipse')).not.toBeNull()
    esquecerSala('eclipse')
    expect(salaLembrada('eclipse')).toBeNull()
  })

  it('leitura tolerante: item estranho sai, versão errada ou JSON quebrado viram lista vazia', () => {
    localStorage.setItem(
      CHAVE_DAS_SUAS_SALAS,
      JSON.stringify({ versao: 1, salas: [{ ...eclipse, em: Date.now() }, { slug: 3 }] }),
    )
    expect(lerSuasSalas().map((sala) => sala.slug)).toEqual(['eclipse'])

    // Item de antes do ADR 0024, com a assinatura do link: continua valendo, sem ela.
    localStorage.setItem(
      CHAVE_DAS_SUAS_SALAS,
      JSON.stringify({ versao: 1, salas: [{ ...eclipse, assinatura: 'a.b', em: Date.now() }] }),
    )
    expect(lerSuasSalas()).toEqual([{ ...eclipse, em: expect.any(Number) }])

    localStorage.setItem(CHAVE_DAS_SUAS_SALAS, JSON.stringify({ versao: 9, salas: [] }))
    expect(lerSuasSalas()).toEqual([])

    localStorage.setItem(CHAVE_DAS_SUAS_SALAS, '{')
    expect(lerSuasSalas()).toEqual([])
  })
})
