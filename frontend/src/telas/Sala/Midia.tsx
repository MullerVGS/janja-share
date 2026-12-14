import { useEffect, useRef, type CSSProperties, type RefObject } from 'react'
import { Track, type RemoteAudioTrack, type Room, type TrackPublication } from 'livekit-client'
import { nomeDoParticipante } from '../../sala/palco'
import type { ControleDeVolumes } from '../../sala/useVolumes'
import { VOLUME_CHEIO, type TipoDeAudio } from '../../sala/volumes'
import { useFaixaDireta } from '../../sala/useConexaoDireta'

/**
 * Um `<video>` amarrado a uma faixa do LiveKit.
 *
 * O `attach`/`detach` é o contrato do SDK e precisa acontecer nos dois sentidos: um `detach`
 * esquecido mantém o elemento consumindo a faixa depois que o quadro sumiu da tela.
 */
export function Video({
  publicacao,
  className,
  estilo,
  referencia,
}: {
  publicacao?: TrackPublication
  className?: string
  /** Onde entra a transformação da imagem: o zoom da tela. */
  estilo?: CSSProperties
  /** Para quem precisa do elemento em si — a janelinha do PiP sai daqui. */
  referencia?: RefObject<HTMLVideoElement | null>
}) {
  const proprio = useRef<HTMLVideoElement>(null)
  const elementoDoVideo = referencia ?? proprio
  const faixa = publicacao?.track
  // A Tela que chega pela conexão direta (ADR 0027) toma o lugar da do SFU no mesmo elemento.
  const direta = useFaixaDireta(publicacao?.trackSid)

  useEffect(() => {
    const elemento = elementoDoVideo.current
    if (!elemento) return
    if (direta) {
      elemento.srcObject = new MediaStream([direta])
      return () => {
        elemento.srcObject = null
      }
    }
    if (!faixa) return
    faixa.attach(elemento)
    return () => {
      faixa.detach(elemento)
    }
  }, [faixa, direta, elementoDoVideo])

  return (
    <video
      ref={elementoDoVideo}
      className={className}
      autoPlay
      playsInline
      // O áudio nunca vem junto do vídeo no LiveKit (publicação separada); um `<video>` com som
      // aqui só produziria eco da própria voz.
      muted
      style={estilo}
    />
  )
}

function AudioDeUmaFaixa({ sid, faixa, volume }: { sid: string; faixa: RemoteAudioTrack; volume: number }) {
  const referencia = useRef<HTMLAudioElement>(null)
  const direta = useFaixaDireta(sid)

  useEffect(() => {
    const elemento = referencia.current
    if (!elemento) return
    if (direta) {
      elemento.srcObject = new MediaStream([direta])
      return () => {
        elemento.srcObject = null
      }
    }
    faixa.attach(elemento)
    return () => {
      faixa.detach(elemento)
    }
  }, [faixa, direta])

  // O som direto não passa pelo SDK: o volume vai no elemento.
  useEffect(() => {
    if (direta && referencia.current) referencia.current.volume = volume / VOLUME_CHEIO
  }, [direta, volume])

  // O volume é pedido à faixa, não ao elemento: o SDK o repassa a cada `<audio>` que ela anexar
  // daqui em diante, então a escolha atravessa uma reassinatura sem ninguém precisar lembrar.
  useEffect(() => {
    faixa.setVolume(volume / VOLUME_CHEIO)
  }, [faixa, volume])

  return <audio ref={referencia} autoPlay />
}

/**
 * Todo o áudio remoto da sala num canto invisível — voz e áudio de tela.
 *
 * Fica fora da grade de propósito: quem está falando não precisa ter quadro na tela para ser
 * ouvido, e uma tela em destaque não pode levar o som de ninguém embora ao ser fixada. Como é
 * aqui que o som de fato toca, é aqui que o volume local de cada nome é aplicado.
 */
export function AudioDaSala({ sala, volumes }: { sala: Room | null; volumes: ControleDeVolumes }) {
  if (!sala) return null

  const tocando: { sid: string; faixa: RemoteAudioTrack; volume: number }[] = []
  for (const participante of sala.remoteParticipants.values()) {
    for (const publicacao of participante.getTrackPublications()) {
      if (publicacao.kind !== Track.Kind.Audio) continue
      // Só participantes remotos chegam aqui, então toda faixa de áudio é uma `RemoteAudioTrack`.
      const faixa = publicacao.audioTrack as RemoteAudioTrack | undefined
      if (!faixa) continue
      const tipo: TipoDeAudio = publicacao.source === Track.Source.ScreenShareAudio ? 'tela' : 'pessoa'
      tocando.push({
        sid: publicacao.trackSid,
        faixa,
        volume: volumes.volumeDe(nomeDoParticipante(participante), tipo),
      })
    }
  }

  return (
    <div hidden>
      {tocando.map(({ sid, faixa, volume }) => (
        <AudioDeUmaFaixa key={sid} sid={sid} faixa={faixa} volume={volume} />
      ))}
    </div>
  )
}
