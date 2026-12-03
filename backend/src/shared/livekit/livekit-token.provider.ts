import { Injectable } from '@nestjs/common'
import { AccessToken, TrackSource } from 'livekit-server-sdk'
import { env } from '../env'

const TTL_TOKEN = '8h'

/** Voz, tela, o som da tela e a câmera, que só abre quando a Pessoa pede (ADR 0023). */
const FONTES_PUBLICAVEIS = [
  TrackSource.MICROPHONE,
  TrackSource.SCREEN_SHARE,
  TrackSource.SCREEN_SHARE_AUDIO,
  TrackSource.CAMERA,
]

@Injectable()
export class LivekitTokenProvider {
  /**
   * Grant no nome interno da sala, nunca no slug público, com mídia, dados e TTL de 8h. As fontes
   * publicáveis são listadas uma a uma: fonte nova é decisão, não default do SFU.
   *
   * O dono da encarnação leva o atributo `dono` (ADR 0026). O token é assinado por nós, então o
   * servidor confia no atributo ao remover alguém; sem `canUpdateOwnMetadata`, ninguém o muda
   * de dentro da Sala.
   */
  async emitir(nomeNoSfu: string, identidade: string, nome: string, dono = false): Promise<string> {
    const { livekitApiKey, livekitApiSecret } = env()
    const at = new AccessToken(livekitApiKey, livekitApiSecret, {
      identity: identidade,
      name: nome,
      ttl: TTL_TOKEN,
      ...(dono ? { attributes: { dono: '1' } } : {}),
    })
    at.addGrant({
      roomJoin: true,
      room: nomeNoSfu,
      canPublish: true,
      canPublishSources: FONTES_PUBLICAVEIS,
      canSubscribe: true,
      canPublishData: true,
    })
    return at.toJwt()
  }
}
