import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RoomEvent, type Room } from 'livekit-client'
import { Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest'
import type { Credenciais } from '../src/api/salas'
import { gravarPreferencias } from '../src/preferencias'
import { lembrarSala, lerSuasSalas } from '../src/salas/suasSalas'
import { CHAVE_DA_SESSAO } from '../src/sessao/sessao'
import { Sala } from '../src/telas/Sala/Sala'
import { montar } from './apoio/montar'
import { emitirNaSala, participanteFalso, salaFalsa } from './apoio/salaFalsa'
import { credenciaisFalsas, guardarSessao } from './apoio/sessaoFalsa'
import { chamadas, servir } from './apoio/servidorFalso'

const falso = vi.hoisted(() => ({
  sala: null as Room | null,
  /** Cada credencial com que o `useSala` foi chamado: outra identidade = outra conexão. */
  credenciaisVistas: [] as unknown[],
}))

vi.mock('../src/sala/useSala', async () => {
  const { ConnectionState } = await import('livekit-client')
  return {
    useSala: (credenciais: unknown) => {
      if (credenciais) falso.credenciaisVistas.push(credenciais)
      return {
        sala: credenciais ? falso.sala : null,
        conexao: ConnectionState.Connected,
        erro: null,
        queda: null,
        versao: 0,
        audioLiberado: true,
        liberarAudio() {},
      }
    },
  }
})

vi.mock('../src/telemetria/useTelemetria', async () => {
  const { TELEMETRIA_VAZIA } = await import('../src/telemetria/coletor')
  return { useTelemetria: () => ({ ...TELEMETRIA_VAZIA, rearmarRecepcao: vi.fn() }) }
})

vi.mock('../src/sala/useCompartilhamento', async () => {
  const { compartilhamentoFalso } = await import('./apoio/compartilhamentoFalso')
  return { useCompartilhamento: () => compartilhamentoFalso({ ativo: false }) }
})

/** A barra de endereço do teste. */
function Endereco() {
  const local = useLocation()
  return <output data-testid="endereco">{`${local.pathname}${local.search}`}</output>
}

function montarNa(rota: string) {
  return montar(
    <>
      <Routes>
        <Route path="/sala/:slug" element={<Sala />} />
        <Route path="/" element={<div>início</div>} />
      </Routes>
      <Endereco />
    </>,
    rota,
  )
}

const endereco = () => screen.getByTestId('endereco').textContent

/** Um instante só para o arquivo: o token montado duas vezes no mesmo teste tem de sair igual. */
const VALIDADE_DO_TOKEN = Date.now() + 60 * 60 * 1000

function credenciaisFixas(parcial: Partial<Credenciais> = {}): Credenciais {
  return {
    ...credenciaisFalsas(VALIDADE_DO_TOKEN, 'Ana', 'eclipse'),
    nomeDaSala: 'Eclipse',
    privada: false,
    fixa: true,
    ...parcial,
  }
}

function sessaoGuardada(): Record<string, unknown> {
  return JSON.parse(sessionStorage.getItem(CHAVE_DA_SESSAO) ?? '{}') as Record<string, unknown>
}

afterEach(() => {
  falso.sala = null
  falso.credenciaisVistas = []
  localStorage.clear()
})

describe('sala fixa: o link é a identidade', () => {
  it('com o nome guardado, o link entra direto, e a URL é só o slug', async () => {
    gravarPreferencias({ nome: 'Ana' })
    servir({ 'POST /api/salas/eclipse/entrar': { corpo: credenciaisFixas() } })

    montarNa('/sala/eclipse')

    expect(await screen.findByRole('region', { name: 'Sala Eclipse' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Seu nome')).not.toBeInTheDocument()
    expect(chamadas.find((c) => c.caminho === '/api/salas/eclipse/entrar')?.corpo).toEqual({ seuNome: 'Ana' })
    await waitFor(() => expect(endereco()).toBe('/sala/eclipse'))
    expect(lerSuasSalas()).toEqual([{ slug: 'eclipse', nome: 'Eclipse', privada: false, em: expect.any(Number) }])
  })

  it('o link antigo, com a assinatura `?k=`, ainda entra — e a barra perde o `?k=`', async () => {
    gravarPreferencias({ nome: 'Ana' })
    servir({ 'POST /api/salas/eclipse/entrar': { corpo: credenciaisFixas() } })

    montarNa('/sala/eclipse?k=WyJFY2xpcHNlIiwwLDE3NjMzMzc2MDBd.AAAAAAAAAAAAAAAAAAAAAA')

    expect(await screen.findByRole('region', { name: 'Sala Eclipse' })).toBeInTheDocument()
    expect(chamadas.find((c) => c.caminho === '/api/salas/eclipse/entrar')?.corpo).toEqual({ seuNome: 'Ana' })
    await waitFor(() => expect(endereco()).toBe('/sala/eclipse'))
  })

  it('a Sala que "Suas salas" lembra leva o nome junto, para voltar com ele se tiver expirado', async () => {
    gravarPreferencias({ nome: 'Ana' })
    lembrarSala({ slug: 'eclipse-3', nome: 'Eclipse #3', privada: false })
    servir({ 'POST /api/salas/eclipse-3/entrar': () => new Promise(() => {}) })

    montarNa('/sala/eclipse-3')

    const dialogo = screen.getByRole('dialog', { name: 'Entrando na sala' })
    expect(within(dialogo).getByRole('status')).toHaveTextContent('Entrando em Eclipse #3 como Ana…')
    expect(chamadas.find((c) => c.caminho === '/api/salas/eclipse-3/entrar')?.corpo).toEqual({
      seuNome: 'Ana',
      nomeDaSala: 'Eclipse #3',
    })
  })

  it('enquanto entra direto, a espera diz onde e como — e dá para voltar', async () => {
    gravarPreferencias({ nome: 'Ana' })
    servir({ 'POST /api/salas/eclipse/entrar': () => new Promise(() => {}) })
    const usuario = userEvent.setup()

    montarNa('/sala/eclipse')

    const dialogo = screen.getByRole('dialog', { name: 'Entrando na sala' })
    expect(within(dialogo).getByRole('status')).toHaveTextContent('Entrando em Eclipse como Ana…')
    await usuario.click(screen.getByRole('button', { name: 'Voltar ao saguão' }))
    expect(screen.getByText('início')).toBeInTheDocument()
  })

  it('sem nome guardado, pergunta o nome antes de entrar', async () => {
    servir({ 'POST /api/salas/eclipse/entrar': { corpo: credenciaisFixas() } })
    const usuario = userEvent.setup()
    montarNa('/sala/eclipse')

    const dialogo = screen.getByRole('dialog', { name: 'Entrar na sala' })
    await usuario.type(within(dialogo).getByLabelText('Seu nome'), 'Ana')
    await usuario.click(within(dialogo).getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByRole('region', { name: 'Sala Eclipse' })).toBeInTheDocument()
    expect(chamadas.find((c) => c.caminho === '/api/salas/eclipse/entrar')?.corpo).toEqual({ seuNome: 'Ana' })
  })

  it('a Sala fixa diz que volta pelo link; a efêmera diz que some', async () => {
    const daquiAUmaHora = Date.now() + 60 * 60 * 1000
    guardarSessao(credenciaisFixas(), daquiAUmaHora)
    const { unmount } = montarNa('/sala/eclipse')
    expect(screen.getByText('fixa')).toHaveAttribute('title', 'Volta pelo mesmo link depois que todos saírem.')
    fireEvent.click(screen.getAllByRole('button', { name: 'Convidar' })[0]!)
    const convite = screen.getByRole('dialog', { name: 'Convide a turma para Eclipse' })
    expect(convite).toHaveTextContent('Volta pelo mesmo link depois que todos saírem.')
    expect(within(convite).getByLabelText('Link da sala')).toHaveValue(`${window.location.origin}/sala/eclipse`)
    unmount()

    guardarSessao(credenciaisFixas({ slug: 'rapida', nomeDaSala: 'Rápida', fixa: false }), daquiAUmaHora)
    montarNa('/sala/rapida')
    expect(screen.getByText('efêmera')).toHaveAttribute('title', 'Some quando todos saírem.')
    expect(endereco()).toBe('/sala/rapida')
    expect(lerSuasSalas().map((sala) => sala.slug)).toEqual(['eclipse'])
  })

  it('sala_nao_existe: o caminho não vira Sala nenhuma, e a saída é o saguão', async () => {
    gravarPreferencias({ nome: 'Ana' })
    servir({ 'POST /api/salas/---/entrar': { status: 404, corpo: { erro: 'sala_nao_existe' } } })
    const usuario = userEvent.setup()
    montarNa('/sala/---')

    const dialogo = await screen.findByRole('dialog', { name: 'Este link não abre a sala' })
    expect(dialogo).toHaveTextContent('alterado ou incompleto')
    await usuario.click(within(dialogo).getByRole('button', { name: 'Voltar ao saguão' }))
    expect(screen.getByText('início')).toBeInTheDocument()
  })
})

describe('sala fixa: nome e visibilidade depois de criar', () => {
  function salaComAna() {
    const eu = participanteFalso('ana-a1b2c3', 'Ana')
    falso.sala = salaFalsa(eu)
    guardarSessao(credenciaisFixas(), Date.now() + 60 * 60 * 1000)
    lembrarSala({ slug: 'eclipse', nome: 'Eclipse', privada: false })
    return montarNa('/sala/eclipse')
  }

  it('alguém muda o nome: URL, convite, sessão e "Suas salas" seguem o link novo, e a conexão não reinicia', async () => {
    salaComAna()
    expect(endereco()).toBe('/sala/eclipse')

    act(() =>
      emitirNaSala(
        falso.sala!,
        RoomEvent.RoomMetadataChanged,
        JSON.stringify({ slug: 'lua', nome: 'Lua', privada: false, fixa: true, anteriores: ['eclipse'] }),
      ),
    )

    await waitFor(() => expect(endereco()).toBe('/sala/lua'))
    expect(screen.getByRole('region', { name: 'Sala Lua' })).toBeInTheDocument()
    expect(screen.getByText(/A sala agora se chama Lua\. O link mudou junto/)).toBeInTheDocument()
    expect(Object.keys(sessaoGuardada())).toEqual(['lua'])
    expect(lerSuasSalas().map((sala) => sala.slug)).toEqual(['lua'])
    expect(new Set(falso.credenciaisVistas).size).toBe(1)
  })

  it('o lápis do topo ajusta pelo PATCH, com o token da sala, e a barra leva o link novo', async () => {
    salaComAna()
    servir({
      'PATCH /api/salas/eclipse': {
        corpo: { slug: 'lua-c0ffee', nomeDaSala: 'Lua', privada: true, fixa: true },
      },
    })
    const usuario = userEvent.setup()

    await usuario.click(screen.getByRole('button', { name: 'Mudar nome ou visibilidade' }))
    const dialogo = screen.getByRole('dialog', { name: 'Ajustar sala' })
    const nome = within(dialogo).getByLabelText('Nome da sala')
    await usuario.clear(nome)
    await usuario.type(nome, 'Lua')
    await usuario.click(within(dialogo).getByRole('checkbox', { name: /Sala privada/ }))
    expect(dialogo).toHaveTextContent('O link pode mudar')
    await usuario.click(within(dialogo).getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(endereco()).toBe('/sala/lua-c0ffee'))
    expect(screen.queryByRole('dialog', { name: 'Ajustar sala' })).not.toBeInTheDocument()
    const patch = chamadas.find((c) => c.metodo === 'PATCH')
    expect(patch?.corpo).toEqual({ nome: 'Lua', privada: true })
    const [, init] = (fetch as unknown as Mock).mock.calls.find(([, opcoes]) => opcoes?.method === 'PATCH')!
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${credenciaisFixas().token}`)
    expect(new Set(falso.credenciaisVistas).size).toBe(1)
  })

  it('o PATCH recusado mostra o motivo e não mexe no link', async () => {
    salaComAna()
    servir({ 'PATCH /api/salas/eclipse': { status: 409, corpo: { erro: 'sala_existe' } } })
    const usuario = userEvent.setup()

    await usuario.click(screen.getByRole('button', { name: 'Mudar nome ou visibilidade' }))
    const dialogo = screen.getByRole('dialog', { name: 'Ajustar sala' })
    await usuario.type(within(dialogo).getByLabelText('Nome da sala'), ' 2')
    await usuario.click(within(dialogo).getByRole('button', { name: 'Salvar' }))

    expect(await within(dialogo).findByText(/Já existe uma sala com esse nome/)).toBeInTheDocument()
    expect(endereco()).toBe('/sala/eclipse')
  })
})
