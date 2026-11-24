import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConnectionQuality, RoomEvent, Track, type Room } from 'livekit-client'
import { useState } from 'react'
import { Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lerPreferencias } from '../src/preferencias'
import { esquecerPedidoParaAssistir, pedirParaAssistir } from '../src/salas/assistirAoEntrar'
import { Sala } from '../src/telas/Sala/Sala'
import { empacotar } from '../src/sala/chat'
import { TOPICO_DO_CHAT } from '../src/sala/useChat'
import { CHAVE_DA_SESSAO } from '../src/sessao/sessao'
import { amostraVaziaDoEspectador } from '../src/telemetria/amostra'
import type { Espectador } from '../src/telemetria/relato'
import { montar } from './apoio/montar'
import { emitirNaSala, participanteFalso, publicacaoFalsa, salaFalsa } from './apoio/salaFalsa'
import { credenciaisFalsas, guardarSessao } from './apoio/sessaoFalsa'
import { chamadas, servir } from './apoio/servidorFalso'

/** O que os hooks do SDK devolvem; o teste mexe aqui e re-renderiza. */
const falso = vi.hoisted(() => ({
  compartilhando: false,
  fimDaFonte: null as 'tela' | 'som' | null,
  alternar: null as null | (() => Promise<void>),
  trocarDeTela: null as null | (() => Promise<void>),
  espectadores: new Map() as ReadonlyMap<string, unknown>,
  sala: null as Room | null,
  versao: 0,
  queda: null as { tentativa: number; comTela: boolean } | null,
}))

vi.mock('../src/sala/useSala', async () => {
  const { ConnectionState } = await import('livekit-client')
  return {
    useSala: () => ({
      sala: falso.sala,
      conexao: ConnectionState.Connected,
      erro: null,
      queda: falso.queda,
      versao: falso.versao,
      audioLiberado: true,
      liberarAudio() {},
    }),
  }
})

// A telemetria tem relógio próprio a 1 Hz; nestes testes ela não tem nada a dizer.
vi.mock('../src/telemetria/useTelemetria', async () => {
  const { TELEMETRIA_VAZIA } = await import('../src/telemetria/coletor')
  return {
    useTelemetria: () => ({
      ...TELEMETRIA_VAZIA,
      espectadores: falso.espectadores,
      rearmarRecepcao: vi.fn(),
      recarregarMidia: vi.fn(),
    }),
  }
})

vi.mock('../src/sala/useCompartilhamento', async () => {
  const { compartilhamentoFalso } = await import('./apoio/compartilhamentoFalso')
  return {
    useCompartilhamento: () =>
      compartilhamentoFalso({
        ativo: falso.compartilhando,
        fimDaFonte: falso.fimDaFonte,
        ...(falso.alternar ? { alternar: falso.alternar } : {}),
        ...(falso.trocarDeTela ? { trocarDeTela: falso.trocarDeTela } : {}),
      }),
  }
})

/**
 * A sala mais dois gatilhos: "simular compartilhar" vira o hook falso, e "mexer no palco" é o
 * que a `versao` do `useSala` faz na sala de verdade quando o SDK muda alguma coisa.
 */
function Cenario() {
  const [, reler] = useState(0)
  const mexer = () => {
    falso.versao += 1
    reler((n) => n + 1)
  }
  return (
    <>
      <button
        type="button"
        onClick={() => {
          falso.compartilhando = true
          mexer()
        }}
      >
        simular compartilhar
      </button>
      <button
        type="button"
        onClick={() => {
          falso.compartilhando = false
          mexer()
        }}
      >
        simular parar
      </button>
      <button type="button" onClick={mexer}>
        mexer no palco
      </button>
      <Sala />
    </>
  )
}

function montarSala() {
  const daquiAUmaHora = Date.now() + 60 * 60 * 1000
  guardarSessao(credenciaisFalsas(daquiAUmaHora), daquiAUmaHora)
  return montar(
    <Routes>
      <Route path="/sala/:slug" element={<Cenario />} />
    </Routes>,
    '/sala/share',
  )
}

/** O palco: `data-modo` diz se há um quadro em destaque ou se não há imagem nenhuma no ar. */
function palcoDe(container: HTMLElement): HTMLElement {
  return container.querySelector('[data-modo]') as HTMLElement
}

function gaveta() {
  return screen.getByRole('complementary', { hidden: true })
}

afterEach(() => {
  falso.compartilhando = false
  falso.fimDaFonte = null
  falso.alternar = null
  falso.trocarDeTela = null
  falso.espectadores = new Map()
  falso.sala = null
  falso.versao = 0
  falso.queda = null
  localStorage.clear()
})

