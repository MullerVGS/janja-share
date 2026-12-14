import {
  ConnectionQuality,
  ConnectionState,
  Track,
  type Participant,
  type Room,
  type TrackPublication,
} from 'livekit-client'
import type { EstadoDaRecepcao } from './recepcao'

/**
 * O palco: tudo que existe na sala, extraído do estado do `Room` a cada mudança.
 *
 * Telas e pessoas são listas separadas de propósito. Compartilhamento simultâneo é caso normal
 * nesta sala, não exceção, e quase toda regra do palco pergunta por *telas*, não por peças: é a
 * primeira tela que assume o foco ao entrar, é uma tela que promove a próxima quando a peça em
 * foco sai, e é a sua tela nova que põe você no palco. Com as duas coisas na mesma lista, cada
 * uma dessas perguntas viraria um filtro repetido.
 */
export interface Peca {
  chave: string
  identidade: string
  nome: string
  ehTela: boolean
  proprio: boolean
  /**
   * A imagem: a Tela, no quadro de tela; a câmera aberta, no quadro de pessoa. Pessoa sem câmera
   * não tem imagem e mostra o avatar.
   */
  publicacao?: TrackPublication
  microfoneLigado: boolean
  falando: boolean
  /**
   * Há som vindo deste quadro — a voz, no quadro de pessoa; o som da tela, no de tela. É o que
   * decide se existe volume a regular. Vale pela *publicação*, não pelo mudo de quem manda:
   * mudo vai e volta o tempo todo, e o controle não pode piscar junto.
   */
  temAudio: boolean
  /** A publicação do som daquela tela; é dela que sai o nível do indicador, não de `publicacao`. */
  publicacaoDoAudio?: TrackPublication
  /** O veredito do cão de guarda da recepção; só existe em tela alheia — a própria não se assina. */
  recepcao?: EstadoDaRecepcao
  /** A Tela está publicada, mas muda: quem compartilha parou de mandar quadros (o navegador pausou a captura). */
  pausada?: boolean
  /**
   * A conexão do dono como o SFU a anuncia aos outros. Só `Lost` (queda) vale daqui: o resto da
   * escala, visto de fora, não mede a rede do dono (ver `redeFraca`).
   */
  qualidade?: ConnectionQuality
  /** O dono disse, no pulso, que a própria conexão está fraca. */
  redeFraca?: boolean
  /** Esta pessoa escolheu não ver esta Tela: está desassinada, e volta com um clique. */
  naoVejo?: boolean
  /** A imagem chega pela conexão direta (ADR 0027), não pelo SFU. */
  direta?: boolean
  /**
   * A Tela saiu do ar enquanto estava em destaque. A peça fica no palco, sem imagem, até alguém
   * fechar o cartão ou a mesma pessoa voltar a compartilhar — quem desenha é que a cria.
   */
  encerrada?: boolean
}

export interface Palco {
  telas: Peca[]
  pessoas: Peca[]
}

const PALCO_VAZIO: Palco = { telas: [], pessoas: [] }

/** O nome que a etiqueta mostra — e, por isso, também a chave do volume local daquele alguém. */
export function nomeDoParticipante(participante: Participant): string {
  return participante.name?.trim() || participante.identity
}

/** A chave da peça da tela de quem quer que seja — o mesmo nome que `montarPalco` dá a ela. */
export function chaveDaTela(identidade: string): string {
  return `tela:${identidade}`
}

const PREFIXO_DA_PESSOA = 'pessoa:'

/** A chave do quadro da Pessoa — a mesma que a coluna de salas recebe para a Sala atual. */
function chaveDaPessoa(identidade: string): string {
  return `${PREFIXO_DA_PESSOA}${identidade}`
}

/** A chave da Tela da Pessoa daquela chave de quadro; `null` se a chave não é de Pessoa. */
export function chaveDaTelaDaPessoa(chave: string): string | null {
  return chave.startsWith(PREFIXO_DA_PESSOA) ? chaveDaTela(chave.slice(PREFIXO_DA_PESSOA.length)) : null
}

