import { act, render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { criarSala, entrarNaSala, type SalaNaLista } from '../src/api/salas'
import { CHAVE_DAS_CHAVES_DE_DONO, chaveDeDonoDe, guardarChaveDeDono, moverChaveDeDono } from '../src/salas/chavesDeDono'
import { ColunaDeSalas } from '../src/telas/Casca/ColunaDeSalas'
import { ProvedorDoMenuDaPessoa } from '../src/telas/Casca/MenuDaPessoa'
import type { SalaAtual } from '../src/telas/Casca/tipos'

function responder(corpo: unknown, status = 200) {
  ;(fetch as unknown as Mock).mockResolvedValueOnce(
    new Response(status === 204 ? null : JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } }),
  )
}

function corpoDoPedido(indice = 0): Record<string, unknown> {
  const [, init] = (fetch as unknown as Mock).mock.calls[indice]!
  return JSON.parse((init as RequestInit).body as string) as Record<string, unknown>
}

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('fetch', vi.fn())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const credenciais = (parcial: Record<string, unknown> = {}) => ({
  token: 't',
  urlSfu: 'wss://sfu',
  slug: 'jogatina',
  nomeDaSala: 'Jogatina',
  identidade: 'ana-000001',
  nome: 'Ana',
  ...parcial,
})

describe('chaves de dono no navegador (ADR 0026)', () => {
  it('guarda por slug, segue a troca de slug e esquece depois de um mês', () => {
    guardarChaveDeDono('jogatina', 'k1', 1_000)
    expect(chaveDeDonoDe('jogatina', 2_000)).toBe('k1')

    moverChaveDeDono('jogatina', 'lua-cheia', 3_000)
    expect(chaveDeDonoDe('jogatina', 3_000)).toBeUndefined()
    expect(chaveDeDonoDe('lua-cheia', 3_000)).toBe('k1')

    expect(chaveDeDonoDe('lua-cheia', 3_000 + 31 * 24 * 60 * 60 * 1000)).toBeUndefined()
  })

  it('armazenamento estranho não derruba nada', () => {
    localStorage.setItem(CHAVE_DAS_CHAVES_DE_DONO, '{"versao":1,"chaves":[1,2]}')
    expect(chaveDeDonoDe('jogatina')).toBeUndefined()
    guardarChaveDeDono('jogatina', 'k1')
    expect(chaveDeDonoDe('jogatina')).toBe('k1')
  })

  it('criar guarda a chave que chegou; entrar manda a guardada', async () => {
    responder(credenciais({ dono: true, chaveDeDono: 'k-nova' }), 201)
    await criarSala({ nome: 'Jogatina', seuNome: 'Ana' })
    expect(chaveDeDonoDe('jogatina')).toBe('k-nova')

    responder(credenciais({ dono: true }))
    await entrarNaSala('jogatina', { seuNome: 'Ana' })
    expect(corpoDoPedido(1)).toMatchObject({ chaveDeDono: 'k-nova' })
  })

  it('entrar por um slug antigo leva a chave para o slug de agora', async () => {
    guardarChaveDeDono('eclipse', 'k1')
    responder(credenciais({ slug: 'lua-cheia', dono: true }))

    await entrarNaSala('eclipse', { seuNome: 'Ana' })

    expect(chaveDeDonoDe('eclipse')).toBeUndefined()
    expect(chaveDeDonoDe('lua-cheia')).toBe('k1')
  })
})

describe('a coluna de salas', () => {
  const comPrevia: SalaNaLista = {
    slug: 'cinema',
    nome: 'Cinema',
    pessoas: ['Bea'],
    presentes: [{ nome: 'Bea', aoVivo: true, microfoneAberto: false, previa: 'abc' }],
    telasNoAr: 1,
    cheia: false,
  }

  const salaAtual: SalaAtual = {
    slug: 'jogatina',
    nome: 'Jogatina',
    privada: false,
    fixa: true,
    aMostra: true,
    pessoas: [
      { chave: 'a', identidade: 'ana-000001', nome: 'Ana', aoVivo: false, microfoneAberto: true, proprio: true },
      { chave: 'b', identidade: 'cid-000002', nome: 'Cid', aoVivo: false, microfoneAberto: true },
    ],
  }

  function coluna(dono: boolean) {
    render(
      <ProvedorDoMenuDaPessoa dono={dono} slug="jogatina" token="tok" aoFalhar={vi.fn()}>
        <ColunaDeSalas noAr={[comPrevia]} carregando={false} erro={null} salaAtual={salaAtual} aoEscolher={vi.fn()} aoAssistir={vi.fn()} />
      </ProvedorDoMenuDaPessoa>,
    )
  }

  it('a foto da Tela no ar só aparece num popup com o mouse em cima de quem transmite', async () => {
    const usuario = userEvent.setup()
    const aoAssistir = vi.fn()
    render(
      <ColunaDeSalas noAr={[comPrevia]} carregando={false} erro={null} salaAtual={null} aoEscolher={vi.fn()} aoAssistir={aoAssistir} />,
    )
    expect(document.querySelector('img')).toBeNull()

    await usuario.hover(screen.getByRole('button', { name: 'Assistir a tela de Bea' }))
    const popup = screen.getByRole('dialog', { name: 'Prévia da tela de Bea' })
    expect(popup.querySelector('img')).toHaveAttribute('src', '/api/previas/abc')

    await usuario.click(screen.getByRole('button', { name: 'Assistir' }))
    expect(aoAssistir).toHaveBeenCalledWith('cinema', expect.objectContaining({ nome: 'Bea' }))
  })

  it('o popup fecha quando o mouse sai, e não abre no toque', async () => {
    render(
      <ColunaDeSalas noAr={[comPrevia]} carregando={false} erro={null} salaAtual={null} aoEscolher={vi.fn()} aoAssistir={vi.fn()} />,
    )
    const linha = screen.getByRole('button', { name: 'Assistir a tela de Bea' }).closest('li')!

    fireEvent.pointerEnter(linha, { pointerType: 'touch' })
    expect(screen.queryByRole('dialog')).toBeNull()

    vi.useFakeTimers()
    try {
      fireEvent.pointerEnter(linha, { pointerType: 'mouse' })
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      fireEvent.pointerLeave(linha, { pointerType: 'mouse' })
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      await act(() => vi.advanceTimersByTimeAsync(200))
      expect(screen.queryByRole('dialog')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('o dono abre o menu no botão direito e remove a Pessoa', async () => {
    const usuario = userEvent.setup()
    coluna(true)
    responder(null, 204)

    fireEvent.contextMenu(screen.getByText('Cid'))
    await usuario.click(screen.getByRole('menuitem', { name: 'Remover Cid da sala' }))

    const [url, init] = (fetch as unknown as Mock).mock.calls[0]!
    expect(String(url)).toMatch(/\/api\/salas\/jogatina\/remover$/)
    expect((init as RequestInit).headers).toMatchObject({ authorization: 'Bearer tok' })
    expect(corpoDoPedido()).toEqual({ identidade: 'cid-000002' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('sem ser dono, ou na própria linha, o botão direito é o do navegador', () => {
    coluna(false)
    expect(fireEvent.contextMenu(screen.getByText('Cid'))).toBe(true)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('o dono não tem menu sobre si mesmo', () => {
    coluna(true)
    expect(fireEvent.contextMenu(screen.getByText('Ana'))).toBe(true)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })
})
