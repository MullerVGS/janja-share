import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  RoomEvent,
  Track,
  type LocalTrack,
  type LocalTrackPublication,
  type RemoteParticipant,
  type RemoteTrackPublication,
  type Room,
} from 'livekit-client'
import {
  motivoParaRecusar,
  codecsDaDireta,
  desempacotarDireta,
  empacotarDireta,
  ESPERA_ANTES_DE_LARGAR_MS,
  esperaDepoisDoFim,
  INTERVALO_DA_CONFERENCIA_MS,
  novoIdDaDireta,
  parDaDireta,
  parEscolhido,
  PRAZO_PARA_CHEGAR_MS,
  SERVIDORES_STUN,
  somEmEstereo,
  TETO_DO_SOM_BPS,
  TOPICO_DA_DIRETA,
  type MensagemDaDireta,
  type MotivoDoFim,
} from './direta'
import { CEDER, CODECS, type PerfilDeQualidade } from './qualidade'

/**
 * A conexão direta, nos dois papéis (ADR 0027). Quem compartilha oferece à única outra Pessoa da
 * Sala; quem assiste aceita, e quando a imagem chega por lá avisa (`pronto`). Daí em diante quem
 * assiste mostra a faixa direta no lugar da do SFU e pausa a assinatura, e quem compartilha tira a
 * faixa do sender do SFU — a publicação continua no ar, sem mudo, só sem bytes. Qualquer coisa
 * fora do combinado devolve tudo ao SFU.
 *
 * O estado da Sala muda sem evento (troca de faixa, republicação depois de uma queda), então além
 * de reagir à `versao` tudo é conferido a cada segundo: a conferência é idempotente.
 */

export interface ConexaoDireta {
  /** Por sid da publicação no SFU (a Tela ou o som dela), a faixa que chega direto. */
  faixas: ReadonlyMap<string, MediaStreamTrack>
  /** Quem tem a Tela chegando direto aqui. */
  levadas: ReadonlySet<string>
  /** Para quem a própria Tela vai direto; `null` quando vai pelo SFU. */
  enviandoPara: string | null
}

const SEM_DIRETA: ConexaoDireta = {
  faixas: new Map(),
  levadas: new Set(),
  enviandoPara: null,
}

/**
 * As faixas diretas para quem desenha: `Video` e o áudio da Sala trocam a do SFU por estas. Uma
 * aba tem uma Sala só, então o registro é do módulo — sem provedor em volta da árvore.
 */
let faixasAgora: ReadonlyMap<string, MediaStreamTrack> = new Map()
const ouvintes = new Set<() => void>()

function trocarFaixas(faixas: ReadonlyMap<string, MediaStreamTrack>) {
  faixasAgora = faixas
  for (const ouvinte of ouvintes) ouvinte()
}

function ouvirFaixas(ouvinte: () => void): () => void {
  ouvintes.add(ouvinte)
  return () => ouvintes.delete(ouvinte)
}

export function useFaixaDireta(sid: string | undefined): MediaStreamTrack | undefined {
  const faixas = useSyncExternalStore(ouvirFaixas, () => faixasAgora)
  return sid === undefined ? undefined : faixas.get(sid)
}

/**
 * Quem tem a Tela chegando direto, para a telemetria marcar o relato. A telemetria nasce antes
 * da conexão direta (que depende do perfil de quem compartilha), então elas se falam por aqui.
 */
const levadasAgora = new Set<string>()
export function chegaDireto(identidade: string): boolean {
  return levadasAgora.has(identidade)
}

/**
 * O receiver da Tela que chega direto, para a telemetria ler as estatísticas do caminho que de fato
 * leva a imagem — a assinatura no SFU está pausada e não diz nada.
 */
const receptoresAgora = new Map<string, RTCRtpReceiver>()
export function receptorDireto(identidade: string): RTCRtpReceiver | null {
  return receptoresAgora.get(identidade) ?? null
}