/**
 * Em ordem de chegada, igual para todos e igual à coluna de salas vista de fora (o servidor
 * ordena pelo mesmo `joinedAt`). O SDK põe você primeiro e os outros na ordem em que os
 * conheceu, então cada Pessoa via uma ordem, e a ordem mudava ao entrar na Sala. Quem ainda não
 * tem hora de chegada (você, antes de conectar) vai para o fim; a identidade desempata.
 */
function emOrdemDeChegada(participantes: Participant[]): Participant[] {
  const chegada = (participante: Participant) => participante.joinedAt?.getTime() ?? Number.POSITIVE_INFINITY
  return [...participantes].sort((a, b) => {
    const diferenca = chegada(a) - chegada(b)
    if (diferenca !== 0 && !Number.isNaN(diferenca)) return diferenca
    return a.identity.localeCompare(b.identity)
  })
}

/**
 * As chaves de todas as telas **publicadas**, mudas incluídas — o `telasAntes` de `decidirFoco`.
 *
 * Mudo vai e volta: o navegador pausa a captura e a devolve, e o LiveKit sinaliza isso como
 * mudo. O palco mostra a tela muda como pausada, mas é a publicação, e não a imagem, que
 * distingue voltar do mudo de começar a compartilhar — uma tela própria "nova" arrancaria o foco
 * de quem tinha escolhido assistir outra coisa.
 */
export function chavesDasTelasPublicadas(sala: Room | null): string[] {
  if (!sala) return []
  const participantes: Participant[] = [sala.localParticipant, ...sala.remoteParticipants.values()]
  return participantes
    .filter((participante) => participante.getTrackPublication(Track.Source.ScreenShare))
    .map((participante) => chaveDaTela(participante.identity))
}

export function montarPalco(
  sala: Room | null,
  recepcao?: ReadonlyMap<string, EstadoDaRecepcao>,
  naoVejo?: ReadonlySet<string>,
  redesFracas?: ReadonlySet<string>,
  diretas?: ReadonlySet<string>,
): Palco {
  if (!sala) return PALCO_VAZIO

  const telas: Peca[] = []
  const pessoas: Peca[] = []
  // A ordem importa: `decidirFoco` promove `palco.telas[0]` quando o palco fica vago. As Telas
  // dos outros vêm primeiro, em ordem de chegada, e a sua por último: a sua você já vê no próprio
  // monitor, e quem está no ar procura a dos outros (ADR 0025).
  const participantes = emOrdemDeChegada([sala.localParticipant, ...sala.remoteParticipants.values()])
  let minhaTela: Peca | undefined

  for (const participante of participantes) {
    const proprio = participante.identity === sala.localParticipant.identity
    const microfone = participante.getTrackPublication(Track.Source.Microphone)
    const camera = participante.getTrackPublication(Track.Source.Camera)
    const tela = participante.getTrackPublication(Track.Source.ScreenShare)
    const somDaTela = participante.getTrackPublication(Track.Source.ScreenShareAudio)

    pessoas.push({
      chave: chaveDaPessoa(participante.identity),
      identidade: participante.identity,
      nome: nomeDoParticipante(participante),
      ehTela: false,
      proprio,
      publicacao: camera && !camera.isMuted ? camera : undefined,
      microfoneLigado: Boolean(microfone && !microfone.isMuted),
      falando: participante.isSpeaking,
      temAudio: Boolean(microfone),
      qualidade: participante.connectionQuality,
      redeFraca: !proprio && Boolean(redesFracas?.has(participante.identity)),
    })

    // A tela muda continua sendo quadro: some a imagem, fica o cartão dizendo que está pausada.
    if (tela) {
      const peca: Peca = {
        chave: chaveDaTela(participante.identity),
        identidade: participante.identity,
        nome: nomeDoParticipante(participante),
        ehTela: true,
        proprio,
        publicacao: tela,
        microfoneLigado: false,
        falando: false,
        temAudio: Boolean(somDaTela),
        publicacaoDoAudio: somDaTela,
        recepcao: proprio ? undefined : recepcao?.get(participante.identity),
        pausada: tela.isMuted,
        qualidade: participante.connectionQuality,
        naoVejo: !proprio && Boolean(naoVejo?.has(participante.identity)),
        redeFraca: !proprio && Boolean(redesFracas?.has(participante.identity)),
        ...(!proprio && diretas?.has(participante.identity) ? { direta: true } : {}),
      }
      if (proprio) minhaTela = peca
      else telas.push(peca)
    }
  }

  if (minhaTela) telas.push(minhaTela)
  return { telas, pessoas }
}

