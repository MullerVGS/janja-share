import { ConnectionQuality, ConnectionState, Track } from 'livekit-client'
import { describe, expect, it } from 'vitest'
import {
  chaveDaTelaDaPessoa,
  chavesDasTelasPublicadas,
  estadoDoQuadro,
  montarPalco,
  palcoEmCena,
  pecaEncerrada,
  type Peca,
} from '../src/sala/palco'
import { participanteFalso, publicacaoFalsa, salaFalsa } from './apoio/salaFalsa'

describe('chavesDasTelasPublicadas', () => {
  it('sem sala, nada', () => {
    expect(chavesDasTelasPublicadas(null)).toEqual([])
  })

  it('conta a tela muda — é o "antes" que impede o desmudar de virar tela nova', () => {
    const eu = participanteFalso('ana-a1b2', 'Ana', [publicacaoFalsa(Track.Source.ScreenShare, { muda: true })])
    const bia = participanteFalso('bia-x1y2', 'Bia', [publicacaoFalsa(Track.Source.ScreenShare)])
    const sala = salaFalsa(eu, [bia])

    expect(chavesDasTelasPublicadas(sala)).toEqual(['tela:ana-a1b2', 'tela:bia-x1y2'])
  })

  it('quem não publica tela não entra na conta', () => {
    const eu = participanteFalso('ana-a1b2', 'Ana', [publicacaoFalsa(Track.Source.Camera)])
    expect(chavesDasTelasPublicadas(salaFalsa(eu))).toEqual([])
  })
})

describe('montarPalco: a ordem', () => {
  it('as Pessoas vêm em ordem de chegada, você incluído — todos veem a mesma ordem', () => {
    const eu = participanteFalso('ana-a1b2', 'Ana', [], 3_000)
    const cid = participanteFalso('cid-q1w2', 'Cid', [], 2_000)
    const bia = participanteFalso('bia-x1y2', 'Bia', [], 1_000)

    expect(montarPalco(salaFalsa(eu, [cid, bia])).pessoas.map((pessoa) => pessoa.nome)).toEqual(['Bia', 'Cid', 'Ana'])
  })

  it('quem ainda não tem hora de chegada vai para o fim', () => {
    const eu = participanteFalso('ana-a1b2', 'Ana')
    const bia = participanteFalso('bia-x1y2', 'Bia', [], 1_000)

    expect(montarPalco(salaFalsa(eu, [bia])).pessoas.map((pessoa) => pessoa.nome)).toEqual(['Bia', 'Ana'])
  })

  it('as Telas dos outros vêm primeiro, em ordem de chegada, e a sua por último', () => {
    const eu = participanteFalso('ana-a1b2', 'Ana', [publicacaoFalsa(Track.Source.ScreenShare)], 1_000)
    const cid = participanteFalso('cid-q1w2', 'Cid', [publicacaoFalsa(Track.Source.ScreenShare)], 3_000)
    const bia = participanteFalso('bia-x1y2', 'Bia', [publicacaoFalsa(Track.Source.ScreenShare)], 2_000)

    expect(montarPalco(salaFalsa(eu, [cid, bia])).telas.map((tela) => tela.chave)).toEqual([
      'tela:bia-x1y2',
      'tela:cid-q1w2',
      'tela:ana-a1b2',
    ])
  })
})

describe('chaveDaTelaDaPessoa', () => {
  it('troca a chave do quadro da Pessoa pela da Tela dela', () => {
    expect(chaveDaTelaDaPessoa('pessoa:bia-x1y2')).toBe('tela:bia-x1y2')
  })

  it('chave que não é de Pessoa não vira Tela', () => {
    expect(chaveDaTelaDaPessoa('Bia-0')).toBeNull()
  })
})

