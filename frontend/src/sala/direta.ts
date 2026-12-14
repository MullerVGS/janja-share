/**
 * A conexão direta: com só duas Pessoas na Sala, a Tela vai de um navegador ao outro sem passar
 * pelo SFU (ADR 0027).
 *
 * A Sala de duas é o caso comum, e nela o SFU só repassa: recebe a Tela de um e manda para o
 * outro. Cada byte desse repasse sai do servidor, e é a saída dele que enche nas noites cheias.
 * Com a conexão direta, quem compartilha abre uma `RTCPeerConnection` com quem assiste,
 * combinada pelo data channel do LiveKit, e manda por ela a Tela e o som dela. Quando a imagem
 * chega por lá, quem assiste pausa a assinatura no SFU e quem compartilha cala o envio ao SFU
 * (a faixa sai do sender, a publicação continua no ar). Entrou uma terceira Pessoa, a conexão
 * caiu ou nunca fechou: tudo volta ao SFU, que nunca deixou de ser a verdade da Sala.
 *
 * Este arquivo é a parte pura: quando abrir, o que vai no fio e como ler o que chega.
 */

export const TOPICO_DA_DIRETA = 'conexao-direta'

/**
 * Só STUN: descobrir o endereço público é tudo que a conexão direta pede a terceiros. TURN não
 * entra de propósito — relay é o próprio servidor carregando a mídia, que é o que se quer evitar;
 * quem não fecha direto fica no SFU.
 */
export const SERVIDORES_STUN: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
]

/** Sem imagem chegando por aqui até este prazo, a tentativa desiste e a Tela fica no SFU. */
export const PRAZO_PARA_CHEGAR_MS = 12_000
/** Conexão `disconnected` por este tempo conta como caída (o ICE às vezes volta sozinho antes). */
export const ESPERA_ANTES_DE_LARGAR_MS = 2_500
/** Depois de uma tentativa que não fechou, o mesmo par só tenta de novo depois disto. */
export const ESPERA_DEPOIS_DE_FALHAR_MS = 5 * 60_000
/** Cadência da conferência: o estado da Sala muda sem evento (troca de faixa, republicação). */
export const INTERVALO_DA_CONFERENCIA_MS = 1_000

/** O teto do som da tela por aqui: o mesmo estéreo de música do SFU. */
export const TETO_DO_SOM_BPS = 128_000

export type MotivoDoFim =
  /** Entrou mais alguém, a Tela saiu do ar ou a Pessoa saiu: o SFU volta a levar. */
  | 'mudou'
  /** A imagem não chegou no prazo. */
  | 'prazo'
  /** A conexão caiu depois de levar. */
  | 'caiu'
  /** Quem assiste não aceitou (deixou de ver, ou vê mais gente na Sala do que quem ofereceu). */
  | 'recusa'

export type MensagemDaDireta =
  | { tipo: 'oferta'; id: string; sdp: string }
  | { tipo: 'resposta'; id: string; sdp: string }
  | { tipo: 'ice'; id: string; candidato: RTCIceCandidateInit }
  | { tipo: 'pronto'; id: string }
  | { tipo: 'fim'; id: string; motivo: MotivoDoFim }

const MOTIVOS: readonly MotivoDoFim[] = ['mudou', 'prazo', 'caiu', 'recusa']
/** SDP de verdade tem poucos KB; o teto só impede que um par malcomportado trave a aba. */
const TETO_DO_SDP = 64_000

const codificador = new TextEncoder()
const decodificador = new TextDecoder()

export function empacotarDireta(mensagem: MensagemDaDireta): Uint8Array<ArrayBuffer> {
  return new Uint8Array(codificador.encode(JSON.stringify(mensagem)))
}

/** O remetente é outro navegador: nada é assumido, campo a campo. */
export function desempacotarDireta(dados: Uint8Array): MensagemDaDireta | null {
  let cru: unknown
  try {
    cru = JSON.parse(decodificador.decode(dados))
  } catch {
    return null
  }
  if (cru === null || typeof cru !== 'object' || Array.isArray(cru)) return null
  const campo = cru as Record<string, unknown>
  const { tipo, id } = campo
  if (typeof id !== 'string' || id.length === 0 || id.length > 64) return null

  switch (tipo) {
    case 'oferta':
    case 'resposta': {
      const { sdp } = campo
      if (typeof sdp !== 'string' || sdp.length === 0 || sdp.length > TETO_DO_SDP) return null
      return { tipo, id, sdp }
    }
    case 'ice': {
      const candidato = campo.candidato as Record<string, unknown> | null | undefined
      if (!candidato || typeof candidato !== 'object' || typeof candidato.candidate !== 'string') return null
      return {
        tipo,
        id,
        candidato: {
          candidate: candidato.candidate.slice(0, 1_000),
          sdpMid: typeof candidato.sdpMid === 'string' ? candidato.sdpMid : null,
          sdpMLineIndex: typeof candidato.sdpMLineIndex === 'number' ? candidato.sdpMLineIndex : null,
        },
      }
    }
    case 'pronto':
      return { tipo, id }
    case 'fim': {
      const motivo = MOTIVOS.find((m) => m === campo.motivo)
      return motivo ? { tipo, id, motivo } : null
    }
    default:
      return null
  }
}

/** O que importa da Sala, do lado de quem compartilha, para decidir com quem abrir. */
export interface SalaParaAEmissao {
  /** A própria Tela está publicada e a captura está viva. */
  telaNoAr: boolean
  /** As identidades das outras Pessoas na Sala. */
  outras: readonly string[]
  /** Até quando cada par que falhou espera antes de tentar de novo. */
  esperas: ReadonlyMap<string, number>
}