/** A própria Tela vai direto: o pulso não repete a medida de conexão do SFU, que fica sem bytes. */
let enviandoAgora = false
export function enviaDireto(): boolean {
  return enviandoAgora
}

interface Tentativa {
  id: string
  par: string
  pc: RTCPeerConnection
  nasceuEm: number
  /** A imagem chegou por aqui (quem assiste) ou quem assiste avisou (quem compartilha). */
  levando: boolean
  levandoDesde: number | null
  caidaDesde: number | null
  temRemota: boolean
  pendentes: RTCIceCandidateInit[]
  encerrada: boolean
}

interface Emissao extends Tentativa {
  video: RTCRtpSender
  audio: RTCRtpSender
  parametros: string
}

interface Recepcao extends Tentativa {
  receptor: RTCRtpReceiver | null
  video: MediaStreamTrack | null
  audio: MediaStreamTrack | null
  conferindo: boolean
}

function publicacaoLocal(sala: Room, fonte: Track.Source): LocalTrackPublication | undefined {
  return sala.localParticipant.getTrackPublication(fonte) as LocalTrackPublication | undefined
}

function publicacaoRemota(
  participante: RemoteParticipant | undefined,
  fonte: Track.Source,
): RemoteTrackPublication | undefined {
  return participante?.getTrackPublication(fonte) as RemoteTrackPublication | undefined
}

function viva(faixa: LocalTrack | undefined): faixa is LocalTrack {
  return Boolean(faixa && faixa.mediaStreamTrack.readyState === 'live')
}

/** Tira a faixa do sender do SFU: o encoder de lá para e nada sobe para o servidor. */
function calarNoSfu(faixa: LocalTrack | undefined) {
  const sender = faixa?.sender
  if (sender?.track) void sender.replaceTrack(null).catch(() => {})
}

/** Devolve a faixa ao sender do SFU; a primeira imagem depois disso é um quadro-chave. */
function devolverAoSfu(faixa: LocalTrack | undefined) {
  const sender = faixa?.sender
  if (!sender || !viva(faixa) || faixa.isUpstreamPaused || sender.track === faixa.mediaStreamTrack) return
  void sender.replaceTrack(faixa.mediaStreamTrack).catch(() => {})
}

function chaveDosParametros(perfil: PerfilDeQualidade | null): string {
  return perfil ? `${perfil.tetoKbps}:${perfil.fps}:${perfil.ceder}` : ''
}

async function aplicarParametros(sender: RTCRtpSender, perfil: PerfilDeQualidade) {
  const parametros = sender.getParameters()
  const [camada] = parametros.encodings ?? []
  if (!camada) return
  camada.maxBitrate = perfil.tetoKbps * 1000
  camada.maxFramerate = perfil.fps
  parametros.degradationPreference = CEDER[perfil.ceder].degradacao
  await sender.setParameters(parametros)
}

function preferirCodec(transceptor: RTCRtpTransceiver, perfil: PerfilDeQualidade | null) {
  if (!perfil || typeof transceptor.setCodecPreferences !== 'function') return
  const capacidades = RTCRtpReceiver.getCapabilities?.('video') ?? RTCRtpSender.getCapabilities?.('video')
  if (!capacidades) return
  const codecs = codecsDaDireta(capacidades.codecs, CODECS[perfil.codec].mime)
  if (codecs.length === 0) return
  try {
    transceptor.setCodecPreferences(codecs)
  } catch {
    // Navegador que recusa a lista: fica com a dele, e o codec é o que os dois combinarem.
  }
}

/** Uma linha anônima no log do app: quantas Salas de duas fecham direto, e por qual caminho. */
function registrar(corpo: Record<string, unknown>) {
  try {
    void fetch('/api/direta', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
      keepalive: true,
    }).catch(() => {})
  } catch {
    // Registro é bônus: falhar aqui não muda nada na Sala.
  }
}