describe('montarPalco: recepção da tela', () => {
  it('sem o mapa, a tela alheia não ganha veredito nenhum', () => {
    const eu = participanteFalso('ana-a1b2', 'Ana', [])
    const bia = participanteFalso('bia-x1y2', 'Bia', [publicacaoFalsa(Track.Source.ScreenShare)])
    const sala = salaFalsa(eu, [bia])

    expect(montarPalco(sala).telas[0]?.recepcao).toBeUndefined()
  })

  it('a tela alheia leva o veredito do mapa, pela identidade de quem publica', () => {
    const eu = participanteFalso('ana-a1b2', 'Ana', [])
    const bia = participanteFalso('bia-x1y2', 'Bia', [publicacaoFalsa(Track.Source.ScreenShare)])
    const sala = salaFalsa(eu, [bia])
    const recepcao = new Map([['bia-x1y2', 'retomando' as const]])

    expect(montarPalco(sala, recepcao).telas[0]?.recepcao).toBe('retomando')
  })

  it('a própria tela nunca ganha o aviso — não há assinatura de quem transmite para si mesmo', () => {
    const eu = participanteFalso('ana-a1b2', 'Ana', [publicacaoFalsa(Track.Source.ScreenShare)])
    const sala = salaFalsa(eu)
    // Um mapa "malicioso" com a própria identidade não deveria nem existir na prática — o
    // coletor só assina tela alheia — mas o teste garante que `montarPalco` blinda o caso.
    const recepcao = new Map([['ana-a1b2', 'desistiu' as const]])

    expect(montarPalco(sala, recepcao).telas[0]?.recepcao).toBeUndefined()
  })
})

describe('montarPalco: a câmera é a imagem da Pessoa', () => {
  it('a câmera aberta vira a imagem do quadro da Pessoa, sem virar Tela', () => {
    const camera = publicacaoFalsa(Track.Source.Camera)
    const eu = participanteFalso('ana-a1b2', 'Ana', [camera])
    const palco = montarPalco(salaFalsa(eu))

    expect(palco.telas).toEqual([])
    expect(palco.pessoas.map((pessoa) => pessoa.chave)).toEqual(['pessoa:ana-a1b2'])
    expect(palco.pessoas[0]?.publicacao).toBe(camera)
  })

  it('sem câmera, ou com ela muda, a Pessoa não tem imagem — o quadro mostra o avatar', () => {
    const eu = participanteFalso('ana-a1b2', 'Ana', [publicacaoFalsa(Track.Source.Camera, { muda: true })])
    const bia = participanteFalso('bia-x1y2', 'Bia', [publicacaoFalsa(Track.Source.Microphone)])
    const palco = montarPalco(salaFalsa(eu, [bia]))

    expect(palco.pessoas.map((pessoa) => pessoa.publicacao)).toEqual([undefined, undefined])
  })
})

describe('montarPalco: a tela pausada continua sendo quadro', () => {
  it('a tela muda entra no palco marcada como pausada, em vez de sumir', () => {
    const eu = participanteFalso('ana-a1b2', 'Ana', [])
    const bia = participanteFalso('bia-x1y2', 'Bia', [publicacaoFalsa(Track.Source.ScreenShare, { muda: true })])
    const palco = montarPalco(salaFalsa(eu, [bia]))

    expect(palco.telas.map((tela) => [tela.chave, tela.pausada])).toEqual([['tela:bia-x1y2', true]])
  })

  it('a peça leva a rede fraca que o dono pulsou', () => {
    const eu = participanteFalso('ana-a1b2', 'Ana', [])
    const bia = participanteFalso('bia-x1y2', 'Bia', [publicacaoFalsa(Track.Source.ScreenShare)])
    const palco = montarPalco(salaFalsa(eu, [bia]), undefined, undefined, new Set(['bia-x1y2']))
    expect(palco.telas[0]?.redeFraca).toBe(true)
  })

  it('a Tela que chega pela conexão direta vem marcada; a própria, nunca', () => {
    const eu = participanteFalso('ana-a1b2', 'Ana', [publicacaoFalsa(Track.Source.ScreenShare)])
    const bia = participanteFalso('bia-x1y2', 'Bia', [publicacaoFalsa(Track.Source.ScreenShare)])
    const palco = montarPalco(salaFalsa(eu, [bia]), undefined, undefined, undefined, new Set(['bia-x1y2', 'ana-a1b2']))
    expect(palco.telas.map((tela) => [tela.chave, tela.direta ?? false])).toEqual([
      ['tela:bia-x1y2', true],
      ['tela:ana-a1b2', false],
    ])
  })

  it('a peça leva a conexão do dono, como o SFU a anuncia', () => {
    const eu = participanteFalso('ana-a1b2', 'Ana', [])
    const bia = { ...participanteFalso('bia-x1y2', 'Bia', [publicacaoFalsa(Track.Source.ScreenShare)]), connectionQuality: ConnectionQuality.Poor }
    expect(montarPalco(salaFalsa(eu, [bia])).telas[0]?.qualidade).toBe(ConnectionQuality.Poor)
  })
})