/**
 * O que vira quadro: com alguma Tela no ar o palco é das Telas e de quem abriu a câmera — quem
 * só ouve fica na coluna de salas (ADRs 0021 e 0023). Sem Tela, a chamada é a grade de quem
 * está na Sala.
 *
 * É este palco, e não o montado, que `decidirFoco` recebe: uma Pessoa fora de cena não pode
 * segurar o foco, senão a primeira Tela assumiria só no desenho e trocaria a cada Tela nova.
 */
export function palcoEmCena(palco: Palco): Palco {
  if (palco.telas.length === 0) return palco
  return { ...palco, pessoas: palco.pessoas.filter((pessoa) => pessoa.publicacao) }
}

/**
 * O que o quadro está dizendo a quem olha para ele, além da imagem.
 *
 * A ordem é a do que explica mais: a própria conexão caída explica tudo o que não chega; uma
 * Tela que terminou não tem mais o que pausar; a que a pessoa escolheu não ver não chega porque
 * ela pediu; a conexão do dono caída explica a imagem parada
 * dele; pausada é a imagem parada de propósito; e só então vem o que o cão de guarda viu.
 */
export type EstadoDoQuadro =
  | 'aoVivo'
  | 'voceReconectando'
  | 'terminou'
  | 'naoVejo'
  | 'donoReconectando'
  | 'pausada'
  | 'chegando'
  | 'nuncaChegou'
  | 'congelada'

export function estadoDoQuadro(peca: Peca, minhaConexao: ConnectionState): EstadoDoQuadro {
  if (minhaConexao !== ConnectionState.Connected) return 'voceReconectando'
  if (peca.encerrada) return 'terminou'
  if (peca.naoVejo) return 'naoVejo'
  // Pela conexão direta a imagem chega mesmo com o dono fora do SFU, e o cão de guarda do SFU
  // não fala por ela.
  if (peca.direta) return peca.pausada ? 'pausada' : 'aoVivo'
  if (!peca.proprio && peca.qualidade === ConnectionQuality.Lost) return 'donoReconectando'
  if (peca.pausada) return 'pausada'
  switch (peca.recepcao) {
    case 'retomando':
      return 'chegando'
    case 'desistiu':
      return 'nuncaChegou'
    case 'congelada':
      return 'congelada'
    default:
      return 'aoVivo'
  }
}

/** A peça que fica no palco quando a Tela em destaque sai do ar: a mesma chave, sem imagem. */
export function pecaEncerrada(peca: Peca): Peca {
  return {
    ...peca,
    publicacao: undefined,
    publicacaoDoAudio: undefined,
    temAudio: false,
    recepcao: undefined,
    pausada: false,
    naoVejo: false,
    encerrada: true,
  }
}

/**
 * A pessoa com problema de conexão, para os outros verem no quadro e na coluna: o SFU a perdeu
 * (`Lost` — o único degrau da escala que vale visto de fora) ou ela mesma disse, no pulso, que a
 * rede está fraca. A própria pessoa já vê o estado dela no painel de voz.
 */
export function comProblemaDeConexao(peca: Peca): boolean {
  if (peca.proprio) return false
  return peca.qualidade === ConnectionQuality.Lost || Boolean(peca.redeFraca)
}