/**
 * Com quem abrir a conexão direta: a única outra Pessoa da Sala, se a própria Tela está no ar e
 * esse par não acabou de falhar. Duas ou mais assistindo ficam no SFU.
 */
export function parDaDireta(sala: SalaParaAEmissao, agora: number): string | null {
  if (!sala.telaNoAr || sala.outras.length !== 1) return null
  const [outra] = sala.outras
  if (outra === undefined) return null
  const ate = sala.esperas.get(outra)
  return ate !== undefined && ate > agora ? null : outra
}

/** O que importa, do lado de quem assiste, para aceitar uma oferta. */
export interface SalaParaARecepcao {
  /** Quem ofereceu tem Tela publicada. */
  temTela: boolean
  /** Esta Pessoa quer ver aquela Tela (não está em "deixar de ver"). */
  querVer: boolean
  /** As identidades das outras Pessoas na Sala, vistas daqui. */
  outras: readonly string[]
}

export function aceitaOferta(de: string, sala: SalaParaARecepcao): boolean {
  return motivoParaRecusar(de, sala) === null
}

/**
 * Por que quem assiste não aceita, ou `null` quando aceita. Não querer ver é `recusa`; o resto
 * (a Tela que ainda não chegou daqui, gente a mais na Sala vista daqui) é `mudou` — passa logo.
 */
export function motivoParaRecusar(de: string, sala: SalaParaARecepcao): MotivoDoFim | null {
  if (sala.temTela && !sala.querVer) return 'recusa'
  return sala.temTela && sala.outras.length === 1 && sala.outras[0] === de ? null : 'mudou'
}

export const ESPERA_DEPOIS_DE_RECUSA_MS = 30_000
/** O par que disse "mudou" vê a Sala diferente daqui: o tempo de as duas visões se acertarem. */
export const ESPERA_DEPOIS_DE_MUDAR_MS = 5_000

/**
 * Quanto quem compartilha espera antes de oferecer de novo ao mesmo par. Falha espera muito;
 * recusa, um pouco; a mudança que eu mesmo vi (a terceira Pessoa entrou) não espera nada.
 */
export function esperaDepoisDoFim(motivo: MotivoDoFim, quemEncerrou: 'eu' | 'par'): number {
  switch (motivo) {
    case 'prazo':
    case 'caiu':
      return ESPERA_DEPOIS_DE_FALHAR_MS
    case 'recusa':
      return ESPERA_DEPOIS_DE_RECUSA_MS
    case 'mudou':
      return quemEncerrou === 'par' ? ESPERA_DEPOIS_DE_MUDAR_MS : 0
  }
}

const AUXILIARES = ['video/rtx', 'video/red', 'video/ulpfec', 'video/flexfec-03']

/**
 * Os codecs que a conexão direta oferece: o da Tela na frente, VP8 atrás como reserva (todo
 * navegador decodifica) e os auxiliares (rtx, red, ulpfec), senão a retransmissão some. O resto
 * fica de fora para o SDP caber folgado numa mensagem do data channel.
 */
export function codecsDaDireta<T extends { mimeType: string }>(codecs: readonly T[], preferido: string): T[] {
  const de = (mime: string) => codecs.filter((codec) => codec.mimeType.toLowerCase() === mime.toLowerCase())
  const reserva = preferido.toLowerCase() === 'video/vp8' ? [] : de('video/VP8')
  return [...de(preferido), ...reserva, ...AUXILIARES.flatMap(de)]
}

/**
 * O som da tela em estéreo e com folga de bitrate: quem recebe é que anuncia, no SDP da
 * resposta, que aceita estéreo — sem isto o Opus sai mono, a ~32 kb/s.
 */
export function somEmEstereo(sdp: string): string {
  const linhas = sdp.split('\r\n')
  const opus = linhas
    .map((linha) => /^a=rtpmap:(\d+) opus\/48000/i.exec(linha)?.[1])
    .filter((pt): pt is string => pt !== undefined)
  return linhas
    .map((linha) => {
      const pt = /^a=fmtp:(\d+) /.exec(linha)?.[1]
      if (!pt || !opus.includes(pt) || /stereo=1/.test(linha)) return linha
      return `${linha};stereo=1;sprop-stereo=1;maxaveragebitrate=${TETO_DO_SOM_BPS}`
    })
    .join('\r\n')
}

export function novoIdDaDireta(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
}

/** O par de candidatos que levou a mídia, para o registro de quantas Salas fecham direto. */
export interface ParDeCandidatos {
  local: string | null
  remoto: string | null
  protocolo: string | null
}

/** Lê do `getStats` o par escolhido pelo ICE. */
export function parEscolhido(relatorio: RTCStatsReport): ParDeCandidatos {
  const vazio: ParDeCandidatos = { local: null, remoto: null, protocolo: null }
  let idDoPar: string | undefined
  relatorio.forEach((estat: { type: string; selectedCandidatePairId?: string }) => {
    if (estat.type === 'transport' && estat.selectedCandidatePairId) idDoPar = estat.selectedCandidatePairId
  })
  interface Par {
    type: string
    id: string
    state?: string
    nominated?: boolean
    localCandidateId?: string
    remoteCandidateId?: string
  }
  let par: Par | undefined
  relatorio.forEach((estat: Par) => {
    if (estat.type !== 'candidate-pair') return
    if (idDoPar ? estat.id === idDoPar : estat.state === 'succeeded' && estat.nominated) par = estat
  })
  if (!par) return vazio
  const local = par.localCandidateId ? relatorio.get(par.localCandidateId) : undefined
  const remoto = par.remoteCandidateId ? relatorio.get(par.remoteCandidateId) : undefined
  return {
    local: (local?.candidateType as string | undefined) ?? null,
    remoto: (remoto?.candidateType as string | undefined) ?? null,
    protocolo: (local?.protocol as string | undefined) ?? null,
  }
}