export function useConexaoDireta(sala: Room | null, versao: number, perfil: PerfilDeQualidade | null): ConexaoDireta {
  const [estado, setEstado] = useState<ConexaoDireta>(SEM_DIRETA)
  const perfilAtual = useRef(perfil)
  perfilAtual.current = perfil
  const conferirAgora = useRef<() => void>(() => {})

  useEffect(() => {
    if (!sala || typeof RTCPeerConnection === 'undefined') return
    let emissao: Emissao | null = null
    let recepcao: Recepcao | null = null
    const esperas = new Map<string, number>()
    let vivo = true
    let ultimo = SEM_DIRETA

    function enviar(par: string, mensagem: MensagemDaDireta) {
      if (!vivo) return
      void sala!.localParticipant
        .publishData(empacotarDireta(mensagem), {
          reliable: true,
          topic: TOPICO_DA_DIRETA,
          destinationIdentities: [par],
        })
        .catch(() => {})
    }

    function publicar() {
      if (!vivo) return
      const faixas = new Map<string, MediaStreamTrack>()
      const levadas = new Set<string>()
      if (recepcao?.levando) {
        const participante = sala!.remoteParticipants.get(recepcao.par)
        const tela = publicacaoRemota(participante, Track.Source.ScreenShare)
        const som = publicacaoRemota(participante, Track.Source.ScreenShareAudio)
        if (tela && recepcao.video) faixas.set(tela.trackSid, recepcao.video)
        if (som && recepcao.audio) faixas.set(som.trackSid, recepcao.audio)
        levadas.add(recepcao.par)
      }
      const enviandoPara = emissao?.levando ? emissao.par : null
      levadasAgora.clear()
      for (const identidade of levadas) levadasAgora.add(identidade)
      receptoresAgora.clear()
      if (recepcao?.levando && recepcao.receptor) receptoresAgora.set(recepcao.par, recepcao.receptor)
      enviandoAgora = enviandoPara !== null
      const iguais =
        ultimo.enviandoPara === enviandoPara &&
        ultimo.levadas.size === levadas.size &&
        [...levadas].every((identidade) => ultimo.levadas.has(identidade)) &&
        ultimo.faixas.size === faixas.size &&
        [...faixas].every(([sid, faixa]) => ultimo.faixas.get(sid) === faixa)
      if (iguais) return
      ultimo = { faixas, levadas, enviandoPara }
      trocarFaixas(faixas)
      setEstado(ultimo)
    }

    function novaConexao(tentativa: () => Tentativa | null): RTCPeerConnection {
      const pc = new RTCPeerConnection({ iceServers: SERVIDORES_STUN })
      pc.onicecandidate = (evento) => {
        const atual = tentativa()
        if (atual && evento.candidate)
          enviar(atual.par, {
            tipo: 'ice',
            id: atual.id,
            candidato: evento.candidate.toJSON(),
          })
      }
      pc.onconnectionstatechange = () => conferir()
      return pc
    }

    async function receberRemota(tentativa: Tentativa, descricao: RTCSessionDescriptionInit) {
      await tentativa.pc.setRemoteDescription(descricao)
      tentativa.temRemota = true
      for (const candidato of tentativa.pendentes.splice(0))
        await tentativa.pc.addIceCandidate(candidato).catch(() => {})
    }

    /** `failed`, ou `disconnected` por mais que o respiro: o ICE desistiu desse caminho. */
    function caiu(tentativa: Tentativa, agora: number): boolean {
      const { connectionState } = tentativa.pc
      if (connectionState === 'failed' || connectionState === 'closed') return true
      if (connectionState === 'disconnected') {
        tentativa.caidaDesde ??= agora
        return agora - tentativa.caidaDesde > ESPERA_ANTES_DE_LARGAR_MS
      }
      tentativa.caidaDesde = null
      return false
    }

    // ── quem compartilha ────────────────────────────────────────────────────────────────

    function abrirEmissao(par: string, tela: LocalTrack, som: LocalTrack | undefined) {
      const atual = perfilAtual.current
      const pc = novaConexao(() => emissao)
      // Imagem e som em fluxos separados, como chegam pelo SFU: no mesmo fluxo o navegador segura
      // a imagem para sincronizar com o som, e isso custou ~120 ms de buffer na bancada (8 ms sem).
      const transceptorDoVideo = pc.addTransceiver(tela.mediaStreamTrack, {
        direction: 'sendonly',
        streams: [new MediaStream()],
        sendEncodings: [atual ? { maxBitrate: atual.tetoKbps * 1000, maxFramerate: atual.fps } : {}],
      })
      preferirCodec(transceptorDoVideo, atual)
      const transceptorDoSom = pc.addTransceiver(viva(som) ? som.mediaStreamTrack : 'audio', {
        direction: 'sendonly',
        streams: [new MediaStream()],
        sendEncodings: [{ maxBitrate: TETO_DO_SOM_BPS }],
      })
      const nova: Emissao = {
        id: novoIdDaDireta(),
        par,
        pc,
        nasceuEm: Date.now(),
        levando: false,
        levandoDesde: null,
        caidaDesde: null,
        temRemota: false,
        pendentes: [],
        encerrada: false,
        video: transceptorDoVideo.sender,
        audio: transceptorDoSom.sender,
        parametros: '',
      }
      emissao = nova
      void (async () => {
        try {
          const oferta = await pc.createOffer()
          await pc.setLocalDescription(oferta)
          if (emissao === nova && oferta.sdp) enviar(par, { tipo: 'oferta', id: nova.id, sdp: oferta.sdp })
        } catch {
          if (emissao === nova) encerrarEmissao('prazo', true)
        }
      })()
    }

    function encerrarEmissao(motivo: MotivoDoFim, avisar: boolean) {
      const atual = emissao
      if (!atual) return
      emissao = null
      atual.encerrada = true
      // Primeiro o SFU volta a receber; só depois a conexão direta fecha.
      devolverAoSfu(publicacaoLocal(sala!, Track.Source.ScreenShare)?.track)
      devolverAoSfu(publicacaoLocal(sala!, Track.Source.ScreenShareAudio)?.track)
      atual.pc.close()
      if (avisar) enviar(atual.par, { tipo: 'fim', id: atual.id, motivo })
      // Quem avisa é quem viu o motivo: sem aviso, foi o par que encerrou.
      const espera = esperaDepoisDoFim(motivo, avisar ? 'eu' : 'par')
      if (espera > 0) esperas.set(atual.par, Date.now() + espera)
      publicar()
    }

    function conferirEmissao(agora: number) {
      const tela = publicacaoLocal(sala!, Track.Source.ScreenShare)?.track
      const som = publicacaoLocal(sala!, Track.Source.ScreenShareAudio)?.track
      const alvo = parDaDireta(
        {
          telaNoAr: viva(tela),
          outras: [...sala!.remoteParticipants.keys()],
          esperas,
        },
        agora,
      )
      if (emissao && emissao.par !== alvo) encerrarEmissao('mudou', true)
      if (!emissao && alvo && viva(tela)) abrirEmissao(alvo, tela, som)
      const atual = emissao
      if (!atual || !viva(tela)) return

      if (caiu(atual, agora)) return encerrarEmissao('caiu', true)
      if (!atual.levando && agora - atual.nasceuEm > PRAZO_PARA_CHEGAR_MS) return encerrarEmissao('prazo', true)

      // A fonte trocou (trocar de tela, republicação): a conexão direta segue a publicação.
      if (atual.video.track !== tela.mediaStreamTrack)
        void atual.video.replaceTrack(tela.mediaStreamTrack).catch(() => {})
      const faixaDoSom = viva(som) ? som.mediaStreamTrack : null
      if (atual.audio.track !== faixaDoSom) void atual.audio.replaceTrack(faixaDoSom).catch(() => {})

      const chave = chaveDosParametros(perfilAtual.current)
      if (perfilAtual.current && chave !== atual.parametros) {
        atual.parametros = chave
        void aplicarParametros(atual.video, perfilAtual.current).catch(() => {
          atual.parametros = ''
        })
      }

      if (atual.levando) {
        calarNoSfu(tela)
        calarNoSfu(som)
      }
    }

    // ── quem assiste ────────────────────────────────────────────────────────────────────

    function salaVistaDaqui(de: string) {
      const participante = sala!.remoteParticipants.get(de)
      const tela = publicacaoRemota(participante, Track.Source.ScreenShare)
      return {
        temTela: Boolean(tela),
        querVer: Boolean(tela?.isDesired),
        outras: [...sala!.remoteParticipants.keys()],
      }
    }

    async function aceitar(de: string, id: string, sdp: string) {
      if (recepcao) encerrarRecepcao('mudou', recepcao.par !== de || recepcao.id !== id)
      const recusa = motivoParaRecusar(de, salaVistaDaqui(de))
      if (recusa) {
        enviar(de, { tipo: 'fim', id, motivo: recusa })
        return
      }
      const nova: Recepcao = {
        id,
        par: de,
        pc: novaConexao(() => recepcao),
        nasceuEm: Date.now(),
        levando: false,
        levandoDesde: null,
        caidaDesde: null,
        temRemota: false,
        pendentes: [],
        encerrada: false,
        receptor: null,
        video: null,
        audio: null,
        conferindo: false,
      }
      recepcao = nova
      nova.pc.ontrack = (evento) => {
        if (evento.track.kind === 'video') {
          nova.video = evento.track
          nova.receptor = evento.receiver
        } else nova.audio = evento.track
        publicar()
      }
      try {
        await receberRemota(nova, { type: 'offer', sdp })
        const resposta = await nova.pc.createAnswer()
        const comEstereo = {
          type: resposta.type,
          sdp: somEmEstereo(resposta.sdp ?? ''),
        }
        await nova.pc.setLocalDescription(comEstereo)
        if (recepcao === nova) enviar(de, { tipo: 'resposta', id, sdp: comEstereo.sdp })
      } catch {
        if (recepcao === nova) encerrarRecepcao('prazo', true)
      }
    }

    function pausarSomNoSfu(par: string, pausar: boolean) {
      const som = publicacaoRemota(sala!.remoteParticipants.get(par), Track.Source.ScreenShareAudio)
      if (som?.isDesired && som.isEnabled === pausar) som.setEnabled(!pausar)
    }

    function encerrarRecepcao(motivo: MotivoDoFim, avisar: boolean) {
      const atual = recepcao
      if (!atual) return
      recepcao = null
      atual.encerrada = true
      if (atual.levando) pausarSomNoSfu(atual.par, false)
      const ice = atual.pc.iceConnectionState
      atual.pc.close()
      if (avisar) enviar(atual.par, { tipo: 'fim', id: atual.id, motivo })
      if (motivo !== 'recusa') {
        const agora = Date.now()
        if (!atual.levando) registrar({ resultado: 'nao-fechou', motivo, ice })
        else
          registrar({
            resultado: 'encerrou',
            motivo,
            segundos: Math.round((agora - (atual.levandoDesde ?? agora)) / 1000),
          })
      }
      publicar()
    }

    async function conferirChegada(atual: Recepcao) {
      if (atual.conferindo) return
      atual.conferindo = true
      try {
        const relatorio = await atual.pc.getStats()
        let quadros = 0
        relatorio.forEach((estat: { type: string; kind?: string; framesDecoded?: number }) => {
          if (estat.type === 'inbound-rtp' && estat.kind === 'video') quadros += estat.framesDecoded ?? 0
        })
        if (quadros === 0 || atual.encerrada || recepcao !== atual) return
        atual.levando = true
        atual.levandoDesde = Date.now()
        enviar(atual.par, { tipo: 'pronto', id: atual.id })
        pausarSomNoSfu(atual.par, true)
        publicar()
        registrar({
          resultado: 'fechou',
          ms: atual.levandoDesde - atual.nasceuEm,
          ...parEscolhido(relatorio),
        })
      } catch {
        // Estatística indisponível nesta volta: a próxima conferência tenta de novo.
      } finally {
        atual.conferindo = false
      }
    }

    function conferirRecepcao(agora: number) {
      const atual = recepcao
      if (!atual) return
      const recusa = motivoParaRecusar(atual.par, salaVistaDaqui(atual.par))
      if (recusa) return encerrarRecepcao(recusa, true)
      if (caiu(atual, agora)) return encerrarRecepcao('caiu', true)
      if (!atual.levando) {
        if (agora - atual.nasceuEm > PRAZO_PARA_CHEGAR_MS) return encerrarRecepcao('prazo', true)
        void conferirChegada(atual)
        return
      }
      // Republicação do som (troca de codec, queda do SFU): a assinatura nova nasce ligada.
      pausarSomNoSfu(atual.par, true)
      publicar()
    }

    // ── o fio ───────────────────────────────────────────────────────────────────────────

    function conferir() {
      if (!vivo || sala!.state !== 'connected') return
      const agora = Date.now()
      conferirEmissao(agora)
      conferirRecepcao(agora)
    }
    conferirAgora.current = conferir

    const receber = (dados: Uint8Array, remetente?: RemoteParticipant, _tipo?: unknown, topico?: string) => {
      if (topico !== TOPICO_DA_DIRETA || !remetente) return
      const mensagem = desempacotarDireta(dados)
      if (!mensagem) return
      const de = remetente.identity
      const daEmissao = emissao && emissao.par === de && emissao.id === mensagem.id ? emissao : null
      const daRecepcao = recepcao && recepcao.par === de && recepcao.id === mensagem.id ? recepcao : null

      switch (mensagem.tipo) {
        case 'oferta':
          void aceitar(de, mensagem.id, mensagem.sdp)
          return
        case 'resposta':
          if (daEmissao && !daEmissao.temRemota) {
            void receberRemota(daEmissao, {
              type: 'answer',
              sdp: mensagem.sdp,
            }).catch(() => encerrarEmissao('prazo', true))
          }
          return
        case 'ice': {
          const alvo = daEmissao ?? daRecepcao
          if (!alvo) return
          if (alvo.temRemota) void alvo.pc.addIceCandidate(mensagem.candidato).catch(() => {})
          else alvo.pendentes.push(mensagem.candidato)
          return
        }
        case 'pronto':
          if (daEmissao) {
            daEmissao.levando = true
            daEmissao.levandoDesde = Date.now()
            conferir()
            publicar()
          }
          return
        case 'fim':
          if (daEmissao) encerrarEmissao(mensagem.motivo, false)
          if (daRecepcao) encerrarRecepcao(mensagem.motivo, false)
          return
      }
    }

    sala.on(RoomEvent.DataReceived, receber)
    const relogio = setInterval(conferir, INTERVALO_DA_CONFERENCIA_MS)

    return () => {
      vivo = false
      clearInterval(relogio)
      sala.off(RoomEvent.DataReceived, receber)
      conferirAgora.current = () => {}
      const restos = [emissao, recepcao]
      emissao = null
      recepcao = null
      for (const resto of restos) resto?.pc.close()
      levadasAgora.clear()
      receptoresAgora.clear()
      enviandoAgora = false
      trocarFaixas(SEM_DIRETA.faixas)
      setEstado(SEM_DIRETA)
    }
  }, [sala])

  useEffect(() => {
    conferirAgora.current()
  }, [versao, perfil])

  return estado
}