describe('sala: a gaveta', () => {
  it('nasce fechada — palco puro — e o botão de chat da barra a abre', async () => {
    const usuario = userEvent.setup()
    montarSala()
    expect(gaveta()).toHaveAttribute('aria-hidden', 'true')

    await usuario.click(screen.getByRole('button', { name: 'Chat' }))

    expect(gaveta()).not.toHaveAttribute('aria-hidden')
    expect(screen.getByRole('tab', { name: /Conversa/ })).toHaveAttribute('aria-selected', 'true')
  })

  it('cada porta nomeia a sua aba: o estado da conexão leva às Métricas', async () => {
    const usuario = userEvent.setup()
    montarSala()

    await usuario.click(screen.getByRole('button', { name: /Voz conectada/ }))
    expect(screen.getByRole('group', { name: 'Estado da conexão' })).toHaveTextContent('Você está conectado(a) à sala.')
    await usuario.click(screen.getByRole('button', { name: 'Ver as métricas' }))

    expect(screen.getByRole('tab', { name: 'Métricas' })).toHaveAttribute('aria-selected', 'true')
    // O chat não está à mostra: o botão dele não diz que está.
    expect(screen.getByRole('button', { name: 'Chat' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('começar a compartilhar mostra Qualidade', async () => {
    const usuario = userEvent.setup()
    montarSala()

    await usuario.click(screen.getByRole('button', { name: 'simular compartilhar' }))

    expect(screen.getByRole('tab', { name: 'Qualidade' })).toHaveAttribute('aria-selected', 'true')
  })

  it('parar de compartilhar leva a aba de Qualidade junto, e a sala inteira enxerga a mesma aba', async () => {
    const usuario = userEvent.setup()
    falso.sala = salaFalsa(participanteFalso('ana-a1b2c3', 'Ana'))
    montarSala()

    await usuario.click(screen.getByRole('button', { name: 'simular compartilhar' }))
    expect(screen.getByRole('tab', { name: 'Qualidade' })).toHaveAttribute('aria-selected', 'true')

    await usuario.click(screen.getByRole('button', { name: 'simular parar' }))

    expect(screen.queryByRole('tab', { name: 'Qualidade' })).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Conversa/ })).toHaveAttribute('aria-selected', 'true')
    // A barra tem de concordar com a gaveta: o chat está à mostra.
    expect(screen.getByRole('button', { name: 'Chat' })).toHaveAttribute('aria-pressed', 'true')

    // E, com o chat à mostra, mensagem que chega já nasce lida — nada de contador mentiroso.
    act(() => {
      emitirNaSala(
        falso.sala as Room,
        RoomEvent.DataReceived,
        empacotar({ nome: 'Bia', texto: 'oi', ts: Date.now() }),
        undefined,
        undefined,
        TOPICO_DO_CHAT,
      )
    })

    expect(screen.getByText('oi')).toBeInTheDocument()
    expect(screen.queryByLabelText(/não lidas/)).not.toBeInTheDocument()

    // E o botão da barra fecha a gaveta: ele e ela falam da mesma aba.
    await usuario.click(screen.getByRole('button', { name: 'Chat' }))
    expect(gaveta()).toHaveAttribute('aria-hidden', 'true')
  })

  it('o botão da barra abre a gaveta no chat; de novo, fecha', async () => {
    const usuario = userEvent.setup()
    montarSala()

    await usuario.click(screen.getByRole('button', { name: 'Chat' }))
    expect(screen.getByRole('tab', { name: /Conversa/ })).toHaveAttribute('aria-selected', 'true')

    await usuario.click(screen.getByRole('button', { name: 'Chat' }))
    expect(gaveta()).toHaveAttribute('aria-hidden', 'true')
  })

  it('o X da gaveta a fecha sem trocar de aba', async () => {
    const usuario = userEvent.setup()
    montarSala()

    await usuario.click(screen.getByRole('button', { name: /Voz conectada/ }))
    await usuario.click(screen.getByRole('button', { name: 'Ver as métricas' }))
    await usuario.click(screen.getByRole('button', { name: 'Fechar painel' }))

    expect(gaveta()).toHaveAttribute('aria-hidden', 'true')
  })
})

describe('sala: volume local ponta a ponta', () => {
  it('o volume mexido no controle da tela chega à faixa remota e fica guardado por nome', () => {
    const somDaTela = publicacaoFalsa(Track.Source.ScreenShareAudio)
    const bia = participanteFalso('bia-x1y2', 'Bia', [publicacaoFalsa(Track.Source.ScreenShare), somDaTela])
    falso.sala = salaFalsa(participanteFalso('ana-a1b2c3', 'Ana'), [bia])
    montarSala()

    expect(somDaTela.track?.setVolume).toHaveBeenLastCalledWith(1)

    fireEvent.change(screen.getByRole('slider', { name: 'Volume do som da tela de Bia' }), { target: { value: '30' } })

    expect(somDaTela.track?.setVolume).toHaveBeenLastCalledWith(0.3)
    expect(lerPreferencias().volumes).toEqual({ Bia: { tela: 30 } })
  })
})

describe('sala: o palco', () => {
  /** A minha tela e a da Bia no ar; devolve a publicação da minha, para o teste do mudo. */
  function comDuasTelas() {
    const minhaTela = publicacaoFalsa(Track.Source.ScreenShare)
    const eu = participanteFalso('ana-a1b2c3', 'Ana', [minhaTela])
    const bia = participanteFalso('bia-x1y2', 'Bia', [publicacaoFalsa(Track.Source.ScreenShare)])
    falso.sala = salaFalsa(eu, [bia])
    return minhaTela
  }

  it('entrar com a sua e a de Bia no ar põe a de Bia em destaque; a sua vai para a pilha', () => {
    comDuasTelas()
    const { container } = montarSala()

    // A sua você já vê no próprio monitor: a primeira Tela é a dos outros (ADR 0025).
    expect(palcoDe(container)).toHaveAttribute('data-modo', 'destaque')
    expect(palcoDe(container)).toHaveTextContent('Tela de Bia')
    expect(screen.getByRole('button', { name: 'Pôr a sua tela no palco' })).toBeInTheDocument()
  })

  it('começar a compartilhar com a Tela de Bia em destaque não tira Bia do palco', async () => {
    const usuario = userEvent.setup()
    const minhas: ReturnType<typeof publicacaoFalsa>[] = []
    const eu = participanteFalso('ana-a1b2c3', 'Ana', minhas)
    const bia = participanteFalso('bia-x1y2', 'Bia', [publicacaoFalsa(Track.Source.ScreenShare)])
    falso.sala = salaFalsa(eu, [bia])
    const { container } = montarSala()
    expect(palcoDe(container)).toHaveTextContent('Tela de Bia')

    minhas.push(publicacaoFalsa(Track.Source.ScreenShare))
    await usuario.click(screen.getByRole('button', { name: 'mexer no palco' }))

    expect(palcoDe(container)).toHaveTextContent('Tela de Bia')
    expect(screen.getByRole('button', { name: 'Pôr a sua tela no palco' })).toBeInTheDocument()
  })

  function comBiaECid() {
    const eu = participanteFalso('ana-a1b2c3', 'Ana', [], 3_000)
    const bia = participanteFalso('bia-x1y2', 'Bia', [publicacaoFalsa(Track.Source.ScreenShare)], 1_000)
    const cid = participanteFalso('cid-q1w2', 'Cid', [publicacaoFalsa(Track.Source.ScreenShare)], 2_000)
    falso.sala = salaFalsa(eu, [cid, bia])
  }

  it('clicar em quem está ao vivo na coluna põe a Tela dessa Pessoa no palco', async () => {
    const usuario = userEvent.setup()
    comBiaECid()
    const { container } = montarSala()
    expect(palcoDe(container)).toHaveTextContent('Tela de Bia')

    await usuario.click(screen.getByRole('button', { name: 'Assistir a tela de Cid' }))

    expect(palcoDe(container)).toHaveTextContent('Tela de Cid')
  })

  it('quem chega pelo "Ao vivo" de outra Sala já assiste a Tela pedida', () => {
    comBiaECid()
    pedirParaAssistir('share', 'Cid')
    const { container } = montarSala()

    expect(palcoDe(container)).toHaveTextContent('Tela de Cid')
    esquecerPedidoParaAssistir()
  })

  it('a sua linha na coluna não é botão de assistir', () => {
    comDuasTelas()
    montarSala()

    expect(screen.queryByRole('button', { name: 'Assistir a tela de Ana' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Assistir a tela de Bia' })).toBeInTheDocument()
  })

  it('começar a compartilhar sozinho põe a sua Tela em destaque, para conferir o que sai', async () => {
    const usuario = userEvent.setup()
    const minhas: ReturnType<typeof publicacaoFalsa>[] = []
    falso.sala = salaFalsa(participanteFalso('ana-a1b2c3', 'Ana', minhas), [participanteFalso('bia-x1y2', 'Bia')])
    const { container } = montarSala()

    minhas.push(publicacaoFalsa(Track.Source.ScreenShare))
    await usuario.click(screen.getByRole('button', { name: 'mexer no palco' }))

    expect(palcoDe(container)).toHaveAttribute('data-modo', 'destaque')
    expect(palcoDe(container)).toHaveTextContent('Sua tela')
  })

  it('sem Tela no ar, a chamada é a grade de quem está na sala', () => {
    const bia = participanteFalso('bia-x1y2', 'Bia')
    falso.sala = salaFalsa(participanteFalso('ana-a1b2c3', 'Ana'), [bia])
    const { container } = montarSala()

    expect(palcoDe(container)).toHaveAttribute('data-modo', 'grade')
    const grade = screen.getByLabelText('Grade da chamada')
    expect(within(grade).getByRole('button', { name: 'Pôr você no palco' })).toBeInTheDocument()
    expect(within(grade).getByRole('button', { name: 'Pôr Bia no palco' })).toBeInTheDocument()
  })

  it('com uma Tela no ar, as Pessoas saem do palco — e quem estava em foco cede à Tela', async () => {
    const usuario = userEvent.setup()
    const daBia: ReturnType<typeof publicacaoFalsa>[] = []
    falso.sala = salaFalsa(participanteFalso('ana-a1b2c3', 'Ana'), [participanteFalso('bia-x1y2', 'Bia', daBia)])
    const { container } = montarSala()

    await usuario.click(screen.getByRole('button', { name: 'Pôr Bia no palco' }))
    expect(palcoDe(container)).toHaveAttribute('data-modo', 'destaque')
    // Em foco, os outros quadros vão para a pilha do canto.
    expect(within(screen.getByLabelText('Outros quadros da chamada')).getByRole('button', { name: 'Pôr você no palco' })).toBeInTheDocument()

    daBia.push(publicacaoFalsa(Track.Source.ScreenShare))
    await usuario.click(screen.getByRole('button', { name: 'mexer no palco' }))

    expect(palcoDe(container)).toHaveTextContent('Tela de Bia')
    expect(screen.queryByRole('button', { name: 'Pôr Bia no palco' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Pôr você no palco' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mostrar quem não compartilha' })).not.toBeInTheDocument()
  })

  it('a coluna acende a Sala atual com quem está dentro', () => {
    const bia = participanteFalso('bia-x1y2', 'Bia')
    falso.sala = salaFalsa(participanteFalso('ana-a1b2c3', 'Ana'), [bia])
    montarSala()

    const quem = screen.getByRole('list', { name: /^Quem está em/ })
    expect(within(quem).getByText('Ana')).toBeInTheDocument()
    expect(within(quem).getByText('Bia')).toBeInTheDocument()
  })

  it('voltar à grade larga o foco; clicar num quadro da grade o devolve', async () => {
    const usuario = userEvent.setup()
    comDuasTelas()
    const { container } = montarSala()
    expect(palcoDe(container)).toHaveAttribute('data-modo', 'destaque')

    await usuario.click(screen.getByRole('button', { name: 'Voltar à grade' }))
    expect(palcoDe(container)).toHaveAttribute('data-modo', 'grade')

    // Uma Tela nova dos outros aparece como quadro, sem tirar ninguém da grade.
    await usuario.click(screen.getByRole('button', { name: 'mexer no palco' }))
    expect(palcoDe(container)).toHaveAttribute('data-modo', 'grade')

    await usuario.click(screen.getByRole('button', { name: 'Pôr a tela de Bia no palco' }))
    expect(palcoDe(container)).toHaveAttribute('data-modo', 'destaque')
    expect(palcoDe(container)).toHaveTextContent('Tela de Bia')
  })

  it('um clique na imagem entra na imersão: somem a casca e a pilha', async () => {
    const usuario = userEvent.setup()
    comDuasTelas()
    const { container } = montarSala()
    expect(screen.getByRole('button', { name: 'Pôr a sua tela no palco' })).toBeInTheDocument()

    await usuario.click(container.querySelector('[data-imagem]') as HTMLElement)

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Pôr a sua tela no palco' })).not.toBeInTheDocument(),
    )
    expect(container.querySelector('[data-vista]')).toHaveAttribute('data-imersao')
    // A moldura apaga na hora, etiqueta do quadro inclusive — e a imagem, que é o ponto da
    // imersão, continua lá.
    expect(palcoDe(container)).not.toHaveTextContent('Tela de Bia')
    expect(container.querySelector('[data-imagem]')).toBeInTheDocument()
  })

  it('na imersão o palco vai de borda a borda: a marca entra no clique e sai no clique seguinte', async () => {
    const usuario = userEvent.setup()
    comDuasTelas()
    const { container } = montarSala()
    expect(palcoDe(container)).not.toHaveAttribute('data-imersao')

    await usuario.click(container.querySelector('[data-imagem]') as HTMLElement)
    await waitFor(() => expect(palcoDe(container)).toHaveAttribute('data-imersao'))

    await usuario.click(container.querySelector('[data-imagem]') as HTMLElement)
    await waitFor(() => expect(palcoDe(container)).not.toHaveAttribute('data-imersao'))
  })

  it('na imersão o cabeçalho apaga no clique e volta ao mover o ponteiro', async () => {
    const usuario = userEvent.setup()
    comDuasTelas()
    const { container } = montarSala()
    // O cabeçalho mora na camada que some, dentro da chamada.
    const topo = () => screen.getByRole('button', { name: 'Chat' }).closest<HTMLElement>('[data-interface]')
    expect(screen.getByRole('main', { name: 'Palco da sala' })).toContainElement(topo())

    await usuario.click(container.querySelector('[data-imagem]') as HTMLElement)

    // Sem esperar relógio nenhum: o clique que pede a tela inteira apaga a moldura na hora.
    await waitFor(() => expect(topo()).toHaveAttribute('data-interface', 'oculta'))

    act(() => {
      window.dispatchEvent(new Event('pointermove'))
    })
    expect(topo()).toHaveAttribute('data-interface', 'visivel')
  })

  it('voltar à grade sai da imersão', async () => {
    const usuario = userEvent.setup()
    comDuasTelas()
    const { container } = montarSala()

    await usuario.click(container.querySelector('[data-imagem]') as HTMLElement)
    await waitFor(() => expect(palcoDe(container)).toHaveAttribute('data-imersao'))

    act(() => {
      window.dispatchEvent(new Event('pointermove'))
    })
    await usuario.click(screen.getByRole('button', { name: 'Voltar à grade' }))

    expect(palcoDe(container)).not.toHaveAttribute('data-imersao')
    expect(container.querySelector('[data-vista]')).not.toHaveAttribute('data-imersao')
    expect(screen.getByRole('button', { name: 'Pôr a tela de Bia no palco' })).toBeInTheDocument()
  })

  it('a miniatura promove ao destaque quem foi clicado', async () => {
    const usuario = userEvent.setup()
    comDuasTelas()
    const { container } = montarSala()
    expect(palcoDe(container)).toHaveTextContent('Tela de Bia')

    await usuario.click(screen.getByRole('button', { name: 'Pôr a sua tela no palco' }))

    expect(palcoDe(container)).toHaveTextContent('Sua tela')
  })

  it('mutar e desmutar a própria tela não arranca o destaque de quem escolheu assistir outra', async () => {
    const usuario = userEvent.setup()
    const minhaTela = comDuasTelas()
    const { container } = montarSala()
    await usuario.click(screen.getByRole('button', { name: 'Pôr a sua tela no palco' }))
    await usuario.click(screen.getByRole('button', { name: 'Pôr a tela de Bia no palco' }))
    expect(palcoDe(container)).toHaveTextContent('Tela de Bia')

    // O navegador pausa a captura e a devolve: a chave sai e volta do palco, sem ser tela nova.
    minhaTela.isMuted = true
    await usuario.click(screen.getByRole('button', { name: 'mexer no palco' }))
    minhaTela.isMuted = false
    await usuario.click(screen.getByRole('button', { name: 'mexer no palco' }))

    expect(palcoDe(container)).toHaveTextContent('Tela de Bia')
  })
})

describe('sala: a interface que se esconde', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  function flutuante(container: HTMLElement): HTMLElement {
    return container.querySelector('[data-interface]') as HTMLElement
  }

  it('some depois de 2,6 s de mouse parado e volta ao primeiro movimento', () => {
    const { container } = montarSala()
    expect(flutuante(container)).toHaveAttribute('data-interface', 'visivel')

    act(() => vi.advanceTimersByTime(2600))
    expect(flutuante(container)).toHaveAttribute('data-interface', 'oculta')

    act(() => {
      window.dispatchEvent(new Event('pointermove'))
    })
    expect(flutuante(container)).toHaveAttribute('data-interface', 'visivel')
  })

  it('com a gaveta aberta, nunca some', () => {
    const { container } = montarSala()
    fireEvent.click(screen.getByRole('button', { name: 'Chat' }))

    act(() => vi.advanceTimersByTime(10_000))

    expect(flutuante(container)).toHaveAttribute('data-interface', 'visivel')
  })

  it('clicar num botão com o mouse não a trava acesa — foco de mouse não é foco de teclado', () => {
    const { container } = montarSala()
    const botao = within(screen.getByRole('main', { name: 'Palco da sala' })).getByRole('button', {
      name: 'Abrir microfone',
    })

    fireEvent.pointerDown(botao)
    act(() => botao.focus())
    fireEvent.click(botao)

    act(() => vi.advanceTimersByTime(2600))
    expect(flutuante(container)).toHaveAttribute('data-interface', 'oculta')
  })

  it('o teclado dentro dela trava; e destrava quando o botão focado some do DOM', () => {
    const bia = participanteFalso('bia-x1y2', 'Bia', [publicacaoFalsa(Track.Source.ScreenShare)])
    const eu = participanteFalso('ana-a1b2c3', 'Ana', [publicacaoFalsa(Track.Source.ScreenShare)])
    falso.sala = salaFalsa(eu, [bia])
    const { container } = montarSala()

    fireEvent.keyDown(document, { key: 'Tab' })
    const miniatura = screen.getByRole('button', { name: 'Pôr a sua tela no palco' })
    act(() => miniatura.focus())

    act(() => vi.advanceTimersByTime(10_000))
    expect(flutuante(container)).toHaveAttribute('data-interface', 'visivel')

    // Apertar a miniatura promove a peça e tira o próprio botão do DOM. O Chrome não emite
    // `focusout` para elemento focado que sai, e sem reconferir a interface ficaria acesa.
    fireEvent.click(miniatura)

    act(() => vi.advanceTimersByTime(2600))
    expect(flutuante(container)).toHaveAttribute('data-interface', 'oculta')
  })
})

describe('sala: sem credenciais para o slug', () => {
  it('quem abre um link informa o nome, guarda a sessão e entra', async () => {
    const daquiAUmaHora = Date.now() + 60 * 60 * 1000
    const credenciais = credenciaisFalsas(daquiAUmaHora, 'Ana', 'privada')
    credenciais.nomeDaSala = 'Privada'
    servir({
      'POST /api/salas/privada/entrar': { status: 200, corpo: credenciais },
    })
    const usuario = userEvent.setup()

    montar(
      <Routes>
        <Route path="/sala/:slug" element={<Sala />} />
        <Route path="/" element={<div>início</div>} />
      </Routes>,
      '/sala/privada',
    )

    const dialogo = screen.getByRole('dialog', { name: 'Entrar na sala' })
    await usuario.type(within(dialogo).getByLabelText('Seu nome'), 'Ana')
    await usuario.click(within(dialogo).getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByRole('region', { name: 'Sala Privada' })).toBeInTheDocument()
    const entrada = chamadas.find((chamada) => chamada.caminho === '/api/salas/privada/entrar')
    expect(entrada?.corpo).toEqual({ seuNome: 'Ana' })
    expect(lerPreferencias().nome).toBe('Ana')
    // O painel da pessoa mostra o nome que acabou de ser dado, e não o "Sem nome" de antes.
    expect(screen.queryByText('Sem nome')).not.toBeInTheDocument()
  })

  it('fechar durante a requisição ignora a resposta tardia e não guarda a sessão', async () => {
    const daquiAUmaHora = Date.now() + 60 * 60 * 1000
    const credenciais = credenciaisFalsas(daquiAUmaHora, 'Nova', 'privada')
    let responder!: (resposta: { status: number; corpo: unknown }) => void
    const pendente = new Promise<{ status: number; corpo: unknown }>((resolve) => {
      responder = resolve
    })
    servir({ 'POST /api/salas/privada/entrar': () => pendente })
    const usuario = userEvent.setup()
    montar(
      <Routes>
        <Route path="/sala/:slug" element={<Sala />} />
        <Route path="/" element={<div>início</div>} />
      </Routes>,
      '/sala/privada',
    )

    await usuario.type(screen.getByLabelText('Seu nome'), 'Nova')
    await usuario.click(screen.getByRole('button', { name: 'Entrar' }))
    await usuario.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(screen.getByText('início')).toBeInTheDocument()

    await act(async () => {
      responder({ status: 200, corpo: credenciais })
      await pendente
    })

    expect(lerPreferencias().nome).toBe('')
    expect(sessionStorage.getItem(CHAVE_DA_SESSAO)).toBeNull()
  })

  it('sessão guardada para outro slug não vaza para esta sala', () => {
    const daquiAUmaHora = Date.now() + 60 * 60 * 1000
    guardarSessao(credenciaisFalsas(daquiAUmaHora, 'Ana', 'outra-sala'), daquiAUmaHora)

    montar(
      <Routes>
        <Route path="/sala/:slug" element={<Sala />} />
        <Route path="/" element={<div>início</div>} />
      </Routes>,
      '/sala/share',
    )

    expect(screen.getByRole('dialog', { name: 'Entrar na sala' })).toBeInTheDocument()
    expect(screen.getByText('#share')).toBeInTheDocument()
  })
})

describe('sala: a validade da credencial decide só a entrada', () => {
  it('o JWT vencer durante a sala não derruba ninguém — o servidor renova o token da conexão viva', () => {
    const daquiAUmMinuto = Date.now() + 60_000
    guardarSessao(credenciaisFalsas(daquiAUmMinuto), daquiAUmMinuto)
    montar(
      <Routes>
        <Route path="/sala/:slug" element={<Cenario />} />
      </Routes>,
      '/sala/share',
    )
    expect(screen.getByRole('main', { name: 'Palco da sala' })).toBeInTheDocument()

    // Duas horas depois, um evento qualquer do palco re-renderiza a Sala — era aqui que a
    // credencial "vencida" virava null, a sala desconectava e a pessoa caía no formulário.
    vi.spyOn(Date, 'now').mockReturnValue(daquiAUmMinuto + 2 * 60 * 60 * 1000)
    fireEvent.click(screen.getByRole('button', { name: 'mexer no palco' }))

    expect(screen.getByRole('main', { name: 'Palco da sala' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Entrar na sala' })).not.toBeInTheDocument()
  })

  it('a sala caída avisa que está voltando sozinha, e em que tentativa vai', () => {
    falso.queda = { tentativa: 3, comTela: false }
    montarSala()
    expect(screen.getByText(/conexão perdida/i)).toHaveTextContent('tentativa 3')
    expect(screen.getByText(/conexão perdida/i)).not.toHaveTextContent(/sua tela/)
  })

  it('a tela que volta sozinha da queda não reabre a gaveta na Qualidade — não é começar a compartilhar', () => {
    falso.queda = { tentativa: 1, comTela: true }
    montarSala()
    expect(gaveta()).toHaveAttribute('aria-hidden', 'true')

    falso.queda = null
    fireEvent.click(screen.getByRole('button', { name: 'simular compartilhar' }))

    expect(gaveta()).toHaveAttribute('aria-hidden', 'true')
  })

  it('caída com a tela no ar, avisa que a tela volta junto — o navegador continua dizendo que compartilha', () => {
    falso.queda = { tentativa: 1, comTela: true }
    montarSala()
    expect(screen.getByText(/conexão perdida/i)).toHaveTextContent('sua tela volta ao ar sozinha')
  })
})

describe('sala: a fonte que acaba sozinha', () => {
  it('a janela fechada avisa quem compartilhava e oferece compartilhar de novo', async () => {
    const usuario = userEvent.setup()
    falso.fimDaFonte = 'tela'
    falso.alternar = vi.fn(async () => {})
    montarSala()

    expect(screen.getByText(/sua tela saiu do ar/i)).toHaveTextContent('a janela foi fechada')
    await usuario.click(screen.getByRole('button', { name: 'Compartilhar de novo' }))
    expect(falso.alternar).toHaveBeenCalledOnce()
  })

  it('só o som parando tem aviso próprio, e escolher a tela de novo é trocar — a imagem não sai do ar', async () => {
    const usuario = userEvent.setup()
    falso.compartilhando = true
    falso.fimDaFonte = 'som'
    falso.trocarDeTela = vi.fn(async () => {})
    montarSala()

    expect(screen.getByText(/o som da sua tela parou/i)).toBeInTheDocument()
    expect(screen.queryByText(/sua tela saiu do ar/i)).not.toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: 'Escolher a tela de novo' }))
    expect(falso.trocarDeTela).toHaveBeenCalledOnce()
  })
})

describe('sala: a tela que termina em destaque', () => {
  function biaCompartilhando(outros: ReturnType<typeof participanteFalso>[] = []) {
    const publicacoes = [publicacaoFalsa(Track.Source.ScreenShare)]
    const bia = participanteFalso('bia-x1y2', 'Bia', publicacoes)
    falso.sala = salaFalsa(participanteFalso('ana-a1b2c3', 'Ana'), [bia, ...outros])
    return {
      parar: () => {
        publicacoes.splice(0)
        fireEvent.click(screen.getByRole('button', { name: 'mexer no palco' }))
      },
      voltar: () => {
        publicacoes.push(publicacaoFalsa(Track.Source.ScreenShare))
        fireEvent.click(screen.getByRole('button', { name: 'mexer no palco' }))
      },
    }
  }

  it('fica o cartão "terminou" com o Fechar, em vez de o quadro sumir sem explicação', async () => {
    const usuario = userEvent.setup()
    const bia = biaCompartilhando()
    const { container } = montarSala()

    bia.parar()

    expect(palcoDe(container)).toHaveAttribute('data-modo', 'destaque')
    expect(screen.getByRole('status')).toHaveTextContent('A tela de Bia terminou.')
    await usuario.click(screen.getByRole('button', { name: 'Fechar' }))
    // Sem Tela no ar, a chamada volta à grade de quem está na sala.
    expect(palcoDe(container)).toHaveAttribute('data-modo', 'grade')
  })

  it('a mesma pessoa voltando a compartilhar retoma o destaque sozinha', () => {
    const bia = biaCompartilhando()
    const { container } = montarSala()
    bia.parar()

    bia.voltar()

    expect(screen.queryByText(/terminou/)).not.toBeInTheDocument()
    expect(palcoDe(container)).toHaveTextContent('Tela de Bia')
    expect(container.querySelector('[data-imagem] video')).toBeInTheDocument()
  })

  it('com outra tela no ar, o cartão fica no destaque; escolher a outra o dispensa', async () => {
    const usuario = userEvent.setup()
    const carla = participanteFalso('carla-z9', 'Carla', [publicacaoFalsa(Track.Source.ScreenShare)])
    const bia = biaCompartilhando([carla])
    montarSala()

    bia.parar()

    expect(screen.getByRole('status')).toHaveTextContent('A tela de Bia terminou.')
    await usuario.click(screen.getByRole('button', { name: 'Pôr a tela de Carla no palco' }))
    expect(screen.queryByText(/terminou/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /tela de Bia/ })).not.toBeInTheDocument()
  })
})

describe('sala: o aviso de qualidade de quem compartilha', () => {
  afterEach(() => vi.useRealTimers())

  function noArComPlateia(quantos: number) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    falso.compartilhando = true
    falso.sala = salaFalsa({
      ...participanteFalso('ana-a1b2c3', 'Ana'),
      connectionQuality: ConnectionQuality.Poor,
    } as ReturnType<typeof participanteFalso>)
    const espectadores = new Map<string, Espectador>()
    for (let i = 0; i < quantos; i += 1) {
      espectadores.set(`p${i}`, { identidade: `p${i}`, nome: `P${i}`, relato: amostraVaziaDoEspectador(0), vistoEm: Date.now() })
    }
    falso.espectadores = espectadores
  }

  it('rede fraca com alguém assistindo vira aviso, depois do aquecimento', () => {
    noArComPlateia(1)
    montarSala()
    expect(screen.queryByText(/quem assiste pode ver sua tela travando/)).not.toBeInTheDocument()

    act(() => vi.advanceTimersByTime(10_000))

    expect(screen.getByText(/quem assiste pode ver sua tela travando/)).toBeInTheDocument()
  })

  it('sem ninguém assistindo, nenhum aviso — não há o que travar para ninguém', () => {
    noArComPlateia(0)
    montarSala()
    act(() => vi.advanceTimersByTime(10_000))
    expect(screen.queryByText(/quem assiste pode ver sua tela travando/)).not.toBeInTheDocument()
  })
})

describe('sala: polimento (ticket 04)', () => {
  it('o título da aba diz o nome da sala e "● ao vivo" com a minha Tela no ar', async () => {
    const usuario = userEvent.setup()
    montarSala()
    expect(document.title).toBe('share · janja-share')

    await usuario.click(screen.getByRole('button', { name: 'simular compartilhar' }))
    expect(document.title).toBe('● ao vivo · share · janja-share')
  })

  it('sozinho na sala, o cartão oferece copiar o link', () => {
    falso.sala = salaFalsa(participanteFalso('ana-a1b2c3', 'Ana'))
    montarSala()
    expect(screen.getByText('Você está sozinho(a) aqui').closest('[role="status"]')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copiar link' })).toBeInTheDocument()
  })

  it('M abre o microfone, mas não quando se está digitando', async () => {
    const usuario = userEvent.setup()
    const eu = {
      ...participanteFalso('ana-a1b2c3', 'Ana'),
      isMicrophoneEnabled: false,
      setMicrophoneEnabled: vi.fn(async () => {}),
    }
    falso.sala = salaFalsa(eu as unknown as ReturnType<typeof participanteFalso>)
    montarSala()

    await usuario.keyboard('m')
    expect(eu.setMicrophoneEnabled).toHaveBeenCalledWith(true)

    await usuario.click(screen.getByRole('button', { name: 'Chat' }))
    await usuario.type(screen.getByLabelText('Mensagem'), 'mmm')
    expect(eu.setMicrophoneEnabled).toHaveBeenCalledTimes(1)
  })

  it('na sala privada, a barra de endereço esconde o link enquanto a minha Tela está no ar', async () => {
    const usuario = userEvent.setup()
    const daquiAUmaHora = Date.now() + 60 * 60 * 1000
    guardarSessao(
      { ...credenciaisFalsas(daquiAUmaHora, 'Ana', 'cofre-c0ffee'), privada: true, fixa: true },
      daquiAUmaHora,
    )
    window.history.replaceState(null, '', '/sala/cofre-c0ffee')
    montar(
      <Routes>
        <Route path="/sala/:slug" element={<Cenario />} />
      </Routes>,
      '/sala/cofre-c0ffee',
    )

    await usuario.click(screen.getByRole('button', { name: 'simular compartilhar' }))
    // Fora de `/sala/`: copiado da barra, o mascarado não vira Sala (ADR 0024).
    expect(window.location.pathname).toBe('/oculta/cofre')

    await usuario.click(screen.getByRole('button', { name: 'simular parar' }))
    expect(`${window.location.pathname}${window.location.search}`).toBe('/sala/cofre-c0ffee')
    window.history.replaceState(null, '', '/')
  })
})
