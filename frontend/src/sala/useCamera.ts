import { useCallback, useState } from 'react'
import { Track, VideoPresets, type Room, type TrackPublishOptions, type VideoCaptureOptions } from 'livekit-client'

/**
 * A câmera é coadjuvante: 540p a 24 fps basta para um rosto num quadro da grade ou da pilha, e
 * o upload de quem compartilha é da Tela. O simulcast dá ao quadro pequeno da pilha uma camada
 * de 180p (ver `Quadro`).
 */
export const CAPTURA_DA_CAMERA: VideoCaptureOptions = {
  resolution: { ...VideoPresets.h540.resolution, frameRate: 24 },
}

export const PUBLICACAO_DA_CAMERA: TrackPublishOptions = {
  simulcast: true,
  videoSimulcastLayers: [VideoPresets.h180],
  videoEncoding: { maxBitrate: 700_000, maxFramerate: 24 },
}

/**
 * A frase que a pessoa lê quando a câmera não abre. `null` é a desistência silenciosa:
 * `AbortError` é a troca interrompida no meio, não uma decisão. `NotAllowedError` não é silêncio
 * — é a permissão negada, e ela persiste: sem frase, o botão ficaria morto sem dizer por quê.
 */
export function fraseDaFalhaDaCamera(falha: unknown): string | null {
  const nome = falha instanceof Error ? falha.name : ''
  if (nome === 'AbortError') return null
  if (nome === 'NotAllowedError' || nome === 'SecurityError')
    return 'O navegador bloqueou o acesso à câmera. Libere a permissão na barra de endereço e tente de novo.'
  if (nome === 'NotFoundError' || nome === 'OverconstrainedError') return 'Não encontrei uma câmera neste aparelho.'
  if (nome === 'NotReadableError') return 'Outro programa está usando a câmera. Feche-o e tente de novo.'
  return falha instanceof Error && falha.message ? falha.message : 'Não foi possível abrir a câmera.'
}

export interface Camera {
  ligada: boolean
  /** A troca está em andamento: o botão não aceita outro clique. */
  ocupada: boolean
  alternar(): Promise<void>
}

/**
 * A câmera desta pessoa na Sala (ADR 0023). Começa fechada, e o navegador só é consultado no
 * clique: `setCameraEnabled(true)` é o único lugar que chama `getUserMedia` com vídeo, então
 * quem entra para ver ou mostrar uma Tela nunca recebe um pedido de permissão de câmera.
 *
 * Fechar despublica a faixa e para a captura — a luz da câmera apaga —, em vez de só silenciá-la.
 */
export function useCamera(sala: Room | null, aoFalhar: (mensagem: string | null) => void): Camera {
  const [ocupada, setOcupada] = useState(false)
  const ligada = sala?.localParticipant.isCameraEnabled ?? false

  const alternar = useCallback(async () => {
    if (!sala) return
    aoFalhar(null)
    setOcupada(true)
    try {
      const participante = sala.localParticipant
      if (participante.isCameraEnabled) {
        const publicacao = participante.getTrackPublication(Track.Source.Camera)
        if (publicacao?.track) await participante.unpublishTrack(publicacao.track, true)
      } else {
        await participante.setCameraEnabled(true, CAPTURA_DA_CAMERA, PUBLICACAO_DA_CAMERA)
      }
    } catch (falha) {
      aoFalhar(fraseDaFalhaDaCamera(falha))
    } finally {
      setOcupada(false)
    }
  }, [sala, aoFalhar])

  return { ligada, ocupada: ocupada || sala === null, alternar }
}