describe('estadoDoQuadro', () => {
  const CONECTADA = ConnectionState.Connected
  const tela = (parcial: Partial<Peca> = {}): Peca => ({
    chave: 'tela:bia', identidade: 'bia', nome: 'Bia', ehTela: true, proprio: false,
    microfoneLigado: false, falando: false, temAudio: false, ...parcial,
  })

  it('sem nada a dizer, está ao vivo', () => {
    expect(estadoDoQuadro(tela({ recepcao: 'ok' }), CONECTADA)).toBe('aoVivo')
  })

  it.each([
    ['retomando', 'chegando'],
    ['desistiu', 'nuncaChegou'],
    ['congelada', 'congelada'],
  ] as const)('o cão de guarda em %s vira %s', (recepcao, estado) => {
    expect(estadoDoQuadro(tela({ recepcao }), CONECTADA)).toBe(estado)
  })

  it('pausada explica a imagem parada antes do cão de guarda', () => {
    expect(estadoDoQuadro(tela({ pausada: true, recepcao: 'congelada' }), CONECTADA)).toBe('pausada')
  })

  it('a conexão do dono caída explica antes de pausada', () => {
    expect(estadoDoQuadro(tela({ pausada: true, qualidade: ConnectionQuality.Lost }), CONECTADA)).toBe('donoReconectando')
  })

  it('a própria conexão caída explica tudo, inclusive a tela que parece ter terminado', () => {
    for (const estado of [ConnectionState.Reconnecting, ConnectionState.SignalReconnecting, ConnectionState.Disconnected]) {
      expect(estadoDoQuadro(pecaEncerrada(tela()), estado)).toBe('voceReconectando')
    }
  })

  it('a peça encerrada é a mesma chave, sem imagem nem som, dizendo que terminou', () => {
    const encerrada = pecaEncerrada(tela({ publicacao: {} as Peca['publicacao'], temAudio: true, recepcao: 'congelada' }))
    expect(encerrada).toMatchObject({ chave: 'tela:bia', publicacao: undefined, temAudio: false, encerrada: true })
    expect(estadoDoQuadro(encerrada, CONECTADA)).toBe('terminou')
  })

  it('pela conexão direta, o dono fora do SFU e o cão de guarda do SFU não falam pela imagem', () => {
    expect(estadoDoQuadro(tela({ direta: true, qualidade: ConnectionQuality.Lost, recepcao: 'congelada' }), CONECTADA)).toBe('aoVivo')
    expect(estadoDoQuadro(tela({ direta: true, pausada: true }), CONECTADA)).toBe('pausada')
    expect(estadoDoQuadro(tela({ direta: true, naoVejo: true }), CONECTADA)).toBe('naoVejo')
  })

  it('a própria tela não mostra a conexão do dono como alheia', () => {
    expect(estadoDoQuadro(tela({ proprio: true, qualidade: ConnectionQuality.Lost }), CONECTADA)).toBe('aoVivo')
  })
})

describe('palcoEmCena', () => {
  it('sem Tela no ar, quem está na Sala é quadro', () => {
    const palco = montarPalco(salaFalsa(participanteFalso('ana-a1b2c3', 'Ana'), [participanteFalso('bia-x1y2', 'Bia')]))
    expect(palcoEmCena(palco).pessoas.map((peca) => peca.nome)).toEqual(['Ana', 'Bia'])
  })

  it('com uma Tela no ar, o palco é só das Telas', () => {
    const bia = participanteFalso('bia-x1y2', 'Bia', [publicacaoFalsa(Track.Source.ScreenShare)])
    const palco = palcoEmCena(montarPalco(salaFalsa(participanteFalso('ana-a1b2c3', 'Ana'), [bia])))
    expect(palco.telas.map((peca) => peca.chave)).toEqual(['tela:bia-x1y2'])
    expect(palco.pessoas).toEqual([])
  })

  it('com uma Tela no ar, quem abriu a câmera continua quadro; quem só ouve sai', () => {
    const bia = participanteFalso('bia-x1y2', 'Bia', [publicacaoFalsa(Track.Source.ScreenShare)])
    const caio = participanteFalso('caio-z9', 'Caio', [publicacaoFalsa(Track.Source.Camera)])
    const palco = palcoEmCena(montarPalco(salaFalsa(participanteFalso('ana-a1b2c3', 'Ana'), [bia, caio])))
    expect(palco.telas.map((peca) => peca.chave)).toEqual(['tela:bia-x1y2'])
    expect(palco.pessoas.map((peca) => peca.chave)).toEqual(['pessoa:caio-z9'])
  })
})
